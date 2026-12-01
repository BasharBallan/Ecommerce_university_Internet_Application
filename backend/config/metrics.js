const client = require('prom-client');
const os = require('os');

const INSTANCE_ID = process.env.INSTANCE_ID || os.hostname();

// Create a dedicated Registry and attach default Node.js process metrics
const register = new client.Registry();
register.setDefaultLabels({
  instance: INSTANCE_ID,
  service: 'ecommerce-backend',
});

client.collectDefaultMetrics({
  register,
  prefix: 'ecommerce_',
});

// 1. Total HTTP Requests Counter (Tracks traffic per replica & 5xx errors)
const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests processed by this backend replica',
  labelNames: ['method', 'route', 'status_code', 'instance'],
  registers: [register],
});

// 2. HTTP Request Duration Histogram (Used to calculate p95 latency in Grafana)
const httpRequestDurationSeconds = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code', 'instance'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [register],
});

/**
 * Express middleware to record request count and latency histogram.
 */
const metricsMiddleware = (req, res, next) => {
  // Skip Prometheus scrape endpoint itself so metrics stay focused on app traffic
  if (req.path === '/metrics') {
    return next();
  }

  const endTimer = httpRequestDurationSeconds.startTimer();

  res.on('finish', () => {
    const route =
      req.route && req.route.path
        ? `${req.baseUrl || ''}${req.route.path}`
        : req.path || 'unknown';

    const labels = {
      method: req.method,
      route,
      status_code: String(res.statusCode),
      instance: INSTANCE_ID,
    };

    httpRequestsTotal.inc(labels);
    endTimer(labels);
  });

  next();
};

module.exports = {
  register,
  metricsMiddleware,
  httpRequestsTotal,
  httpRequestDurationSeconds,
};
