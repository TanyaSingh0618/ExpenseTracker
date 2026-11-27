const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const redis = require('../redis');

const MODES = ['jwt', 'session', 'denylist'];
const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-change-me';
const SESSION_TTL_SECONDS = 60 * 15;
const DENYLIST_TOKEN_SECONDS = 120;

function normalizeMode(mode) {
  if (!mode) return process.env.AUTH_MODE || 'denylist';
  if (!MODES.includes(mode)) {
    const error = new Error('mode must be jwt, session, or denylist');
    error.status = 400;
    throw error;
  }
  return mode;
}

function bearerToken(req) {
  const header = req.get('authorization') || '';
  return header.startsWith('Bearer ') ? header.slice(7) : null;
}

function sessionIdFrom(req) {
  return req.cookies?.et_sid || req.get('x-session-id') || null;
}

async function issueLogin(user, requestedMode) {
  const mode = normalizeMode(requestedMode);
  if (mode === 'session') {
    const sessionId = crypto.randomBytes(16).toString('hex');
    await redis.set(
      `sess:${sessionId}`,
      JSON.stringify({ id: String(user.id), email: user.email }),
      'EX',
      SESSION_TTL_SECONDS
    );
    return { mode, sessionId };
  }

  const jti = crypto.randomUUID();
  const expiresIn = mode === 'denylist' ? DENYLIST_TOKEN_SECONDS : '1h';
  const token = jwt.sign(
    { sub: String(user.id), email: user.email, mode, jti },
    JWT_SECRET,
    { expiresIn }
  );
  return { mode, token };
}

async function requireAuth(req, res, next) {
  try {
    const token = bearerToken(req);
    if (token) {
      const payload = jwt.verify(token, JWT_SECRET);
      if (payload.mode === 'denylist') {
        const denied = await redis.exists(`deny:${payload.jti}`);
        if (denied) return res.status(401).json({ error: 'revoked' });
      }
      req.user = { id: payload.sub, email: payload.email };
      req.auth = { mode: payload.mode, jti: payload.jti, exp: payload.exp };
      return next();
    }

    const sessionId = sessionIdFrom(req);
    if (!sessionId) return res.status(401).json({ error: 'unauthorized' });
    const raw = await redis.get(`sess:${sessionId}`);
    if (!raw) return res.status(401).json({ error: 'unauthorized' });
    const session = JSON.parse(raw);
    req.user = { id: session.id, email: session.email };
    req.auth = { mode: 'session', sessionId };
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'unauthorized' });
  }
}

async function revokeLogin(req) {
  const result = { revoked: false, mode: null };
  const sessionId = sessionIdFrom(req);
  if (sessionId) {
    const removed = await redis.del(`sess:${sessionId}`);
    if (removed) {
      result.revoked = true;
      result.mode = 'session';
    }
  }

  const token = bearerToken(req);
  if (!token) return result;

  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch (_err) {
    return result;
  }
  result.mode = payload.mode;
  if (payload.mode !== 'denylist') return result;

  const ttl = payload.exp - Math.floor(Date.now() / 1000);
  if (ttl > 0) {
    await redis.set(`deny:${payload.jti}`, '1', 'EX', ttl);
  }
  result.revoked = true;
  return result;
}

module.exports = {
  MODES,
  issueLogin,
  requireAuth,
  revokeLogin,
};
