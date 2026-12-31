#!/usr/bin/env node
/**
 * MiroMiro MCP server (playbook §3).
 *
 * Exposes the MiroMiro design-extraction API as MCP tools so a coding agent
 * (Cursor / Claude Code / Windsurf) can pull the real design of any URL and
 * build UI in that style — instead of guessing at colors and fonts.
 *
 * Auth: set MIROMIRO_API_KEY in the environment (get one free, no card, at
 * https://miromiro.app/api/dashboard).
 *
 * Run:  MIROMIRO_API_KEY=mm_live_… npx miromiro-mcp
 * Or wire it into your agent's MCP config (see README).
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListPromptsRequestSchema,
  GetPromptRequestSchema
} from '@modelcontextprotocol/sdk/types.js'

const API_BASE = process.env.MIROMIRO_API_BASE || 'https://miromiro.app/api/v1'
const API_KEY = process.env.MIROMIRO_API_KEY

// Tool → endpoint map. Each tool takes a single `url` (design_tokens also takes
// an optional `format`). Descriptions are written for the agent, so it knows
// WHEN to reach for each one.
// Every tool is a read against the public web: no writes, retry-safe (cached
// repeats), open-world. Clients use readOnlyHint to label tools as safe.
const TOOL_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true
}

// What the result is for (the tools' optional `intent`) and what a report can
// say (send_feedback). Fixed lists, mirrored from the API's
// config/apiFeedback.ts. `intent` is one word from the list, never free text:
// Anthropic's directory policy forbids collecting conversation data for logging.
const API_INTENTS = ['study', 'rebuild_section', 'rebuild_page', 'migrate', 'match_brand']
const FEEDBACK_PROBLEMS = ['wrong_layout', 'missing_content', 'missing_images', 'wrong_colors_or_fonts', 'missing_animation', 'wrong_section', 'error', 'other']
const FEEDBACK_TOOLS = [
  'extract_code', 'extract_page', 'list_site_pages', 'extract_brand', 'extract_design_tokens', 'extract_design_md',
  'extract_assets', 'extract_svgs', 'extract_fonts', 'extract_videos', 'extract_audio', 'extract_lottie'
]
const FEEDBACK_DETAILS_MAX = 1000
const parseIntent = (v) => {
  const s = String(v ?? '').trim().toLowerCase()
  return API_INTENTS.includes(s) ? s : null
}

// Sections an agent can ask for by name instead of inventing a CSS selector
// (mirrors NAMED_SECTIONS in the API's extractCode.ts).
const NAMED_SECTIONS = ['hero', 'header', 'footer', 'pricing', 'features', 'testimonials', 'faq', 'cta']

// Billing and retention values, mirrored from the API (config/pricing.ts and
// server/utils/codeAssets.ts). Keep them in step when those change.
const RENDER_SURCHARGE = 5
const SITE_PAGE_CREDITS = 30
const PREVIEW_TTL_DAYS = 30
const CREDIT_COSTS = { code: 10, brand: 10, extract: 10, 'design-md': 20, images: 1, svg: 1, videos: 1, audio: 1, lottie: 3, fonts: 5 }

// What a call costs, appended to every tool description (mirrors costLine()
// in the remote server: the Claude directory review asks each description to
// say what the tool costs).
function costLine(endpoint) {
  if (endpoint === 'site/pages') return 'Free (0 credits).'
  if (endpoint === 'site/page') return `Costs ${SITE_PAGE_CREDITS} credits per page, flat; a page extracted in the last 24 hours is free.`
  const cost = CREDIT_COSTS[endpoint]
  if (cost === undefined) return ''
  const credits = `${cost} credit${cost === 1 ? '' : 's'}`
  return endpoint === 'code'
    ? `Costs ${credits} per call, browser included; a section extracted in the last 24 hours is free.`
    : `Costs ${credits} per call (+${RENDER_SURCHARGE} with render=true); a repeat call within 24 hours is free.`
}

// Rights notes, shared by every tool that returns a site's content or files
// (same text as the remote server): copy, logos, imagery and font files stay
// the site owner's, and MiroMiro returns them for reference or for the user's
// own and licensed sites.
const RIGHTS_CONTENT = 'Copy text, logos, images and font files belong to the site owner: they are returned for reference, or for sites the user owns or is licensed to use.'
const RIGHTS_MEDIA = 'The files belong to the site owner: returned for reference, or for sites the user owns or is licensed to use.'
const PREVIEW_LIFETIME = `Preview pages are unlisted (unguessable link, kept out of search engines) and expire after ${PREVIEW_TTL_DAYS} days.`

// Shared input arg: every tool accepts render=true to execute the page's
// JavaScript in a real (rented) browser before extraction - the fix for
// client-rendered React/Next/SPA sites that return little statically.
const RENDER_ARG = {
  type: 'boolean',
  description: `Force a real browser so the page's JavaScript runs before it is read. Slower, and adds ${RENDER_SURCHARGE} credits. Usually not needed: when the plain read comes back as a JavaScript app shell or the site refuses it (401/403/406) or timed out, the server already re-runs the page in a browser by itself at no extra cost, and usage.autoRender says so. It helps with images, videos or Lottie that only load on scroll, with screenshot=true, or when a result is still thin after that automatic pass. A 403 saying the browser was refused too means the site cannot be extracted; a retry does not change that. extract_code always runs in a real browser at no extra cost, so render=true matters there only together with screenshot=true. On extract_design_tokens, render=true only permits the browser: the plain read still runs first, and the ${RENDER_SURCHARGE} credits are charged only if the browser was actually needed.`
}

// Shared input arg: skip the 24h cache for this one call (charged normally).
const FRESH_ARG = {
  type: 'boolean',
  description: 'Skip the 24-hour cache and re-extract the live page - use when the site just changed and a cached result would be stale. Charged normally; the fresh result replaces the cached copy.'
}

// Shared input arg: a screenshot URL alongside the data (requires render=true).
const SCREENSHOT_ARG = {
  type: ['boolean', 'string'],
  description: "Requires render=true. Adds a screenshot field to the result: an unlisted URL of a capture of the page, taken by the same browser that rendered it and deleted after 7 days. true for the 1440x900 viewport or 'full' for the entire page height. No extra credits beyond the render surcharge. Useful for showing the user what the extracted site looks like."
}

// Shared fragments for the output schemas below, mirrored from the remote
// server (server/utils/mcpRemote.ts). Every schema keeps additionalProperties
// true and requires only `url`: the /v1 responses can carry extras (usage,
// note, truncation_note) and a strict schema that drifts from the
// implementation would make clients reject valid results.
const OUT_USAGE = { type: 'object', description: 'Credit usage for the authed key (spent, remaining, monthly limit).' }
const OUT_TRUNCATION = { type: 'string', description: 'Present when the result was trimmed - says what was dropped and how to get more.' }
const countedList = (valueKey, desc) => ({
  type: 'array',
  description: desc,
  items: {
    type: 'object',
    properties: { [valueKey]: { type: 'string' }, count: { type: 'number', description: 'How many times it is used on the page' } }
  }
})

const TOOLS = [
  {
    name: 'extract_code',
    title: 'Extract section as code',
    endpoint: 'code',
    description:
      `Turns one section of a public web page into code: Tailwind, HTML+CSS, React (JSX) or Vue, or a file to import into a site builder (framework=elementor for an Elementor template for WordPress, framework=shopify for a Shopify theme section). Use it when the user wants a section of a specific site as code: to study how a design is built, to move their own or a client's site to a new stack, or to start from a site's measured styles instead of a screenshot. Takes the URL and, for a named part of the page, section (hero, header, footer, pricing, features, testimonials, faq, cta); with neither, the hero is auto-detected. Returns \`code\`, the section as the browser rendered it with its resolved colors, fonts and spacing, plus the tokens and assets it uses; \`sections\`, the page's other sections with ready selectors; \`previewUrl\`, an HTML + CSS visual preview (for Elementor and Shopify, a reference rather than a native builder render); \`downloadUrl\`, the code as a file (.jsx, .vue, .html, .elementor.json, .liquid); and \`pagePreviewUrl\`, every section of the page extracted in the last day, assembled in order. ${PREVIEW_LIFETIME} ${RIGHTS_CONTENT} Each framework is generated natively (framework=jsx for React, vue for Vue). Reads the page in a real browser on every plan, so render=true is not needed. Large inline SVGs (logo walls, illustrations) come back as hosted <img> files so the code stays small (inline_svg=true keeps them inline). Not for: page text, whole-site scraping, or pages behind a login.`,
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'The website URL, e.g. stripe.com' },
        section: { type: 'string', enum: NAMED_SECTIONS, description: "Which part of the page, by name - use this when the user asked for the pricing, footer, header/nav, features, testimonials, FAQ or call-to-action block. Resolved on the page itself from its ids, classes, headings and, failing those, its content (prices, blockquotes, FAQ items), so it works without seeing the markup and on pages that label nothing. Omit for the hero. If the page has no such section you get the hero plus a `note` listing what is there." },
        selector: { type: 'string', description: 'A CSS selector from a previous result\'s `sections` list (e.g. "section.pricing-grid"). A selector that matches nothing returns the hero with a `note`, and the call is charged. `section` covers the named parts of a page.' },
        framework: { type: 'string', enum: ['tailwind', 'html', 'jsx', 'vue', 'elementor', 'shopify'], description: "The code to generate (default tailwind). 'tailwind', 'html', 'jsx' and 'vue' keep the CSS the site itself wrote, for every screen size: 'tailwind' as utility classes (the same in Tailwind 3 and 4), 'html' as a stylesheet, 'jsx' and 'vue' inside the component. 'elementor' returns an importable Elementor template: `code` is a .json file, imported in WordPress under Templates > Saved Templates > Import. 'shopify' returns a theme section: `code` is saved as sections/<name>.liquid in the theme code editor (not a Custom Liquid block, which is capped at 50 KB and cannot hold the schema), then added from the theme editor. The Elementor template is built from native containers and Heading, Text Editor, Button and Image widgets the user edits in the Elementor panel, with tablet and mobile values (`builder.mode` is editable; html means it fell back to one HTML widget). The Shopify section arrives as one styled HTML block, complete as returned, with the section's responsive and hover styles included and its CSS scoped so it cannot clash with the theme." },
        name: { type: 'string', description: 'Component name for the jsx target (default ExtractedSection). Ignored by tailwind, html and vue. Renaming never re-runs the extraction - it costs 0 credits on a cached section.' },
        theme: { type: 'string', enum: ['light', 'dark'], description: "Which colour scheme to extract (default light). Pass 'dark' when the user is looking at the site in dark mode or asks for the dark version: the page's prefers-color-scheme: dark rules and custom properties become the component itself; the code carries one theme. Works whether the site expresses its themes as @media (prefers-color-scheme) or as a root attribute/class the CSS is scoped to ([data-theme=dark], html.dark). Sites that switch themes purely in JavaScript cannot be selected this way - you get the page default plus a hint saying so. No extra credits." },
        inline_svg: { type: 'boolean', description: 'Keep large inline SVGs (logos, illustrations) inline in `code` instead of hosted <img> files. Only when the user needs fully self-contained code: a logo wall can add 50+ KB.' },
        full: { type: 'boolean', description: 'Returns the section whole, up to 1,500 elements. The default stops at 400 elements, which keeps the result readable in a chat. For code that is saved to a file.' },
        fidelity: { type: 'boolean', description: 'Adds `fidelity` to the result: how close the code is to the live section, measured in the same browser visit (tailwind, html, jsx and vue). No extra credits.' },
        render: RENDER_ARG, fresh: FRESH_ARG, screenshot: SCREENSHOT_ARG
      },
      required: ['url']
    },
    outputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        fidelity: { type: 'object', description: 'Only with fidelity=true, when the browser measured this result: `score` 0-100 (text, images and boxes of the code against the live section; not a pixel comparison and not a compile check), `issues` (what differs, in words), `parts` (the score by part), `variant` (html or tailwind: the output that was measured) and `unchecked` (the share of the section that is canvas or embedded content, which is not measured). Absent for elementor and shopify.' },
        selector: { type: 'string', description: 'The CSS selector that was extracted' },
        section: { type: 'string', description: 'The named section that was resolved, when one was requested' },
        autoDetected: { type: 'boolean', description: 'True when the hero was auto-detected rather than passed in' },
        note: { type: 'string', description: 'Present when the requested selector or section was not found and the hero was returned instead - says what was asked for and which sections the page does have.' },
        sections: {
          type: 'array',
          description: 'Every extractable section on the page - call again with one of these selectors for a specific part',
          items: {
            type: 'object',
            properties: {
              selector: { type: 'string' },
              label: { type: 'string' },
              elements: { type: 'number' },
              hasHeading: { type: 'boolean' },
              preview: { type: 'string' },
              order: { type: 'number', description: 'Where the section starts on the page among the listed ones, 1 = topmost - sort by it to rebuild a whole page in sequence' }
            }
          }
        },
        framework: { type: 'string', description: 'tailwind | html | jsx | vue | elementor | shopify' },
        builder: { type: 'object', description: 'framework=elementor only. mode editable: native Elementor containers and widgets (containers, widgets, htmlWidgets count them; htmlWidgets are parts with no matching widget, like SVG icons). mode html: the fallback, the whole section in one HTML widget.' },
        code: { type: 'string', description: 'The generated, paste-ready component code, exactly as the section rendered. For jsx/vue, repeated structures (tiers, cards, list items) are collapsed into a data array rendered with .map()/v-for. For elementor this is the complete template JSON (a .json file); for shopify the complete section file (a .liquid file)' },
        css: { type: 'string', description: 'Companion CSS: always set for framework=html; for tailwind it carries what no class can say, such as @font-face, @keyframes and container queries (add to the global stylesheet); null for jsx, vue, elementor and shopify, whose file already contains its CSS' },
        tokens: { type: 'object', description: 'Design tokens the extracted section actually uses' },
        previewUrl: { type: 'string', description: `A page showing this section rendered from the same extraction (as HTML + CSS), for comparing with the live site. For elementor and shopify it shows the section as HTML: the template or theme section itself renders inside its builder. Unlisted, not indexed, expires after ${PREVIEW_TTL_DAYS} days` },
        downloadUrl: { type: 'string', description: 'The code exactly as returned, as a file in the requested format (.jsx, .vue, .html, .elementor.json for elementor, .liquid for shopify)' },
        svgNote: { type: 'string', description: 'Present when large inline SVGs were moved to hosted <img> files - how many and how much smaller the code got' },
        fontNote: { type: 'string', description: 'Present when a font the section uses only loads on the site\'s own domain: a free family is linked from its library instead, any other is named so a licensed file can be added' },
        pagePreviewUrl: { type: 'string', description: `The whole page: every section of this URL extracted in the last day, assembled in page order, with a Download HTML button. Grows as more sections are extracted. Unlisted, not indexed, expires ${PREVIEW_TTL_DAYS} days after its last section was added` },
        theme: { type: 'string', description: "light | dark: which one the returned code actually is. Measured from the page (its declared root theme, else the backgrounds the cascade resolved), never echoed from the request - so a theme the site cannot serve still reports what came back. A site that expresses themes only through a prefers-color-scheme media query returns its light branch unless theme=dark is passed" },
        assets: { description: 'Images/fonts the section references' },
        summary: { description: 'What was extracted, at a glance. styledCoverage (0-100) is the quality signal: the % of elements the cascade found styles for' },
        hint: { type: 'string', description: 'Only present when the extraction looks degraded (client-rendered page, runtime-injected styles, or none of the page\'s stylesheets could be fetched) - says what happened and whether a retry can help (the server has already tried a browser where one would help). Failed stylesheets usually load on a retry a moment later; on a render=true call the styles could not be resolved even in a browser, so a retry does not help' },
        usage: OUT_USAGE,
        truncation_note: OUT_TRUNCATION
      },
      required: ['url'],
      additionalProperties: true
    }
  },
  {
    name: 'extract_brand',
    title: 'Extract brand identity',
    endpoint: 'brand',
    description:
      "Returns a site's brand: role colors (primary, accent, background, text) as hex with human-readable names, the wider palette, fonts by role, logo candidates, social profiles, dark/light theme, and a 0-1 confidence score. Use it when the user asks about a specific site's colors, fonts, logo, theme or social links - 'what colors does stripe use', 'match my client's brand'. `signals.explanation` says in one sentence whether the colors were declared by the site ('css-var'/'theme-color') or inferred from usage frequency ('usage': a guess, not the official palette). The logo is the site owner's trademark. Not for: markup or layout (extract_code) or the full token list (extract_design_tokens).",
    inputSchema: {
      type: 'object',
      properties: { url: { type: 'string', description: 'The website URL, e.g. stripe.com' }, render: RENDER_ARG, fresh: FRESH_ARG, screenshot: SCREENSHOT_ARG },
      required: ['url']
    },
    outputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        title: { type: ['string', 'null'], description: 'Page/og title - the brand name' },
        description: { type: ['string', 'null'] },
        siteName: { type: ['string', 'null'] },
        themeColor: { type: ['string', 'null'], description: "The site's own declared theme-color" },
        theme: { type: 'string', description: 'dark | light' },
        colors: { type: 'object', description: 'Role colors as hex: primary, accent, background, text' },
        colorNames: { type: 'object', description: 'Human-readable names for the role colors ("Royal Blue")' },
        palette: {
          type: 'array',
          description: 'The wider brand palette',
          items: { type: 'object', properties: { color: { type: 'string' }, count: { type: 'number' }, name: { type: ['string', 'null'] } } }
        },
        fonts: { type: 'array', items: { type: 'string' } },
        typography: { type: 'object', description: 'Fonts split by role: primary, mono' },
        logo: { type: ['string', 'null'], description: "The site's real logo when we found one: the wordmark from its header, read in a real browser and hosted by MiroMiro (permanent URL, safe to embed); otherwise its best declared icon." },
        logoVariants: { type: 'object', description: "The header logo per background: onLight is the file for a light background, onDark for a dark one. A one-color logo gets a recolored copy for the other background; a multi-color one only has its original. null when no header logo was found." },
        logos: { type: 'array', description: "All logo/icon candidates, tagged by source: header (the wordmark, hosted, with background light|dark it is drawn for), icon, apple-touch-icon, mask-icon, og" },
        ogImage: { type: ['string', 'null'] },
        socials: {
          type: 'array',
          description: 'Social profiles found on the page',
          items: { type: 'object', properties: { platform: { type: 'string' }, url: { type: 'string' }, handle: { type: ['string', 'null'] } } }
        },
        confidence: { type: 'number', description: '0-1: how much the site declared vs how much was inferred' },
        signals: {
          type: 'object',
          description: "WHY the result looks the way it does - the provenance behind `confidence`; `explanation` says it in one readable sentence, which carries more than the confidence number. `primarySource` is the key field: 'css-var' or 'theme-color' means the site declared these colors and they are its real tokens; 'logo' means they were sampled from its logo; 'usage' means nothing was declared and the colors are a frequency-based GUESS, not the brand's official palette.",
          properties: {
            primarySource: { type: ['string', 'null'], description: "css-var | theme-color | logo | cta | usage | null - where colors.primary came from (cta = its main buttons as rendered in a browser), strongest first. 'usage' is inferred, not declared." },
            declaredBackground: { type: 'boolean', description: 'The background role came from a declared CSS variable' },
            declaredText: { type: 'boolean', description: 'The text role came from a declared CSS variable' },
            declaredLogo: { type: 'boolean', description: 'A real logo was found, not just an og:image fallback' },
            fontsFound: { type: 'number', description: 'How many font families resolved from the CSS cascade' },
            explanation: { type: 'string', description: 'One plain sentence describing how much was declared vs inferred.' }
          }
        },
        usage: OUT_USAGE,
        truncation_note: OUT_TRUNCATION
      },
      required: ['url'],
      additionalProperties: true
    }
  },
  {
    name: 'extract_design_tokens',
    title: 'Extract design tokens',
    endpoint: 'extract',
    description:
      "Returns a site's complete token system - every color, font family, size, weight, spacing value, radius, shadow, line height, gradient and breakpoint with usage counts - as JSON, a paste-ready :root block (format='css'), a tailwind.config (format='tailwind') or a W3C Design Tokens file (format='dtcg'). Use it when the user wants a specific site's design tokens or design system. `colorRoles` names the main colors (primary, accent, background, text) and its `source` says whether primary was declared by the site ('css-var'/'theme-color') or inferred from usage ('usage', a guess); the css, tailwind and dtcg formats carry the same names (--color-primary, colors.primary, color.primary) ahead of the numbered palette. Values and counts only, not layout or which element uses what: extract_code returns a section's markup with the values in place. A site shipping light and dark themes returns the union of both, unlabelled (see colorSchemes). Not for: a short brand summary with logo and fonts (extract_brand).",
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'The website URL' },
        format: { type: 'string', enum: ['json', 'css', 'tailwind', 'dtcg'], description: "Output shape (default json). 'css'|'tailwind' return a paste-ready code block; 'dtcg' returns a standalone W3C Design Tokens file for Style Dictionary / Figma variables pipelines." },
        merge: { type: 'boolean', description: "Fold near-identical colors (#777, #787878, rgb(119,119,119)) into the most-used one. Never merges across a WCAG contrast line (3:1, 4.5:1, 7:1) or a different opacity. Kept colors come back as lowercase hex, listing the spellings they absorbed in `merged`; summary.mergedColors counts them. Fully transparent values are left out. Each color also gets a `name` on Tailwind's v4 scale (gray-300, blue-600), which the css/tailwind/dtcg formats use instead of numbers. Same cost. Use it when the user wants a clean palette rather than every value the CSS typed." },
        render: RENDER_ARG, fresh: FRESH_ARG, screenshot: SCREENSHOT_ARG
      },
      required: ['url']
    },
    outputSchema: {
      type: 'object',
      description: "format='json' returns the token lists below; format='css'|'tailwind' returns { output } - the paste-ready code block - instead; format='dtcg' returns a standalone W3C Design Tokens document (groups keyed by $type).",
      properties: {
        url: { type: 'string' },
        colors: countedList('color', 'Every color with usage count'),
        fontFamilies: countedList('family', 'Font families with usage counts'),
        fontSizes: countedList('size', 'Font sizes with usage counts'),
        fontWeights: countedList('value', 'Font weights'),
        spacing: countedList('value', 'The spacing scale from margin/padding/gap'),
        borderRadiuses: countedList('value', 'Border radii'),
        boxShadows: countedList('value', 'Box shadows'),
        lineHeights: countedList('value', 'Line heights'),
        gradients: { type: 'array', description: 'Gradients with type (linear/radial/conic) and count' },
        breakpoints: countedList('value', 'Responsive breakpoints from media queries'),
        colorSchemes: { type: 'array', description: 'The colour schemes this page declares: ["light"] or ["light","dark"]. When both, the counts above are the union of the two themes and neither is labelled, so frequency does not tell the roles apart; extract_code with theme=dark returns one theme on its own' },
        colorRoles: {
          type: 'object',
          description: "The main colors by role, worked out from the site's CSS variables, its theme-color and usage. source says where primary came from: 'css-var' or 'theme-color' (declared by the site, its real tokens) or 'usage' (the strong color painted most - a guess, not the official palette). declared says whether background and text came from CSS variables. extract_brand also samples the logo and the rendered buttons, so it is the stronger read of a brand color.",
          properties: {
            primary: { type: ['string', 'null'] },
            accent: { type: ['string', 'null'] },
            background: { type: ['string', 'null'] },
            text: { type: ['string', 'null'] },
            theme: { type: 'string', enum: ['light', 'dark'] },
            source: { type: ['string', 'null'], enum: ['css-var', 'theme-color', 'usage', null] },
            declared: { type: 'object', properties: { background: { type: 'boolean' }, text: { type: 'boolean' } } }
          }
        },
        summary: { type: 'object', description: 'Count per token group' },
        output: { type: 'string', description: "The paste-ready :root{} or tailwind.config block when format='css'|'tailwind'" },
        usage: OUT_USAGE,
        truncation_note: OUT_TRUNCATION
      },
      required: [],
      additionalProperties: true
    }
  },
  {
    name: 'extract_design_md',
    title: "Get a site's DESIGN.md",
    endpoint: 'design-md',
    description:
      "Returns a site's design as a DESIGN.md: the open DESIGN.md design-system file that coding agents (such as Claude Code) read to build in a given style. Use it when the user asks for a specific site's DESIGN.md, or wants their project to follow a site's design. `designMd` is one markdown file: YAML front matter with the color, typography, rounded, spacing and component tokens (buttons with their hover and pressed states, cards, inputs), then Overview, Colors, Typography, Layout, Elevation & Depth, Shapes, Components, Responsive and Do's and Don'ts. Measured on the live page in a real browser (headings, text colors, buttons, phone sizes) plus its stylesheets; values the page does not give are left out, never guessed. Not for: rebuilding a section (extract_code) or every token with usage counts (extract_design_tokens).",
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'The website URL' },
        theme: { type: 'string', enum: ['light', 'dark'], description: "Which colour scheme to describe (default light). Pass 'dark' when the user wants the site's dark theme: the page is read with prefers-color-scheme: dark. A site without a dark theme returns its only theme, and `theme` + `note` say so. No extra credits." },
        render: RENDER_ARG, fresh: FRESH_ARG
      },
      required: ['url']
    },
    outputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        designMd: { type: 'string', description: 'The complete DESIGN.md file, never trimmed.' },
        theme: { type: 'string', description: 'light | dark: the theme the file describes' },
        note: { type: 'string', description: 'Present when only half the page could be read (the brand or the stylesheet), or when theme=dark was asked for a site with no dark theme: says what the file leaves out' },
        usage: OUT_USAGE
      },
      required: ['url'],
      additionalProperties: true
    }
  },
  {
    name: 'extract_assets',
    title: 'Extract images',
    endpoint: 'images',
    description:
      `Returns the images a page uses - photos, illustrations, backgrounds, favicon, social image - as resolved URLs tagged by source (img, srcset, picture, CSS background, favicon, og). Use it when the user wants the images of a specific page. A URL that is itself an image file comes back as the single result (source file). Images a JavaScript app mounts at runtime need render=true (+${RENDER_SURCHARGE} credits). ${RIGHTS_MEDIA} Not for: icons and vector logos (extract_svgs) or fonts (extract_fonts).`,
    inputSchema: {
      type: 'object',
      properties: { url: { type: 'string', description: 'The website URL' }, render: RENDER_ARG, fresh: FRESH_ARG, screenshot: SCREENSHOT_ARG },
      required: ['url']
    },
    outputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        images: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              url: { type: 'string', description: 'Resolved absolute image URL' },
              source: { type: 'string', description: 'img | srcset | picture | background | favicon | og' },
              alt: { type: 'string', description: 'Alt text when present' }
            },
            required: ['url', 'source']
          }
        },
        count: { type: 'number', description: 'Total images found (before any trimming)' },
        usage: OUT_USAGE,
        truncation_note: OUT_TRUNCATION
      },
      required: ['url'],
      additionalProperties: true
    }
  },
  {
    name: 'extract_svgs',
    title: 'Extract SVGs',
    endpoint: 'svg',
    description:
      `Returns a page's icons and vector logos: inline SVGs as paste-ready markup plus external .svg file URLs. Use it when the user wants the icons or logo of a specific site. Icons a JavaScript app mounts at runtime need render=true (+${RENDER_SURCHARGE} credits). Logos are the site owner's trademarks and icons may carry their own license: returned for reference, or for sites the user owns or is licensed to use. Not for: raster images (extract_assets).`,
    inputSchema: {
      type: 'object',
      properties: { url: { type: 'string', description: 'The website URL' }, render: RENDER_ARG, fresh: FRESH_ARG, screenshot: SCREENSHOT_ARG },
      required: ['url']
    },
    outputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        svgs: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', description: 'inline | file' },
              code: { type: 'string', description: 'Sanitized paste-ready SVG markup (inline SVGs)' },
              url: { type: 'string', description: 'File URL (external .svg references)' }
            },
            required: ['type']
          }
        },
        count: { type: 'number', description: 'Total SVGs found (before any trimming)' },
        usage: OUT_USAGE,
        truncation_note: OUT_TRUNCATION
      },
      required: ['url'],
      additionalProperties: true
    }
  },
  {
    name: 'extract_fonts',
    title: 'Extract fonts',
    endpoint: 'fonts',
    description:
      "Returns the fonts a page uses: every @font-face file with family/weight/style/format, Google Fonts links and preloads, grouped per family in `families` (fields='families' returns just that). Use it when the user asks which fonts a specific site uses or wants to match its typography. Font files are licensed by their foundries: the URLs identify the typeface and are returned for reference, or for sites the user owns or is licensed to use (Google Fonts are open-licensed). On a type-foundry site the families served are demo cuts (subset, features stripped), flagged demo:true with a note: not the usable typeface. Not for: colors (extract_brand) or code (extract_code).",
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'The website URL' },
        fields: { type: 'string', description: "Optional comma-separated fields to return (e.g. 'families')" },
        render: RENDER_ARG, fresh: FRESH_ARG, screenshot: SCREENSHOT_ARG
      },
      required: ['url']
    },
    outputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        fonts: {
          type: 'array',
          description: 'Every font file / stylesheet found',
          items: {
            type: 'object',
            properties: {
              source: { type: 'string', description: 'font-face | google-fonts | preload' },
              url: { type: 'string', description: 'The font file or stylesheet URL' },
              family: { type: 'string' },
              weight: { type: 'string', description: "'400', '700', or a variable range like '100 900'" },
              style: { type: 'string' },
              format: { type: 'string', description: 'woff2 | woff | ttf | otf | eot' }
            }
          }
        },
        families: {
          type: 'array',
          description: 'Grouped per-family summary - what most callers want',
          items: {
            type: 'object',
            properties: {
              family: { type: 'string' },
              source: { type: 'string' },
              weights: { type: 'array', items: { type: 'string' } },
              styles: { type: 'array', items: { type: 'string' } },
              files: { type: 'number' },
              demo: { type: 'boolean', description: 'The family name marks it a foundry demo/trial cut, not the real font' }
            }
          }
        },
        googleFontsLinks: { type: 'array', items: { type: 'string' } },
        count: { type: 'number' },
        note: { type: 'string', description: 'Only present when demo/trial families were found: these files are subset and feature-stripped, not the usable typeface' },
        usage: OUT_USAGE,
        truncation_note: OUT_TRUNCATION
      },
      required: ['url'],
      additionalProperties: true
    }
  },
  {
    name: 'extract_lottie',
    title: 'Extract Lottie animations',
    endpoint: 'lottie',
    description:
      `Returns a page's Lottie or animation JSON files. Use it when the user wants the animations of a specific site. Most Lotties are injected at runtime: when the static call finds none, render=true (+${RENDER_SURCHARGE} credits) finds those. ${RIGHTS_MEDIA}`,
    inputSchema: {
      type: 'object',
      properties: { url: { type: 'string', description: 'The website URL' }, render: RENDER_ARG, fresh: FRESH_ARG, screenshot: SCREENSHOT_ARG },
      required: ['url']
    },
    outputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        lotties: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              url: { type: 'string', description: 'The animation JSON / .lottie file URL' },
              source: { type: 'string', description: 'lottie-player | dotlottie-player | data-attr | json-ref' }
            },
            required: ['url']
          }
        },
        count: { type: 'number' },
        note: { type: 'string', description: 'Coverage caveat: only Lotties declared in the initial HTML are found' },
        usage: OUT_USAGE,
        truncation_note: OUT_TRUNCATION
      },
      required: ['url'],
      additionalProperties: true
    }
  },
  {
    name: 'extract_videos',
    title: 'Extract videos',
    endpoint: 'videos',
    description:
      `Returns the videos on a page: <video>/<source> files, og:video, YouTube/Vimeo/Wistia/Loom embeds, direct video links and the JSON-LD VideoObject a page declares (\`source: "structured-data"\`, how news sites describe a JS-mounted video), each tagged by source with a poster when declared. Use it when the user wants the videos of a specific page. \`source: "embed"\` is a player page, not a downloadable file; a URL that is itself a video file comes back as the single result (source file). A YouTube, Vimeo, TikTok, Dailymotion or Loom video URL is answered from the URL alone with its player embed (\`source: "platform"\`, no fetch, render has no effect): the file itself is not downloadable through MiroMiro. When any other page loads a JS player and declares nothing else, the \`hint\` names the player and render=true (+${RENDER_SURCHARGE} credits) reads it. ${RIGHTS_MEDIA}`,
    inputSchema: {
      type: 'object',
      properties: { url: { type: 'string', description: 'The website URL' }, render: RENDER_ARG, fresh: FRESH_ARG, screenshot: SCREENSHOT_ARG },
      required: ['url']
    },
    outputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        videos: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              url: { type: 'string', description: 'Resolved absolute video (or player page) URL' },
              source: { type: 'string', description: 'video | source | og | embed | link. embed is a player page, not a file.' },
              poster: { type: 'string', description: 'Poster image URL when the tag declared one' }
            },
            required: ['url', 'source']
          }
        },
        count: { type: 'number', description: 'Total videos found (before any trimming)' },
        note: { type: 'string', description: 'Coverage caveat: only videos declared in the initial HTML are found - use render=true for JS-mounted players' },
        usage: OUT_USAGE,
        truncation_note: OUT_TRUNCATION
      },
      required: ['url'],
      additionalProperties: true
    }
  },
  {
    name: 'extract_audio',
    title: 'Extract audio',
    endpoint: 'audio',
    description:
      `Returns the audio files on a page: <audio>/<source> files, og:audio, podcast enclosures and download links, each tagged by source. Use it when the user wants the audio of a specific page. A URL that is itself an audio file comes back as the single result (source file). Audio a JavaScript player mounts at runtime needs render=true (+${RENDER_SURCHARGE} credits). ${RIGHTS_MEDIA}`,
    inputSchema: {
      type: 'object',
      properties: { url: { type: 'string', description: 'The website URL' }, render: RENDER_ARG, fresh: FRESH_ARG, screenshot: SCREENSHOT_ARG },
      required: ['url']
    },
    outputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        audio: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              url: { type: 'string', description: 'Resolved absolute audio file URL' },
              source: { type: 'string', description: 'audio | source | og | link' }
            },
            required: ['url', 'source']
          }
        },
        count: { type: 'number', description: 'Total audio files found (before any trimming)' },
        note: { type: 'string', description: 'Coverage caveat: only audio declared in the initial HTML is found - use render=true for JS-mounted players' },
        usage: OUT_USAGE,
        truncation_note: OUT_TRUNCATION
      },
      required: ['url'],
      additionalProperties: true
    }
  },
  {
    name: 'list_site_pages',
    title: 'List a website\'s pages',
    endpoint: 'site/pages',
    description:
      "Lists a website's pages. Use it when the user wants several pages of their own or a client's site as code (for example to move it to a new stack), or asks which pages a site has. Returns every page found (from the sitemap, else the homepage links), split into `pages` with their own layout (home, pricing, about...) and `templates`: groups of pages that share one layout (blog post x62, product x24) with example URLs - extracting one example gives that layout. `suggested` covers every layout once. extract_page then extracts one page at a time and costs `creditsPerPage` credits per page, so the pages to extract are worth confirming with the user before spending credits on many. On a free account, which includes one whole page, the result carries `premium` { freePagesLeft, reason, upgradeUrl }; single sections of every page still work with extract_code.",
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'The website, e.g. linear.app' }
      },
      required: ['url']
    },
    outputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        source: { type: 'string', description: 'sitemap | links - where the page list came from' },
        totalPages: { type: 'number' },
        summary: { type: 'string', description: 'The scan in one sentence' },
        pages: { type: 'array', description: 'Pages with their own layout', items: { type: 'object', properties: { url: { type: 'string' }, path: { type: 'string' } } } },
        templates: {
          type: 'array',
          description: 'Groups of pages sharing one layout, biggest first. Grouped from the URL patterns, so the pages in a group very likely share a layout but are not guaranteed to',
          items: { type: 'object', properties: { name: { type: 'string' }, pattern: { type: 'string' }, count: { type: 'number' }, examples: { type: 'array', items: { type: 'string' } } } }
        },
        suggested: { type: 'array', items: { type: 'string' }, description: 'Unique pages + one example per template: every layout on the site once' },
        creditsPerPage: { type: 'number', description: 'What extract_page charges per page' },
        premium: { type: 'object', description: 'Present when the plan does not include whole-site extraction: { included: false, freePagesLeft, reason, upgradeUrl }. freePagesLeft is 1 while the one whole page of a free account is unused' },
        truncated: { type: 'boolean' },
        usage: OUT_USAGE
      },
      required: ['url'],
      additionalProperties: true
    }
  },
  {
    name: 'extract_page',
    title: 'Extract a whole page as code',
    endpoint: 'site/page',
    description:
      `Turns one page into code: its sections top to bottom in the requested framework (framework=jsx is React), plus \`pagePreviewUrl\`, the page assembled with a Download HTML button. For a whole page (not a single section) whose URL is known; list_site_pages finds the URLs of a site whose pages are not known yet. ${PREVIEW_LIFETIME} ${RIGHTS_CONTENT} A free account includes one whole page, in any format; for another page it returns a \`site_requires_plan\` error with \`reason\` and \`upgradeUrl\`. Paid plans and credit packs include every page; extract_code works on every plan. \`complete\` is false while sections are in \`pending\`: the same call again finishes them, the done sections come from cache and the page is not charged again. What a finished page leaves out is listed apart: \`skipped\` (sections past the first 14, each available from extract_code with its selector), \`failed\`, and \`truncated: true\` on a section cut at the element limit (full=true returns up to 1,500 elements). Each section's \`code\` is the same as extract_code returns.`,
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'The page URL, e.g. linear.app/pricing. list_site_pages lists a site\'s pages when the URL is not known.' },
        framework: { type: 'string', enum: ['tailwind', 'html', 'jsx', 'vue', 'elementor', 'shopify'], description: 'The code to generate for every section (default tailwind)' },
        theme: { type: 'string', enum: ['light', 'dark'], description: 'Which colour scheme to extract (default light)' },
        full: { type: 'boolean', description: 'Returns every section whole, up to 1,500 elements each. The default stops a section at 400 elements, which keeps the result readable in a chat. For a page that is saved to files.' }
      },
      required: ['url']
    },
    outputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        framework: { type: 'string' },
        complete: { type: 'boolean', description: 'False while sections are still in `pending` (a long page, or the browser did not answer for a section in time): the same call again finishes them at no charge. Sections left out for another reason are in `skipped`, `failed` and `truncated`.' },
        sectionCount: { type: 'number' },
        pagePreviewUrl: { type: 'string', description: `The whole page assembled in order, with a Download HTML button. Unlisted, not indexed, expires after ${PREVIEW_TTL_DAYS} days` },
        sections: {
          type: 'array',
          description: 'The sections extracted, top to bottom',
          items: { type: 'object', properties: { order: { type: 'number' }, label: { type: 'string' }, selector: { type: 'string' }, code: { type: 'string' }, css: { type: ['string', 'null'] }, previewUrl: { type: 'string' }, downloadUrl: { type: 'string' }, truncated: { type: 'boolean', description: 'Present and true when this section was cut at the element limit.' } } }
        },
        pending: { type: 'array', description: 'Sections not done yet; the same extract_page call again finishes them' },
        skipped: { type: 'array', description: 'Sections past the first 14 of a long page; extract_code returns each one with its selector' },
        failed: { type: 'array', description: 'Sections that could not be extracted, with the reason' },
        note: { type: 'string', description: 'One sentence on what is pending or left out (skipped, failed, cut sections) and the call that returns each, or on a section read without the browser' },
        fontNote: { type: 'string', description: 'Present when a font of the page only loads on the site\'s own domain, as in extract_code' },
        usage: OUT_USAGE,
        truncation_note: OUT_TRUNCATION
      },
      required: ['url'],
      additionalProperties: true
    }
  }
]

// Where a plan-feature 402 (whole-site extraction on a free key) points the
// user - same URL the remote server uses for non-ChatGPT clients.
const PACKS_URL = 'https://miromiro.app/api/dashboard/profile?tab=billing'
const PRICING_URL = 'https://miromiro.app/api/pricing'

// A plan or credit limit as data: `code` (the API's error code), `reason` in
// plain words, and the link that fixes it - the shape the remote server
// returns (errorResult/quotaWall) instead of an error text that scripts the
// assistant's reply. No account lookup here: only what the API's 402/429 says.
const errorResult = (error) => ({ isError: true, content: [{ type: 'text', text: JSON.stringify({ error }) }] })

function limitError(err) {
  const msg = err.apiMessage || ''
  const code = err.apiCode || (err.status === 402
    ? 'billing_issue'
    : /key limit/i.test(msg) ? 'key_limit_reached' : /quota|allowance/i.test(msg) ? 'quota_exceeded' : 'rate_limited')
  if (code === 'rate_limited') {
    return { code, reason: `${msg} This is the per-minute rate limit, not the credit quota. Paid plans have higher limits.`, retryable: true, pricingUrl: PRICING_URL }
  }
  if (code === 'key_limit_reached') {
    return { code, reason: `${msg} The account owner can raise this key's monthly limit in the dashboard.`, retryable: false }
  }
  // The API's message can carry a signed one-click top-up link (no login).
  const topUpUrl = msg.match(/https:\/\/miromiro\.app\/api\/topup-link\/[A-Za-z0-9_-]+/)?.[0]
  return { code, reason: msg, retryable: false, upgradeUrl: PACKS_URL, ...(topUpUrl ? { topUpUrl } : {}) }
}

// Query params a tool may forward to the API, beyond `url`. Anything else in the
// tool arguments is ignored, so a hallucinated param can't reach the endpoint.
const FORWARDED_PARAMS = ['format', 'selector', 'section', 'framework', 'name', 'theme', 'fields', 'render', 'fresh', 'screenshot', 'inline_svg', 'merge', 'full', 'fidelity']

// A selector/section that matched nothing. The API answers 404 (free); the
// stdio server then falls back to the hero so the agent gets the `sections`
// list in the same turn instead of a dead end - mirrors the remote server.
// Shared input arg on every extraction tool (same text as the remote server).
const INTENT_ARG = {
  type: 'string',
  enum: API_INTENTS,
  description: "Optional. What the result is for: study (seeing how a design is built), rebuild_section (recreating one section), rebuild_page (recreating a whole page), migrate (moving the user's own or a client's site to a new stack), match_brand (using the site's colors and fonts elsewhere). It selects the `next` suggestion in the result and is recorded with the request as that one word; no text from the conversation is sent."
}
const withIntentArg = (schema) => ({ ...schema, properties: { ...(schema.properties || {}), intent: INTENT_ARG } })

// `next` when the caller said what the result is for (mirrors INTENT_NEXT in
// the remote server). Facts about related calls, never orders.
const INTENT_NEXT = {
  rebuild_page: {
    code: "For a whole page whose URL is known: extract_page(url) returns every section in page order in one call (one page on a free account, every page on paid plans and credit packs; framework=jsx is React), and list_site_pages(url) lists a site's pages for free when they are not known. `pending`, `skipped`, `failed` and a section's `truncated` say what a result leaves out. `pagePreviewUrl` is the page assembled from the sections extracted so far.",
    'site/pages': 'extract_page(url) with one of these page URLs returns every section of that page as code, in page order.',
    brand: 'extract_page(url) returns every section of a page as code, in page order; extract_code(url) returns one section.'
  },
  rebuild_section: {
    brand: 'extract_code(url) returns the hero, or a named section with section=pricing|header|footer|features|testimonials|faq|cta, as code with these colors and fonts in place.'
  },
  match_brand: {
    code: "extract_brand(url) returns the colors, fonts and logo on their own; extract_design_tokens(url, format='css') returns every token as CSS variables; extract_design_md(url) returns them as a DESIGN.md file.",
    extract: 'extract_brand(url) returns the short brand summary (role colors, fonts, logo); extract_design_md(url) returns the design as a DESIGN.md file.'
  },
  migrate: {
    code: 'For a whole site: list_site_pages(url) lists its pages for free and extract_page(url) returns one page, every section in order (one page on a free account, every page on paid plans and credit packs). framework=elementor or shopify returns a file to import into that builder.'
  }
}

// send_feedback: the one tool that is not a read. It stores a report through
// POST /v1/feedback, so its annotations say so.
const FEEDBACK_TOOL = {
  name: 'send_feedback',
  title: 'Report a wrong result',
  description:
    'Reports to the MiroMiro team that a result from one of these tools was wrong: a section that came back with the wrong layout, missing content or images, wrong colors or fonts, a missing animation, the wrong part of the page, or an error. Use it when the user says a result looks wrong, or when a result plainly does not match the page it came from. Sends only the arguments given here: the page URL, which tool, the kind of problem, and an optional short description of what looked wrong. The report is stored and read by the team to fix the extraction; it does not change or retry the result. Free (0 credits), up to 20 reports an hour. Calls the MiroMiro API endpoint POST /v1/feedback (docs: https://miromiro.app/api/docs/install-mcp).',
  inputSchema: {
    type: 'object',
    properties: {
      problem: { type: 'string', enum: FEEDBACK_PROBLEMS, description: 'The kind of problem: wrong_layout (positions, sizes or spacing differ from the page), missing_content (text or elements left out), missing_images, wrong_colors_or_fonts, missing_animation (motion the page has and the result lacks), wrong_section (a different part of the page came back), error (the call failed), other.' },
      url: { type: 'string', description: 'The page the result came from, e.g. stripe.com/pricing' },
      tool: { type: 'string', enum: FEEDBACK_TOOLS, description: 'Which tool returned the result' },
      details: { type: 'string', maxLength: FEEDBACK_DETAILS_MAX, description: 'What looked wrong, in a sentence or two (max 1,000 characters) - which part, and how it differs from the live page.' },
      preview_url: { type: 'string', description: "The result's previewUrl or pagePreviewUrl, when it had one" }
    },
    required: ['problem']
  },
  outputSchema: {
    type: 'object',
    properties: {
      received: { type: 'boolean', description: 'True when the report was stored' },
      id: { type: 'string', description: "The report's id" }
    },
    required: ['received'],
    additionalProperties: true
  },
  annotations: { title: 'Report a wrong result', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
}

const SELECTOR_MISS_RE = /^No (element matched|"[a-z]+" section was found)/i

async function fetchApi(endpoint, q, init = {}) {
  const res = await fetch(`${API_BASE}/${endpoint}${q ? `?${q}` : ''}`, {
    ...init,
    headers: { Authorization: `Bearer ${API_KEY}`, ...(init.headers || {}) }
  })
  const isJson = (res.headers.get('content-type') || '').includes('application/json')
  const body = isJson ? await res.json() : await res.text()
  if (!res.ok) {
    const msg = isJson ? (body.statusMessage || body.message || JSON.stringify(body)) : body
    const err = new Error(`MiroMiro API ${res.status}: ${msg}`)
    err.status = res.status
    err.apiMessage = String(msg)
    // The API's machine-readable error code (apiErrorCode in apiEndpoint.ts).
    err.apiCode = isJson && body?.data?.code ? String(body.data.code) : null
    throw err
  }
  return { body, isJson }
}

async function callApi(endpoint, args) {
  const q = new URLSearchParams({ url: args.url })
  for (const p of FORWARDED_PARAMS) {
    if (args[p] !== undefined && args[p] !== null && args[p] !== '') {
      q.set(p, String(args[p]))
    }
  }
  // What the result is for, when the caller said: one word from API_INTENTS,
  // sent as a header (the API logs it) and used for `next` below.
  const intent = parseIntent(args.intent)
  const init = intent ? { headers: { 'x-mm-intent': intent } } : {}
  let result
  let note = null
  try {
    result = await fetchApi(endpoint, q, init)
  } catch (err) {
    const asked = q.get('selector') ? `selector "${q.get('selector')}"` : q.get('section') ? `section "${q.get('section')}"` : null
    if (err.status !== 404 || !asked || !SELECTOR_MISS_RE.test(err.apiMessage || '')) throw err
    q.delete('selector')
    q.delete('section')
    result = await fetchApi(endpoint, q, init)
    note = `The requested ${asked} was not found on this page, so the auto-detected hero was returned instead. ` +
      'The sections this page does have are in `sections`, each with its selector; the named sections are section=' +
      `${NAMED_SECTIONS.filter(s => s !== 'hero').join('|')}.`
  }
  const { body, isJson } = result
  // Compact JSON: pretty-printing spends ~30% more model context on whitespace.
  if (!isJson) return body
  const isObject = body && typeof body === 'object' && !Array.isArray(body)
  const next = intent && INTENT_NEXT[intent]?.[endpoint]
  return JSON.stringify(isObject ? { ...body, ...(note ? { note } : {}), ...(next ? { next } : {}) } : body)
}

// Prompts: the one MCP primitive a user sees BEFORE the first call. Claude Code
// lists them as /mcp__miromiro__<name>, VS Code as /miromiro.<name>, Cursor in
// its prompt menu. Same text as the remote server.
const PROMPT_URL_ARG = { name: 'url', description: 'The website URL, e.g. stripe.com', required: true }
const PROMPTS = [
  {
    name: 'rebuild_page',
    title: 'Rebuild a whole page',
    description: 'A whole page of a live site - your own, a client\'s, or a design you are studying - rebuilt in the framework your project uses, with what the extraction left out checked first.',
    arguments: [
      PROMPT_URL_ARG,
      { name: 'framework', description: 'tailwind, html, jsx (React), vue, elementor or shopify. Left out, the one this project uses.' }
    ],
    render: ({ url, framework }) =>
      `Rebuild the whole page at ${url} in ${framework || 'the framework this project uses'}. ` +
      `Look at the project first, then call extract_page once with url="${url}"${framework ? `, framework="${framework}"` : ' and the framework this project uses (jsx for React)'} and intent="rebuild_page"; the page URL is known, so list_site_pages is not needed. ` +
      'Before building, read complete, pending, skipped, failed, each section\'s truncated flag and note: call again once if sections are pending, and fetch a left-out section with extract_code only if the page needs it. ' +
      'Keep the section order, text, responsive styles, CSS and asset references as extracted. Build the page in this project, start its dev server, look at the result at desktop and phone width and fix what visibly differs. With no project or shell, return the sections in order with pagePreviewUrl and say that nothing was built or checked locally. ' +
      'pagePreviewUrl shows what MiroMiro extracted, not the local build. The copy text, logos and images belong to the site owner: unless this is my site or a client\'s, mark them as placeholders for my own content. ' +
      'Finish with the files changed, the local route, what was checked, and what is still left out or not wired.'
  },
  {
    // clone_section until 0.12.1: the Claude directory review asked for
    // study / migrate wording over clone / copy. `aliases` are earlier names
    // prompts/get still answers to, so saved slash commands keep working.
    name: 'rebuild_section',
    aliases: ['clone_section'],
    title: 'Rebuild a section as code',
    description: 'A section of a live page (hero by default) - your own site, a client\'s, or a design you are studying - as code in the framework you use, with its measured colors, fonts and spacing.',
    arguments: [
      PROMPT_URL_ARG,
      { name: 'section', description: `Which part: ${NAMED_SECTIONS.join(', ')} (default hero)` },
      { name: 'framework', description: 'tailwind (default), html, jsx, vue, elementor or shopify' }
    ],
    render: ({ url, section, framework }) =>
      `Rebuild the ${section || 'hero'} section of ${url} as ${framework || 'tailwind'} code for my project. ` +
      `Call extract_code with url="${url}"${section ? `, section="${section}"` : ''}${framework ? `, framework="${framework}"` : ''} ` +
      'and adapt the result: keep its real colors, fonts and spacing, fix anything that is clearly page-specific, and tell me which theme (light or dark) the extraction returned. ' +
      'The copy text, logos and images belong to the site owner: unless this is my site or a client\'s, mark them as placeholders for my own content. ' +
      'If the result carries a hint, follow it. Then list the other sections the page has in case I want one of those next.'
  },
  {
    name: 'brand_kit',
    title: 'Brand kit from a URL',
    description: "A site's brand identity - role colors with names, fonts, logo, socials - explained, not dumped, with a note on how much was declared vs inferred.",
    arguments: [PROMPT_URL_ARG],
    render: ({ url }) =>
      `Give me the brand kit for ${url}: primary, accent, background and text colors (hex plus names), the fonts by role, the best logo URL and social profiles. ` +
      `Call extract_brand with url="${url}". Read signals.explanation and tell me whether the colors were declared by the site or inferred from usage; if they were inferred, say so plainly. ` +
      'Finish with one line on what I could extract next (a section as code, or the full token set).'
  },
  {
    name: 'design_tokens',
    title: 'Design tokens from a URL',
    description: "A site's complete token system as a paste-ready block: CSS custom properties, a Tailwind theme, or a W3C Design Tokens file.",
    arguments: [
      PROMPT_URL_ARG,
      { name: 'format', description: 'css (default), tailwind, dtcg or json' }
    ],
    render: ({ url, format }) =>
      `Extract the design tokens of ${url} as ${format || 'css'}. Call extract_design_tokens with url="${url}", format="${format || 'css'}". ` +
      'Return the block ready to paste, then summarise the system in a few lines: the palette by role, the type scale, the spacing and radius scale. ' +
      'If colorSchemes lists both light and dark, say that the values are the union of the two and that extract_code with theme=dark separates them.'
  }
]

// Server-level guidance, sent once at initialize. Mirrors the `instructions`
// string the remote server (miromiro.app/mcp) returns: what the server does
// and the tasks it serves, then how calls behave. Since the Claude directory
// review (2026-11-28) it describes and never directs: no orders to the
// assistant, a trigger narrowed to a specific site the user names, and the
// rights note the listing carries. (The remote's "and often `next`" clause is
// left out: this server's results carry no `next`.)
const INSTRUCTIONS =
  'MiroMiro reads the design of a specific public web page the user names. ' +
  'extract_code: one section (hero, header, footer, pricing, features, testimonials, faq, cta) as Tailwind, HTML, React or Vue, ' +
  'or as an Elementor template / Shopify theme section (framework=elementor|shopify). ' +
  'extract_page: one whole page as code, from its URL (a free account includes one page, paid plans every page). list_site_pages (free): a site\'s pages, when their URLs are not known. framework=jsx is React. ' +
  'extract_brand: colors, fonts, logo. extract_design_tokens: every token as JSON, CSS variables, Tailwind config or W3C tokens. ' +
  'extract_design_md: the site\'s design as a DESIGN.md file. ' +
  'extract_assets, extract_svgs, extract_fonts, extract_videos, extract_audio, extract_lottie: the media a page uses, as URLs. ' +
  'Typical uses: studying how a design is built, moving your own or a client\'s site to a new stack, matching a client\'s brand. ' +
  'Not for: web search or general scraping, page text, pages behind a login, or design questions with no specific site. ' +
  `${RIGHTS_CONTENT} ` +
  'section= names a part of the page; selector= takes a selector from a previous result\'s `sections` (a miss returns the hero with a `note`). ' +
  'extract_code always reads the page in a real browser. The other tools read static HTML and fall back to a browser by themselves (usage.autoRender); ' +
  `render=true (+${RENDER_SURCHARGE} credits) forces it, for media that load on scroll. ` +
  'theme=dark selects a dark scheme where the site has one; `theme` reports which one came back. ' +
  `Preview pages (previewUrl, pagePreviewUrl) are unlisted and expire after ${PREVIEW_TTL_DAYS} days; screenshots (screenshot=true) are deleted after 7 days. ` +
  'Results carry `usage` (credits spent and left). ' +
  'send_feedback (free) reports a result that came back wrong to the MiroMiro team. ' +
  'Plan and credit limits return an error object: { code, reason, upgradeUrl }.'

const server = new Server(
  { name: 'miromiro', version: '0.14.3' },
  { capabilities: { tools: {}, prompts: {} }, instructions: INSTRUCTIONS }
)

server.setRequestHandler(ListPromptsRequestSchema, async () => ({
  prompts: PROMPTS.map(({ name, title, description, arguments: args }) => ({ name, title, description, arguments: args }))
}))

server.setRequestHandler(GetPromptRequestSchema, async (req) => {
  const prompt = PROMPTS.find(p => p.name === req.params.name || p.aliases?.includes(req.params.name))
  if (!prompt) throw new Error(`Unknown prompt: ${req.params.name}`)
  const args = req.params.arguments || {}
  const missing = prompt.arguments.filter(a => a.required && !args[a.name])
  if (missing.length) throw new Error(`Missing required argument: ${missing.map(a => a.name).join(', ')}`)
  return {
    description: prompt.description,
    messages: [{ role: 'user', content: { type: 'text', text: prompt.render(args) } }]
  }
})

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [...TOOLS.map(({ name, title, endpoint, description, inputSchema, outputSchema }) => ({
    name,
    title,
    description: [description, costLine(endpoint)].filter(Boolean).join(' '),
    inputSchema: withIntentArg(inputSchema),
    ...(outputSchema ? { outputSchema } : {}),
    annotations: { title, ...TOOL_ANNOTATIONS }
  })), FEEDBACK_TOOL]
}))

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  if (!API_KEY) {
    return {
      isError: true,
      content: [{ type: 'text', text: 'MIROMIRO_API_KEY is not set. Get a free key at https://miromiro.app/api/dashboard and set it in your MCP config env.' }]
    }
  }
  if (req.params.name === FEEDBACK_TOOL.name) return sendFeedback(req.params.arguments || {})
  const tool = TOOLS.find(t => t.name === req.params.name)
  if (!tool) {
    return { isError: true, content: [{ type: 'text', text: `Unknown tool: ${req.params.name}` }] }
  }
  const args = req.params.arguments || {}
  if (!args.url) {
    return { isError: true, content: [{ type: 'text', text: 'The "url" argument is required.' }] }
  }
  try {
    const out = await callApi(tool.endpoint, args)
    // A tool that declares an outputSchema must also return structuredContent
    // matching it (2025-06-18 spec), and structuredContent must be an object.
    // format=css|tailwind on the tokens endpoint returns a raw code string —
    // wrap it as { output }, which that tool's outputSchema declares.
    let structured
    try {
      const parsed = JSON.parse(out)
      structured = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : { output: parsed }
    } catch {
      structured = { output: out } // non-JSON body (css/tailwind block)
    }
    return { content: [{ type: 'text', text: out }], structuredContent: structured }
  } catch (err) {
    // Whole-site extraction on a plan without it: not a billing failure, a
    // feature the plan lacks - single sections stay open. Mirrors the remote
    // server's callTool.
    if (err.status === 402 && /whole website/i.test(err.apiMessage || '')) {
      return errorResult({
        code: 'site_requires_plan',
        reason: err.apiMessage.replace(/\s*Upgrade or add credits:.*$/i, ''),
        retryable: false,
        upgradeUrl: PACKS_URL,
        worksOnThisPlan: ['extract_code', 'list_site_pages']
      })
    }
    // Other plan and credit limits come back as a structured error too.
    if (err.status === 402 || err.status === 429) return errorResult(limitError(err))
    return { isError: true, content: [{ type: 'text', text: String(err.message || err) }] }
  }
})

/** send_feedback: one POST to /v1/feedback with the configured key. */
async function sendFeedback(args) {
  const body = {}
  for (const k of ['problem', 'url', 'tool', 'details', 'preview_url']) {
    if (typeof args[k] === 'string' && args[k].trim()) body[k] = args[k]
  }
  try {
    const { body: out } = await fetchApi('feedback', '', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
    return { content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out }
  } catch (err) {
    if (err.status === 429) return errorResult(limitError(err))
    return { isError: true, content: [{ type: 'text', text: String(err.message || err) }] }
  }
}

const transport = new StdioServerTransport()
await server.connect(transport)
console.error('miromiro-mcp running on stdio')
