'use strict';

/* Broken Access Control Academy — client-side behaviour.
   No frameworks, no tracking. */

(function () {
  const root = document.documentElement.getAttribute('data-root') || '';
  const base = root ? root + '/' : '';
  const body = document.body;
  const menuBtn = document.getElementById('menu-btn');
  const scrim = document.getElementById('scrim');
  const sidebar = document.getElementById('sidebar');

  /* ---------------------------------------------------------------- */
  /* Mobile navigation                                                */
  /* ---------------------------------------------------------------- */

  function setNav(open) {
    body.classList.toggle('nav-open', open);
    if (menuBtn) menuBtn.setAttribute('aria-expanded', String(open));
  }

  if (menuBtn) {
    menuBtn.addEventListener('click', () => setNav(!body.classList.contains('nav-open')));
  }
  if (scrim) scrim.addEventListener('click', () => setNav(false));
  if (sidebar) {
    sidebar.addEventListener('click', (event) => {
      if (event.target.closest('a') && window.innerWidth <= 900) setNav(false);
    });
  }
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setNav(false);
  });

  const activeLink = sidebar && sidebar.querySelector('.nav-link.active');
  if (activeLink && activeLink.scrollIntoView) {
    const rect = activeLink.getBoundingClientRect();
    if (rect.top < 0 || rect.bottom > window.innerHeight) {
      activeLink.scrollIntoView({ block: 'center' });
    }
  }

  /* ---------------------------------------------------------------- */
  /* Copy code buttons                                                */
  /* ---------------------------------------------------------------- */

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise((resolve, reject) => {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand('copy') ? resolve() : reject(new Error('copy failed'));
      } catch (error) {
        reject(error);
      } finally {
        document.body.removeChild(area);
      }
    });
  }

  document.addEventListener('click', (event) => {
    const button = event.target.closest('.code-copy');
    if (!button) return;
    const block = button.closest('.code-block');
    const code = block && block.querySelector('pre code');
    if (!code) return;
    const text = code.textContent;
    copyText(text).then(
      () => {
        const original = button.textContent;
        button.textContent = 'Copied';
        button.classList.add('copied');
        window.setTimeout(() => {
          button.textContent = original;
          button.classList.remove('copied');
        }, 1600);
      },
      () => {
        button.textContent = 'Select manually';
        window.setTimeout(() => {
          button.textContent = 'Copy';
        }, 1800);
      }
    );
  });

  /* ---------------------------------------------------------------- */
  /* Search                                                           */
  /* ---------------------------------------------------------------- */

  const overlay = document.getElementById('search-overlay');
  const input = document.getElementById('search-input');
  const results = document.getElementById('search-results');
  const searchBtn = document.getElementById('search-btn');
  const closeBtn = document.getElementById('search-close');

  let index = null;
  let indexPromise = null;
  let items = [];
  let active = -1;
  let lastFocus = null;

  function loadIndex() {
    if (!indexPromise) {
      indexPromise = fetch(base + 'assets/search-index.json', { cache: 'force-cache' })
        .then((response) => {
          if (!response.ok) throw new Error('search index unavailable');
          return response.json();
        })
        .then((data) => {
          index = data;
          return data;
        })
        .catch(() => {
          indexPromise = null;
          return [];
        });
    }
    return indexPromise;
  }

  function normalize(value) {
    return String(value || '').toLowerCase();
  }

  function score(entry, terms) {
    const title = normalize(entry.t + ' ' + entry.n);
    const headings = normalize((entry.h || []).join(' '));
    const text = normalize(entry.x);
    let total = 0;
    for (const term of terms) {
      let termScore = 0;
      if (title.includes(term)) termScore += 18;
      if (headings.includes(term)) termScore += 9;
      if (text.includes(term)) termScore += 3;
      if (!termScore) return 0;
      total += termScore;
    }
    if (title.startsWith(terms[0])) total += 10;
    return total;
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function highlight(value, terms) {
    let html = escapeHtml(value);
    for (const term of terms) {
      if (term.length < 2) continue;
      const safe = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      html = html.replace(new RegExp('(' + safe + ')', 'ig'), '<mark>$1</mark>');
    }
    return html;
  }

  function snippet(entry, terms) {
    const text = entry.x || '';
    const haystack = normalize(text);
    let at = -1;
    for (const term of terms) {
      const found = haystack.indexOf(term);
      if (found >= 0 && (at < 0 || found < at)) at = found;
    }
    if (at < 0) return escapeHtml(text.slice(0, 140));
    const start = Math.max(0, at - 50);
    const end = Math.min(text.length, at + 120);
    return (start > 0 ? '… ' : '') + highlight(text.slice(start, end), terms) + (end < text.length ? ' …' : '');
  }

  function render(query) {
    const terms = normalize(query).split(/\s+/).filter(Boolean);
    active = -1;
    if (!terms.length) {
      items = [];
      results.innerHTML =
        '<p class="search-hint">Type to search ' +
        (index ? index.length : 'all') +
        ' pages. Use ↑ ↓ and Enter.</p>';
      return;
    }
    const matches = (index || [])
      .map((entry) => ({ entry, value: score(entry, terms) }))
      .filter((hit) => hit.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 20);
    items = matches.map((hit) => hit.entry);
    if (!items.length) {
      results.innerHTML = '<p class="search-hint">No pages match “' + escapeHtml(query) + '”. Try “IDOR”, “race”, “JWT” or “instructor”.</p>';
      return;
    }
    results.innerHTML = items
      .map(
        (entry, i) =>
          '<a class="search-result" data-index="' +
          i +
          '" href="' +
          escapeHtml(base + entry.u) +
          '"><span class="sr-title">' +
          highlight(entry.t, terms) +
          '</span><span class="sr-meta">' +
          escapeHtml(entry.s) +
          '</span><span class="sr-snippet">' +
          snippet(entry, terms) +
          '</span></a>'
      )
      .join('');
  }

  function setActive(next) {
    const nodes = results.querySelectorAll('.search-result');
    if (!nodes.length) return;
    active = (next + nodes.length) % nodes.length;
    nodes.forEach((node, i) => node.classList.toggle('active', i === active));
    nodes[active].scrollIntoView({ block: 'nearest' });
  }

  function openSearch() {
    if (!overlay) return;
    lastFocus = document.activeElement;
    overlay.hidden = false;
    body.style.overflow = 'hidden';
    loadIndex().then(() => {
      if (index && !input.value) render('');
    });
    window.setTimeout(() => input && input.focus(), 30);
  }

  function closeSearch() {
    if (!overlay) return;
    overlay.hidden = true;
    body.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  if (searchBtn) searchBtn.addEventListener('click', openSearch);
  if (closeBtn) closeBtn.addEventListener('click', closeSearch);
  if (overlay) {
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) closeSearch();
    });
  }
  if (input) {
    input.addEventListener('input', () => render(input.value));
    input.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActive(active + 1);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActive(active - 1);
      } else if (event.key === 'Enter') {
        const nodes = results.querySelectorAll('.search-result');
        if (active >= 0 && nodes[active]) {
          nodes[active].click();
        } else if (nodes[0]) {
          nodes[0].click();
        }
      }
    });
  }

  document.addEventListener('keydown', (event) => {
    const target = event.target;
    const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
    if ((event.key === '/' && !typing) || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k')) {
      event.preventDefault();
      openSearch();
    } else if (event.key === 'Escape' && overlay && !overlay.hidden) {
      closeSearch();
    }
  });
})();
