const redis = require('../config/redis');
const logger = require('./logger');

/**
 * Distributed Store for `express-rate-limit` v7 backed by shared Redis (`tic-redis` / Upstash).
 * Ensures all horizontal backend replicas (`backend-1`, `backend-2`, `backend-3`) enforce
 * a single unified request quota per client IP instead of per-process MemoryStore counters.
 */
class RedisRateLimitStore {
  /**
   * @param {{ prefix?: string }} [options]
   */
  constructor(options = {}) {
    this.prefix = options.prefix || 'rl:';
    // Tells express-rate-limit v7 this store is shared externally across replicas
    this.localKeys = false;
    this.windowMs = 60000;
  }

  /**
   * Initialize store with middleware options (`windowMs`).
   */
  init(options) {
    this.windowMs = options.windowMs || 60000;
  }

  /**
   * Read a client's current hit count and reset timestamp without incrementing.
   */
  async get(key) {
    try {
      const fullKey = `${this.prefix}${key}`;
      const [hits, ttlMs] = await Promise.all([
        redis.get(fullKey),
        typeof redis.pTTL === 'function' ? redis.pTTL(fullKey) : -1,
      ]);

      if (!hits) return undefined;

      return {
        totalHits: Number(hits),
        resetTime: ttlMs > 0 ? new Date(Date.now() + ttlMs) : new Date(Date.now() + this.windowMs),
      };
    } catch (err) {
      logger.warn('RedisRateLimitStore get fallback', { error: err.message });
      return undefined;
    }
  }

  /**
   * Atomically increment client hit counter and set window TTL on first request.
   */
  async increment(key) {
    try {
      const fullKey = `${this.prefix}${key}`;
      const { totalHits, ttlMs } = await redis.rateLimitIncrement(fullKey, this.windowMs);
      return {
        totalHits,
        resetTime: new Date(Date.now() + ttlMs),
      };
    } catch (err) {
      // Fail-open if Redis is temporarily unreachable so API stays available
      logger.warn('RedisRateLimitStore increment fail-open', { error: err.message });
      return {
        totalHits: 1,
        resetTime: new Date(Date.now() + this.windowMs),
      };
    }
  }

  /**
   * Decrement hit counter (used when skipSuccessfulRequests / skipFailedRequests is active).
   */
  async decrement(key) {
    try {
      if (typeof redis.decr === 'function') {
        await redis.decr(`${this.prefix}${key}`);
      }
    } catch (err) {
      logger.warn('RedisRateLimitStore decrement error', { error: err.message });
    }
  }

  /**
   * Reset hit counter for a specific client key.
   */
  async resetKey(key) {
    try {
      await redis.del(`${this.prefix}${key}`);
    } catch (err) {
      logger.warn('RedisRateLimitStore resetKey error', { error: err.message });
    }
  }
}

module.exports = RedisRateLimitStore;
