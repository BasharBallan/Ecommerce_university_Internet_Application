const nodemailer = require('nodemailer');
const dns = require('dns').promises;
const logger = require('./logger');
require('dotenv').config();

/**
 * Verify that the recipient email address has a valid syntax and a real domain with MX mail servers.
 */
async function verifyEmailDeliverability(email) {
  if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(`550 5.1.3 Invalid recipient email syntax: ${email}`);
  }

  const domain = email.split('@')[1].toLowerCase();

  let mxRecords;
  try {
    mxRecords = await dns.resolveMx(domain);
  } catch (dnsErr) {
    throw new Error(`550 5.1.2 Recipient domain "${domain}" does not exist or has no mail servers (${dnsErr.code || dnsErr.message})`);
  }

  const validMx = Array.isArray(mxRecords) && mxRecords.some((r) => r.exchange && r.exchange.trim() !== '');
  if (!validMx) {
    throw new Error(`550 5.1.2 Domain "${domain}" does not accept email (no valid MX records)`);
  }
}

const sendEmail = async (options) => {
  const domain = typeof options.email === 'string' && options.email.includes('@') ? options.email.split('@')[1] : 'unknown';
  logger.info('Email dispatch started', { recipient_domain: domain, subject: options.subject });

  try {
    await verifyEmailDeliverability(options.email);

    const transporter = nodemailer.createTransport({
      host: process.env.EMAIL_HOST,
      port: process.env.EMAIL_PORT,
      secure: true,
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASSWORD,
      },
    });

    await transporter.verify();

    const info = await transporter.sendMail({
      from: `"TIC Academy" <${process.env.EMAIL_USER}>`,
      to: options.email,
      subject: options.subject,
      html: options.html,
    });

    if (info.rejected && info.rejected.length > 0) {
      throw new Error(`550 5.1.1 Recipient rejected by SMTP server: ${info.rejected.join(', ')}`);
    }

    logger.info('Email delivered via SMTP', {
      recipient_domain: domain,
      message_id: info.messageId,
      response: info.response,
    });

    return info;
  } catch (err) {
    logger.error('Email delivery failed', {
      recipient_domain: domain,
      error: err.message,
    });
    throw err;
  }
};

module.exports = sendEmail;
