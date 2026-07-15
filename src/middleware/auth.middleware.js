// Optional JWT middleware for the App backend.
// The original PHP API does not require auth — every request just supplies
// `user_id` in the body. We mirror that to stay 100% compatible with the
// existing mobile app, but ALSO issue a JWT on login so newer / inter-service
// callers (super-admin or outlet panel) can identify a user securely.
const jwt = require('jsonwebtoken');
const M = require('../models');

function signUser(user) {
  return jwt.sign(
    { id: user.sqlId, role: 'app_user' },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '30d' }
  );
}

// Attaches req.user when a valid bearer token is provided. Does NOT block the
// request — controllers that absolutely require an authenticated user can
// check `req.user` themselves. This preserves PHP-style behaviour.
async function optionalAuth(req, _res, next) {
  try {
    const h = req.headers.authorization;
    if (h && h.startsWith('Bearer ')) {
      const token = h.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      if (decoded.role === 'app_user') {
        const user = await M.users.findOne({ sqlId: decoded.id });
        if (user) req.user = user;
      }
    }
  } catch (_e) { /* ignore — keep PHP-style optional auth */ }
  next();
}

// Strict version: requires a valid Bearer JWT issued by THIS service.
async function requireAuth(req, res, next) {
  try {
    const h = req.headers.authorization;
    if (!h || !h.startsWith('Bearer ')) {
      return res.json({ status: '0', message: 'Access denied. No token provided.' });
    }
    const token = h.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'app_user') {
      return res.json({ status: '0', message: 'Not an app user token.' });
    }
    const user = await M.users.findOne({ sqlId: decoded.id });
    if (!user) return res.json({ status: '0', message: 'User not found.' });
    req.user = user;
    next();
  } catch (_e) {
    return res.json({ status: '0', message: 'Invalid or expired token.' });
  }
}

module.exports = { signUser, optionalAuth, requireAuth };
