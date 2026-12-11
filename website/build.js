'use strict';

/**
 * Static site generator for Broken Access Control Academy.
 *
 * Reads the Markdown that already ships with the lab and produces a fully
 * static site in ../site. The generated site is what GitHub Pages serves.
 */

const fs = require('fs');
const path = require('path');
const { Marked } = require('marked');
const hljs = require('highlight.js');

const ROOT = path.resolve(__dirname, '..');
const WEBSITE = __dirname;
const OUT = path.join(ROOT, 'site');
const REPO = 'https://github.com/moh0f2z/broken-access-control-lab';
const ACADEMY = 'Broken Access Control Academy';

const IGNORED_DIRS = new Set(['node_modules', 'site', '.git', '.github', '.playwright-mcp', 'website']);

/* ------------------------------------------------------------------ */
/* Utilities                                                          */
/* ------------------------------------------------------------------ */

function walk(dir, list = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), list);
    } else if (entry.name.toLowerCase().endsWith('.md')) {
      list.push(path.relative(ROOT, path.join(dir, entry.name)).split(path.sep).join('/'));
    }
  }
  return list;
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function write(rel, content) {
  const target = path.join(OUT, rel);
  ensureDir(path.dirname(target));
  fs.writeFileSync(target, content);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function slugify(text) {
  return String(text)
    .toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s/g, '-');
}

function relHref(fromOut, toOut) {
  const value = path.posix.relative(path.posix.dirname(fromOut), toOut);
  return value || 'index.html';
}

