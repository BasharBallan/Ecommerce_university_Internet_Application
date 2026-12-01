const { connectRabbitMQ, TOPOLOGY } = require('../config/rabbitmq');
const correlationMiddleware = require('../middlewares/correlationId');
const logger = require('../utils/logger');

/**
 * Publish order confirmation email job to RabbitMQ with Correlation ID propagation.
 */
async function sendOrderConfirmationJob(payload) {
  const correlationId = payload?.correlationId || correlationMiddleware.getCorrelationId() || 'none';

  try {
    const channel = await connectRabbitMQ();
    const enrichedPayload = {
      ...payload,
      correlationId,
    };

    const messageBuffer = Buffer.from(JSON.stringify(enrichedPayload));

    const published = channel.publish(
      TOPOLOGY.EXCHANGE,
      TOPOLOGY.ROUTING_KEY,
      messageBuffer,
      {
        persistent: true,
        contentType: 'application/json',
        timestamp: Date.now(),
        expiration: String(86400000),
        headers: {
          'x-retry-count': 0,
          'x-correlation-id': correlationId,
        },
      }
    );

    logger.logOrderTrace('info', 'RabbitMQ order confirmation job dispatched', {
      step: 'RABBITMQ_JOB_DISPATCHED',
      correlation_id: correlationId,
      order_id: payload.orderId,
      queue: TOPOLOGY.QUEUE,
    });

    return published;
  } catch (err) {
    logger.logOrderTrace('error', 'RabbitMQ failed to dispatch email job', {
      step: 'RABBITMQ_DISPATCH_FAILED',
      correlation_id: correlationId,
      order_id: payload?.orderId,
      error: err.message,
    });
    return false;
  }
}

module.exports = {
  sendOrderConfirmationJob,
};
