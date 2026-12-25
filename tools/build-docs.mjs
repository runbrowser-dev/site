// Renders content/*.md into docs/*.html.
//
// The output is committed rather than built at deploy time, deliberately: the
// Cloudflare project serves static assets with no build step, and that
// pipeline is proven. Adding an install-and-build to it would put the whole
// site behind a toolchain that can break, to save a command nobody runs often.
//
// Regenerate after editing anything in content/:
//
//   npm run docs
//
// Source of truth for this content is the platform repo's docs/ directory:
//
//   npm run sync -- ../platform
//
// Everything possible happens at build time — syntax highlighting, the search
// index, anchors, the table of contents. Docs should render instantly and stay
// readable with JavaScript off; the only client-side script is search and
// copy-to-clipboard, and both degrade to nothing.

import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs'
import { join, basename } from 'node:path'
import { execFileSync } from 'node:child_process'
import { marked } from 'marked'
import Prism from 'prismjs'
import loadLanguages from 'prismjs/components/index.js'

loadLanguages(['typescript', 'javascript', 'json', 'bash', 'diff', 'python', 'yaml'])

const CONTENT = 'content'
const OUT = 'docs'

// The whole menu, in reading order. It drives the sidebar, the "next page"
// link, the front page of the docs and llms.txt, so a page is described once.
const MENU = [
  ['Start', [
    ['quickstart', 'Quickstart', 'Your first check, in three steps.'],
    ['concepts', 'How it works', 'What AI does once, and what happens after.'],
    ['guide-checks', 'Checks', 'Writing a good task, reading results, suites and alerts.'],
    ['guide-sign-in', 'Behind a login', 'One check signs in, the others start signed in.'],
  ]],
  ['In your build', [
    ['guide-github-actions', 'GitHub Actions', 'Fail the job when a check fails.'],
    ['guide-azure-devops', 'Azure DevOps', 'A pipeline task, and your test plans as checks.'],
    ['guide-tunnel', 'Private sites', 'Check a site only your network can open.'],
  ]],
  ['Other tools', [
    ['guide-autopilot', 'Autopilot', 'Give a browser one task and see the evidence.'],
    ['guide-capture', 'Screenshots', 'A picture of any page, in one call.'],
    ['mcp', 'MCP server', 'A real browser for Claude, Cursor and other agents.'],
  ]],
  ['Look it up', [
    ['plans', 'Plans and limits', 'What each plan includes, and what happens past it.'],
    ['api-reference', 'API', 'Every call, with its request and answer.'],
    ['errors', 'Errors', 'What each error means and how to fix it.'],
    ['guide-device-profile', 'Our browsers', 'How they look to the sites they open.'],
  ]],
]

// What a RunBrowser account does not get (it answers 404), kept for people who
// run the platform themselves with RUNBROWSER_SURFACE=full. Customers can't use
// any of it, so it stays out of their menu and their search.
const SELF_HOSTED = [
  ['Self-hosting', [
    ['unlisted', 'Unlisted endpoints', 'Routes a RunBrowser account does not get, for deployments with RUNBROWSER_SURFACE=full.'],
    ['unlisted-api', 'Unlisted API', 'The CDP connect, sessions, REST shortcuts and /v1 primitives, with request and response shapes.'],
    ['unlisted-errors', 'Unlisted errors', 'What those routes answer when they fail.'],
    ['platform-concepts', 'Platform concepts', 'Sessions, browser-time billing, concurrency, stable sessions, the viewer and recording.'],
    ['guide-sessions', 'Sessions', 'Keeping one browser alive between connects.'],
    ['guide-viewer', 'The live viewer', 'Watching a browser while it works.'],
    ['guide-extract', 'Structured extraction', 'A URL and a JSON Schema in, structured data out.'],
    ['guide-crawling', 'Crawling a site', 'Finding and reading many pages of one site.'],
    ['recipes', 'Recipes', 'Short examples in TypeScript and Python.'],
    ['guide-sdk', 'SDKs', 'The TypeScript and Python clients.'],
    ['guide-integrations', 'LangChain and n8n', 'The LangChain tools and the n8n node.'],
  ]],
]

const pagesOf = (menu) => menu.flatMap(([, pages]) => pages)
const isSelfHosted = (slug) => pagesOf(SELF_HOSTED).some(([s]) => s === slug)

