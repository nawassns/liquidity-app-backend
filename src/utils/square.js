// Stub for Square API. The original PHP API talked to Square (orders /
// customers / payments). For local dev we don't make outbound network calls
// (no creds, no merchant) — instead we return synthetic IDs so order creation
// completes successfully end-to-end. Set SQUARE_ENABLED=1 + SQUARE_TOKEN to
// reach the real API later.
const https = require('https');

const ENABLED = process.env.SQUARE_ENABLED === '1' && !!process.env.SQUARE_TOKEN;
const SQUARE_HOST = 'connect.squareup.com';

function fakeId(prefix) {
  return prefix + '_' + Math.random().toString(36).slice(2, 12).toUpperCase() + Date.now();
}

function _request(method, path, payload) {
  return new Promise((resolve) => {
    const body = payload ? JSON.stringify(payload) : null;
    const opts = {
      host: SQUARE_HOST,
      path,
      method,
      headers: {
        'Square-Version': '2024-01-18',
        'Authorization': 'Bearer ' + process.env.SQUARE_TOKEN,
        'Content-Type': 'application/json',
        ...(body ? { 'Content-Length': Buffer.byteLength(body) } : {})
      }
    };
    const req = https.request(opts, (resp) => {
      let chunks = '';
      resp.on('data', (c) => { chunks += c; });
      resp.on('end', () => {
        try { resolve(JSON.parse(chunks)); } catch { resolve({}); }
      });
    });
    req.on('error', () => resolve({}));
    if (body) req.write(body);
    req.end();
  });
}

async function createCustomer(info) {
  if (!ENABLED) return { customer: { id: fakeId('CUST') } };
  return _request('POST', '/v2/customers', info);
}

async function createOrder(payload) {
  if (!ENABLED) return { order: { id: fakeId('ORDR') } };
  return _request('POST', '/v2/orders', payload);
}

async function createPayment(payload) {
  if (!ENABLED) return { payment: { id: fakeId('PAY'), status: 'COMPLETED' } };
  return _request('POST', '/v2/payments', payload);
}

module.exports = { createCustomer, createOrder, createPayment, ENABLED };
