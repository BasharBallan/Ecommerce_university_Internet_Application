const logger = require('../utils/logger');

module.exports = (req, res, next) => {
  // Skip Prometheus scrape calls so application logs remain clean
  if (req.path === '/metrics') {
    return next();
  }

  const start = Date.now();

  res.on('finish', () => {
    const durationMs = Date.now() - start;
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';

    logger.log(level, 'HTTP Request', {
      correlation_id: req.correlationId,
      method: req.method,
      url: req.originalUrl,
      status: res.statusCode,
      duration_ms: durationMs,
      user_id: req.user?._id ? req.user._id.toString() : undefined,
      ip: req.ip,
    });
  });

  next();
};