/**
 * Search tie-breaker. Several guides repeat a heading that Concepts also
 * carries, so an exact-match rule alone sends someone asking about a core
 * concept to a narrower page. The canonical pages win ties.
 */
const PAGE_WEIGHT = {
  quickstart: 1.4,
  concepts: 1.4,
  plans: 1.4,
  'api-reference': 1.3,
  errors: 1.3,
}

const escapeHtml = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * A third of the code fences in these docs carry no language. Rather than
 * chase every one upstream (they live in another repo, and new ones will
 * appear), infer it. A wrong guess costs slightly duller colours; plain grey
 * code is the most obvious "cheap docs" tell there is.
 */
function inferLang(code, declared) {
  if (declared) return declared
  const t = code.trim()
  if (/^[[{]/.test(t) && /[}\]]$/.test(t)) return 'json'
  if (/^(curl|npm|npx|docker|sudo|cd |export |make |ssh |openssl)/m.test(t)) return 'bash'
  if (/^[+-]{1,2}\s*\S/m.test(t)) return 'diff'
  if (/^\s*(def |from \S+ import|import \w+$)/m.test(t)) return 'python'
  if (/\b(import|const|await|=>|function|export)\b/.test(t)) return 'typescript'
  return ''
}

const ALIAS = { ts: 'typescript', js: 'javascript', sh: 'bash', shell: 'bash', py: 'python' }

const slugify = (s) =>
  s
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')

/** Collected per page for the table of contents and the search index. */
let headings = []

/**
 * Fence info strings may carry a tab label: ```ts tab=TypeScript
 *
 * Chosen over a `:::tabs` container because GitHub and every other markdown
 * renderer ignores the extra word and still highlights by the first one — the
 * source stays readable in the platform repo, which is where it lives.
 */
function parseInfo(info = '') {
  const parts = String(info).trim().split(/\s+/)
  const raw = parts[0] || ''
  const tab = (parts.find((p) => p.startsWith('tab=')) || '').slice(4).replace(/_/g, ' ')
  return { language: ALIAS[raw] || raw, tab }
}

function highlight(text, language) {
  return language && Prism.languages[language]
    ? Prism.highlight(text, Prism.languages[language], language)
    : escapeHtml(text)
}

/** Commands, JSON and messages wrap; code and drawings keep their columns. */
function pre(text, language) {
  const wraps = ['bash', 'json', ''].includes(language) && !/[─│└├┌]/.test(text)
  return `<pre class="language-${language}${wraps ? ' wrap' : ''}"><code>${highlight(text, language)}</code></pre>`
}

function codeBlock(text, language) {
  // The raw source rides on a data attribute so copy never has to reconstruct
  // it from highlighted markup.
  return `<div class="code-block"><div class="code-bar"><span class="code-lang">${escapeHtml(language || 'text')}</span><button class="copy" type="button" data-code="${escapeHtml(text)}">Copy</button></div>${pre(text, language)}</div>`
}

const renderer = new marked.Renderer()

renderer.code = function ({ text, lang }) {
  const { language } = parseInfo(lang)
  return codeBlock(text, inferLang(text, language))
}

// Wide tables must scroll inside their own box; letting them widen the page
// gives every paragraph a horizontal scrollbar on a phone.
renderer.table = function (token) {
  const inner = marked.Renderer.prototype.table.call(this, token)
  return `<div class="table-wrap">${inner}</div>`
}

// What a run ends with, in the colour it has everywhere else.
const RESULT = { passed: 'passed', failed: 'failed', drifted: 'failed', healed: 'asked' }

renderer.tablecell = function (token) {
  const html = marked.Renderer.prototype.tablecell.call(this, token)
  // A name stays in one piece; a message may wrap like any sentence.
  const isList = html.split('<code>').length > 2
  return html.replace(/^(<td[^>]*>)<code>([^\s<]+)<\/code>/, (_m, td, word) =>
    `${td}<code class="${RESULT[word] && !isList ? `is-${RESULT[word]}` : 'name'}">${word}</code>`,
  )
}

// A quoted sentence is an example task. One that opens in bold is a note.
renderer.blockquote = function ({ tokens }) {
  const html = this.parser.parse(tokens)
  return html.startsWith('<p><strong>')
    ? `<div class="note">${html}</div>`
    : `<blockquote>${html}</blockquote>`
}

