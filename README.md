# miromiro-mcp

[![npm version](https://img.shields.io/npm/v/miromiro-mcp)](https://www.npmjs.com/package/miromiro-mcp)
[![MIT license](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)
[![SoraiaBarroso/miromiro-mcp MCP server](https://glama.ai/mcp/servers/SoraiaBarroso/miromiro-mcp/badges/score.svg)](https://glama.ai/mcp/servers/SoraiaBarroso/miromiro-mcp)

MCP server for the [MiroMiro](https://miromiro.app/api) design-extraction API. Give your AI agent the measured design of a live web page - brand colors, fonts, design tokens, SVGs, images, Lottie animations, and component code - to study how a design is built, move your own or a client's site to a new stack, or build from actual values instead of guessing from a screenshot.

Works with Claude (web, desktop, Claude Code), ChatGPT, Cursor, Windsurf, Codex, and any MCP client.

## Claude Code plugin

Install as a plugin to get the tools plus five skills that teach Claude when to reach for
each one:

- `elementor-section` - a site's section as an Elementor template to import into WordPress
- `shopify-section` - a site's section as a Shopify theme section (`.liquid`)
- `clone-section` - rebuilds a section as Tailwind, HTML+CSS, React or Vue
- `match-brand` - a site's colors, fonts and design tokens to build in its style
- `extract-assets` - images, SVG icons, videos, audio and Lottie files

```bash
claude plugin marketplace add SoraiaBarroso/miromiro-mcp
claude plugin install miromiro@miromiro
```

The plugin uses the remote server, so there is nothing to install and no key to paste - on
first use it opens a one-click MiroMiro sign-in that links a free account (300 credits/month,
no card).

## Skills for OpenClaw and other agents

The same skills live in [`skills/`](skills). Each one uses the MiroMiro MCP tools when they
are connected and otherwise calls the REST API with the user's own key (free, 300
credits a month: https://miromiro.app/api/onboarding).

## Quick start: remote server (nothing to install)

A hosted server lives at:

```
https://miromiro.app/mcp
```

Paste that URL into any client that accepts a remote MCP server. On first use it opens a one-click MiroMiro sign-in that links a free account (300 credits/month, no card).

- **Claude (web or desktop):** Settings → Connectors → Add custom connector → paste the URL. Or use the [one-click install](https://miromiro.app/api/mcp).
- **ChatGPT:** Settings → Security and login → enable Developer mode, then Settings → Plugins → New Plugin with the URL (authentication: OAuth).
- **Cursor (remote):** add `{ "mcpServers": { "miromiro": { "url": "https://miromiro.app/mcp" } } }` to `~/.cursor/mcp.json`.
- **Claude Code:** `claude mcp add --transport http miromiro https://miromiro.app/mcp`, then `/mcp` in a session to sign in.
- **Codex:** add `[mcp_servers.miromiro]` with `url = "https://miromiro.app/mcp"` to `~/.codex/config.toml`, then run `codex mcp login miromiro`.
- **Grok Bot:** ask the bot "Add a custom MCP server called miromiro at https://miromiro.app/mcp", then press Authorize.
- **Muse:** Settings → Connectors → Add custom connector → paste the URL.
- Step-by-step pages for each agent: https://miromiro.app/api/agents/chatgpt (swap the last part for `claude`, `claude-code`, `codex`, `cursor`, `grok-bot`, `muse` or `openai-dots`).
- **Raw API key instead of OAuth:** append `?access_key=mm_live_...` to the URL, or send it as an `Authorization: Bearer` header.

In clients that show MCP Apps (Claude web/desktop, Cursor, VS Code), the remote server's `extract_code`, `extract_brand`, `extract_design_tokens` and `extract_svgs` results also open as a visual card: the section rendered, the logo and colors, the tokens, the icons. The local npm server below returns the same data without the card.

## Local server (npm)

Prefer a local stdio process with the key in an env var? Get a free key at [miromiro.app/api/dashboard](https://miromiro.app/api/dashboard), then:

**Cursor** (`~/.cursor/mcp.json`) / **Windsurf** (Settings → MCP):

```json
{
  "mcpServers": {
    "miromiro": {
      "command": "npx",
      "args": ["-y", "miromiro-mcp"],
      "env": { "MIROMIRO_API_KEY": "mm_live_your_key" }
    }
  }
}
```

**Claude Code** (run in your terminal, not inside a `claude` session):

```bash
claude mcp add miromiro -s user \
  --env MIROMIRO_API_KEY=mm_live_your_key \
  -- npx -y miromiro-mcp
```

## Tools

| Tool | What it returns | Credits |
|---|---|---|
| `extract_code` | A section of a live page as a paste-ready component (Tailwind, HTML+CSS, JSX or Vue) or an importable Elementor template (native containers and widgets) / Shopify section, plus the tokens it uses - start here to study a design or move your own or a client's site to a new stack | 10 |
| `extract_brand` | Named color roles (primary/accent/background/text), palette, fonts split by role, logo, social profiles, a 0-1 confidence score, and `signals` explaining where the colors came from (declared tokens vs inferred) | 10 |
| `extract_design_tokens` | Full token system with usage counts, plus the main colors by role (`colorRoles`: primary, accent, background, text); `format: css` or `tailwind` for paste-ready output, `dtcg` for a W3C Design Tokens file (Style Dictionary / Figma variables); `merge: true` folds near-identical colors into one, never across a contrast line, and names them on Tailwind's scale (`gray-300`, `blue-600`) | 10 |
| `extract_design_md` | The site's design as a DESIGN.md - the open design-system file coding agents read to build in a given style. Measured on the live page in a real browser (buttons with hover states, text colors, phone sizes); `theme: "dark"` for the dark theme; `designMd` is the complete file | 20 |
| `extract_fonts` | Every font file and family the site loads, with weights, formats, and file URLs | 5 |
| `extract_videos` | Video files, `og:video`, and player embeds (YouTube, Vimeo, Wistia, Loom), tagged by source; a direct video-file URL is returned as the single result, and a YouTube/Vimeo/TikTok/Dailymotion/Loom video URL returns its player embed without a fetch | 1 |
| `extract_audio` | Audio files, `og:audio`, and podcast enclosures, tagged by source; a direct audio-file URL is returned as the single result | 1 |
| `extract_lottie` | Lottie animation JSON files declared in the page | 3 |
| `extract_svgs` | Inline SVG code (sanitized, paste-ready) plus external SVG file URLs | 1 |
| `extract_assets` | Every image URL on a page, tagged by source, with alt text; a direct image-file URL is returned as the single result | 1 |
| `list_site_pages` | Every page of a website (from the sitemap, else the homepage links): pages with their own layout, `templates` grouping pages that share one layout, and `suggested` (every layout once) | 0 (free on every plan) |
| `extract_page` | A whole page as code: every section top to bottom in the framework you ask for, plus `pagePreviewUrl` (the page assembled, with a Download HTML button). Paid plans, credit packs and AppSumo only | 30 per page |

All tools are read-only and retry-safe. Identical calls within 24 hours are served from cache for free, and failed calls are never billed.

### Asking for a part of the page by name

`extract_code` takes `section` - one of `hero`, `header`, `footer`, `pricing`, `features`, `testimonials`, `faq`, `cta` - so the agent never has to invent a CSS selector for a page it cannot see. Every result also lists the page's other `sections` with ready selectors for follow-up calls. A selector or section that matches nothing falls back to the hero with a `note` saying what the page does have, instead of a dead-end 404.

Every `extract_code` result carries `previewUrl`: a page showing exactly the returned code rendered, so you can compare it with the live site even if your agent adapts the code; `downloadUrl`: the code exactly as returned, as a file in the format you asked for (.jsx, .vue, .html, .elementor.json, .liquid); and `pagePreviewUrl`: every section of that page extracted so far, assembled in order. Preview pages are unlisted (unguessable link, kept out of search engines) and expire after 30 days. Inline SVGs over 2 KB (logo walls, illustrations) come back as permanent hosted `.svg` files behind an `<img>` that keeps their classes, size and color, which keeps the code small enough for the agent to use as-is (astro.build's hero: 73 KB to 14 KB). Pass `inline_svg: true` for fully self-contained code.

### Extracting a whole website

Typically for moving your own or a client's site to a new stack. `list_site_pages(url)` scans the site for free and groups its pages by layout, so a blog with 62 posts shows up as one template rather than 62 pages, and you can pick the pages you want before spending anything. `extract_page(url)` then extracts one chosen page at a time, with optional `framework` (`tailwind` by default, or `html`, `jsx`, `vue`, `elementor`, `shopify`) and `theme` (`light` or `dark`).

`extract_page` costs a flat 30 credits per page, however long the page is, and a page already extracted in the last 24 hours is free. If a page has more sections than fit in one call, the result says `complete: false` and calling again with the same url finishes it at no extra charge. Whole-site extraction needs a paid plan, a credit pack or an AppSumo license: on a free key, `extract_page` returns an error object (`{ "error": { "code": "site_requires_plan", "reason", "upgradeUrl", ... } }`), and `extract_code` still works for single sections. Other plan and credit limits (`quota_exceeded`, `rate_limited`, `key_limit_reached`, `billing_issue`) come back in the same shape.

### Prompts (slash commands)

The server exposes three MCP prompts, which clients surface before the first call - Claude Code as `/mcp__miromiro__rebuild_section`, `/mcp__miromiro__brand_kit` and `/mcp__miromiro__design_tokens`, VS Code as `/miromiro.<name>`, Cursor in its prompt menu:

| Prompt | Arguments | What it does |
|---|---|---|
| `rebuild_section` | `url`, `section?`, `framework?` | A section of your own site, a client's, or a design you are studying, as code with its measured values; third-party copy, logos and images marked as placeholders; lists the other sections. The earlier name `clone_section` still works |
| `brand_kit` | `url` | The brand colors, fonts, logo and socials, explained (declared vs inferred) |
| `design_tokens` | `url`, `format?` | The complete token system as CSS, Tailwind, DTCG or JSON, with a short summary |

### Controlling output size (remote server)

Remote results are trimmed by default so a big page cannot flood the chat context, and every trimmed response says exactly what was dropped. Two optional arguments loosen it per call:

- `response_format: 'concise' | 'detailed'` - the one-word knob: `concise` keeps lists to 10 entries for a chat answer, `detailed` returns everything the tool has
- `limit` (up to 200) - raise the item cap: "give me 80 SVGs, not 20"
- `full_output: true` - complete long strings, like entire inline SVG markup

Generated code is never trimmed. Results stop at roughly 20k tokens (25k for `extract_code`) so they fit the tool-result cap of Claude Code, Claude Desktop and Cursor, and the `truncation_note` says how many tokens were cut and which argument brings them back.

The REST API and this local npm server always return everything untrimmed, so `limit` and
`full_output` apply to the remote server only. Every tool on both servers accepts
`render: true` (forces a real browser, +5 credits, on every plan; usually not needed because the server re-runs JavaScript-only or refused pages in a browser by itself - see Notes), plus two more shared arguments:

- `fresh: true` - skip the 24-hour cache and re-extract the live page (charged normally); use when the site just changed
- `screenshot: true` (requires `render: true`) - the result gains a `screenshot` field: an unlisted URL of a 1440x900 capture of the page, deleted after 7 days, at no extra credits - useful for checking an extraction. Pass `'full'` instead of `true` for the entire page height.

## Examples

> "We're moving our marketing site to Next.js - rebuild the pricing section of example.com in React"

The agent calls `extract_code` with the URL, gets the section's real markup, colors, fonts, and spacing, and adapts actual values instead of guessing.

Extraction returns a page's light styles by default, so a site you know as dark comes back light unless you ask otherwise:

> "Show me how linear.app builds its pricing card in its dark theme"

The agent passes `theme: "dark"` and the page's `prefers-color-scheme: dark` rules and custom properties become the component itself. Every result also carries a `theme` field saying which one you actually got. Sites that switch themes with a JavaScript class toggle cannot be selected this way - you get the page default plus a hint saying so.

> "Build the new dashboard to match our client's brand at acme.com"

The agent calls `extract_brand` and `extract_design_tokens`, gets the site's real colors, fonts, and spacing scale, and builds to match.

> "What fonts does apple.com use?"

The agent calls `extract_fonts` and returns every family with its font file URLs and weights.

## Notes

- `extract_code` always loads the page in a real browser and reads what it actually shows (on every plan, no extra credits), so it never needs `render: true`. The other tools read static HTML and resolve the full CSS cascade first. When that comes back as a JavaScript app shell, with styles injected by scripts, or refused by the site (401, 403 or 406, or timed out - publishers commonly turn away datacenter IPs even for a public page), the server re-runs the call in a real browser by itself at no extra cost, on every plan, and the result carries `usage.autoRender` (a sentence saying so).
- Pass `render: true` to force the browser (+5 credits, any plan): for images, video or Lottie that only load on scroll, or when a result is still thin after the automatic pass. A 403 that says the browser was refused too means the site cannot be extracted. On extract_design_tokens, `render: true` only permits the browser: the plain read still runs first, and the 5 credits are charged only if the browser was actually needed.
- Every result carries `usage`: `usage.remaining` is every credit the key can still spend - the plan's credits left this month plus any credit-pack balance. If the account holds a credit pack (one-off credits that never expire, bought at https://miromiro.app/api/pricing), `usage.packCredits` is the pack balance left; packs are drawn after the monthly credits, so a free account with a pack keeps working past its 300 credits.

## Content rights

Copy text, logos, images and font files on a third-party site belong to the site owner (fonts to their foundry). MiroMiro returns them for reference, or for sites you own or are licensed to use: check the site's terms and the font licenses before reusing any of them. Preview pages (`previewUrl`, `pagePreviewUrl`) are unlisted and expire after 30 days; screenshots (`screenshot: true`) are deleted after 7 days.

## Links

[API docs](https://miromiro.app/api/docs) · [Playground (no account)](https://miromiro.app/api/demo) · [Pricing](https://miromiro.app/api/pricing) · [Changelog](https://miromiro.app/api/changelog) · [Connect page](https://miromiro.app/api/mcp)

MIT © [MiroMiro](https://miromiro.app)
