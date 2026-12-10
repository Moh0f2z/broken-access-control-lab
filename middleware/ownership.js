'use strict';

const { strictInt, forbidden, badRequest } = require('../lib/http');

/**
 * Authorization helpers used by the secure implementation.
 *
 * Rule of thumb: authorize on the server-resolved identity, never on a value
 * supplied by the client, and use the same canonical identifier everywhere.
 */

function requireSelf(paramName = 'id') {
  return (req, res, next) => {
    const id = strictInt(req.params[paramName]);
    if (Number.isNaN(id)) return badRequest(res, 'Identifier must be a positive integer.');
    if (id !== req.userId && req.user.role !== 'admin') {
      return forbidden(res, 'You may only access your own account.');
    }
    next();
  };
}

function requireOwner(getOwnerId) {
  return (req, res, next) => {
    const ownerId = getOwnerId(req);
    if (ownerId === undefined || ownerId === null) {
      return forbidden(res, 'Ownership could not be verified.');
    }
    if (Number(ownerId) !== req.userId && req.user.role !== 'admin') {
      return forbidden(res, 'You do not own this resource.');
    }
    next();
  };
}

/** Reject repeated query parameters such as ?id=1&id=2. */
function rejectDuplicateQuery(...names) {
  return (req, res, next) => {
    for (const name of names) {
      if (Array.isArray(req.query[name])) {
        return badRequest(res, `Duplicate query parameter: ${name}`);
      }
    }
    next();
  };
}

/** Reject duplicated JSON keys by inspecting the raw body. */
function rejectDuplicateJsonKeys(...keys) {
  return (req, res, next) => {
    if (!req.rawBody) return next();
    for (const key of keys) {
      const matches = req.rawBody.match(new RegExp(`"${key}"\\s*:`, 'g')) || [];
      if (matches.length > 1) {
        return badRequest(res, `Duplicate JSON key: ${key}`);
      }
    }
    next();
  };
}

module.exports = {
  requireSelf,
  requireOwner,
  rejectDuplicateQuery,
  rejectDuplicateJsonKeys
};
