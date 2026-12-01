// ======================================================================
// CACHE SERVICE (Upstash Redis Wrapper)
// ======================================================================
// This service provides a clean abstraction layer over Redis operations.
// It includes helper methods for getting, setting, and deleting cached data.
// ======================================================================

const EventEmitter = require("events");
const redis = require("../config/redis");
const logger = require("./logger");

class CacheService extends EventEmitter {
  // ------------------------------------------------------
  // @desc    Get cached value by key
  // @param   {string} key - Redis key
  // @return  {Promise<any>} - Parsed JSON value or null
  // ------------------------------------------------------
  async get(key) {
    try {
      return await redis.get(key);
    } catch (err) {
      console.error(`Cache GET Error for key [${key}]:`, err);
      return null;
    }
  }

  // ------------------------------------------------------
  // @desc    Set cached value with TTL (default: 60 seconds)
  // @param   {string} key - Redis key
  // @param   {any} value - Value to store (auto JSON stringified)
  // @param   {number} ttl - Expiration time in seconds
  // ------------------------------------------------------
  async set(key, value, ttl = 60) {
    try {
      return await redis.set(key, JSON.stringify(value), { ex: ttl });
    } catch (err) {
      console.error(`Cache SET Error for key [${key}]:`, err);
    }
  }

  // ------------------------------------------------------
  // @desc    Atomically set key ONLY if it does not exist (Redis SET ... NX EX)
  // @return  {Promise<boolean>} - true if acquired, false if already exists
  // ------------------------------------------------------
  async setIfNotExists(key, value, ttl = 60) {
    try {
      const res = await redis.set(key, JSON.stringify(value), { ex: ttl, nx: true });
      return res === "OK" || res === true;
    } catch (err) {
      console.error(`Cache SET NX Error for key [${key}]:`, err);
      return false;
    }
  }

  // ------------------------------------------------------
  // @desc    Delete a single key from cache
  // @param   {string} key - Redis key
  // ------------------------------------------------------
  async del(key) {
    try {
      const res = await redis.del(key);
      this.emit("invalidated", key);
      return res;
    } catch (err) {
      console.error(`Cache DEL Error for key [${key}]:`, err);
    }
  }

  // ------------------------------------------------------
  // @desc    Delete multiple keys from cache
  // @param   {string[]} keys - Array of Redis keys
  // ------------------------------------------------------
  async delMany(keys = []) {
    try {
      if (!Array.isArray(keys) || keys.length === 0) return;
      for (const key of keys) {
        await redis.del(key);
        this.emit("invalidated", key);
      }
    } catch (err) {
      console.error("Cache DELMANY Error:", err);
    }
  }

  // ------------------------------------------------------
  // @desc    Delete all keys matching pattern (e.g. "products:list:*")
  // @param   {string} pattern
  // ------------------------------------------------------
  async delByPattern(pattern) {
    try {
      if (typeof redis.keys === "function") {
        const matchedKeys = await redis.keys(pattern);
        if (Array.isArray(matchedKeys) && matchedKeys.length > 0) {
          for (const key of matchedKeys) {
            await redis.del(key);
            this.emit("invalidated", key);
          }
          logger.info('CacheService purged keys matching pattern', { pattern, count: matchedKeys.length });
        }
      }
      this.emit("invalidatedPattern", pattern);
    } catch (err) {
      logger.error('CacheService delByPattern error', { pattern, error: err.message });
    }
  }
}

module.exports = new CacheService();
