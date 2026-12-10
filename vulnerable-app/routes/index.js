'use strict';

/**
 * Mounts every lab module under its own prefix.
 *
 * Keeping one prefix per module means each lesson can use realistic paths such
 * as /api/v5/users/:id without colliding with another lesson.
 */
const MODULES = [
  ['/lab/basic-idor', require('../../modules/01-basic-idor/vulnerable')],
  ['/lab/path-normalization', require('../../modules/02-path-normalization/vulnerable')],
  ['/lab/api-versioning', require('../../modules/03-api-versioning/vulnerable')],
  ['/lab/hpp', require('../../modules/04-parameter-pollution/vulnerable')],
  ['/lab/type-confusion', require('../../modules/05-type-confusion/vulnerable')],
  ['/lab/method-bypass', require('../../modules/06-http-method-bypass/vulnerable')],
  ['/lab/header-routing', require('../../modules/07-header-based-routing/vulnerable')],
  ['/lab/mflac', require('../../modules/08-mflac/vulnerable')],
  ['/lab/json-pollution', require('../../modules/09-json-parameter-pollution/vulnerable')],
  ['/lab/business-logic', require('../../modules/10-business-logic/vulnerable')],
  ['/lab/advanced', require('../../modules/11-advanced-authorization/vulnerable')]
];

module.exports = function mountModules(app, mode) {
  if (mode !== 'vulnerable') throw new Error('This mount file is for the vulnerable app.');
  for (const [prefix, router] of MODULES) app.use(prefix, router);
};
