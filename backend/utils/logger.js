// utils/logger.js
const { createLogger, format, transports } = require('winston');
const fs = require('fs');
const os = require('os');
const path = require('path');
const correlationMiddleware = require('../middlewares/correlationId');

const isVercel = process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME;
const SERVICE_INSTANCE = process.env.INSTANCE_ID || process.env.WORKER_ID || os.hostname();

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordconfirm',
  'confirmpassword',
  'currentpassword',
  'newpassword',
  'newpasswordconfirm',
  'resetcode',
  'passwordresetcode',
  'otp',
  'token',
  'accesstoken',
  'refreshtoken',
  'authorization',
  'cookie',
  'secret',
  'jwt',
  'jwt_secret',
  'smtp_pass',
  'apikey',
  'api_key',
  'creditcard',
]);

/**
 * Deeply redact sensitive fields (passwords, tokens, secrets, Bearer/JWT strings)
 * from any nested object or array and serialize BSON ObjectIds cleanly before logging.
 */
const maskSensitive = (value, depth = 0) => {
  if (value === null || value === undefined || depth > 6) return value;

  // Convert Mongoose/BSON ObjectId cleanly to hex string instead of raw Buffer bytes
  if (typeof value === 'object' && (value._bsontype === 'ObjectId' || typeof value.toHexString === 'function')) {
    return value.toString();
  }

  if (typeof value === 'string') {
    return value
      .replace(/Bearer\s+[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/gi, 'Bearer ***REDACTED***')
      .replace(/eyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/g, '***REDACTED_JWT***');
  }

  if (Array.isArray(value)) {
    return value.map((item) => maskSensitive(item, depth + 1));
  }

  if (typeof value === 'object') {
    if (value instanceof Date) {
      return value.toISOString();
    }
    if (value instanceof Error) {
      return {
        name: value.name,
        message: maskSensitive(value.message, depth + 1),
        stack: value.stack,
      };
    }

    const masked = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) {
        masked[key] = '***REDACTED***';
      } else {
        masked[key] = maskSensitive(val, depth + 1);
      }
    }
    return masked;
  }

  return value;
};

/**
 * Build normalized log payload with correlation_id, service, and instance metadata.
 */
const buildLogObject = ({ timestamp, level, message, meta, ...rest }) => {
  const activeCorrelationId =
    rest.correlation_id ||
    (meta && (meta.correlationId || meta.correlation_id)) ||
    correlationMiddleware.getCorrelationId();

  // Strip internal routing tag from rendered JSON output if present
  const { log_channel, ...cleanRest } = rest;

  return {
    timestamp,
    level,
    service: 'ecommerce-backend',
    instance: SERVICE_INSTANCE,
    ...(activeCorrelationId ? { correlation_id: activeCorrelationId } : {}),
    message: maskSensitive(message),
    ...maskSensitive(cleanRest),
    ...(meta ? { meta: maskSensitive(meta) } : {}),
  };
};

// Compact 1-line JSON for Docker console streaming (docker logs)
const consoleJsonFormat = format.combine(
  format.timestamp({ format: 'YYYY-MM-DDTHH:mm:ss.SSSZ' }),
  format.printf((info) => JSON.stringify(buildLogObject(info)))
);

// Pretty-formatted multi-line JSON for readable .log files in backend/logs/
const prettyJsonFileFormat = format.combine(
  format.timestamp({ format: 'YYYY-MM-DDTHH:mm:ss.SSSZ' }),
  format.printf((info) => `${JSON.stringify(buildLogObject(info), null, 2)}\n`)
);

// Custom Winston filters for dedicated security & trace files
const onlyChannel = (channelName) =>
  format((info) => (info.log_channel === channelName ? info : false))();

const logTransports = [
  new transports.Console({
    format: consoleJsonFormat,
  }),
];

let resolvedLogDir = null;
let orderTracesDir = null;