renderer.heading = function ({ tokens, depth, text: raw }) {
  const text = this.parser.parseInline(tokens)
  // Slug and TOC label come from the raw markdown, not the parsed HTML: the
  // parsed form has already turned an apostrophe into &#39;, which would
  // escape again into visible junk and produce a "you39re" anchor.
  const plain = raw.replace(/[*`_[\]]|\(([^)]*)\)/g, '')
  const id = slugify(plain)
  if (depth === 2 || depth === 3) headings.push({ id, text: plain, depth })
  if (depth === 1) return `<h1 id="${id}">${text}</h1>\n`
  // Deep links are how one developer sends another the exact answer.
  return `<h${depth} id="${id}">${text}<a class="anchor" href="#${id}" aria-label="Link to this section">#</a></h${depth}>\n`
}

marked.setOptions({ renderer })

/**
 * Collapses runs of adjacent `tab=`-labelled fences into one tab group.
 *
 * Showing the reader their own language, and remembering which that is, is
 * the single highest-leverage thing on a quickstart page — a reader who has
 * to mentally port the one example before evaluating us often just leaves.
 */
function groupTabs(tokens) {
  const out = []
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (t.type !== 'code' || !parseInfo(t.lang).tab) {
      out.push(t)
      continue
    }
    // Gather this run, stepping over the blank lines between fences.
    const run = []
    let j = i
    while (j < tokens.length) {
      if (tokens[j].type === 'code' && parseInfo(tokens[j].lang).tab) {
        run.push(tokens[j])
        j++
      } else if (tokens[j].type === 'space' && run.length) {
        // Only skip a gap that another tab fence actually follows.
        let k = j
        while (k < tokens.length && tokens[k].type === 'space') k++
        if (tokens[k]?.type === 'code' && parseInfo(tokens[k].lang).tab) j = k
        else break
      } else break
    }
    i = j - 1

    // A lone labelled fence is just a code block; a tab bar over one tab is noise.
    if (run.length === 1) {
      const { language } = parseInfo(run[0].lang)
      out.push({ type: 'html', block: true, text: codeBlock(run[0].text, inferLang(run[0].text, language)) })
      continue
    }

    const tabs = run.map((tok) => {
      const { language, tab } = parseInfo(tok.lang)
      return { label: tab, text: tok.text, lang: inferLang(tok.text, language) }
    })
    const buttons = tabs
      .map(
        (t) =>
          `<button class="tab-btn" type="button" role="tab" aria-selected="false" data-lang="${escapeHtml(t.label)}">${escapeHtml(t.label)}</button>`,
      )
      .join('')
    // One copy button in the tab bar rather than one per panel: a second row
    // holding a lone button looks like a mistake, and copy needs JS anyway, so
    // it can live in the bar that JS also controls.
    const bar = `<div class="tab-bar" role="tablist"><div class="tab-btns">${buttons}</div><button class="copy tabs-copy" type="button" data-code="${escapeHtml(tabs[0].text)}">Copy</button></div>`
    const panels = tabs
      .map(
        (t) =>
          `<div class="tab-panel" role="tabpanel" data-lang="${escapeHtml(t.label)}" data-code="${escapeHtml(t.text)}">` +
          `<span class="panel-lang">${escapeHtml(t.label)}</span>${pre(t.text, t.lang)}</div>`,
      )
      .join('')
    out.push({ type: 'html', block: true, text: `<div class="tabs">${bar}${panels}</div>` })
  }
  return out
}

/** Lex, regroup tabbed fences, then render. */
function render(md) {
  return marked.parser(groupTabs(marked.lexer(md)))
}

/** Internal .md links point at rendered pages; extensionless, as Cloudflare serves them. */
function rewriteLinks(html) {
  return html
    .replace(/href="\.\.\/examples\/[^"]*"/g, 'href="/docs/"')
    .replace(/href="([a-z0-9-]+)\.md(#[^"]*)?"/gi, (_m, page, hash) => `href="/docs/${page}${hash || ''}"`)
    .replace(/href="\.\.\/[^"]*\.md"/g, 'href="/docs/"')
}

/**
 * The day a page's source last changed, so a reader can tell a kept page from
 * a forgotten one. A source not committed yet changed today.
 */
