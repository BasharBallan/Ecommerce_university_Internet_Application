const mongoose = require('mongoose');
const orderRepository = require('./orderRepository');
const userRepository = require('../user/userRepository');
const ApiError = require('../../utils/apiError');
const cacheService = require('../../utils/cacheService');
const logger = require('../../utils/logger');
const correlationMiddleware = require('../../middlewares/correlationId');
const { sendOrderConfirmationJob } = require('../../queues/emailQueue');
const {
  getProduct,
  checkStock,
  reserveStock,
  releaseStock,
} = require('../../utils/grpcInventoryClient');

/**
 * ======================================================================
 * ORDER SERVICE (Business Logic Layer)
 * ======================================================================
 * Strictly decoupled from Controller & Product module (Modular Monolith).
 * Contains pure business logic, calculations, inventory reservations,
 * and database interactions via repository.
 * ======================================================================
 */
class OrderService {
  /**
   * Get all orders (Admin only)
   */
  async getAllOrders() {
    return await orderRepository.findAll();
  }

  /**
   * Get single order by ID with ownership authorization check
   */
  async getOrderById(id, user) {
    const order = await orderRepository.findById(id, true);
    if (!order) {
      throw new ApiError(`No order found for id: ${id}`, 404);
    }

    const orderOwnerId = order.user._id ? order.user._id.toString() : order.user.toString();
    if (user.role === 'user' && orderOwnerId !== user._id.toString()) {
      throw new ApiError('Access denied: You are not authorized to view this order', 403);
    }

    return order;
  }

  /**
   * Get orders of currently logged-in user
   */
  async getUserOrders(userId) {
    return await orderRepository.findByUserId(userId);
  }

