const mongoose = require('mongoose');
const redis = require('../../config/redis');
const pkg = require('../../package.json');

exports.getHealthStatus = async () => {
  const dbState = mongoose.connection.readyState;

  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };

  let redisStatus = 'disconnected';
  try {
    const pong = await redis.ping();
    if (pong === 'PONG' || pong === true) redisStatus = 'connected';
  } catch {
    redisStatus = 'error';
  }

  const isHealthy = dbState === 1;

  return {
    status: isHealthy ? 'ok' : 'degraded',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
    version: pkg.version,
    database: {
      state: states[dbState] || 'unknown',
    },
    redis: {
      state: redisStatus,
    },
  };
};
