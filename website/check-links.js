'use strict';

/**
 * Link checker for the generated academy site.
 * Usage: npm run site:check
 */

const fs = require('fs');
const path = require('path');

const SITE = path.resolve(__dirname, '..', 'site');
const files = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.html')) files.push(full);
  }
}

if (!fs.existsSync(SITE)) {
  console.error('site/ does not exist. Run: npm run site:build');
  process.exit(1);
}

walk(SITE);

const broken = [];
const missingAnchors = [];
let checked = 0;
let external = 0;

function idsOf(file) {
  const html = fs.readFileSync(file, 'utf8');
  const ids = new Set();
  const re = /\sid="([^"]+)"/g;
  let m;
  while ((m = re.exec(html))) ids.add(m[1]);
  return ids;
}

const idCache = new Map();

for (const file of files) {
  const html = fs.readFileSync(file, 'utf8');
  const re = /(?:href|src)="([^"]+)"/g;
  let match;
  while ((match = re.exec(html))) {
    const raw = match[1];
    if (!raw || /^(https?:|mailto:|tel:|data:|javascript:)/i.test(raw)) {
      if (/^https?:/i.test(raw)) external += 1;
      continue;
    }
    if (raw.startsWith('#')) {
      const id = decodeURIComponent(raw.slice(1));
      if (!id) continue;
      if (!idCache.has(file)) idCache.set(file, idsOf(file));
      checked += 1;
      if (!idCache.get(file).has(id)) missingAnchors.push(`${path.relative(SITE, file)} -> ${raw}`);
      continue;
    }

    const [clean] = raw.split('#');
    const [pathname] = clean.split('?');
    let decoded;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      decoded = pathname;
    }
    if (decoded.startsWith('/')) {
      broken.push(`${path.relative(SITE, file)} -> ${raw} (root-absolute link)`);
      continue;
    }

    let target = path.resolve(path.dirname(file), decoded);
    if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
      target = path.join(target, 'index.html');
    }
    checked += 1;
    if (!target.startsWith(SITE) || !fs.existsSync(target)) {
      broken.push(`${path.relative(SITE, file)} -> ${raw}`);
      continue;
    }

    const hash = raw.split('#')[1];
    if (hash && target.endsWith('.html')) {
      if (!idCache.has(target)) idCache.set(target, idsOf(target));
      if (!idCache.get(target).has(decodeURIComponent(hash))) {
        missingAnchors.push(`${path.relative(SITE, file)} -> ${raw}`);
      }
    }
  }
}

console.log(`Checked ${checked} internal links across ${files.length} HTML pages (${external} external links skipped).`);

if (missingAnchors.length) {
  console.log(`\nMissing anchors (${missingAnchors.length}):`);
  for (const item of missingAnchors.slice(0, 30)) console.log('  - ' + item);
}

if (broken.length) {
  console.log(`\nBroken links (${broken.length}):`);
  for (const item of broken.slice(0, 50)) console.log('  - ' + item);
  process.exit(1);
}

console.log('No broken internal links.');
