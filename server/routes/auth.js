const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { issueLogin, requireAuth, revokeLogin } = require('../middleware/auth');

const router = express.Router();

router.post('/register', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!email || password.length < 8) {
      return res.status(400).json({ error: 'email and a password of at least 8 characters are required' });
    }
    const existing = await User.findOne({ email });
    if (existing) return res.status(409).json({ error: 'email already registered' });
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({ email, passwordHash });
    const issued = await issueLogin(user, req.body.mode);
    if (issued.sessionId) {
      res.cookie('et_sid', issued.sessionId, { httpOnly: true, sameSite: 'lax' });
    }
    return res.status(201).json({ email: user.email, ...issued });
  } catch (err) {
    return next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const user = await User.findOne({ email });
    if (!user) return res.status(401).json({ error: 'invalid email or password' });
    const match = await bcrypt.compare(password, user.passwordHash);
    if (!match) return res.status(401).json({ error: 'invalid email or password' });
    const issued = await issueLogin(user, req.body.mode);
    if (issued.sessionId) {
      res.cookie('et_sid', issued.sessionId, { httpOnly: true, sameSite: 'lax' });
    }
    return res.json({ email: user.email, ...issued });
  } catch (err) {
    return next(err);
  }
});

router.post('/logout', async (req, res, next) => {
  try {
    const result = await revokeLogin(req);
    res.clearCookie('et_sid');
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ email: req.user.email, mode: req.auth.mode });
});

module.exports = router;
