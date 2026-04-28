'use strict';

require('dotenv').config();
const https = require('https');
const nodemailer = require('nodemailer');

const API_URL = 'https://adhahi.dz/api/v1/public/wilaya-quotas';
const WILAYA_CODE = process.env.WILAYA_CODE || '24';
const BASE_INTERVAL_MS = parseInt(process.env.POLL_INTERVAL_MS, 10) || 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15 * 1000;

const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const httpsAgent = new https.Agent({ keepAlive: true, maxSockets: 4 });

let lastAvailable = false;
let polling = false;

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: parseInt(process.env.SMTP_PORT, 10) || 465,
  secure: String(process.env.SMTP_SECURE || 'true') === 'true',
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

function log(...args) {
  console.log(`[${new Date().toISOString()}]`, ...args);
}

function fetchQuotas() {
  return new Promise((resolve, reject) => {
    const req = https.get(
      API_URL,
      {
        agent: httpsAgent,
        insecureHTTPParser: true,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json, text/plain, */*',
          'Accept-Language': 'fr-DZ,fr;q=0.9,ar;q=0.8,en;q=0.7',
          'Cache-Control': 'no-cache',
          Referer: 'https://adhahi.dz/',
        },
        timeout: REQUEST_TIMEOUT_MS,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8');
          if (res.statusCode < 200 || res.statusCode >= 300) {
            const err = new Error(`HTTP ${res.statusCode}`);
            err.statusCode = res.statusCode;
            err.retryAfter = parseInt(res.headers['retry-after'], 10);
            return reject(err);
          }
          try {
            resolve(JSON.parse(body));
          } catch (e) {
            reject(new Error(`Invalid JSON: ${e.message}`));
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Request timeout'));
    });
    req.on('error', reject);
  });
}

async function sendAlert(wilaya) {
  const subject = `Adahi: ${wilaya.wilayaNameFr} (${wilaya.wilayaCode}) is AVAILABLE`;
  const text =
    `Wilaya ${wilaya.wilayaCode} - ${wilaya.wilayaNameFr} (${wilaya.wilayaNameAr}) ` +
    `is now available on adhahi.dz.\n\n` +
    `Go book it: https://adhahi.dz/\n\n` +
    `Detected at ${new Date().toISOString()}`;

  await transporter.sendMail({
    from: process.env.EMAIL_FROM,
    to: process.env.EMAIL_TO,
    subject,
    text,
  });
  log(`Alert email sent to ${process.env.EMAIL_TO}`);
}

async function poll() {
  if (polling) {
    log('Previous poll still in progress, skipping this tick');
    return;
  }
  polling = true;
  try {
    const data = await fetchQuotas();
    if (!Array.isArray(data)) throw new Error('Unexpected response shape');

    const wilaya = data.find((w) => String(w.wilayaCode) === String(WILAYA_CODE));
    if (!wilaya) {
      log(`Wilaya ${WILAYA_CODE} not found in response`);
      return;
    }

    log(`Wilaya ${WILAYA_CODE} (${wilaya.wilayaNameFr}) available=${wilaya.available}`);

    if (wilaya.available && !lastAvailable) {
      try {
        await sendAlert(wilaya);
        lastAvailable = true;
      } catch (e) {
        log('Failed to send email:', e.message);
      }
    } else if (!wilaya.available && lastAvailable) {
      log('Wilaya went back to unavailable, re-arming alert');
      lastAvailable = false;
    }
  } catch (err) {
    log('Poll error:', err.message);
  } finally {
    polling = false;
  }
}

let intervalHandle = null;

function shutdown(signal) {
  log(`Received ${signal}, shutting down`);
  if (intervalHandle) clearInterval(intervalHandle);
  httpsAgent.destroy();
  transporter.close();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (e) => log('Unhandled rejection:', e));

log(`Starting watcher for wilaya ${WILAYA_CODE}, interval ${BASE_INTERVAL_MS}ms`);
poll();
intervalHandle = setInterval(poll, BASE_INTERVAL_MS);
