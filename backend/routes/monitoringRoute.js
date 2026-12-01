const express = require('express');
const router = express.Router();
const logger = require('../utils/logger');
const pusher = require('../config/pusher');
const cacheService = require('../utils/cacheService');

const RECENT_ALERTS_KEY = 'monitoring:recent_alerts';

/**
 * Webhook endpoint invoked by Prometheus Alertmanager when an alert transitions
 * to 'firing' or 'resolved'. Routes notifications via Soketi to Admin UI and logs to JSON.
 */
router.post('/alert-webhook', async (req, res) => {
  try {
    const body = req.body || {};
    const status = body.status || 'firing';
    const alerts = Array.isArray(body.alerts) && body.alerts.length > 0 ? body.alerts : [body];

    const dispatched = [];

    for (const alertItem of alerts) {
      const labels = alertItem.labels || body.commonLabels || {};
      const annotations = alertItem.annotations || body.commonAnnotations || {};
      const itemStatus = alertItem.status || status;

      const alertEvent = {
        type: 'SYSTEM_ALERT',
        status: itemStatus,
        alertname: labels.alertname || 'SystemAlert',
        severity: labels.severity || 'warning',
        instance: labels.instance || 'unknown',
        summary: annotations.summary || `${labels.alertname || 'Alert'} is ${itemStatus}`,
        description: annotations.description || '',
        timestamp: new Date().toISOString(),
      };

      // 1. Save into Node.js structured JSON logs (backend/logs/)
      if (itemStatus === 'firing') {
        logger.error('Alertmanager FIRING notification received', alertEvent);
      } else {
        logger.info('Alertmanager RESOLVED notification received', alertEvent);
      }

      // 2. Push real-time alert notification via Soketi to Admin dashboard
      try {
        await pusher.trigger('private-admin', 'SYSTEM_ALERT', alertEvent);
      } catch (pusherErr) {
        logger.warn('Failed to forward SYSTEM_ALERT via Soketi', { error: pusherErr.message });
      }

      dispatched.push(alertEvent);
    }

    // 3. Persist recent alert history in shared Redis across all 3 replicas
    try {
      const existing = (await cacheService.get(RECENT_ALERTS_KEY)) || [];
      const updated = [...dispatched, ...(Array.isArray(existing) ? existing : [])].slice(0, 20);
      await cacheService.set(RECENT_ALERTS_KEY, updated, 86400);
    } catch (_) {}

    return res.status(200).json({ status: 'ok', processed: dispatched.length });
  } catch (err) {
    logger.error('Alert webhook processing failed', { error: err.message });
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

/**
 * Retrieve recent system alerts stored in shared Redis.
 */
router.get('/alerts-history', async (req, res) => {
  const alerts = (await cacheService.get(RECENT_ALERTS_KEY)) || [];
  res.status(200).json({ status: 'success', count: alerts.length, data: alerts });
});

module.exports = router;
