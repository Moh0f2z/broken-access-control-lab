'use strict';

const MODULES = [
  ['/lab/basic-idor', require('../../modules/01-basic-idor/secure')],
  ['/lab/path-normalization', require('../../modules/02-path-normalization/secure')],
  ['/lab/api-versioning', require('../../modules/03-api-versioning/secure')],
  ['/lab/hpp', require('../../modules/04-parameter-pollution/secure')],
  ['/lab/type-confusion', require('../../modules/05-type-confusion/secure')],
  ['/lab/method-bypass', require('../../modules/06-http-method-bypass/secure')],
  ['/lab/header-routing', require('../../modules/07-header-based-routing/secure')],
  ['/lab/mflac', require('../../modules/08-mflac/secure')],
  ['/lab/json-pollution', require('../../modules/09-json-parameter-pollution/secure')],
  ['/lab/business-logic', require('../../modules/10-business-logic/secure')],
  ['/lab/advanced', require('../../modules/11-advanced-authorization/secure')]
];

module.exports = function mountModules(app, mode) {
  if (mode !== 'secure') throw new Error('This mount file is for the secure app.');
  for (const [prefix, router] of MODULES) app.use(prefix, router);
};