function titleOf(markdown, fallback) {
  const match = markdown.match(/^#\s+(.+)$/m);
  return match ? match[1].replace(/\r/g, '').trim() : fallback;
}

function plainText(markdown) {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_>#|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function headingsOf(markdown) {
  const out = [];
  const re = /^(#{2,3})\s+(.+)$/gm;
  let m;
  while ((m = re.exec(markdown))) out.push(m[2].trim());
  return out;
}

function readingTime(markdown) {
  const words = plainText(markdown).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

function descriptionOf(markdown) {
  for (const block of markdown.split(/\r?\n\s*\r?\n/)) {
    const trimmed = block.trim();
    if (!trimmed || /^(#|```|\||>|!\[|<)/.test(trimmed)) continue;
    const text = plainText(trimmed);
    if (text.length > 70) return text.slice(0, 156).trim() + '…';
  }
  return '';
}

/* ------------------------------------------------------------------ */
/* Page discovery                                                     */
/* ------------------------------------------------------------------ */

const SECTION_DEFS = [
  { id: 'start', title: 'Start Here' },
  { id: 'beginner', title: 'Beginner Path' },
  { id: 'intermediate', title: 'Intermediate Path' },
  { id: 'advanced', title: 'Advanced Path' },
  { id: 'javascript', title: 'JavaScript Security' },
  { id: 'request', title: 'Request Analysis' },
  { id: 'labs', title: 'Practical Labs' },
  { id: 'exercises', title: 'Exercises' },
  { id: 'instructor', title: 'Instructor' },
  { id: 'student', title: 'Student Workbook' },
  { id: 'reference', title: 'Reference' },
  { id: 'project', title: 'Project' }
];

const sections = new Map(SECTION_DEFS.map((s) => [s.id, s]));

function classify(rel) {
  if (rel === 'EDUCATIONAL_CONTENT.md') return { section: 'start', out: 'start/curriculum.html', order: 4 };
  if (rel === 'README.md') return { section: 'project', out: 'project/readme.html', order: 1 };
  if (/^docs\//.test(rel)) {
    return { section: 'reference', out: 'reference/' + path.posix.basename(rel, '.md') + '.html', order: 10 };
  }
  if (rel === 'educational-content/README.md') return { section: 'start', out: 'start/course-introduction.html', order: 2 };
  if (rel === 'educational-content/COURSE_ROADMAP.md') return { section: 'start', out: 'start/course-roadmap.html', order: 3 };
  if (rel === 'educational-content/LAB_MAP.md') return { section: 'start', out: 'start/lab-map.html', order: 5 };
  if (rel === 'educational-content/DIAGRAMS.md') return { section: 'start', out: 'start/diagrams.html', order: 6 };
  if (rel === 'educational-content/INSTRUCTOR_GUIDE.md') return { section: 'instructor', out: 'instructor/guide.html', order: 1 };
  if (rel === 'educational-content/instructor/ANSWER_KEYS.md') return { section: 'instructor', out: 'instructor/answer-keys.html', order: 2 };
  if (rel === 'educational-content/STUDENT_WORKBOOK.md') return { section: 'student', out: 'student/workbook.html', order: 1 };
  if (/^educational-content\/javascript\//.test(rel)) {
    return { section: 'javascript', out: 'javascript/' + path.posix.basename(rel, '.md') + '.html', order: 1 };
  }
  if (/^educational-content\/request-analysis\//.test(rel)) {
    return { section: 'request', out: 'request-analysis/' + path.posix.basename(rel, '.md') + '.html', order: 1 };
  }
  let m = rel.match(/^educational-content\/level-([123])\/(.+\.md)$/);
  if (m) {
    const ids = { 1: 'beginner', 2: 'intermediate', 3: 'advanced' };
    return { section: ids[m[1]], out: `${ids[m[1]]}/${m[2].replace(/\.md$/, '.html')}`, order: 10 };
  }
  m = rel.match(/^modules\/(\d+)-([^/]+)\/README\.md$/);
  if (m) {
    return {
      section: 'labs',
      out: `labs/${m[1]}-${m[2]}/index.html`,
      order: Number(m[1]) * 100,
      group: `Module ${m[1]}`,
      groupOrder: Number(m[1]),
      groupOut: `labs/${m[1]}-${m[2]}/index.html`
    };
  }
  m = rel.match(/^modules\/(\d+)-([^/]+)\/lessons\/(.+\.md)$/);
  if (m) {
    return {
      section: 'labs',
      out: `labs/${m[1]}-${m[2]}/${m[3].replace(/\.md$/, '.html')}`,
      order: Number(m[1]) * 100 + 10,
      group: `Module ${m[1]}`,
      groupOrder: Number(m[1]),
      groupOut: `labs/${m[1]}-${m[2]}/index.html`,
      lesson: true
    };
  }
  if (/^exercises\/solutions\//.test(rel)) {
    return {
      section: 'exercises',
      out: 'exercises/solutions/' + path.posix.basename(rel, '.md') + '.html',
      order: 40,
      group: 'Solutions'
    };
  }
  if (/^exercises\//.test(rel)) {
    return {
      section: 'exercises',
      out: 'exercises/' + path.posix.basename(path.posix.dirname(rel)) + '.html',
      order: 20,
      group: 'Exercises'
    };
  }
  return { section: 'reference', out: 'reference/' + path.posix.basename(rel), order: 90 };
}

function navLabel(rel, title) {
  if (rel === 'README.md') return 'Repository README';
  if (rel === 'EDUCATIONAL_CONTENT.md') return 'Curriculum Index';
  if (rel === 'educational-content/README.md') return 'Course Introduction';
  const fileName = path.posix.basename(rel, '.md');
  const number = (fileName.match(/^(\d+)/) || [])[1];
  const clean = title.replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ').trim();

  if (/^modules\/.+\/README\.md$/.test(rel)) return 'Module overview';

  let m = clean.match(/^Lesson ([A-Z]) - (.+)$/);
  if (m) return `${m[1]} · ${m[2]}`;

  m = clean.match(/^Level \d, Chapter (\d+) - (.+)$/);
  if (m) return `${m[1].padStart(2, '0')} · ${m[2]}`;

  m = clean.match(/^Chapter (\d+) - (.+)$/);
  if (m) return `${m[1].padStart(2, '0')} · ${m[2]}`;

  m = clean.match(/^Module (\d+) - (.+)$/);
  if (m) return `Module ${m[1]} overview`;

  m = clean.match(/^(\d{2}) - (.+)$/);
  if (m) return `${m[1]} · ${m[2]}`;

  return number ? `${number} · ${title}` : title;
}

const found = walk(ROOT).map((rel) => {
  const markdown = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const info = classify(rel);
  const title = titleOf(markdown, path.posix.basename(rel, '.md'));
  return {
    src: rel,
    markdown,
    title,
    nav: navLabel(rel, title),
    section: info.section,
    sectionTitle: sections.get(info.section).title,
    out: info.out,
    order: info.order,
    group: info.group || null,
    groupOrder: info.groupOrder || 0,
    groupOut: info.groupOut || null,
    lesson: Boolean(info.lesson),
    time: readingTime(markdown),
    headings: headingsOf(markdown),
    description: descriptionOf(markdown)
  };
});

const pageBySrc = new Map(found.map((p) => [p.src, p]));

const chapters = found.filter((p) => ['beginner', 'intermediate', 'advanced'].includes(p.section)).length;
const lessons = found.filter((p) => p.lesson).length;
const modules = new Set(found.filter((p) => p.section === 'labs' && !p.lesson).map((p) => p.group)).size;

/* Custom pages ------------------------------------------------------ */

const home = {
  src: null,
  title: ACADEMY,
  nav: 'Home',
  section: 'start',
  sectionTitle: 'Start Here',
  out: 'index.html',
  order: 1,
  group: null,
  groupOrder: 0,
  lesson: false,
  time: 2,
  headings: ['Learning paths', 'Practical labs', 'Run the labs locally'],
  custom: 'home',
  description:
    'An open-source academy for broken access control, IDOR/BOLA, business logic flaws and secure authorization.'
};

const labsHome = {
  src: null,
  title: 'Practical Labs',
  nav: 'Labs index',
  section: 'labs',
  sectionTitle: 'Practical Labs',
  out: 'labs/index.html',
  order: 1,
  group: null,
  groupOrder: 0,
  lesson: false,
  time: 6,
  headings: ['Lab architecture', 'Demo accounts', 'Run locally', 'Deployment guidance'],
  custom: 'labs',
  description: `Eleven intentionally vulnerable and hardened Express.js lab modules, with ${lessons} focused exploit lessons.`
};

const pages = [home, labsHome, ...found];

/* ------------------------------------------------------------------ */
/* Images and assets                                                  */
/* ------------------------------------------------------------------ */

const copied = new Set();

function copyRepoAsset(repoRel) {
  if (copied.has(repoRel)) return;
  const source = path.join(ROOT, repoRel);
  if (!fs.existsSync(source) || !fs.statSync(source).isFile()) return;
  const target = path.join(OUT, 'assets', 'repo', repoRel);
  ensureDir(path.dirname(target));
  fs.copyFileSync(source, target);
  copied.add(repoRel);
}

/* ------------------------------------------------------------------ */
/* Markdown rendering                                                 */
/* ------------------------------------------------------------------ */

function resolveLink(page, href) {
  if (!href) return href;
  if (/^(https?:|mailto:|tel:|#)/i.test(href)) return href;

  const [rawPath, hash] = href.split('#');
  if (!rawPath) return href;
  let target = rawPath;
  try {
    target = decodeURIComponent(target);
  } catch {
    /* keep as is */
  }
  const repoPath = path.posix.normalize(
    path.posix.join(path.posix.dirname(page.src || ''), target)
  );

  if (/\.(png|jpe?g|gif|svg|webp|ico)$/i.test(repoPath)) {
    copyRepoAsset(repoPath);
    const url = relHref(page.out, 'assets/repo/' + repoPath);
    return hash ? `${url}#${hash}` : url;
  }

  const targetPage = pageBySrc.get(repoPath) || pageBySrc.get(repoPath.replace(/\/$/, '/README.md'));
  if (targetPage) {
    const url = relHref(page.out, targetPage.out);
    return hash ? `${url}#${hash}` : url;
  }

  if (/\.md$/i.test(repoPath)) {
    const url = REPO + '/blob/master/' + repoPath;
    return hash ? `${url}#${hash}` : url;
  }

  return REPO + '/blob/master/' + repoPath;
}

function renderMarkdown(page) {
  const usedIds = new Set();
  const renderer = {    heading(token) {
      const inner = this.parser.parseInline(token.tokens);
      const raw = inner.replace(/<[^>]*>/g, '');
      let id = slugify(raw) || 'section';
      let unique = id;
      let n = 1;
      while (usedIds.has(unique)) unique = `${id}-${n++}`;
      usedIds.add(unique);
      return `<h${token.depth} id="${unique}">${inner}<a class="heading-anchor" href="#${unique}" aria-label="Link to this section">#</a></h${token.depth}>`;
    },
    code(token) {
      const language = (token.lang || '').trim().split(/\s+/)[0].toLowerCase();
      if (language === 'mermaid') {
        return `<div class="mermaid">${escapeHtml(token.text)}</div>`;
      }
      let highlighted;
      let label = language || 'text';
      if (!language || language === 'text' || language === 'plaintext' || language === 'output') {
        highlighted = escapeHtml(token.text);
        if (!language) label = 'text';
      } else if (hljs.getLanguage(language)) {
        highlighted = hljs.highlight(token.text, { language, ignoreIllegals: true }).value;
      } else {
        highlighted = hljs.highlightAuto(token.text).value;
      }
      return (
        '<div class="code-block">' +
        `<div class="code-head"><span class="code-lang">${escapeHtml(label)}</span>` +
        '<button class="code-copy" type="button" aria-label="Copy code to clipboard">Copy</button></div>' +
        `<pre><code class="hljs language-${escapeHtml(label)}">${highlighted}</code></pre>` +
        '</div>'
      );
    },
    link(token) {
      const inner = this.parser.parseInline(token.tokens);
      const href = resolveLink(page, token.href);
      const external = /^https?:\/\//i.test(href) && !href.startsWith(REPO + '/blob/');
      const title = token.title ? ` title="${escapeHtml(token.title)}"` : '';
      const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : '';
      return `<a href="${escapeHtml(href)}"${title}${attrs}>${inner}</a>`;
    },
    image(token) {
      const href = resolveLink(page, token.href);
      const alt = escapeHtml(token.text || '');
      return `<img src="${escapeHtml(href)}" alt="${alt}" loading="lazy">`;
    }
  };

  const instance = new Marked({ gfm: true, breaks: false });
  instance.use({ renderer });
  const source = page.markdown.replace(/^#\s+.+\r?\n/, '');
  return instance.parse(source);
}

/* ------------------------------------------------------------------ */
/* SVG icons                                                          */
/* ------------------------------------------------------------------ */

const ICON = {
  search:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg>',
  github:
    '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"></path></svg>',
  menu:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"></path></svg>',
  close:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"></path></svg>',
  arrow:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"></path></svg>'
};

/* ------------------------------------------------------------------ */
/* Navigation                                                         */
/* ------------------------------------------------------------------ */

function sortedSection(id) {
  return pages
    .filter((p) => p.section === id)
    .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
}

function renderSidebar(current) {
  const parts = [];

  for (const def of SECTION_DEFS) {
    const items = sortedSection(def.id);
    if (!items.length) continue;

    if (def.id === 'labs') {
      const groups = new Map();
      for (const item of items) {
        if (item === labsHome) continue;
        const key = item.group || 'Other';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
      }
      parts.push(`<div class="nav-section"><p class="nav-title">${def.title}</p>`);
      parts.push(
        `<a class="nav-link${current === labsHome ? ' active' : ''}" href="${relHref(current.out, labsHome.out)}">Labs index</a>`
      );
      for (const [, groupItems] of [...groups.entries()].sort((a, b) => a[1][0].groupOrder - b[1][0].groupOrder)) {
        const overview = groupItems.find((p) => !p.lesson);
        const open = groupItems.some((p) => p.out === current.out);
        const label = overview
          ? `Module ${String(overview.groupOrder).padStart(2, '0')} — ${overview.title.replace(/^Module \d+\s*[—–-]\s*/, '')}`
          : groupItems[0].group;
        parts.push(`<details class="nav-group"${open ? ' open' : ''}><summary>${escapeHtml(label)}</summary>`);
        if (overview) {
          parts.push(
            `<a class="nav-link sub${overview === current ? ' active' : ''}" href="${relHref(current.out, overview.out)}">Overview</a>`
          );
        }
        for (const item of groupItems.filter((p) => p.lesson)) {
          parts.push(
            `<a class="nav-link sub${item === current ? ' active' : ''}" href="${relHref(current.out, item.out)}">${escapeHtml(item.nav)}</a>`
          );
        }
        parts.push('</details>');
      }
      parts.push('</div>');
      continue;
    }

    parts.push(`<div class="nav-section"><p class="nav-title">${def.title}</p>`);
    for (const item of items) {
      parts.push(
        `<a class="nav-link${item === current ? ' active' : ''}" href="${relHref(current.out, item.out)}">${escapeHtml(item.nav)}</a>`
      );
    }
    parts.push('</div>');
  }

  return parts.join('\n');
}

function neighbours(page) {
  const list = sortedSection(page.section);
  const index = list.findIndex((p) => p.out === page.out);
  return {
    prev: index > 0 ? list[index - 1] : null,
    next: index >= 0 && index < list.length - 1 ? list[index + 1] : null
  };
}

/* ------------------------------------------------------------------ */
/* Layout                                                             */
/* ------------------------------------------------------------------ */

function layout(page, body, options = {}) {
  const rootRel = path.posix.relative(path.posix.dirname(page.out), '.');
  const root = rootRel === '' ? '' : rootRel;
  const base = root === '' ? '' : root + '/';
  const asset = (file) => base + 'assets/' + file;
  const canHome = relHref(page.out, home.out);
  const { prev, next } = neighbours(page);
  const canonical = `https://moh0f2z.github.io/broken-access-control-lab/${page.out}`;
  const docTitle =
    page.title === ACADEMY
      ? `${ACADEMY} — From Web Security Fundamentals to Advanced Authorization Testing`
      : `${page.title} · ${ACADEMY}`;

  const pager = [];
  const prevLink = prev
    ? `<a class="pager-prev" href="${relHref(page.out, prev.out)}"><span>Previous</span><strong>${escapeHtml(prev.nav)}</strong></a>`
    : '<span></span>';
  const nextLink = next
    ? `<a class="pager-next${prev ? '' : ' only'}" href="${relHref(page.out, next.out)}"><span>Next</span><strong>${escapeHtml(next.nav)}</strong></a>`
    : '<span></span>';
  if (prev || next) pager.push(prevLink, nextLink);

  const edit = page.src
    ? `<a class="edit-link" href="${REPO}/blob/master/${page.src}" target="_blank" rel="noopener noreferrer">Edit this page on GitHub</a>`
    : '';

  const mermaid = body.includes('class="mermaid"');

  return `<!doctype html>
<html lang="en" data-root="${root}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(docTitle)}</title>
<meta name="description" content="${escapeHtml(page.description || 'Broken Access Control Academy — from web security fundamentals to advanced authorization testing.')}">
<meta name="theme-color" content="#060a11">
<meta name="author" content="Broken Access Control Academy">
<meta property="og:type" content="website">
<meta property="og:title" content="${escapeHtml(docTitle)}">
<meta property="og:description" content="${escapeHtml(page.description || 'An open-source academy for broken access control, IDOR/BOLA, business logic flaws and secure authorization.')}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="https://moh0f2z.github.io/broken-access-control-lab/assets/logo.svg">
<meta name="twitter:card" content="summary">
<link rel="canonical" href="${canonical}">
<link rel="icon" href="${asset('logo.svg')}" type="image/svg+xml">
<link rel="stylesheet" href="${asset('styles.css')}">
</head>
<body>
<a class="skip-link" href="#content">Skip to content</a>
<header class="topbar">
  <button class="icon-btn menu-btn" id="menu-btn" type="button" aria-label="Open navigation" aria-expanded="false">${ICON.menu}</button>
  <a class="brand" href="${canHome}">
    <span class="brand-mark">BAC</span>
    <span class="brand-text"><strong>Broken Access Control</strong><em>Academy</em></span>
  </a>
  <div class="topbar-spacer"></div>
  <button class="search-btn" id="search-btn" type="button" aria-label="Search the academy">
    ${ICON.search}<span class="search-label">Search</span><kbd>/</kbd>
  </button>
  <a class="icon-btn" href="${REPO}" target="_blank" rel="noopener noreferrer" aria-label="Repository on GitHub">${ICON.github}</a>
</header>
<div class="scrim" id="scrim"></div>
<div class="layout">
  <aside class="sidebar" id="sidebar" aria-label="Course navigation">
    <div class="sidebar-inner">
      ${renderSidebar(page)}
      <div class="nav-section sidebar-foot">
        <p class="nav-title">About</p>
        <a class="nav-link" href="${relHref(page.out, 'project/readme.html')}">Repository &amp; setup</a>
        <a class="nav-link" href="${REPO}" target="_blank" rel="noopener noreferrer">Source on GitHub</a>
        <p class="sidebar-note">Educational use only.<br>Never deploy the vulnerable app publicly.</p>
      </div>
    </div>
  </aside>
  <main class="main" id="content">
    <div class="content">
      ${options.breadcrumb === false ? '' : `<nav class="breadcrumb" aria-label="Breadcrumb"><a href="${canHome}">Academy</a><span>/</span><a href="${relHref(page.out, sortedSection(page.section)[0].out)}">${escapeHtml(page.sectionTitle)}</a></nav>`}
      ${body}
      ${pager.length ? `<nav class="pager" aria-label="Chapter navigation">${pager.join('')}</nav>` : ''}
      <footer class="content-foot">
        ${edit}
        <p>Broken Access Control Academy · Educational use only · Fictional data.</p>
      </footer>
    </div>
  </main>
</div>
<div class="search-overlay" id="search-overlay" hidden>
  <div class="search-panel" role="dialog" aria-modal="true" aria-label="Search the academy">
    <div class="search-input-row">
      ${ICON.search}
      <input id="search-input" type="search" placeholder="Search lessons, modules, topics…" autocomplete="off" spellcheck="false">
      <button class="icon-btn" id="search-close" type="button" aria-label="Close search">${ICON.close}</button>
    </div>
    <div class="search-results" id="search-results"><p class="search-hint">Type to search ${pages.length} pages. Use ↑ ↓ and Enter.</p></div>
    <div class="search-foot"><span>Press <kbd>Esc</kbd> to close</span><span>${pages.length} pages indexed</span></div>
  </div>
</div>
<footer class="site-foot">
  <div><strong>${ACADEMY}</strong> — From Web Security Fundamentals to Advanced Authorization Testing</div>
  <div class="site-foot-links"><a href="${relHref(page.out, 'project/readme.html')}">Documentation</a><a href="${REPO}" target="_blank" rel="noopener noreferrer">GitHub</a><a href="${relHref(page.out, 'labs/index.html')}">Labs</a></div>
</footer>
<script src="${asset('app.js')}" defer></script>
${mermaid ? '<script type="module">import mermaid from "https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs";mermaid.initialize({startOnLoad:true,theme:"dark",securityLevel:"strict",themeVariables:{background:"#0b1220",primaryColor:"#122033",primaryTextColor:"#e8eef8",primaryBorderColor:"#2b4160",lineColor:"#4b6b8f",secondaryColor:"#16283f",tertiaryColor:"#0e1726",fontFamily:"ui-sans-serif, system-ui, sans-serif"}});</script>' : ''}
</body>
</html>`;
}

function articleHead(page) {
  const minutes = page.time ? `${page.time} min read` : '';
  return `<header class="page-head">
  <p class="eyebrow">${escapeHtml(page.sectionTitle)}</p>
  <h1>${escapeHtml(page.title)}</h1>
  <p class="page-meta">${minutes}${minutes ? ' · ' : ''}Updated from the repository source</p>
</header>`;
}

/* ------------------------------------------------------------------ */
/* Custom pages                                                       */
/* ------------------------------------------------------------------ */

function heroCode() {
  return hljs.highlight(
    `// The guard reads the path one way; the router reads it another.\napp.get('/api/v5/users/:id', requireAuth, (req, res) => {\n  const id = Number(req.params.id);\n  if (id !== req.user.id) return res.status(403).end(); // too late\n  res.json(findUser(id));\n});`,
    { language: 'js', ignoreIllegals: true }
  ).value;
}

function renderHome() {
  const pathCards = [
    {
      level: 'Beginner',
      title: 'Foundations',
      href: relHref(home.out, sortedSection('beginner')[0].out),
      count: '6 chapters + exercises',
      text: 'Web security basics, authentication vs authorization, access control models, BOLA and HTTP fundamentals.',
      topics: ['Authentication vs authorization', 'Access control models', 'IDOR & BOLA', 'HTTP for testers']
    },
    {
      level: 'Intermediate',
      title: 'Broken Access Control',
      href: relHref(home.out, sortedSection('intermediate')[0].out),
      count: `21 chapters + ${lessons} lab lessons`,
      text: 'Parser differentials, path normalization, API versions, parameter pollution, MFLAC, mass assignment and multi-tenancy.',
      topics: ['Path normalization', 'API version downgrade', 'HPP & JSON pollution', 'MFLAC & mass assignment']
    },
    {
      level: 'Advanced',
      title: 'Business Logic',
      href: relHref(home.out, sortedSection('advanced')[0].out),
      count: '17 chapters + capstone',
      text: 'State machines, price tampering, races, TOCTOU, double spending, quota logic and chained authorization flaws.',
      topics: ['Workflow bypass', 'Race conditions', 'Privilege escalation', 'Chaining flaws']
    }
  ];

  const moduleCards = sortedSection('labs')
    .filter((p) => p.section === 'labs' && !p.lesson && p !== labsHome)
    .sort((a, b) => a.groupOrder - b.groupOrder)
    .map((p) => {
      const lessonsForModule = findLessons(p);
      return `<article class="module-card">
        <p class="module-num">${escapeHtml(String(p.groupOrder).padStart(2, '0'))}</p>
        <h3><a href="${relHref(home.out, p.out)}">${escapeHtml(p.title.replace(/^Module \d+\s*[—–-]\s*/, ''))}</a></h3>
        <p>${escapeHtml(p.description || moduleBlurb(p))}</p>
        <div class="module-links">${lessonsForModule
          .map((l) => `<a href="${relHref(home.out, l.out)}">${escapeHtml(l.nav)}</a>`)
          .join('')}</div>
      </article>`;
    })
    .join('\n');

  return `<section class="hero">
  <div class="hero-copy">
    <p class="eyebrow">Open-source security education</p>
    <h1>Broken Access Control <span>Academy</span></h1>
    <p class="hero-sub">From Web Security Fundamentals to Advanced Authorization Testing</p>
    <p class="hero-lead">A complete, hands-on curriculum for the vulnerability class that dominates modern web applications. Learn the theory, reproduce the flaw in a deliberately vulnerable Express.js lab, then verify the fix in a hardened reference implementation.</p>
    <div class="hero-actions">
      <a class="btn primary" href="${relHref(home.out, 'start/course-introduction.html')}">Start the course ${ICON.arrow}</a>
      <a class="btn ghost" href="${relHref(home.out, 'labs/index.html')}">Explore the labs</a>
    </div>
    <dl class="stats">
      <div><dt>${pages.length}</dt><dd>pages &amp; lessons</dd></div>
      <div><dt>${chapters}</dt><dd>graded chapters</dd></div>
      <div><dt>${modules}</dt><dd>lab modules</dd></div>
      <div><dt>${lessons}</dt><dd>exploit lessons</dd></div>
    </dl>
  </div>
  <div class="hero-art" aria-hidden="true">
    <div class="terminal">
      <div class="terminal-bar"><span></span><span></span><span></span><em>authorization.js</em></div>
      <pre><code class="hljs language-js">${heroCode()}</code></pre>
      <div class="terminal-note"><span class="dot bad"></span> request allowed — wrong object returned</div>
    </div>
  </div>
</section>

<div class="callout warn home-warning">
  <strong>Lab safety.</strong> The practical applications are intentionally vulnerable. Run them on localhost only and never publish their endpoints. This site is static: the vulnerable code is not deployed here.
</div>

<section class="home-section" id="learning-paths">
  <div class="section-head"><p class="eyebrow">Structured progression</p><h2>Three learning paths</h2><p>Each path builds on the previous one. Chapters include explanations, vulnerable code, real HTTP transcripts, root-cause analysis, secure code and exercises.</p></div>
  <div class="path-grid">
    ${pathCards
      .map(
        (card) => `<article class="path-card">
      <p class="path-level">${card.level}</p>
      <h3>${card.title}</h3>
      <p class="path-count">${card.count}</p>
      <p>${card.text}</p>
      <ul>${card.topics.map((t) => `<li>${t}</li>`).join('')}</ul>
      <a class="text-link" href="${card.href}">Open the path ${ICON.arrow}</a>
    </article>`
      )
      .join('')}
  </div>
</section>

<section class="home-section">
  <div class="section-head"><p class="eyebrow">Beyond the core paths</p><h2>Learn the supporting skills</h2></div>
  <div class="feature-grid">
    <a class="feature-card" href="${relHref(home.out, 'javascript/javascript-security-fundamentals.html')}"><h3>JavaScript security fundamentals</h3><p>Coercion, parsing, async behaviour, prototype risk, Express middleware order and SQL parameterization — the language knowledge that makes parser differentials obvious.</p><span>Read the chapter ${ICON.arrow}</span></a>
    <a class="feature-card" href="${relHref(home.out, 'request-analysis/practical-request-analysis-handbook.html')}"><h3>Practical request analysis</h3><p>A two-account, one-variable manual testing method for Burp Suite and other proxies. Capture, replay, compare, and document authorization decisions.</p><span>Open the handbook ${ICON.arrow}</span></a>
    <a class="feature-card" href="${relHref(home.out, 'instructor/guide.html')}"><h3>Instructor guide</h3><p>Teaching order, live demos, discussion questions and assessment guidance for a ten-session course or a two-week intensive.</p><span>Instructor material ${ICON.arrow}</span></a>
    <a class="feature-card" href="${relHref(home.out, 'student/workbook.html')}"><h3>Student workbook</h3><p>Questions, request logs and answer spaces for every level, designed to be used alongside the running lab.</p><span>Student workbook ${ICON.arrow}</span></a>
  </div>
</section>

<section class="home-section">
  <div class="section-head"><p class="eyebrow">Same routes, different decisions</p><h2>Why this lab is different</h2><p>Most courses stop at "never trust the client". This one shows how two layers can disagree about <em>which object</em> is being addressed — and how to prove it with requests.</p></div>
  <div class="compare-grid">
    <div class="compare-card bad"><h3>Vulnerable app :3000</h3><ul><li>Guard attached to one route variant</li><li>First/last parameter disagreement</li><li>Identity accepted from a header</li><li>Wallet can be spent twice</li></ul></div>
    <div class="compare-card good"><h3>Secure app :3001</h3><ul><li>Deny-by-default centralized policy</li><li>Canonical parsing and strict types</li><li>Identity only from the session</li><li>Atomic state transitions</li></ul></div>
  </div>
</section>

<section class="home-section" id="practical-labs">
  <div class="section-head"><p class="eyebrow">Hands-on</p><h2>Practical lab modules</h2><p>Eleven route families, ${lessons} exploit lessons, and paired vulnerable/secure implementations. Every lesson ends with a reproducible request and a regression test.</p></div>
  <div class="module-grid">${moduleCards}</div>
  <p class="center"><a class="btn ghost" href="${relHref(home.out, 'labs/index.html')}">Open the full lab index</a></p>
</section>

<section class="home-section run-local" id="run-locally">
  <div class="section-head"><p class="eyebrow">Local only</p><h2>Run the labs on your machine</h2><p>The academy is static; the vulnerable applications run locally so nobody can attack a shared deployment.</p></div>
  <div class="split">
    <div>
      <ol class="steps">
        <li><strong>Clone the repository</strong><br><code>git clone https://github.com/moh0f2z/broken-access-control-lab.git</code></li>
        <li><strong>Install dependencies</strong><br><code>npm install</code></li>
        <li><strong>Start the vulnerable lab</strong><br><code>npm start</code> → <code>http://localhost:3000</code></li>
        <li><strong>Start the secure reference</strong><br><code>npm run start:secure</code> → <code>http://localhost:3001</code></li>
        <li><strong>Run the regression suites</strong><br><code>npm test</code> → 86 assertions</li>
      </ol>
      <p class="muted">Docker: <code>docker compose up --build</code> binds both apps to <code>127.0.0.1</code>.</p>
    </div>
    <pre class="mini-terminal"><code># Terminal 1 — intentionally vulnerable
npm start

# Terminal 2 — hardened reference
npm run start:secure

# Terminal 3 — verify behaviour
npm test</code></pre>
  </div>
</section>`;
}

function moduleBlurb(page) {
  const key = 'Module ' + String(page.groupOrder).padStart(2, '0');
  const map = {
    'Module 01': 'Object-level authorization on direct object references.',
    'Module 02': 'Trailing slashes, duplicate separators and encoded paths.',
    'Module 03': 'Old versions and unguarded route variants.',
    'Module 04': 'Duplicate query parameters and first/last disagreement.',
    'Module 05': 'Numeric coercion, prefixes, arrays and nested identifiers.',
    'Module 06': 'Authorization attached to a verb instead of an operation.',
    'Module 07': 'Proxy rewrite headers and client-supplied identity.',
    'Module 08': 'Missing function-level checks and case-sensitive routing.',
    'Module 09': 'Duplicate JSON keys and parser disagreement.',
    'Module 10': 'Workflow, price, roles, ownership, races and quotas.',
    'Module 11': 'Gateway spoofing and chained BOLA in aggregate reports.'
  };
  return map[key] || 'A reproducible authorization failure with a paired fix.';
}

function findLessons(modulePage) {
  return pages
    .filter((p) => p.section === 'labs' && p.lesson && p.group === modulePage.group)
    .sort((a, b) => path.posix.basename(a.out).localeCompare(path.posix.basename(b.out)));
}

function renderLabsHome() {
  const modulePages = sortedSection('labs')
    .filter((p) => !p.lesson && p !== labsHome)
    .sort((a, b) => a.groupOrder - b.groupOrder);

  const rows = modulePages
    .map((p) => {
      const lessonLinks = findLessons(p)
        .map((l) => `<a href="${relHref(labsHome.out, l.out)}">${escapeHtml(l.nav)}</a>`)
        .join(' ');
      return `<tr>
        <td>${escapeHtml(String(p.groupOrder).padStart(2, '0'))}</td>
        <td><a href="${relHref(labsHome.out, p.out)}"><strong>${escapeHtml(p.title.replace(/^Module \d+\s*[—–-]\s*/, ''))}</strong></a><br><span class="muted">${escapeHtml(moduleBlurb(p))}</span></td>
        <td class="lesson-cell">${lessonLinks || '<span class="muted">Overview only</span>'}</td>
      </tr>`;
    })
    .join('\n');

  return `<header class="page-head">
  <p class="eyebrow">Practical Labs</p>
  <h1>Practical Labs</h1>
  <p class="page-meta">11 modules · ${lessons} exploit lessons · paired vulnerable and secure implementations</p>
</header>

<div class="callout danger">
  <strong>Intentionally vulnerable software.</strong> Both applications use fictional in-memory data, but the code contains real vulnerabilities. Run them on <code>localhost</code> only. Do not deploy the vulnerable app to a public host, a shared environment, or the internet.
</div>

<p>Every module exposes the same route family in two applications. The vulnerable app is the demonstration target; the secure app shows the corrected authorization decision. The lessons follow a fixed structure: concept, normal request, vulnerable code, line-by-line explanation, live HTTP transcript, root cause, secure code and an exercise.</p>

<h2 id="lab-architecture">Lab architecture</h2>
<div class="arch-grid">
  <div class="arch-card"><h3>Vulnerable app</h3><p><code>vulnerable-app/</code> · port <code>3000</code></p><p>Deliberately weak authorization. Used to demonstrate each flaw.</p></div>
  <div class="arch-card"><h3>Secure reference</h3><p><code>secure-app/</code> · port <code>3001</code></p><p>Deny-by-default policy, canonical parsing and ownership checks.</p></div>
  <div class="arch-card"><h3>Shared store</h3><p><code>database/store.js</code></p><p>Ten fictional users, wallets, orders, documents and projects. Resets on restart.</p></div>
  <div class="arch-card"><h3>Tests</h3><p><code>tests/</code></p><p>86 assertions across both apps. The vulnerable suite asserts the bad behaviour.</p></div>
</div>

<h2 id="demo-accounts">Demo accounts</h2>
<p>These are fictional, hard-coded lab accounts — not production credentials. Passwords follow the pattern <code>&lt;username&gt;123</code>; bearer tokens follow <code>token-&lt;username&gt;</code>.</p>
<table>
<thead><tr><th>User</th><th>ID</th><th>Role</th><th>Password</th></tr></thead>
<tbody>
<tr><td>Alice</td><td>10</td><td>user</td><td><code>alice123</code></td></tr>
<tr><td>Bob</td><td>9</td><td>user</td><td><code>bob123</code></td></tr>
<tr><td>Charlie</td><td>1</td><td>admin</td><td><code>charlie123</code></td></tr>
<tr><td>Dana</td><td>4</td><td>user</td><td><code>dana123</code></td></tr>
<tr><td>Eve</td><td>5</td><td>user</td><td><code>eve123</code></td></tr>
</tbody>
</table>

<h2 id="module-index">Module index</h2>
<div class="table-wrap"><table class="module-table">
<thead><tr><th>#</th><th>Module</th><th>Lessons</th></tr></thead>
<tbody>${rows}</tbody>
</table></div>

<h2 id="run-locally">Run locally</h2>
<div class="code-block"><div class="code-head"><span class="code-lang">bash</span><button class="code-copy" type="button">Copy</button></div><pre><code class="hljs language-bash">git clone https://github.com/moh0f2z/broken-access-control-lab.git
cd broken-access-control-lab
npm install
npm start            # vulnerable lab: http://localhost:3000
npm run start:secure # hardened app:   http://localhost:3001
npm test             # 86 regression assertions</code></pre></div>
<p>Or use Docker Compose, which deliberately binds both ports to the loopback interface:</p>
<div class="code-block"><div class="code-head"><span class="code-lang">bash</span><button class="code-copy" type="button">Copy</button></div><pre><code class="hljs language-bash">docker compose up --build
# http://127.0.0.1:3000 (vulnerable)
# http://127.0.0.1:3001 (secure)</code></pre></div>

<h2 id="deployment">Deployment guidance</h2>
<div class="callout warn">
  <strong>GitHub Pages cannot run Node.js.</strong> This academy site is static. The Express labs require a Node process, persistent sessions and an isolated network. Keep them on localhost, a private lab VLAN, or an access-controlled training environment. If you must host them remotely, require authentication at the edge, bind to a private network, and obtain explicit approval first.
</div>
<p>The repository includes a <code>Dockerfile</code> and <code>docker-compose.yml</code> for local use. See <a href="${relHref(labsHome.out, 'project/readme.html')}">the repository guide</a> for the security model and the full route inventory.</p>`;
}

/* ------------------------------------------------------------------ */
/* Search index                                                       */
/* ------------------------------------------------------------------ */

function buildSearchIndex() {
  return pages
    .map((p) => {
      let text = '';
      if (p.markdown) {
        text = plainText(p.markdown).slice(0, 2200);
      } else if (p.custom === 'home') {
        text = 'Broken Access Control Academy course introduction beginner intermediate advanced learning paths practical labs business logic JavaScript security instructor guide student workbook';
      } else {
        text = 'Practical labs intentionally vulnerable Express applications demo accounts local setup Docker deployment guidance IDOR BOLA MFLAC business logic';
      }
      return {
        t: p.title,
        n: p.nav,
        u: p.out,
        s: p.sectionTitle,
        h: p.headings.slice(0, 18),
        x: text
      };
    })
    .sort((a, b) => a.t.localeCompare(b.t));
}

/* ------------------------------------------------------------------ */
/* Build                                                              */
/* ------------------------------------------------------------------ */

function build() {
  fs.rmSync(OUT, { recursive: true, force: true });
  ensureDir(OUT);

  // Copy hand-written assets.
  ensureDir(path.join(OUT, 'assets'));
  for (const file of ['styles.css', 'app.js', 'logo.svg']) {
    fs.copyFileSync(path.join(WEBSITE, 'assets', file), path.join(OUT, 'assets', file));
  }

  // Render Markdown pages first so image copying is complete.
  const rendered = new Map();
  for (const page of found) {
    rendered.set(page.out, renderMarkdown(page));
  }

  for (const page of pages) {
    let article;
    if (page.custom === 'home') {
      article = renderHome();
    } else if (page.custom === 'labs') {
      article = renderLabsHome();
    } else {
      const html = rendered.get(page.out);
      const mermaid = html.includes('class="mermaid"');
      article = `${articleHead(page)}<article class="prose${mermaid ? ' has-mermaid' : ''}">${html}</article>`;
    }

    const body =
      page.custom === 'home'
        ? article
        : page.custom === 'labs'
          ? article
          : article;

    write(page.out, layout(page, body, { breadcrumb: page.custom !== 'home' }));
  }

  // Search index and static extras.
  write('assets/search-index.json', JSON.stringify(buildSearchIndex()));
  write('.nojekyll', '');

  write(
    'robots.txt',
    'User-agent: *\nAllow: /\nSitemap: https://moh0f2z.github.io/broken-access-control-lab/sitemap.xml\n'
  );

  const urls = pages
    .map((p) => `  <url><loc>https://moh0f2z.github.io/broken-access-control-lab/${p.out}</loc></url>`)
    .join('\n');
  write(
    'sitemap.xml',
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
  );

  write(
    '404.html',
    layout(
      {
        title: 'Page not found',
        nav: 'Not found',
        section: 'start',
        sectionTitle: 'Start Here',
        out: '404.html',
        order: 999,
        time: 1,
        headings: []
      },
      `<header class="page-head"><p class="eyebrow">404</p><h1>Page not found</h1></header>
       <p class="prose">The page you asked for is not part of the academy. Use the search or return to the <a href="index.html">homepage</a>.</p>`,
      { breadcrumb: false }
    )
  );

  const totalFiles = countFiles(OUT);
  console.log(`Built ${pages.length} pages into site/ (${totalFiles} files, ${copied.size} images copied).`);
}

function countFiles(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    total += entry.isDirectory() ? countFiles(path.join(dir, entry.name)) : 1;
  }
  return total;
}

build();