function lastUpdated(file) {
  const git = (...args) => execFileSync('git', [...args, '--', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  const today = new Date().toISOString().slice(0, 10)
  try {
    return git('status', '--porcelain') ? today : git('log', '-1', '--format=%cs') || today
  } catch {
    return today // not a git checkout
  }
}

function sidebarHtml(currentSlug) {
  const link = ([slug, label]) =>
    `<a${slug === currentSlug ? ' class="active" aria-current="page"' : ''} href="/docs/${slug}">${escapeHtml(label)}</a>`
  const menu = isSelfHosted(currentSlug) ? [...MENU, ...SELF_HOSTED] : MENU
  return menu
    .map(([title, pages], i) => `<span class="nav-title${i ? ' nav-title-spaced' : ''}">${title}</span>
      <div class="nav-links">
        ${pages.map(link).join('\n        ')}
      </div>`)
    .join('\n      ')
}

function layout({ title, body, slug, toc, description, updated }) {
  const order = pagesOf(isSelfHosted(slug) ? SELF_HOSTED : MENU)
  const at = order.findIndex(([s]) => s === slug)
  const [previous, next] = at < 0 ? [] : [order[at - 1], order[at + 1]]
  const pagerLink = (page, kind, label) =>
    page ? `<a class="${kind}" href="/docs/${page[0]}"><span>${label}</span>${escapeHtml(page[1])}</a>` : '<span></span>'
  const sections = toc.filter((h) => h.depth === 2)

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} — runbrowser docs</title>
<meta name="description" content="${escapeHtml(description || title + ' — runbrowser documentation.')}">
<link rel="icon" type="image/svg+xml" href="/assets/favicon.svg">
<link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32.png">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<link rel="stylesheet" href="/assets/theme.css">
<link rel="stylesheet" href="/assets/docs.css">
</head>
<body>
<header class="docs-header">
  <a class="logo" href="/docs/">
    <span class="mark"><img src="/assets/logo.svg" alt="" width="24" height="24"></span>
    <span>runbrowser <span class="logo-docs">docs</span></span>
  </a>
  <button id="search-open" class="search-trigger" type="button">
    <span>Search the docs…</span><span><kbd class="kbd-mod">Ctrl</kbd> <kbd>K</kbd></span>
  </button>
  <a class="back" href="/">runbrowser.dev &rarr;</a>
</header>

<div id="search-modal" class="search-modal" hidden>
  <div class="search-panel" role="dialog" aria-modal="true" aria-label="Search the docs">
    <input id="search-input" type="search" placeholder="Search the docs" aria-label="Search the docs" autocomplete="off" spellcheck="false">
    <div id="search-results" class="search-results"></div>
    <div class="search-hint"><kbd>&uarr;</kbd><kbd>&darr;</kbd> move <kbd>&crarr;</kbd> open <kbd>esc</kbd> close</div>
  </div>
</div>

<div class="layout">
  <nav class="sidebar" aria-label="Docs">
    <input class="menu-box" type="checkbox" id="menu"><label class="menu-toggle" for="menu">Menu</label>
    <div class="menu">
      ${sidebarHtml(slug)}
    </div>
  </nav>
  <main class="prose">
    ${slug ? `<div class="breadcrumbs"><a href="/docs/">Docs</a><span>/</span><span>${escapeHtml(title)}</span></div>` : ''}
${body}
    ${at < 0 ? '' : `<nav class="pager" aria-label="More pages">${pagerLink(previous, 'prev', 'Previous')}${pagerLink(next, 'next', 'Next')}</nav>`}
    <hr>
    <p class="foot">Unclear or wrong? <a href="mailto:hi@runbrowser.dev?subject=${encodeURIComponent('Docs: ' + title)}">Tell us</a>.${updated ? ` Updated ${escapeHtml(updated)}.` : ''}</p>
  </main>
  <aside class="toc">${sections.length > 1 ? `
    <span class="toc-title">On this page</span>
    ${sections.map((h) => `<a href="#${h.id}">${escapeHtml(h.text)}</a>`).join('\n    ')}
  ` : ''}</aside>
</div>
<script src="/assets/docs.js" defer></script>
</body>
</html>
`
}

mkdirSync(OUT, { recursive: true })

const searchIndex = []
const files = readdirSync(CONTENT).filter((f) => f.endsWith('.md'))
let count = 0

for (const file of files) {
  const slug = basename(file, '.md')
  const md = readFileSync(join(CONTENT, file), 'utf8')
  headings = []
  const titleMatch = md.match(/^#\s+(.+)$/m)
  const title = titleMatch ? titleMatch[1] : slug
  const body = rewriteLinks(render(md))

  // One index entry per section and sub-section, so a hit lands on the right
  // heading rather than the top of a 300-line page. Sub-sections count too:
  // the API reference and the errors page keep most of their detail under ###.
  if (!isSelfHosted(slug)) md.split(/^#{2,3}\s+/m).forEach((sec, i) => {
    const secTitle = i === 0 ? title : sec.split('\n')[0].trim()
    const bodyText = sec
      .replace(/^.*\n/, '') // the heading, which has its own field
      .replace(/^\|[-|\s]+$/gm, '')
      .replace(/\]\([^)]*\)/g, '') // where a link goes
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/[#*`>|[\]()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    searchIndex.push({
      p: slug,
      t: title,
      s: i === 0 ? '' : slugify(secTitle),
      h: secTitle,
      b: bodyText,
      w: PAGE_WEIGHT[slug] ?? 1,
    })
  })

  const firstPara = md
    .replace(/^#\s+.+$/m, '')
    .split('\n\n')
    .map((s) => s.trim())
    .find((s) => s && !s.startsWith('#') && !s.startsWith('```') && !s.startsWith('|'))

  writeFileSync(join(OUT, `${slug}.html`), layout({
    slug, title, body,
    toc: headings,
    description: firstPara?.replace(/\s+/g, ' ').slice(0, 155),
    updated: lastUpdated(join(CONTENT, file)),
  }))
  count++
}

