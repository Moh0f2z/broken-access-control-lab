'use strict';

const request = require('supertest');
const { createVulnerableApp } = require('../vulnerable-app/app');
const { createSecureApp } = require('../secure-app/app');

function auth(user = 'alice') {
  return { Authorization: `Bearer token-${user}` };
}

function get(app, path, user = 'alice') {
  return request(app).get(path).set(auth(user));
}

function post(app, path, user = 'alice', body) {
  const req = request(app).post(path).set(auth(user));
  return body === undefined ? req : req.send(body);
}

function put(app, path, user = 'alice', body) {
  const req = request(app).put(path).set(auth(user));
  return body === undefined ? req : req.send(body);
}

function del(app, path, user = 'alice') {
  return request(app).delete(path).set(auth(user));
}

/** Send a raw JSON string so duplicate keys are preserved on the wire. */
function postRaw(app, path, user, raw) {
  return request(app)
    .post(path)
    .set(auth(user))
    .set('Content-Type', 'application/json')
    .send(raw);
}

module.exports = {
  request,
  createVulnerableApp,
  createSecureApp,
  auth,
  get,
  post,
  put,
  del,
  postRaw
};
