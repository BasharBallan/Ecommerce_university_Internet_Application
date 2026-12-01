const logger = require('../utils/logger');

module.exports = (err, req, res, next) => {
  logger.error('Unhandled Error', {
    correlation_id: req.correlationId,
    message: err.message,
    route: req.originalUrl,
    method: req.method,
    statusCode: err.statusCode || 500,
    user_id: req.user?._id ? req.user._id.toString() : undefined,
    body: req.body,
    params: req.params,
  });

  next(err);
};
