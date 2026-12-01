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
 * from any nested object or array before writing logs.
 */
const maskSensitive = (value, depth = 0) => {
  if (value === null || value === undefined || depth > 6) return value;

  if (typeof value === 'string') {
    // Redact Bearer tokens and raw JWT strings embedded anywhere in text or URLs
    return value
      .replace(/Bearer\s+[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/gi, 'Bearer ***REDACTED***')
      .replace(/eyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/g, '***REDACTED_JWT***');
  }

  if (Array.isArray(value)) {
    return value.map((item) => maskSensitive(item, depth + 1));
  }

  if (typeof value === 'object') {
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
 * Structured JSON formatter for both Console (Docker logs) and rotating log files.
 * Automatically injects correlation_id and instance_id for end-to-end tracing.
 */
const jsonLogFormat = format.combine(
  format.timestamp({ format: 'YYYY-MM-DDTHH:mm:ss.SSSZ' }),
  format.printf(({ timestamp, level, message, meta, ...rest }) => {
    const activeCorrelationId =
      rest.correlation_id ||
      (meta && (meta.correlationId || meta.correlation_id)) ||
      correlationMiddleware.getCorrelationId();

    const logEntry = {
      timestamp,
      level,
      service: 'ecommerce-backend',
      instance: SERVICE_INSTANCE,
      ...(activeCorrelationId ? { correlation_id: activeCorrelationId } : {}),
      message: maskSensitive(message),
      ...maskSensitive(rest),
      ...(meta ? { meta: maskSensitive(meta) } : {}),
    };

    return JSON.stringify(logEntry);
  })
);

const logTransports = [
  new transports.Console({
    format: jsonLogFormat,
  }),
];

if (!isVercel) {
  const DailyRotateFile = require('winston-daily-rotate-file');
  let logDir = path.resolve(__dirname, '../logs');
  let canWriteLogs = false;

  try {
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }
    fs.accessSync(logDir, fs.constants.W_OK);
    // Verify file creation actually works inside bind-mounted volume
    const probePath = `${logDir}/.write-probe-${SERVICE_INSTANCE}-${process.pid}`;
    fs.writeFileSync(probePath, '');
    fs.unlinkSync(probePath);
    canWriteLogs = true;
  } catch {
    try {
      logDir = `${os.tmpdir()}/ecommerce-logs`;
      fs.mkdirSync(logDir, { recursive: true });
      canWriteLogs = true;
    } catch {
      canWriteLogs = false;
    }
  }

  if (canWriteLogs) {
    const appFileTransport = new DailyRotateFile({
      filename: `${logDir}/${SERVICE_INSTANCE}-app-%DATE%.log`,
      datePattern: 'YYYY-MM-DD',
      maxFiles: '14d',
      zippedArchive: true,
      level: 'info',
      format: jsonLogFormat,
    });
    const errFileTransport = new DailyRotateFile({
      filename: `${logDir}/${SERVICE_INSTANCE}-error-%DATE%.log`,
      datePattern: 'YYYY-MM-DD',
      maxFiles: '30d',
      zippedArchive: true,
      level: 'error',
      format: jsonLogFormat,
    });

    appFileTransport.on('error', () => { });
    errFileTransport.on('error', () => { });

    logTransports.push(appFileTransport, errFileTransport);
  }
}

const logger = createLogger({
  level: process.env.LOG_LEVEL || 'info',
  exitOnError: false,
  transports: logTransports,
});

logger.maskSensitive = maskSensitive;
module.exports = logger;
