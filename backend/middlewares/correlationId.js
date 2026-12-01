const { v4: uuid } = require('uuid');
const { AsyncLocalStorage } = require('async_hooks');

const correlationStorage = new AsyncLocalStorage();

/**
 * Express middleware that attaches a Correlation ID to every incoming request
 * and stores it in AsyncLocalStorage so downstream services (Logger, gRPC, RabbitMQ)
 * can access it automatically without threading req through every function.
 */
function correlationMiddleware(req, res, next) {
  const incomingId = req.headers['x-correlation-id'];
  const correlationId = (typeof incomingId === 'string' && incomingId.trim()) ? incomingId.trim() : uuid();

  req.correlationId = correlationId;
  res.setHeader('X-Correlation-ID', correlationId);

  correlationStorage.run({ correlationId }, () => {
    next();
  });
}

/**
 * Retrieve the active Correlation ID from AsyncLocalStorage.
 * @returns {string|undefined}
 */
correlationMiddleware.getCorrelationId = () => {
  const store = correlationStorage.getStore();
  return store ? store.correlationId : undefined;
};

module.exports = correlationMiddleware;
