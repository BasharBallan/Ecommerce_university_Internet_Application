const path = require('path');
const express = require('express');
const morgan = require('morgan');
const cors = require('cors');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const RedisRateLimitStore = require('./utils/redisRateLimitStore');
const hpp = require('hpp');
const cookieParser = require("cookie-parser");
const helmet = require("helmet");

const langMiddleware = require('./middlewares/langMiddleware');
 const mountRoutes = require('./routes');
 const ApiError = require('./utils/apiError');
 const globalError = require('./middlewares/errorMiddleware');
 const { getHealthStatus } = require("./modules/health/healthService");
 const { register, metricsMiddleware } = require("./config/metrics");

// Winston Logging Middlewares
const correlationId = require("./middlewares/correlationId");
const requestLogger = require("./middlewares/requestLogger");
const errorLogger = require("./middlewares/errorLogger");

const app = express();

// Trust Nginx reverse proxy headers (X-Forwarded-For / X-Real-IP)
app.set('trust proxy', 1);

// ------------------------------------------------------
// Server Instance Identification Header (Horizontal Scaling Proof)
// ------------------------------------------------------
const os = require('os');
const INSTANCE_ID = process.env.INSTANCE_ID || os.hostname();

app.use((req, res, next) => {
  res.setHeader('X-Served-By', INSTANCE_ID);
  res.setHeader('X-Instance-Hostname', os.hostname());
  next();
});

// ------------------------------------------------------
// Inject io BEFORE any routes
// ------------------------------------------------------
app.use((req, res, next) => {
  req.io = global.io;
  next();
});


app.use(
  cors({
    origin: true,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  })
);

app.options("*", cors());

// Compress responses
app.use(compression());

// helmet Security
app.use(
  helmet({
    crossOriginResourcePolicy: false,
  })
);

// Body parser
app.use(express.json({ limit: '20kb' }));

// Safe static uploads setup (Skipped on Vercel to prevent EROFS errors)
if (!process.env.VERCEL) {
  app.use(express.static(path.join(__dirname, 'uploads')));
  app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
}
// Cookie parser
app.use(cookieParser());

// Add Correlation ID FIRST
app.use(correlationId);

// Prometheus Metrics Collection
app.use(metricsMiddleware);

// Log every request (Structured JSON via Winston)
app.use(requestLogger);

// Optional plain-text Morgan (disabled by default so Docker logs stay pure JSON)
if (process.env.ENABLE_MORGAN === 'true') {
  app.use(morgan('dev'));
}

// Distributed Rate Limiting via Shared Redis (Unified across all 3 backend replicas)
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50000, // Elevated for high-concurrency load testing
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisRateLimitStore({ prefix: 'rl:api:' }),
  message: 'Too many requests from this IP, please try again later',
});
app.use('/api', limiter);

// Prevent HTTP Parameter Pollution
app.use(
  hpp({
    whitelist: ['price', 'sold', 'quantity', 'ratingsAverage', 'ratingsQuantity'],
  })
);

// Custom language middleware
app.use(langMiddleware);
// Swagger
const { swaggerUi, swaggerSpec } = require("./swagger");
app.get("/api-docs.json", (req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.send(swaggerSpec);
});
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// ------------------------------------------------------
// Mount routes
// ------------------------------------------------------
mountRoutes(app);

// ------------------------------------------------------
// Prometheus Metrics Endpoint
// ------------------------------------------------------
app.get("/metrics", async (req, res) => {
  res.setHeader("Content-Type", register.contentType);
  res.end(await register.metrics());
});

// ------------------------------------------------------
// Health Check Endpoint (Real-time DB / Redis / RabbitMQ Status)
// ------------------------------------------------------
app.get("/health", async (req, res) => {
  const health = await getHealthStatus();
  const statusCode = (health.status === "UP" || health.status === "ok") ? 200 : 503;
  res.status(statusCode).json(health);
});

// ------------------------------------------------------
// 404 Handler - Unhandled Routes
// ------------------------------------------------------
app.all('*', (req, res, next) => {
  next(new ApiError(`Can't find this route: ${req.originalUrl}`, 400));
});

// ------------------------------------------------------
// Global Error Logging Middleware (Winston)
// ------------------------------------------------------
app.use(errorLogger);

// ------------------------------------------------------
// Global Error Handling Middleware (Express)
// ------------------------------------------------------
app.use(globalError);

module.exports = app;
