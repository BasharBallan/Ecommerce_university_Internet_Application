const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

// Load environment variables if running as standalone process
dotenv.config({ path: path.join(__dirname, '../config.env') });

const { connectRabbitMQ, TOPOLOGY } = require('../config/rabbitmq');
const sendEmail = require('../utils/sendEmail');
const orderRepository = require('../modules/order/orderRepository');
const cacheService = require('../utils/cacheService');
const logger = require('../utils/logger');

const WORKER_ID = process.env.WORKER_ID || 'worker-1';
const MAX_RETRIES = 3;

/**
 * Ensure MongoDB connection for fetching user/order details when needed
 */
async function ensureDbConnected() {
  if (mongoose.connection.readyState === 0) {
    const dbUri = process.env.DB_URI || process.env.MONGO_URI || 'mongodb://mongo-db:27017/tic_db';
    await mongoose.connect(dbUri);
    console.log('📦 [EmailWorker] MongoDB Connected');
  }
}

/**
 * NOTIFY USER ON PERMANENT EMAIL DELIVERY FAILURE (DLQ):
 * When an order confirmation email job is permanently rejected to DLQ after exhausting all retries:
 * - We do NOT cancel the order and we do NOT return the inventory stock (the purchase remains valid!).
 * - We send a real-time notification alert to the user notifying them that their email could not be reached.
 */
async function notifyEmailDeliveryFailure(orderId, userEmail = '', correlationId = 'none') {
  try {
    await ensureDbConnected();
    const order = await orderRepository.findById(orderId, false);
    if (!order) {
      logger.warn('EmailWorker notification skipped: order not found', { correlation_id: correlationId, order_id: orderId });
      return;
    }

    const pusher = require('../config/pusher');
    const ownerId = order.user._id ? order.user._id.toString() : order.user.toString();
    const targetEmail = userEmail || order.user.email || 'your email';

    const userWarningMessage = `⚠️ تنبيه: هناك مشكلة في بريدك الإلكتروني (${targetEmail}) لم نتمكن من إيجاده وإرسال بريد التأكيد إليه؛ يرجى مراجعة وتحديث عنوان بريدك.`;

    const payload = {
      type: 'EMAIL_DELIVERY_FAILED',
      subType: 'EMAIL_DELIVERY_FAILED',
      orderId: order._id.toString(),
      orderStatus: order.orderStatus,
      userEmail: targetEmail,
      message: userWarningMessage,
    };

    await Promise.all([
      pusher.trigger(`private-order-${order._id.toString()}`, 'EMAIL_DELIVERY_FAILED', payload),
      pusher.trigger(`private-order-${order._id.toString()}`, 'ORDER_STATUS_UPDATED', payload),
      pusher.trigger(`private-user-${ownerId}`, 'EMAIL_DELIVERY_FAILED', payload),
      pusher.trigger('private-admin', 'EMAIL_DELIVERY_FAILED', payload),
    ]);

    logger.logOrderTrace('info', 'EmailWorker live DLQ email failure warning delivered via Soketi', {
      step: 'SOKETI_DLQ_WARNING_DELIVERED',
      correlation_id: correlationId,
      worker_id: WORKER_ID,
      order_id: orderId,
      user_id: ownerId,
    });
  } catch (err) {
    logger.logOrderTrace('error', 'EmailWorker failed to send Soketi DLQ failure warning', {
      step: 'SOKETI_DLQ_WARNING_ERROR',
      correlation_id: correlationId,
      worker_id: WORKER_ID,
      order_id: orderId,
      error: err.message,
    });
  }
}

/**
 * Generate high-quality HTML template for order confirmation receipt.
 */
