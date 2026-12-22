import crypto from 'node:crypto';
import { Router } from 'express';
import { hashPassword, sanitizeUser, signToken, verifyPassword } from '../lib/auth.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createAuthRouter({ db, auth }) {
  const router = Router();
  const findByEmail = db.prepare('SELECT * FROM users WHERE email = ?');
  const insertUser = db.prepare(
    `INSERT INTO users (id, email, name, password_hash, role, created_at)
     VALUES (?, ?, ?, ?, 'fan', ?)`
  );

  router.post('/auth/signup', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const name = String(req.body?.name || '').trim();

    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }
    if (name.length < 2 || name.length > 60) {
      return res.status(400).json({ error: 'Name must be between 2 and 60 characters.' });
    }

    const existing = findByEmail.get(email);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    // Security: Always assign 'fan' on public signup (never trust client-provided role)
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    insertUser.run(id, email, name, hashPassword(password), now);

    const user = { id, email, name, role: 'fan', createdAt: now };
    const token = signToken({ sub: id, email, role: 'fan', name });
    return res.status(201).json({ token, user });
  });

  router.post('/auth/login', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const userRow = findByEmail.get(email);
    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = sanitizeUser(userRow);
    const token = signToken({ sub: user.id, email: user.email, role: user.role, name: user.name });
    return res.json({ token, user });
  });

  router.get('/auth/me', auth.requireAuth, (req, res) => {
    return res.json({ user: req.user });
  });

  return router;
}
