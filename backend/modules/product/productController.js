const crypto = require('crypto');
const asyncHandler = require('express-async-handler');
const productService = require('./productService');
const cacheService = require('../../utils/cacheService');

const ETAG_TTL_SECONDS = 60;

/**
 * Helper to generate MD5 ETag from response body.
 */
const generateETag = (body) => {
  const content = typeof body === 'string' ? body : JSON.stringify(body);
  return `"${crypto.createHash('md5').update(content).digest('hex')}"`;
};

/**
 * Read shared ETag from Redis so all 3 backend replicas share identical ETag state
 * (fixes Slide 9 stateful in-memory ETag desync across horizontal replicas).
 */
const getSharedETag = async (resourceKey, bypassRedis) => {
  if (bypassRedis || process.env.DISABLE_REDIS === 'true') return null;
  const cached = await cacheService.get(`etag:${resourceKey}`);
  return typeof cached === 'string' ? cached : null;
};

const setSharedETag = async (resourceKey, etag, bypassRedis) => {
  if (bypassRedis || process.env.DISABLE_REDIS === 'true') return;
  await cacheService.set(`etag:${resourceKey}`, etag, ETAG_TTL_SECONDS);
};

/**
 * @desc   Get single product by ID (Redis + gRPC to Laravel + Shared ETag)
 * @route  GET /api/v1/products/:id
 * @access Public
 */
const getProduct = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const resourceKey = `product:${id}`;
  const clientEtag = req.headers['if-none-match'];
  const bypassRedis = req.headers['x-bypass-redis'] === 'true' || req.query.no_cache === '1';

  // Fast-path ETag 304 check from SHARED Redis (unless cache bypass is requested)
  const sharedEtag = await getSharedETag(resourceKey, bypassRedis);
  if (clientEtag && sharedEtag && sharedEtag === clientEtag) {
    res.setHeader('ETag', clientEtag);
    res.setHeader('X-Cache', 'ETAG-304');
    return res.status(304).end();
  }

  const { data, fromCache } = await productService.getProductById(id, bypassRedis);

  if (!data) {
    return res.status(404).json({
      status: 'fail',
      message: `No product found with ID: ${id}`,
    });
  }

  let etag = fromCache && sharedEtag ? sharedEtag : generateETag(data);
  if (!sharedEtag || !fromCache) {
    await setSharedETag(resourceKey, etag, bypassRedis);
  }

  if (clientEtag && clientEtag === etag) {
    res.setHeader('ETag', etag);
    res.setHeader('X-Cache', 'ETAG-304');
    return res.status(304).end();
  }

  res.setHeader('ETag', etag);
  res.setHeader('X-Cache', fromCache ? 'HIT' : 'MISS');
  res.setHeader('Cache-Control', 'public, max-age=60');

  res.status(200).json({
    status: 'success',
    source: fromCache ? 'Upstash Redis Cache' : 'Laravel gRPC Microservice',
    data,
  });
});

/**
 * @desc   Get all products (Redis + Laravel HTTP + Shared ETag)
 * @route  GET /api/v1/products
 * @access Public
 */
const getProducts = asyncHandler(async (req, res) => {
  const queryString = new URLSearchParams(req.query).toString();
  const resourceKey = `products:list:${queryString || 'default'}`;
  const clientEtag = req.headers['if-none-match'];
  const bypassRedis = req.headers['x-bypass-redis'] === 'true' || req.query.no_cache === '1';

  // Fast-path ETag 304 check from SHARED Redis (unless cache bypass is requested)
  const sharedEtag = await getSharedETag(resourceKey, bypassRedis);
  if (clientEtag && sharedEtag && sharedEtag === clientEtag) {
    res.setHeader('ETag', clientEtag);
    res.setHeader('X-Cache', 'ETAG-304');
    return res.status(304).end();
  }

  const { data, fromCache } = await productService.getAllProducts(req.query, bypassRedis);

  let etag = fromCache && sharedEtag ? sharedEtag : generateETag(data);
  if (!sharedEtag || !fromCache) {
    await setSharedETag(resourceKey, etag, bypassRedis);
  }

  if (clientEtag && clientEtag === etag) {
    res.setHeader('ETag', etag);
    res.setHeader('X-Cache', 'ETAG-304');
    return res.status(304).end();
  }

  res.setHeader('ETag', etag);
  res.setHeader('X-Cache', fromCache ? 'HIT' : 'MISS');
  res.setHeader('Cache-Control', 'public, max-age=60');

  res.status(200).json({
    status: 'success',
    source: fromCache ? 'Upstash Redis Cache' : 'Laravel Database',
    ...data,
  });
});

/**
 * @desc   Invalidate product cache across all replicas via shared Redis
 * @route  POST /api/v1/products/:id/invalidate-cache
 * @access Admin/Internal
 */
const invalidateCache = asyncHandler(async (req, res) => {
  const { id } = req.params;
  await productService.invalidateProductCache(id);

  res.status(200).json({
    status: 'success',
    message: `Cache for product ${id} successfully invalidated from shared Redis and ETag cache.`,
  });
});

module.exports = {
  getProduct,
  getProducts,
  invalidateCache,
};
