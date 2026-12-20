// Builds plugin/ - the Claude Code plugin folder the Claude directory scans - from the repo root.
//
// Why a separate folder: the directory scans every file in the folder that holds
// .claude-plugin/plugin.json. At the repo root that included the npm stdio server (src/), which
// reads MIROMIRO_API_KEY from the environment, and the directory refuses plugins that read a
// credential from the user's machine. The plugin itself only needs the remote server
// (https://miromiro.app/mcp, OAuth, no key) and the skills.
//
// skills/ at the root stays the source of truth (ClawHub, Cursor and Kimi read it). This copies
// each SKILL.md into plugin/skills/ without the OpenClaw "primaryEnv" field, plus .mcp.json,
// LICENSE and the icon. Run after editing a skill:  node scripts/sync-plugin.mjs
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const plugin = join(root, 'plugin')

rmSync(join(plugin, 'skills'), { recursive: true, force: true })
for (const name of readdirSync(join(root, 'skills'))) {
  const src = join(root, 'skills', name, 'SKILL.md')
  if (!existsSync(src)) continue
  // The REST fallback (curl + "ask the user for their key") is for agents without the tools;
  // the plugin always has them (remote server, OAuth), so its copy leaves that block out.
  // Directory policy (refusal of 0.8.6, 2026-12): no web addresses outside the top-level README
  // and the manifests' link fields, so the plugin copy also drops "Docs: <url>" lines and the
  // skills' `homepage` front matter (a link field only counts in plugin.json / .mcp.json).
  const body = readFileSync(src, 'utf8').replace(/\r\n/g, '\n')
    .replace(/\n<!-- rest-fallback[^>]*-->[\s\S]*?<!-- \/rest-fallback -->\n/g, '')
    .replace(/^- Docs: https?:\/\/\S+\n/gm, '')
    // The vendor list only matters next to the REST fallback; a Claude plugin always has the tools.
    .replace(/\*\*With the MiroMiro tools connected\*\* \(Claude, ChatGPT, Cursor, Codex\):?\s+(use|call)\b/g, (_, v) => v[0].toUpperCase() + v.slice(1))
    .replace(/\n## Good to know\n\n(?=##|$)/, '\n')
  // Front matter the directory can read: plain `key: "value"` lines. The OpenClaw `metadata`
  // line is a { } mapping (refused as FILE_NOT_PLAIN -> LOCAL_CODE_NOT_READ), so it is dropped.
  const text = body.replace(/^---\n([\s\S]*?)\n---\n/, (_, fm) => '---\n' + fm.split('\n')
    .filter(line => !/^(metadata|homepage):/.test(line))
    .map(line => line.replace(/^([a-z][\w-]*):\s+(?!")(.+)$/, (_, k, v) => `${k}: "${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`))
    .join('\n') + '\n---\n')
  mkdirSync(join(plugin, 'skills', name), { recursive: true })
  writeFileSync(join(plugin, 'skills', name, 'SKILL.md'), text)
}

cpSync(join(root, '.mcp.json'), join(plugin, '.mcp.json'))
cpSync(join(root, 'LICENSE'), join(plugin, 'LICENSE'))
// PNG, not the SVG: an SVG carries its xmlns web address, which the directory policy refuses.
// It stays at assets/icon.png, where the published version has it. The 0.8.9 check suggested
// .claude-plugin/icon.png as a warning, and 0.8.10 was refused for making that move: an update
// may not add, move, change or drop an image (guard 3).
rmSync(join(plugin, '.claude-plugin', 'icon.png'), { force: true })
mkdirSync(join(plugin, 'assets'), { recursive: true })
cpSync(join(root, 'assets', 'icon.png'), join(plugin, 'assets', 'icon.png'))

// Guard: nothing in the plugin folder may read or ask for a key (the directory refuses plugins
// that use a credential from the user's machine).
const walk = dir => readdirSync(dir).flatMap(f => statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)])
// "pass `x`" also counts: the scan read it as a password handed to the server.
const banned = /MIROMIRO_API_KEY|YOUR_API_KEY|Authorization: Bearer|rest-fallback|environment variable|\bpass(es|ed|ing)?\b|^metadata:/im
const hits = walk(plugin).filter(f => banned.test(readFileSync(f, 'utf8')))
if (hits.length) {
  console.error('plugin/ still handles an API key in:\n' + hits.join('\n'))
  process.exit(1)
}

// Guard 2, directory policy: no install steps, download or shell commands, package manager names,
// $VARIABLES, settings/credential file names or web addresses (bare domains and emails too) in any
// file but the top-level README, LICENSE and the manifests (whose link fields may hold URLs).
// The review matches words, so this errs wide: reword the skill in skills/ when it trips.
const policy = [
  /https?:\/\//i, /\bwww\./i, /[\w.+-]+@[\w-]+\.\w+/,
  /\b[a-z0-9-]+\.(app|com|io|dev|org|net|ai|co|so|sh|xyz|me|config)\b/i,
  /\b(npm|npx|pnpm|yarn|bun|pip|brew|curl|wget|install(s|ed|ing)?|download(s|ed|ing|able)?)\b/i,
  /\$[A-Z_]{2,}/, /\.mcp\.json|\.env\b|settings\.json|credentials/i,
  /\b(shopify theme (push|pull|dev|init)|claude plugin|claude mcp|git clone|wp (plugin|theme) install)\b/i,
]
const exempt = new Set(['README.md', 'LICENSE', '.mcp.json', '.claude-plugin/plugin.json'])
const policyHits = walk(plugin)
  .map(f => [f.slice(plugin.length + 1).replace(/\\/g, '/'), readFileSync(f, 'utf8')])
  .filter(([rel]) => !exempt.has(rel) && !/\.(png|jpe?g|webp)$/i.test(rel))
  .flatMap(([rel, text]) => policy.filter(re => re.test(text)).map(re => `${rel}: ${text.match(re)[0]}`))
if (policyHits.length) {
  console.error('plugin/ has text the directory policy refuses:\n' + policyHits.join('\n'))
  process.exit(1)
}

// Guard 3, directory policy: the images and fonts are exactly the published version's (0.8.8).
const published = { 'assets/icon.png': '7a81080cc48337d48ff9baff759981947cd59131b5379affeb0d301e72861723' }
const media = Object.fromEntries(walk(plugin)
  .filter(f => /\.(png|jpe?g|webp|gif|svg|ico|woff2?|ttf|otf)$/i.test(f))
  .map(f => [f.slice(plugin.length + 1).replace(/\\/g, '/'), createHash('sha256').update(readFileSync(f)).digest('hex')]))
const changed = [...new Set([...Object.keys(published), ...Object.keys(media)])].filter(f => published[f] !== media[f])
const icon = JSON.parse(readFileSync(join(plugin, '.claude-plugin', 'plugin.json'), 'utf8')).icon
if (changed.length || icon !== './assets/icon.png') {
  console.error('plugin/ images differ from the published version (or plugin.json "icon" does): ' + [...changed, icon].join(', '))
  process.exit(1)
}
console.log('plugin/ synced:', walk(plugin).map(f => f.slice(plugin.length + 1).replace(/\\/g, '/')).join(', '))
