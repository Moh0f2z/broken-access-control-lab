'use strict';

const TOKEN_PREFIX = 'token-';

// Demo credentials. These are fictional and exist only in the local lab.
const ACCOUNTS = {
  alice: { id: 10, password: 'alice123', role: 'user' },
  bob: { id: 9, password: 'bob123', role: 'user' },
  charlie: { id: 1, password: 'charlie123', role: 'admin' },
  dana: { id: 4, password: 'dana123', role: 'user' },
  eve: { id: 5, password: 'eve123', role: 'user' }
};

function issueToken(username) {
  return `${TOKEN_PREFIX}${String(username).toLowerCase()}`;
}

function usernameFromToken(token) {
  if (!token || !token.startsWith(TOKEN_PREFIX)) return null;
  const username = token.slice(TOKEN_PREFIX.length).toLowerCase();
  return Object.prototype.hasOwnProperty.call(ACCOUNTS, username) ? username : null;
}

/**
 * Resolve the caller from either:
 *   Authorization: Bearer token-alice
 * or the `session` cookie set by POST /login.
 *
 * This deliberately stays simple: the lab is about authorization, not about
 * building a production-grade session system.
 */
function attachUser(req, res, next) {
  const header = req.headers.authorization || '';
  let token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : null;
  if (!token && req.cookies) token = req.cookies.session;
  const username = usernameFromToken(token);
  const db = req.app.locals.db;
  req.username = username;
  req.user = username ? db.users.find((u) => u.id === ACCOUNTS[username].id) : null;
  req.userId = req.user ? req.user.id : null;
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'authentication_required', message: 'Log in first.' });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'authentication_required', message: 'Log in first.' });
  }
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', message: 'Administrator role required.' });
  }
  next();
}

module.exports = {
  ACCOUNTS,
  issueToken,
  attachUser,
  requireAuth,
  requireAdmin
};