  /**
   * Create new order with gRPC stock verification & pessimistic reservation
   */
  async createOrder(userId, orderItems) {
    correlationMiddleware.markOrderFlow();

    if (!orderItems || !Array.isArray(orderItems) || orderItems.length === 0) {
      throw new ApiError('Order items cannot be empty and must be an array', 400);
    }

    logger.logOrderTrace('info', 'Order creation flow started', {
      step: 'ORDER_FLOW_STARTED',
      user_id: userId.toString(),
      items_requested: orderItems.length,
    });

    // 1. Fetch & Validate every product via gRPC from Laravel MySQL
    const processedOrderItems = await Promise.all(
      orderItems.map(async (item) => {
        if (!item.product) {
          throw new ApiError('Each order item must specify a product ID or slug', 400);
        }

        const quantity = Number(item.quantity);
        if (isNaN(quantity) || quantity <= 0) {
          throw new ApiError(`Invalid quantity for product '${item.product}'. Must be greater than 0`, 400);
        }

        let productInfo;
        try {
          productInfo = await getProduct(item.product);
        } catch (grpcErr) {
          throw new ApiError(`Inventory service unavailable: ${grpcErr.message}`, 503);
        }

        if (!productInfo || !productInfo.found) {
          throw new ApiError(
            `Product '${item.product}' not found in inventory database`,
            404
          );
        }

        if (productInfo.quantity < quantity) {
          throw new ApiError(
            `Insufficient stock for '${productInfo.title}'. Requested: ${quantity}, Available: ${productInfo.quantity}`,
            400
          );
        }

        return {
          product: productInfo.id || String(item.product),
          title: productInfo.title,
          quantity,
          price: productInfo.price,
        };
      })
    );

    // 2. Calculate total order price
    const totalOrderPrice = processedOrderItems.reduce(
      (acc, item) => acc + item.price * item.quantity,
      0
    );

    // 3. Pre-generate planned Order ID for gRPC tracking
    const plannedOrderId = new mongoose.Types.ObjectId();
    const reservedItems = [];

    try {
      // 4. Reserve and deduct stock for each item via gRPC
      for (const item of processedOrderItems) {
        const productIdStr = String(item.product);

        let reserveRes;
        try {
          reserveRes = await reserveStock(
            productIdStr,
            item.quantity,
            plannedOrderId.toString()
          );
        } catch (err) {
          await Promise.all(
            reservedItems.map((r) =>
              releaseStock(r.product, r.quantity, plannedOrderId.toString())
            )
          );
          throw new ApiError('Inventory reservation failed: Service unavailable', 503);
        }

        if (!reserveRes.success) {
          await Promise.all(
            reservedItems.map((r) =>
              releaseStock(r.product, r.quantity, plannedOrderId.toString())
            )
          );
          throw new ApiError(reserveRes.message, 400);
        }

        reservedItems.push({
          product: productIdStr,
          quantity: item.quantity,
        });
      }

      // 5. Persist order in MongoDB
      const order = await orderRepository.create({
        _id: plannedOrderId,
        user: userId,
        orderItems: processedOrderItems,
        totalOrderPrice,
        orderStatus: 'pending',
      });

      logger.logOrderTrace('info', 'Order created in MongoDB', {
        step: 'ORDER_SAVED_MONGODB',
        order_id: order._id.toString(),
        user_id: userId.toString(),
        total_price: order.totalOrderPrice,
        items_count: processedOrderItems.length,
      });

      // 6. Cache Invalidation upon Order Creation (Stock deducted/reserved):
      // Purges both individual product caches and catalog list caches (Redis + ETag)
      for (const r of reservedItems) {
        cacheService.del(`product:${r.product}`).catch(() => {});
        cacheService.del(`etag:product:${r.product}`).catch(() => {});
      }
      cacheService.delByPattern('products:list:*').catch(() => {});
      cacheService.delByPattern('etag:products:list:*').catch(() => {});
      logger.logOrderTrace('info', 'OrderService invalidated product caches', {
        step: 'CACHE_AND_ETAG_INVALIDATED',
        order_id: order._id.toString(),
        product_ids: reservedItems.map((r) => r.product),
      });

      // 7. Real-time notification via Pusher / Soketi & Socket.io
      try {
        const pusher = require('../../config/pusher');
        // Broadcast immediately and exclusively to Admin Dashboard
        pusher.trigger('private-admin', 'NEW_ORDER_CREATED', {
          type: 'NEW_ORDER_CREATED',
          message: `New order #${order._id} received`,
          order,
        });

        // Broadcast to Customer private channel
        pusher.trigger(`private-user-${userId.toString()}`, 'ORDER_CREATED', {
          type: 'ORDER_CREATED',
          message: `Your order #${order._id} has been created successfully`,
          order,
        });
        logger.logOrderTrace('info', 'Soketi real-time order notifications triggered', {
          step: 'SOKETI_REALTIME_BROADCAST',
          order_id: order._id.toString(),
          user_id: userId.toString(),
        });
      } catch (pusherErr) {
        logger.logOrderTrace('warn', 'OrderService Soketi trigger error', {
          step: 'SOKETI_BROADCAST_WARN',
          order_id: order._id.toString(),
          error: pusherErr.message,
        });
      }

      // 8. Asynchronous Processing: Dispatch Order Confirmation Email to RabbitMQ
      (async () => {
        try {
          const userDoc = await userRepository.findById(userId);
          const userEmail = userDoc ? userDoc.email : 'customer@example.com';
          const userName = userDoc ? userDoc.name : 'Valued Customer';

          await sendOrderConfirmationJob({
            orderId: order._id.toString(),
            userId: userId.toString(),
            userEmail,
            userName,
            totalPrice: order.totalOrderPrice,
            orderItems: processedOrderItems.map((item) => ({
              productTitle: item.title,
              quantity: item.quantity,
              price: item.price,
            })),
            createdAt: order.createdAt,
          });
        } catch (jobErr) {
          logger.logOrderTrace('error', 'OrderService failed to dispatch RabbitMQ email job', {
            step: 'RABBITMQ_DISPATCH_ERROR',
            order_id: order._id.toString(),
            error: jobErr.message,
          });
        }
      })();

      return order;
    } catch (error) {
      if (reservedItems.length > 0) {
        logger.logOrderTrace('warn', 'OrderService rolling back reserved stock after failure', {
          step: 'ORDER_ROLLBACK_STARTED',
          planned_order_id: plannedOrderId.toString(),
          error: error.message,
        });
        await Promise.all(
          reservedItems.map((r) =>
            releaseStock(r.product, r.quantity, plannedOrderId.toString())
          )
        );
      }
      throw error;
    }
  }

