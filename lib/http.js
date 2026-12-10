'use strict';

/** Small helpers shared by the vulnerable and secure implementations. */

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function asArray(value) {
  if (Array.isArray(value)) return value;
  return value === undefined ? [] : [value];
}

function firstValue(value) {
  return Array.isArray(value) ? value[0] : value;
}

function lastValue(value) {
  return Array.isArray(value) ? value[value.length - 1] : value;
}

/**
 * Lenient integer parsing used by the *vulnerable* examples.
 * parseInt('9abc') === 9 and parseInt('09') === 9, which is exactly the kind
 * of "helpful" conversion that creates parser differentials.
 */
function lenientInt(value) {
  if (value === null || value === undefined) return NaN;
  if (Array.isArray(value)) value = value[0];
  if (typeof value === 'object') value = value.id ?? value.value ?? value;
  return parseInt(value, 10);
}

/** Strict integer parsing used by the secure examples. */
function strictInt(value) {
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
  return NaN;
}

function forbidden(res, message = 'You may not access this resource.') {
  return res.status(403).json({ error: 'forbidden', message });
}

function notFound(res, message = 'Resource not found.') {
  return res.status(404).json({ error: 'not_found', message });
}

function badRequest(res, message = 'Invalid request.') {
  return res.status(400).json({ error: 'bad_request', message });
}

module.exports = {
  delay,
  asArray,
  firstValue,
  lastValue,
  lenientInt,
  strictInt,
  forbidden,
  notFound,
  badRequest
};
