'use strict';

const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const { createStore, publicUser } = require('../database/store');
const { ACCOUNTS, issueToken, attachUser } = require('../middleware/auth');
const mountModules = require('./routes');

/**
 * Build the intentionally vulnerable application.
 * A fresh store is created for every app instance, so tests are isolated.
 */
function createVulnerableApp(db = createStore()) {
  const app = express();
  app.locals.db = db;
  app.locals.mode = 'vulnerable';

  app.use(express.json({
    limit: '100kb',
    verify: (req, res, buf) => { req.rawBody = buf.toString('utf8'); }
  }));
  app.use(cookieParser());
  app.use(attachUser);

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, mode: 'vulnerable', users: db.users.length });
  });

  app.get('/api/session', (req, res) => {
    res.json({ authenticated: Boolean(req.user), user: publicUser(req.user) });
  });

  app.post('/login', (req, res) => {
    const username = String((req.body && req.body.username) || '').toLowerCase();
    const password = String((req.body && req.body.password) || '');
    const account = ACCOUNTS[username];
    if (!account || account.password !== password) {
      return res.status(401).json({ error: 'invalid_credentials' });
    }
    const token = issueToken(username);
    res.cookie('session', token, { httpOnly: true, sameSite: 'lax' });
    res.json({ token, user: publicUser(db.users.find((u) => u.id === account.id)) });
  });

  app.post('/logout', (req, res) => {
    res.clearCookie('session');
    res.json({ ok: true });
  });

  mountModules(app, 'vulnerable');

  app.use(express.static(path.join(__dirname, 'public')));

  app.use('/api', (req, res) => res.status(404).json({ error: 'not_found' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'invalid_json' });
    }
    res.status(500).json({ error: 'internal_error' });
  });

  return app;
}

module.exports = { createVulnerableApp };