function buildOrderEmailHtml(payload) {
  const { orderId, userName, totalPrice, orderItems = [], createdAt } = payload;
  const formattedDate = new Date(createdAt || Date.now()).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const itemsHtml = orderItems
    .map(
      (item) => `
      <tr style="border-bottom: 1px solid #e2e8f0;">
        <td style="padding: 12px; font-weight: 500; color: #1e293b;">${item.productTitle || item.title || `Product #${item.product}`}</td>
        <td style="padding: 12px; text-align: center; color: #64748b;">${item.quantity}</td>
        <td style="padding: 12px; text-align: right; font-weight: 600; color: #0f172a;">$${Number(item.price || 0).toFixed(2)}</td>
      </tr>
    `
    )
    .join('');

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05);">
      <div style="background: linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%); padding: 32px 24px; text-align: center; color: #ffffff;">
        <h1 style="margin: 0; font-size: 24px; font-weight: 700; letter-spacing: -0.5px;">Order Confirmation</h1>
        <p style="margin: 8px 0 0; opacity: 0.9; font-size: 14px;">Damascus University Ecommerce Platform</p>
      </div>
      
      <div style="padding: 32px 24px;">
        <p style="font-size: 16px; color: #334155; margin-top: 0;">
          Hello <strong>${userName || 'Valued Customer'}</strong>,
        </p>
        <p style="font-size: 14px; color: #64748b; line-height: 1.6;">
          Thank you for your order! We have successfully received your order <strong>#${orderId}</strong> and it is now being processed.
        </p>

        <div style="background: #f8fafc; border-radius: 8px; padding: 16px; margin: 24px 0;">
          <div style="display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 13px; color: #64748b;">
            <span>Order ID:</span> <strong style="color: #0f172a;">#${orderId}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 13px; color: #64748b;">
            <span>Order Date:</span> <strong style="color: #0f172a;">${formattedDate}</strong>
          </div>
        </div>

        <table style="width: 100%; border-collapse: collapse; margin: 24px 0; font-size: 14px;">
          <thead>
            <tr style="background: #f1f5f9; text-align: left; color: #475569; font-size: 12px; text-transform: uppercase;">
              <th style="padding: 10px 12px;">Item</th>
              <th style="padding: 10px 12px; text-align: center;">Qty</th>
              <th style="padding: 10px 12px; text-align: right;">Price</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml || '<tr><td colspan="3" style="padding: 12px; text-align: center;">Standard Order Items</td></tr>'}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="2" style="padding: 16px 12px; font-weight: 700; font-size: 16px; color: #0f172a; text-align: right;">Total Amount:</td>
              <td style="padding: 16px 12px; font-weight: 700; font-size: 18px; color: #2563eb; text-align: right;">$${Number(totalPrice || 0).toFixed(2)}</td>
            </tr>
          </tfoot>
        </table>

        <div style="border-top: 1px solid #e2e8f0; padding-top: 24px; font-size: 12px; color: #94a3b8; text-align: center;">
          <p style="margin: 0;">This email was sent asynchronously via RabbitMQ Background Worker.</p>
          <p style="margin: 4px 0 0;">Damascus University - Faculty of Information Technology Engineering © 2026</p>
        </div>
      </div>
    </div>
  `;
}

/**
 * Start the independent RabbitMQ consumer worker.
 */
async function startEmailWorker() {
  logger.info('RabbitMQ asynchronous EmailWorker starting', { worker_id: WORKER_ID, queue: TOPOLOGY.QUEUE });

  try {
    const channel = await connectRabbitMQ();

    // Prefetch: Process 1 message at a time per worker for fair dispatch
    await channel.prefetch(1);

    logger.info('EmailWorker listening for jobs', { worker_id: WORKER_ID, queue: TOPOLOGY.QUEUE, dlq: TOPOLOGY.DLQ_QUEUE });

    // Consume from order_email_queue with manual acknowledgment (noAck: false)
    channel.consume(
      TOPOLOGY.QUEUE,
      async (msg) => {
        if (!msg) return;

        let payload;
        try {
          payload = JSON.parse(msg.content.toString());
        } catch (parseErr) {
          logger.error('EmailWorker malformed JSON payload, moving to DLQ', { worker_id: WORKER_ID, error: parseErr.message });
          channel.nack(msg, false, false);
          return;
        }

        const headers = msg.properties.headers || {};
        const retryCount = headers['x-retry-count'] || 0;
        const { orderId, userEmail } = payload;
        const correlationId = headers['x-correlation-id'] || payload.correlationId || 'none';

        logger.logOrderTrace('info', 'EmailWorker received job', {
          step: 'WORKER_JOB_RECEIVED',
          correlation_id: correlationId,
          worker_id: WORKER_ID,
          order_id: orderId,
          attempt: retryCount + 1,
          max_retries: MAX_RETRIES,
        });

        // SAGA IDEMPOTENCY CHECK: Atomic distributed lock + Redis sent marker
        // Prevents two competing workers from ever sending duplicate emails simultaneously
        if (orderId) {
          const idempotencyKey = `email:sent:${orderId}`;
          const alreadyDelivered = await cacheService.get(idempotencyKey);
          if (alreadyDelivered) {
            logger.logOrderTrace('info', 'EmailWorker skipped duplicate order email (already delivered)', {
              step: 'WORKER_IDEMPOTENCY_SKIPPED',
              correlation_id: correlationId,
              worker_id: WORKER_ID,
              order_id: orderId,
            });
            channel.ack(msg);
            return;
          }

          const lockAcquired = await cacheService.setIfNotExists(`email:lock:${orderId}`, WORKER_ID, 60);
          if (!lockAcquired) {
            logger.logOrderTrace('warn', 'EmailWorker skipped concurrent duplicate job (lock held by peer worker)', {
              step: 'WORKER_LOCK_SKIPPED',
              correlation_id: correlationId,
              worker_id: WORKER_ID,
              order_id: orderId,
            });
            channel.ack(msg);
            return;
          }
        }

        try {
          // 1. Send the real email via Nodemailer external SMTP service (with real DNS MX verification)
          const htmlContent = buildOrderEmailHtml(payload);
          await sendEmail({
            email: userEmail,
            subject: `Order Confirmation #${orderId} - Damascus University Ecommerce`,
            html: htmlContent,
            correlationId,
            orderId,
          });

          // Mark order as delivered in Redis to guarantee exactly-once execution across competing workers
          if (orderId) {
            await cacheService.set(
              `email:sent:${orderId}`,
              { deliveredAt: new Date().toISOString(), worker: WORKER_ID },
              86400
            );
          }

          // 2. CRITICAL: Acknowledge (ACK) ONLY after successful email delivery!
          channel.ack(msg);
          logger.logOrderTrace('info', 'EmailWorker delivered email & sent ACK', {
            step: 'WORKER_EMAIL_DELIVERED_ACK',
            correlation_id: correlationId,
            worker_id: WORKER_ID,
            order_id: orderId,
          });
        } catch (err) {
          logger.logOrderTrace('error', 'EmailWorker failed to send email', {
            step: 'WORKER_EMAIL_FAILED',
            correlation_id: correlationId,
            worker_id: WORKER_ID,
            order_id: orderId,
            attempt: retryCount + 1,
            error: err.message,
          });

          if (retryCount + 1 < MAX_RETRIES) {
            // 3. Retry Strategy: Re-publish with incremented retry count
            if (orderId) {
              await cacheService.del(`email:lock:${orderId}`);
            }
            logger.logOrderTrace('info', 'EmailWorker scheduling retry', {
              step: 'WORKER_RETRY_SCHEDULED',
              correlation_id: correlationId,
              worker_id: WORKER_ID,
              order_id: orderId,
              next_attempt: retryCount + 2,
              max_retries: MAX_RETRIES,
            });

            channel.publish(
              TOPOLOGY.EXCHANGE,
              TOPOLOGY.ROUTING_KEY,
              msg.content,
              {
                persistent: true,
                contentType: 'application/json',
                headers: {
                  ...headers,
                  'x-retry-count': retryCount + 1,
                  'x-last-error': err.message,
                  'x-correlation-id': correlationId,
                },
              }
            );

            // Acknowledge the failed current copy since a fresh retry was published
            channel.ack(msg);
          } else {
            // 4. Max Retries Exceeded -> Send to Dead Letter Queue (DLQ)
            logger.logOrderTrace('error', 'EmailWorker max retries exceeded, moving message to DLQ', {
              step: 'WORKER_MOVED_TO_DLQ',
              correlation_id: correlationId,
              worker_id: WORKER_ID,
              order_id: orderId,
              dlq_queue: TOPOLOGY.DLQ_QUEUE,
              error: err.message,
            });

            // By rejecting with requeue=false, RabbitMQ routes the message directly into the DLX!
            channel.nack(msg, false, false);

            // 5. Notify user of email issue (without cancelling order or rolling back stock)
            if (orderId && mongoose.Types.ObjectId.isValid(orderId)) {
              notifyEmailDeliveryFailure(orderId, userEmail, correlationId)
                .catch((e) => logger.error('Notification error', { correlation_id: correlationId, error: e.message }));
            }
          }
        }
      },
      { noAck: false } // Enforces Manual Acknowledgment
    );
  } catch (err) {
    console.error('💥 [EmailWorker] Fatal startup error:', err.message);
    setTimeout(startEmailWorker, 5000); // Auto-reconnect after 5s if broker is restarting
  }
}

// Start worker if executed directly from CLI
if (require.main === module) {
  startEmailWorker();
}

module.exports = {
  startEmailWorker,
  buildOrderEmailHtml,
  notifyEmailDeliveryFailure,
};