writeFileSync(
  join(OUT, 'index.html'),
  layout({
    title: 'Docs',
    slug: '',
    toc: [],
    description: 'Say in one sentence what your site should do, and a real browser checks it before every release. Quickstart, guides and API.',
    body: `    <h1>Docs</h1>
    <p>Say in one sentence what your site should do. A real browser checks it before every release.</p>
    <div class="cards">
${pagesOf(MENU).map(([s, t, blurb]) => `      <a class="card" href="/docs/${s}"><span class="card-title">${escapeHtml(t)}</span><span class="card-blurb">${escapeHtml(blurb)}</span></a>`).join('\n')}
    </div>`,
  }),
)
count++

writeFileSync(join(OUT, 'search-index.json'), JSON.stringify(searchIndex))

// Agent-readable surfaces. A large share of the people evaluating a browser
// API are now doing it through a coding agent, and an agent that can read the
// whole corpus in one fetch will recommend what it actually understands.
//
// Sectioned, with a sentence per page: a flat list of URLs tells a model
// nothing about which page to open, so it opens several.
const SITE = 'https://runbrowser.dev'
const full = []
const llms = [
  '# runbrowser',
  '',
  '> Regression tests in plain sentences: describe in one sentence what your site should do, and a',
  '> real Chrome checks it before every release: after a deploy to QA, on a pull request (GitHub',
  '> Action, Azure DevOps task or one API call) or every night. The journey is worked out once by a',
  '> language model and replayed without one, so runs are deterministic and cheap. When the markup',
  '> moves, a check finds a new way through and asks a person "real bug, or fine?" before trusting',
  '> it; when the page says something else, it fails. Private QA environments are reached through a',
  '> small tunnel agent. Hosted in the EU.',
  '',
]
for (const [title, pages] of [...MENU, ...SELF_HOSTED]) {
  llms.push(title === 'Self-hosting' ? '## Optional: self-hosting only, answers 404 on runbrowser.dev' : `## ${title}`, '')
  for (const [slug, label, blurb] of pages) llms.push(`- [${label}](${SITE}/docs/${slug}.md): ${blurb}`)
  llms.push('')
}

for (const file of files) {
  const slug = basename(file, '.md')
  const md = readFileSync(join(CONTENT, file), 'utf8')
  // Same markdown the HTML was built from, served alongside it so a link to
  // /docs/errors.md is always the exact source of /docs/errors.
  writeFileSync(join(OUT, `${slug}.md`), md)
  full.push(md.trim())
}

writeFileSync('llms.txt', llms.join('\n'))
writeFileSync('llms-full.txt', full.join('\n\n---\n\n') + '\n')

console.log(
  `rendered ${count} pages, ${searchIndex.length} searchable sections, ` +
    `${files.length} markdown sources, llms.txt + llms-full.txt`,
)
