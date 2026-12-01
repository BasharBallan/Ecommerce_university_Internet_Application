// config/redis.js
const dotenv = require("dotenv");
dotenv.config({ path: "config.env" });

let client;

const useLocalRedis = process.env.USE_LOCAL_REDIS === "true" || process.env.PREFER_LOCAL_REDIS === "true";
const url = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;
const redisUrl = process.env.REDIS_URL || "redis://redis:6379";

let localConnected = false;

// 1. Connect to high-speed In-Memory Local Redis (Docker container tic-redis)
if (useLocalRedis || !url || !token) {
  const { createClient } = require("redis");
  const localClient = createClient({
    url: redisUrl,
  });

  localClient.on("error", (err) => console.error("❌ Local Redis Client Error:", err.message));
  localClient.connect().then(() => {
    console.log(`⚡ High-Speed Local Redis (In-Memory RAM) connected successfully to: ${redisUrl}`);
    localConnected = true;
  }).catch((err) => {
    console.warn("⚠️ Local Redis connection warning:", err.message);
  });

  client = {
    get: async (key) => {
      try {
        const val = await localClient.get(key);
        try {
          return val ? JSON.parse(val) : null;
        } catch {
          return val;
        }
      } catch (err) {
        return null;
      }
    },
    set: async (key, val, options) => {
      try {
        const str = typeof val === "string" ? val : JSON.stringify(val);
        const setOpts = {};
        if (options && options.ex) setOpts.EX = options.ex;
        if (options && options.nx) setOpts.NX = true;
        return Object.keys(setOpts).length > 0
          ? await localClient.set(key, str, setOpts)
          : await localClient.set(key, str);
      } catch (err) {
        return null;
      }
    },
    del: async (key) => {
      try {
        return await localClient.del(key);
      } catch (err) {
        return null;
      }
    },
    keys: async (pattern) => {
      try {
        return await localClient.keys(pattern);
      } catch (err) {
        return [];
      }
    },
    incr: async (key) => {
      try {
        return await localClient.incr(key);
      } catch (err) {
        return null;
      }
    },
    decr: async (key) => {
      try {
        return await localClient.decr(key);
      } catch (err) {
        return null;
      }
    },
    pTTL: async (key) => {
      try {
        return await localClient.pTTL(key);
      } catch (err) {
        return -1;
      }
    },
    rateLimitIncrement: async (key, windowMs) => {
      const luaScript = `
        local totalHits = redis.call("INCR", KEYS[1])
        local timeToExpire = redis.call("PTTL", KEYS[1])
        if timeToExpire <= 0 or totalHits == 1 then
          redis.call("PEXPIRE", KEYS[1], tonumber(ARGV[1]))
          timeToExpire = tonumber(ARGV[1])
        end
        return { totalHits, timeToExpire }
      `;
      const result = await localClient.eval(luaScript, {
        keys: [key],
        arguments: [String(windowMs)],
      });
      return {
        totalHits: Number(result[0]),
        ttlMs: Math.max(0, Number(result[1])),
      };
    },
    ping: async () => localClient.ping(),
  };
} else {
  // 2. Fallback to Cloud Upstash Redis via REST
  const { Redis } = require("@upstash/redis");
  client = new Redis({
    url: url,
    token: token,
  });
  client.rateLimitIncrement = async (key, windowMs) => {
    const totalHits = Number(await client.incr(key));
    let ttlMs = Number(await client.pttl(key));
    if (ttlMs <= 0 || totalHits === 1) {
      await client.pexpire(key, windowMs);
      ttlMs = windowMs;
    }
    return { totalHits, ttlMs: Math.max(0, ttlMs) };
  };
  client.ping().then(() => {
    console.log("📦 Cloud Upstash Redis connected successfully via REST!");
  }).catch((err) => {
    console.error("❌ Upstash Redis Connection Error:", err.message);
  });
}

module.exports = client;
