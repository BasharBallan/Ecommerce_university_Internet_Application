const path = require('path');
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');
const correlationMiddleware = require('../middlewares/correlationId');
const logger = require('./logger');

const PROTO_PATH = path.resolve(__dirname, '../proto/inventory.proto');

const packageDefinition = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
});

const protoDescriptor = grpc.loadPackageDefinition(packageDefinition);
const inventoryPackage = protoDescriptor.inventory;

const GRPC_SERVER_URL = process.env.INVENTORY_GRPC_URL || '127.0.0.1:50051';

const client = new inventoryPackage.InventoryService(
  GRPC_SERVER_URL,
  grpc.credentials.createInsecure()
);

/**
 * Helper to generate deadline timestamp.
 */
const getDeadline = (timeoutMs = 5000) => new Date(Date.now() + timeoutMs);

/**
 * Build gRPC Metadata containing the active Correlation ID for distributed tracing.
 */
const buildMetadata = () => {
  const metadata = new grpc.Metadata();
  const correlationId = correlationMiddleware.getCorrelationId();
  if (correlationId) {
    metadata.set('x-correlation-id', correlationId);
  }
  return metadata;
};

/**
 * Generic wrapper to invoke gRPC methods with correlation metadata & structured JSON logging.
 */
const callGrpc = (methodName, requestPayload, timeoutMs = 5000) => {
  const start = Date.now();
  const correlationId = correlationMiddleware.getCorrelationId();

  return new Promise((resolve, reject) => {
    client[methodName](
      requestPayload,
      buildMetadata(),
      { deadline: getDeadline(timeoutMs) },
      (err, response) => {
        const duration_ms = Date.now() - start;
        if (err) {
          logger.error(`gRPC ${methodName} failed`, {
            correlation_id: correlationId,
            grpc_method: methodName,
            duration_ms,
            error: err.message,
          });
          return reject(err);
        }

        logger.info(`gRPC ${methodName} completed`, {
          correlation_id: correlationId,
          grpc_method: methodName,
          product_id: requestPayload.product_id,
          order_id: requestPayload.order_id || undefined,
          duration_ms,
        });
        resolve(response);
      }
    );
  });
};

const getProduct = (productId, timeoutMs = 5000) =>
  callGrpc('GetProduct', { product_id: String(productId) }, timeoutMs);

const checkStock = (productId, timeoutMs = 5000) =>
  callGrpc('CheckStock', { product_id: String(productId) }, timeoutMs);

const reserveStock = (productId, quantity, orderId = '', timeoutMs = 5000) =>
  callGrpc(
    'ReserveStock',
    { product_id: String(productId), quantity: Number(quantity), order_id: String(orderId) },
    timeoutMs
  );

const releaseStock = (productId, quantity, orderId = '', timeoutMs = 5000) =>
  callGrpc(
    'ReleaseStock',
    { product_id: String(productId), quantity: Number(quantity), order_id: String(orderId) },
    timeoutMs
  );

module.exports = {
  client,
  getProduct,
  checkStock,
  reserveStock,
  releaseStock,
  grpcStatus: grpc.status,
};