  /**
   * Update order status with automatic warehouse stock refund if cancelled
   */
  async updateOrderStatus(orderId, orderStatus, user) {
    correlationMiddleware.markOrderFlow();
    const validStatuses = ['pending', 'ready', 'cancelled', 'rejected'];
    if (!validStatuses.includes(orderStatus)) {
      throw new ApiError(
        `Invalid status '${orderStatus}'. Allowed values: ${validStatuses.join(', ')}`,
        400
      );
    }

    const currentOrder = await orderRepository.findById(orderId, false);
    if (!currentOrder) {
      throw new ApiError(`No order found for this id ${orderId}`, 404);
    }

    if (user.role === 'user') {
      const ownerId = currentOrder.user._id ? currentOrder.user._id.toString() : currentOrder.user.toString();
      if (ownerId !== user._id.toString()) {
        throw new ApiError('Access denied: You are not authorized to modify this order', 403);
      }
      if (orderStatus !== 'cancelled' && orderStatus !== 'rejected') {
        throw new ApiError('Users are only authorized to cancel or reject their orders', 403);
      }
    }

    const isTransitioningToCancelledOrRejected =
      (orderStatus === 'cancelled' || orderStatus === 'rejected') &&
      currentOrder.orderStatus !== 'cancelled' &&
      currentOrder.orderStatus !== 'rejected';

    if (isTransitioningToCancelledOrRejected) {
      try {
        await Promise.all(
          currentOrder.orderItems.map((item) =>
            releaseStock(String(item.product), item.quantity, String(currentOrder._id))
          )
        );
        // Cache Invalidation upon Order Cancellation/Rejection (Stock restored to warehouse):
        // Purges both individual product caches and catalog list caches (Redis + ETag)
        for (const item of currentOrder.orderItems) {
          cacheService.del(`product:${item.product}`).catch(() => {});
          cacheService.del(`etag:product:${item.product}`).catch(() => {});
        }
        cacheService.delByPattern('products:list:*').catch(() => {});
        cacheService.delByPattern('etag:products:list:*').catch(() => {});
        logger.logOrderTrace('info', 'OrderService restored stock and invalidated caches', {
          step: 'ORDER_CANCELLED_STOCK_RESTORED',
          order_id: orderId,
          order_status: orderStatus,
        });
      } catch (err) {
        throw new ApiError('Failed to return stock to warehouse: Inventory service unavailable', 503);
      }
    }

    const updatedOrder = await orderRepository.updateStatus(orderId, orderStatus);
    logger.logOrderTrace('info', 'Order status updated', {
      step: 'ORDER_STATUS_UPDATED',
      order_id: orderId,
      order_status: orderStatus,
    });
    const ownerId = currentOrder.user._id ? currentOrder.user._id.toString() : currentOrder.user.toString();
    const payload = {
      type: 'ORDER_STATUS_UPDATED',
      orderId: currentOrder._id.toString(),
      orderStatus: orderStatus,
      order: updatedOrder,
      message: `Your order #${currentOrder._id} status was updated to: ${orderStatus}`,
    };

    // Real-time broadcast via Pusher / Soketi
    try {
      const pusher = require('../../config/pusher');
      // 1. Customer specific order room
      pusher.trigger(`private-order-${currentOrder._id.toString()}`, 'ORDER_STATUS_UPDATED', payload);
      // 2. Customer user channel
      pusher.trigger(`private-user-${ownerId}`, 'ORDER_STATUS_UPDATED', payload);
      // 3. Admin Room
      pusher.trigger('private-admin', 'ORDER_STATUS_UPDATED', payload);
    } catch (pusherErr) {
      logger.warn('OrderService Soketi status trigger error', {
        order_id: orderId,
        error: pusherErr.message,
      });
    }

    return updatedOrder;
  }
}

module.exports = new OrderService();
