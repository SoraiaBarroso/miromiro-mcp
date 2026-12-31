# miromiro-mcp

[![npm version](https://img.shields.io/npm/v/miromiro-mcp)](https://www.npmjs.com/package/miromiro-mcp)
[![MIT license](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)
[![SoraiaBarroso/miromiro-mcp MCP server](https://glama.ai/mcp/servers/SoraiaBarroso/miromiro-mcp/badges/score.svg)](https://glama.ai/mcp/servers/SoraiaBarroso/miromiro-mcp)

MCP server for the [MiroMiro](https://miromiro.app/api) design-extraction API. Give your AI agent the measured design of a live web page - brand colors, fonts, design tokens, SVGs, images, Lottie animations, and component code - to study how a design is built, move your own or a client's site to a new stack, or build from actual values instead of guessing from a screenshot.

Works with Claude (web, desktop, Claude Code), ChatGPT, Cursor, Windsurf, Codex, and any MCP client.

## What you can do with it

| You want to | Ask your agent | Tool |
|---|---|---|
| Extract design tokens from a website: colors, fonts, spacing, radii, shadows, as CSS variables, a Tailwind config or W3C DTCG JSON | "Extract the design tokens from wordpress.org as DTCG" | `extract_design_tokens` |
| Turn a section of a live website into React, Tailwind, Vue or HTML | "Rebuild the pricing section of example.com in React" | `extract_code` |
| Rebuild a complete landing page or homepage in the user's project | "Rebuild the landing page of example.com in React" | `extract_page` |
| Convert a website section to an Elementor template or a Shopify section | "Get the hero of example.com as an Elementor template" | `extract_code` (`framework`) |
| Get a site's brand colors, fonts and logo | "What are acme.com's brand colors and fonts?" | `extract_brand` |
| Write a DESIGN.md from a live website | "Write a DESIGN.md from linear.app" | `extract_design_md` |
| Download a site's SVG icons, images, fonts, videos or Lottie files | "Get every SVG icon on stripe.com" | `extract_svgs`, `extract_assets`, `extract_fonts`, `extract_videos`, `extract_lottie` |
| Move a whole website to a new stack, page by page | "List the pages of example.com, then rebuild the homepage in Next.js" | `list_site_pages`, `extract_page` |

[Tools](#tools) has every argument and its cost, and the examples under it show real results.

## Claude Code plugin

Install as a plugin to get the tools plus six skills that teach Claude when to reach for
each one:

- `elementor-section` - a site's section as an Elementor template to import into WordPress
- `shopify-section` - a site's section as a Shopify theme section (`.liquid`)
- `rebuild-section` - rebuilds one section as Tailwind, HTML+CSS, React or Vue
- `rebuild-page` - rebuilds a complete page; one page extraction call, then local implementation and preview checks
- `match-brand` - a site's colors, fonts and design tokens to build in its style
- `extract-assets` - images, SVG icons, videos, audio and Lottie files

MiroMiro is listed in [Claude's plugin directory](https://claude.ai/plugins/id/32ade7f0-310f-4a81-8423-3f831ffba859%40anthropic-plugin-directory). In Claude (web, desktop or
Cowork) open Customize → Plugins, search for MiroMiro and click Add. A plugin added there
also reaches Claude Code the next time it starts, signed in with the same account.

Or install it in Claude Code straight from this repository:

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

- **Claude (web, desktop, Cowork):** add the [MiroMiro plugin](https://claude.ai/plugins/id/32ade7f0-310f-4a81-8423-3f831ffba859%40anthropic-plugin-directory) from Customize → Plugins (the connector plus the six skills). Or Customize → Connectors → Add custom connector → paste the URL.
- **ChatGPT:** MiroMiro is a plugin in ChatGPT's directory: open https://chatgpt.com/plugins, search for MiroMiro, click Connect, then start messages with @MiroMiro.
- **Cursor (remote):** add `{ "mcpServers": { "miromiro": { "url": "https://miromiro.app/mcp" } } }` to `~/.cursor/mcp.json`.
- **Claude Code:** `claude mcp add --transport http miromiro https://miromiro.app/mcp`, then `/mcp` in a session to sign in.
- **Codex:** add `[mcp_servers.miromiro]` with `url = "https://miromiro.app/mcp"` to `~/.codex/config.toml`, then run `codex mcp login miromiro`.
- **Grok Bot:** ask the bot "Add a custom MCP server called miromiro at https://miromiro.app/mcp", then press Authorize.
- **Muse:** Settings → Connectors → Add custom connector → paste the URL.
- Step-by-step pages for each agent: https://miromiro.app/api/agents/chatgpt (swap the last part for `claude`, `claude-code`, `codex`, `cursor`, `grok-bot`, `muse` or `openai-dots`).
- **Raw API key instead of OAuth:** append `?access_key=mm_live_...` to the URL, or send it as an `Authorization: Bearer` header.

In clients that show MCP Apps (ChatGPT, Claude web/desktop, Cursor, VS Code), the remote server's results also open as a visual card: the section or page rendered, the logo and colors, the tokens, the icons, the images. In Claude and ChatGPT, the card for a section, a whole page, a brand or a DESIGN.md shows the page while it is read. The local npm server below returns the same data without the card.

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
| `extract_page` | A whole page as code: every section top to bottom in the framework you ask for, plus `pagePreviewUrl` (the page assembled, with a Download HTML button). A free account includes one page; paid plans, credit packs and AppSumo include every page | 30 per page |

All tools are read-only and retry-safe. Identical calls within 24 hours are served from cache for free, and failed calls are never billed.

### Extract design tokens from a website

Ask "extract the design tokens from wordpress.org" and the agent calls `extract_design_tokens`. This is the real result with `format: "css"` and `merge: true` (trimmed):

```css
/* Design tokens extracted from https://wordpress.org via the MiroMiro API */
:root {
  /* Color roles */
  --color-primary: #3858e9; /* Inferred: the strong color the stylesheet uses most. Check it against the logo. */
  --color-accent: #0757fe; /* Inferred: the next strong color after primary. */
  --color-background: #ffffff; /* Inferred from the most-used light and dark colors. */
  --color-text: #000000; /* Inferred from the most-used light and dark colors. */
  /* Colors, most-used first */
  --color-gray-900: #1e1e1e;
  --color-gray-100: #eeeeee;
  --color-gray-300: #d9d9d9;
  --color-gray-700: #40464d;
  --color-red-600: #e21b24;
  --color-green-400: #1bd760;
  /* ... fonts, font sizes, spacing, radii, shadows */
}
```

What `merge: true` does:

- **Folds near-identical colors into the most-used one.** `#fff`, `#ffffff` and `rgb(255, 255, 255)` become one color, and so do greys you can't tell apart. On wordpress.org that takes 158 values down to 130.
- **Never merges across a contrast line.** `#767676` on white passes WCAG AA (4.54:1) and `#777777` fails it (4.48:1), so they stay two colors even though they look the same. The same goes for the 3:1 and 7:1 lines, against white and against black.
- **Names each color on the Tailwind v4 scale** (`gray-300`, `blue-600`) instead of numbering them, using the lightness of each color family in Tailwind's own palette.
- Reads hex, `rgb()`, `hsl()`, named colors, and the `lab()` and `oklch()` values Tailwind v4 sites use. Values built from CSS variables (`hsla(var(--x), .5)`) pass through as written.

The other formats carry the same names: `format: "tailwind"` gives a `tailwind.config` (`brand-gray-300`, so it doesn't clash with Tailwind's own grays), `format: "dtcg"` a W3C Design Tokens file for Style Dictionary or a Figma variables importer (trimmed):

```json
{
  "color": {
    "$type": "color",
    "primary": { "$value": "#3858e9", "$description": "Inferred: the strong color the stylesheet uses most. Check it against the logo." },
    "gray": {
      "300": { "$value": "#d9d9d9", "$description": "Used 6x on the page." },
      "900": { "$value": "#1e1e1e", "$description": "Used 8x on the page." }
    }
  }
}
```

Without an agent, it's one REST call (free key, 300 credits a month, 10 per site):

```bash
curl -H "Authorization: Bearer mm_live_your_key"   "https://miromiro.app/api/v1/extract?url=wordpress.org&merge=true&format=dtcg" > tokens.json
```

Good to know: sites don't publish their token names, so the role colors say whether the site declared them or MiroMiro inferred them, and the scale names are the nearest Tailwind step rather than the site's own. Counts are how often a value appears in the site's stylesheets.

### Website to code: a section as React, Tailwind, Vue, HTML, Elementor or Shopify

Ask "rebuild the hero of miromiro.app in Tailwind" and the agent calls `extract_code`. The page loads in a real browser, and the section comes back as code with the values the page actually renders. Real response (trimmed):

```json
{
  "section": "hero",
  "framework": "tailwind",
  "code": "<section class=\"bg-white px-3 pb-2 sm:px-5 …\">…</section>",
  "summary": { "elements": 61, "declarations": 1178, "mappedToTailwind": 492, "arbitrary": 26, "styledCoverage": 100 },
  "sections": [
    { "order": 1, "label": "MiroMiro Features Free Tools API Resources Pricing …", "selector": "header.backdrop-blur…" },
    { "order": 2, "label": "Turn any website into clean code, page builder templates, design tokens and asse…", "selector": "section.bg-white.px-3.pb-2" }
  ],
  "previewUrl": "https://miromiro.app/p/…",
  "downloadUrl": "https://miromiro.app/p/c-…"
}
```

`sections` lists the page's other parts, top to bottom, so the agent can ask for a different single section. For a known whole page, call `extract_page` directly; `list_site_pages` is only needed to discover URLs across a site. Pass `framework: "jsx"` for React. `"vue"` gives a Vue component, `"html"` plain HTML + CSS, `"elementor"` an Elementor template built from native containers and widgets to import into WordPress, and `"shopify"` a theme section (`.liquid`). To move a whole website, `list_site_pages` lists its pages for free and `extract_page` returns one page at a time (one page on a free account, every page on paid plans).

### Logo API and brand colors from any website

Ask "what are stripe.com's brand colors and fonts?" and the agent calls `extract_brand`: the main colors by role, the fonts, the logo as a hosted file (plus a dark version when the site has one), and the social profiles, with a note on how sure it is. A logo API alternative for anyone who used Clearbit's. Real response (trimmed):

```json
{
  "colors": { "primary": "#533afd", "accent": "#ee30fb", "background": "#ffffff", "text": "#061b31" },
  "fontRoles": { "primary": "sohne-var", "mono": "SourceCodePro" },
  "logo": "https://…/logos/3ca3137b27788ce9e20c1e06.svg",
  "logos": [{ "format": "svg", "width": 60, "height": 25, "source": "header", "background": "light" }],
  "socials": [{ "platform": "x", "handle": "@stripe", "url": "https://twitter.com/stripe" }],
  "confidence": 0.75,
  "signals": {
    "primarySource": "logo",
    "explanation": "No brand color variable was recognized in the stylesheet, so the primary color was sampled from its logo. …"
  }
}
```

### DESIGN.md generator: a DESIGN.md from any website

DESIGN.md is the open format (from Google) that coding agents like Claude Code, Cursor, Codex and Google Stitch read to build in a given style. Ask "write a DESIGN.md from stripe.com" and the agent calls `extract_design_md`, which measures the live page in a real browser (headings, text colors, buttons with their hover states, phone sizes) and writes the file. The start of the real result (trimmed):

```markdown
---
version: alpha
name: "Stripe"
colors:
  primary: "#533afd"
  on-primary: "#ffffff"
  accent: "#ee30fb"
  surface: "#e5edf5"
  text: "#061b31"
  text-muted: "#50617a"
typography:
  h1:
    fontFamily: "sohne-var, 'SF Pro Display', sans-serif"
    fontSize: "48px"
    fontWeight: 300
    letterSpacing: "-0.96px"
---

## Overview

- **Headlines:** 48px at weight 300, letter-spacing -0.96px: large and light, not bold.
- **Buttons:** filled #533afd, 4px corners, 40px tall, #4133cb on hover.
```

`theme: "dark"` reads the dark theme. There is also a free DESIGN.md generator in the browser: [miromiro.app/api/design-md-generator](https://miromiro.app/api/design-md-generator).

### Extract SVG icons from a website

Ask "get every SVG icon on stripe.com" and the agent calls `extract_svgs` (1 credit): 153 inline SVGs, sanitized and ready to paste, plus the URLs of any external `.svg` files. Real response (trimmed):

```json
{
  "count": 153,
  "svgs": [
    { "type": "inline", "code": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"60\" height=\"25\" fill=\"#031323\" viewBox=\"0 0 60 25\" aria-label=\"Stripe logo\">…</svg>" }
  ]
}
```

`extract_assets` does the same for images, `extract_videos` and `extract_audio` for media files, and `extract_lottie` for Lottie animation JSON.

### What font does a website use?

Ask "what font does stripe.com use?" and the agent calls `extract_fonts` (5 credits): every font family the site loads, with its weights and the font file URLs. Real response (trimmed):

```json
{
  "families": [
    { "family": "sohne-var", "source": "font-face", "weights": ["1 1000"], "files": 1 },
    { "family": "SourceCodePro", "source": "font-face", "weights": ["500"], "files": 1 }
  ],
  "fonts": [
    { "family": "sohne-var", "url": "https://b.stripecdn.com/…/Sohne.cb178166.woff2", "format": "woff2", "weight": "1 1000" }
  ]
}
```

Font files are licensed by their foundry: see [Content rights](#content-rights) before reusing one.

### Asking for a part of the page by name

`extract_code` takes `section` - one of `hero`, `header`, `footer`, `pricing`, `features`, `testimonials`, `faq`, `cta` - so the agent never has to invent a CSS selector for a page it cannot see. Every result also lists the page's other `sections` with ready selectors for follow-up calls. A selector or section that matches nothing falls back to the hero with a `note` saying what the page does have, instead of a dead-end 404.

Every `extract_code` result carries `previewUrl`: a page showing exactly the returned code rendered, so you can compare it with the live site even if your agent adapts the code (for an Elementor template or a Shopify section it shows the section as HTML, since the file itself renders inside its builder); `downloadUrl`: the code exactly as returned, as a file in the format you asked for (.jsx, .vue, .html, .elementor.json, .liquid); and `pagePreviewUrl`: every section of that page extracted so far, assembled in order. `figmaUrl` (and `pageFigmaUrl` for the whole page) opens that preview as Figma layers: press Copy to Figma in the browser and paste into a Figma file. Preview pages are unlisted (unguessable link, kept out of search engines) and expire after 30 days. Inline SVGs over 2 KB (logo walls, illustrations) come back as permanent hosted `.svg` files behind an `<img>` that keeps their classes, size and color, which keeps the code small enough for the agent to use as-is (astro.build's hero: 73 KB to 14 KB). Pass `inline_svg: true` for fully self-contained code.

`fidelity: true` on `extract_code` adds how close the code is to the live section, measured in the same browser visit: a score from 0 to 100 and what differs, in words. It covers Tailwind, HTML, React and Vue, is not a pixel comparison and costs no extra credits.

A long section comes back cut at 400 elements, so the result stays readable in a chat (`summary.truncated` says when that happened). `full: true` on `extract_code` and `extract_page` returns up to 1,500 elements per section, with no extra credits. For a whole page, start at the default size and request `full: true` only for sections marked truncated; a full-page response can be too large for a coding agent to use efficiently.

### Extracting a whole website

Typically for moving your own or a client's site to a new stack. `list_site_pages(url)` scans the site for free and groups its pages by layout, so a blog with 62 posts shows up as one template rather than 62 pages, and you can pick the pages you want before spending anything. `extract_page(url)` then extracts one chosen page at a time, with optional `framework` (`tailwind` by default, or `html`, `jsx`, `vue`, `elementor`, `shopify`) and `theme` (`light` or `dark`).

`extract_page` costs a flat 30 credits per page, however long the page is, and a page already extracted in the last 24 hours is free. If a page has more sections than fit in one call, the result says `complete: false` with the rest in `pending`, and calling again with the same url finishes it at no extra charge. What a finished page leaves out has its own fields: `skipped` (sections past the first 14, each available from `extract_code` with its selector), `failed`, and `truncated: true` on a section cut at the element limit (`full: true` returns up to 1,500 elements); `note` names them in one sentence. A free account can extract one whole page, in any format. Other pages need a paid plan, a credit pack or an AppSumo license: without one, `extract_page` returns an error object (`{ "error": { "code": "site_requires_plan", "reason", "upgradeUrl", ... } }`), and `extract_code` still works for single sections. Other plan and credit limits (`quota_exceeded`, `rate_limited`, `key_limit_reached`, `billing_issue`) come back in the same shape.

### Prompts (slash commands)

The server exposes four MCP prompts, which clients surface before the first call - Claude Code as `/mcp__miromiro__rebuild_page`, `/mcp__miromiro__rebuild_section`, `/mcp__miromiro__brand_kit` and `/mcp__miromiro__design_tokens`, VS Code as `/miromiro.<name>`, Cursor in its prompt menu:

| Prompt | Arguments | What it does |
|---|---|---|
| `rebuild_page` | `url`, `framework?` | Rebuilds one known page with one `extract_page` call, checks omissions, then builds and verifies the local preview |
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

### Reporting a wrong result

`send_feedback` tells the MiroMiro team that a result came back wrong. It is free (up to 20 reports an hour), sends only the arguments below, and does not change or retry the result:

- `problem` (required) - `wrong_layout`, `missing_content`, `missing_images`, `wrong_colors_or_fonts`, `missing_animation`, `wrong_section`, `error` or `other`
- `url` - the page the result came from
- `tool` - which tool returned it, e.g. `extract_code`
- `details` - what looked wrong, in a sentence or two (up to 1,000 characters)
- `preview_url` - the result's `previewUrl` or `pagePreviewUrl`

Every extraction tool also takes an optional `intent`: `study`, `rebuild_section`, `rebuild_page`, `migrate` or `match_brand`. It picks the `next` suggestion in the result and is recorded with the request as that one word. No text from the conversation is sent.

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