if (!isVercel) {
  const DailyRotateFile = require('winston-daily-rotate-file');
  let logDir = path.resolve(__dirname, '../logs');
  let canWriteLogs = false;

  try {
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }
    fs.accessSync(logDir, fs.constants.W_OK);
    const probePath = path.join(logDir, `.write-probe-${SERVICE_INSTANCE}-${process.pid}`);
    fs.writeFileSync(probePath, '');
    fs.unlinkSync(probePath);
    canWriteLogs = true;
  } catch {
    try {
      logDir = path.join(os.tmpdir(), 'ecommerce-logs');
      fs.mkdirSync(logDir, { recursive: true });
      canWriteLogs = true;
    } catch {
      canWriteLogs = false;
    }
  }

  if (canWriteLogs) {
    resolvedLogDir = logDir;
    orderTracesDir = path.join(logDir, 'order-traces');
    try {
      if (!fs.existsSync(orderTracesDir)) {
        fs.mkdirSync(orderTracesDir, { recursive: true });
      }
    } catch {
      orderTracesDir = null;
    }

    const auditDir = path.join(os.tmpdir(), 'ecommerce-log-audits');
    try {
      if (!fs.existsSync(auditDir)) fs.mkdirSync(auditDir, { recursive: true });
    } catch {}

    const makeFileTransport = (opts) => {
      const t = new DailyRotateFile({
        datePattern: 'YYYY-MM-DD',
        maxFiles: '14d',
        zippedArchive: true,
        auditFile: path.join(auditDir, `${opts.auditName}-${SERVICE_INSTANCE}.json`),
        ...opts,
      });
      t.on('error', () => {});
      return t;
    };

    logTransports.push(
      // 1. General instance application logs (pretty JSON)
      makeFileTransport({
        auditName: 'app',
        filename: path.join(logDir, `${SERVICE_INSTANCE}-app-%DATE%.log`),
        level: 'info',
        format: prettyJsonFileFormat,
      }),
      // 2. General instance error logs (pretty JSON)
      makeFileTransport({
        auditName: 'error',
        filename: path.join(logDir, `${SERVICE_INSTANCE}-error-%DATE%.log`),
        maxFiles: '30d',
        level: 'error',
        format: prettyJsonFileFormat,
      }),
      // 3. Dedicated Login & Auth Redaction Proof Logs (backend/logs/auth-login-%DATE%.log)
      makeFileTransport({
        auditName: 'auth-login',
        filename: path.join(logDir, 'auth-login-%DATE%.log'),
        level: 'info',
        format: format.combine(onlyChannel('auth-login'), prettyJsonFileFormat),
      }),
      // 4. Dedicated Order End-to-End Trace Logs (backend/logs/orders-trace-%DATE%.log)
      makeFileTransport({
        auditName: 'orders-trace',
        filename: path.join(logDir, 'orders-trace-%DATE%.log'),
        level: 'info',
        format: format.combine(onlyChannel('order-trace'), prettyJsonFileFormat),
      })
    );
  }
}

const logger = createLogger({
  level: process.env.LOG_LEVEL || 'info',
  exitOnError: false,
  transports: logTransports,
});

/**
 * Write a dedicated authentication/login audit log entry (passwords & tokens automatically redacted).
 */
logger.logAuthAudit = (level, message, details = {}) => {
  logger.log(level, message, {
    log_channel: 'auth-login',
    ...details,
  });
};

/**
 * Write a dedicated Order lifecycle trace entry to both:
 *  - backend/logs/orders-trace-YYYY-MM-DD.log
 *  - backend/logs/order-traces/<correlation_id>.log (one separate file per order!)
 */
logger.logOrderTrace = (level, message, details = {}) => {
  logger.log(level, message, {
    log_channel: 'order-trace',
    ...details,
  });

  if (orderTracesDir && !logger.silent) {
    const rawId = details.correlation_id || correlationMiddleware.getCorrelationId();
    if (rawId && rawId !== 'none') {
      const safeId = String(rawId).replace(/[^a-zA-Z0-9_-]/g, '_');
      const perOrderFile = path.join(orderTracesDir, `order-${safeId}.log`);
      const formattedEntry = buildLogObject({
        timestamp: new Date().toISOString(),
        level,
        message,
        ...details,
      });
      fs.appendFile(perOrderFile, `${JSON.stringify(formattedEntry, null, 2)}\n`, () => {});
    }
  }
};

logger.maskSensitive = maskSensitive;
logger.resolvedLogDir = () => resolvedLogDir;
module.exports = logger;
