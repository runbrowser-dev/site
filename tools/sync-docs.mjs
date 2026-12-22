// Pulls the customer-facing docs out of the platform repo and rebuilds the
// pages. The platform repo is the source of truth — these docs are tested
// there (PlansPageTest reads plans.md), so editing the copies
// here would silently diverge from the product.
//
//   npm run sync -- ../platform      # or set PLATFORM_REPO
//
// deploy.md is deliberately NOT synced: it's the operator runbook, with secret
// names, backup/restore commands and the egress firewall. No customer needs
// it, and publishing it hands an attacker a map.

import { copyFileSync, existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { execSync } from 'node:child_process'

const PUBLIC_DOCS = [
  'quickstart.md',
  'concepts.md',
  'plans.md',
  'platform-concepts.md',
  'guide-autopilot.md',
  'guide-checks.md',
  'guide-sign-in.md',
  'guide-github-actions.md',
  'guide-azure-devops.md',
  'guide-tunnel.md',
  'recipes.md',
  'guide-sessions.md',
  'guide-viewer.md',
  'guide-extract.md',
  'guide-crawling.md',
  'guide-capture.md',
  'guide-device-profile.md',
  'guide-sdk.md',
  'guide-integrations.md',
  'api-reference.md',
  'errors.md',
  'mcp.md',
  'unlisted.md',
  'unlisted-api.md',
  'unlisted-errors.md',
]

// Pages that were published once and have since been deleted in the platform
// repo. Copying only adds files, so without this the old page would stay on
// the site, still linked from search, describing something we no longer do.
const RETIRED_DOCS = ['guide-proxies.md', 'guide-unblocking.md']

const repo = process.argv[2] || process.env.PLATFORM_REPO || '../platform'
const src = join(repo, 'docs')
if (!existsSync(src)) {
  console.error(`No docs/ at ${src}. Pass the platform repo path: npm run sync -- ../platform`)
  process.exit(1)
}

for (const file of RETIRED_DOCS) {
  for (const stale of [join('content', file), join('docs', file), join('docs', file.replace(/\.md$/, '.html'))]) {
    if (existsSync(stale)) {
      rmSync(stale)
      console.log(`  retired ${stale}`)
    }
  }
}

for (const file of PUBLIC_DOCS) {
  const from = join(src, file)
  if (!existsSync(from)) {
    console.error(`missing ${from} — did it get renamed in the platform repo?`)
    process.exit(1)
  }
  copyFileSync(from, join('content', file))
  console.log(`  synced ${file}`)
}

execSync('node tools/build-docs.mjs', { stdio: 'inherit' })
console.log('\nReview `git diff` before committing — this is what customers will read.')
