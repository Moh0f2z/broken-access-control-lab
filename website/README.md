# Academy website

The public academy is a fully static site generated from the Markdown already in
this repository. There is no second copy of the curriculum to maintain: the
Markdown files are the source of truth.

- **Generator:** [`build.js`](build.js) (Node.js, `marked` + `highlight.js`)
- **Output:** `../site/` (generated, not committed)
- **Theme and client behaviour:** [`assets/`](assets/)
- **Preview server:** [`serve.js`](serve.js)
- **Link checker:** [`check-links.js`](check-links.js)

## Commands

```bash
npm run site:build   # generate ../site
npm run site:serve   # preview at http://127.0.0.1:4173
npm run site:check   # verify every internal link and anchor
```

## What the generator does

1. Discovers every Markdown file in the repository (excluding `node_modules`,
   `site`, `.github`, and this directory).
2. Assigns each file to a section: Start Here, Beginner, Intermediate,
   Advanced, JavaScript, Request Analysis, Practical Labs, Exercises,
   Instructor, Student Workbook, Reference, and Project.
3. Renders Markdown to HTML with:
   - heading IDs and hover anchors,
   - tables, task lists and inline HTML,
   - server-side syntax highlighting for `js`, `http`, `bash`, `json`, `sql`,
     and the other languages used in the curriculum,
   - Mermaid diagrams rendered in the browser from code blocks.
4. Rewrites relative `.md` links to the generated `.html` pages and copies
   referenced screenshots into `site/assets/repo/`.
5. Produces a sidebar, breadcrumb, previous/next navigation, search index,
   404 page, `sitemap.xml`, and `robots.txt`.
6. Writes the result to `../site/`.

## Deployment

[`.github/workflows/pages.yml`](../.github/workflows/pages.yml) runs on every
push to `master`:

1. installs dependencies with `npm ci`,
2. runs the 86 lab regression tests,
3. builds the site,
4. checks every internal link,
5. uploads the `site/` artifact and deploys it with GitHub Pages.

GitHub Pages must be configured with **Source: GitHub Actions**. No generated
HTML is committed, so the repository stays clean and Git history is preserved.

## Editing content

- Edit or add Markdown anywhere in the repository. New files are picked up
  automatically and classified by path.
- If you add a new section, update `SECTION_DEFS` in `build.js`.
- If you add a Module or Lesson, keep the existing `modules/<number>-<slug>/`
  layout so it lands in the Practical Labs navigation group.
- Run `npm run site:build && npm run site:check` before pushing.

## Search

`build.js` writes `site/assets/search-index.json` with each page title, section,
headings, and a text excerpt. The search UI is vanilla JavaScript with no
external dependency. Press `/` or `Ctrl/Cmd+K` to open it.

## Mermaid diagrams

`mermaid@11` is loaded from jsDelivr only on pages that contain a `mermaid` code
block. Diagrams render client-side with the dark theme. If the CDN is blocked,
the diagram source remains visible as text.

## Custom domain

No custom domain is configured yet, so no `CNAME` file is generated. To attach a
subdomain later:

1. Create a `CNAME` file in the site output (for example
   `academy.example.com`) and commit it as part of the build, or set the custom
   domain in **Settings → Pages**.
2. Add a DNS `CNAME` record for the subdomain pointing to
   `moh0f2z.github.io`.
3. Wait for DNS propagation, then enable **Enforce HTTPS** in Pages settings.

Do not put a custom domain in the repository until the DNS records exist and
the domain is owned by the project maintainer.

## Security

The generated site is static and contains no backend. The intentionally
vulnerable Express applications are **not** deployed by this workflow. See the
[Dockerfile](../Dockerfile) and [docker-compose.yml](../docker-compose.yml) for
local-only execution; both bind to `127.0.0.1`.
