'use strict';

/**
 * Module 01 - Secure implementation.
 *
 * The identity always comes from the session. Object ownership is checked on
 * the exact record that will be returned, including nested resources.
 */

const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { requireSelf } = require('../../middleware/ownership');
const { strictInt, forbidden, badRequest } = require('../../lib/http');
const { findUser, findProject, privateUser } = require('../../database/store');

const router = express.Router();

router.use(requireAuth);

router.get('/api/v5/users/me', (req, res) => {
  res.json({ user: privateUser(req.user) });
});

router.get('/api/v5/users/:id', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});

router.get('/api/users', (req, res) => {
  const requested = String(req.query.id ?? req.userId)
    .split(',')
    .map(strictInt);

  if (requested.some((id) => Number.isNaN(id))) {
    return badRequest(res, 'Every id must be a positive integer.');
  }
  if (req.user.role !== 'admin' && requested.some((id) => id !== req.userId)) {
    return forbidden(res, 'You may only read your own record.');
  }

  const users = requested
    .map((id) => findUser(req.app.locals.db, id))
    .filter(Boolean)
    .map(privateUser);
  res.json({ users });
});

router.get('/api/messages', (req, res) => {
  // ignore any client-supplied user_id; resolve identity from the session only
  const messages = req.app.locals.db.messages.filter((m) => m.ownerId === req.userId);
  res.json({ ownerId: req.userId, messages });
});

router.get('/api/users/:uid/projects/:pid', (req, res) => {
  const uid = strictInt(req.params.uid);
  const pid = strictInt(req.params.pid);

  if (Number.isNaN(uid) || Number.isNaN(pid)) {
    return badRequest(res, 'User and project ids must be integers.');
  }
  if (uid !== req.userId && req.user.role !== 'admin') {
    return forbidden(res, 'Parent user mismatch.');
  }

  const project = findProject(req.app.locals.db, pid);
  if (!project) return res.status(404).json({ error: 'not_found' });
  if (project.ownerId !== uid && req.user.role !== 'admin') {
    return forbidden(res, 'Project does not belong to this user.');
  }
  res.json({ project });
});

module.exports = router;
