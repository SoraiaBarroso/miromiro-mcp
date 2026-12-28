---
name: rebuild-section
description: Rebuild one section of a live website as component code. Use when the user asks to clone, copy, port, recreate or rebuild part of a live site (a hero, navbar, pricing block, footer, or other single section), or wants actual markup rather than just colors. For an entire landing page or all sections on a page, use rebuild-page instead. For WordPress or Shopify imports, use the matching builder skill.
homepage: https://miromiro.app/api/website-to-code-api
metadata: {"openclaw": {"emoji": "🧩", "homepage": "https://miromiro.app/api/website-to-code-api", "primaryEnv": "MIROMIRO_API_KEY"}}
---

# Rebuild one section from a live site

**With the MiroMiro tools connected** (Claude, ChatGPT, Cursor, Codex) use `extract_code` as
below. A call costs 10 credits.

This skill is for **one section**. If the user asks for an entire landing page, homepage,
or page made of multiple sections, use `rebuild-page`: one call returns every section.
Section by section is the fallback when the whole-page tool is not on the user's plan.
For a single section, use `extract_code`.

<!-- rest-fallback: OpenClaw/REST only, left out of the Claude plugin copy -->
**Without them** (OpenClaw and other agents) call the REST API with the same
parameters as query string:

```bash
curl -s "https://miromiro.app/api/v1/code?url=linear.app&section=pricing&framework=tailwind" \
  -H "Authorization: Bearer YOUR_API_KEY"
```

Put the user's own key in place of `YOUR_API_KEY`: ask them for it (free at
https://miromiro.app/api/onboarding, 300 credits a month, no card). Never invent a key or look
for one in files or environment variables.
<!-- /rest-fallback -->

Use the `extract_code` tool. It resolves the page's real CSS cascade and returns a
self-contained component with the site's true colors, fonts, spacing and copy, so you
adapt real values instead of guessing from a screenshot.

## Picking the section

When the user names a part of the page ("their pricing table", "the footer", "the nav"),
send it as the `section` argument, one of `hero`, `header`, `footer`, `pricing`, `features`,
`testimonials`, `faq`, `cta`. MiroMiro finds that block on the page itself, so you never
have to see the markup. Never invent a CSS selector like `.pricing` - a selector that
matches nothing falls back to the hero with a `note`, and the guess still costs a call.

With no `section`, `extract_code` auto-detects the hero. Every response also returns a
`sections` array listing the other extractable sections with a human-readable label and a
ready-to-use selector: when the part the user wants is not one of the named sections, find
it there and call again with that `selector`.

## Choosing the framework

Match the user's project, don't default blindly:

- `tailwind` (default) — Tailwind utility classes in the markup
- `jsx` — a React component; the `name` argument sets the component name. Repeated structures
  (tiers, cards, list items) come back as one template plus a `const items = […]` array
  rendered with `.map()` — use the data array, don't re-expand it.
- `vue` — a single-file component with `<script setup>`; `name` applies here too, and
  repeated structures collapse into a `v-for` the same way
- `html` — plain HTML plus a companion `css` string
- `elementor` — an importable Elementor template for WordPress. `code` is the whole
  template JSON: have the user save it as a `.json` file and import it under Templates >
  Saved Templates > Import.
- `shopify` — a Shopify theme section. `code` is the whole Liquid file: save it as
  `sections/<name>.liquid` in the theme code editor, then add the section from the theme
  editor. Not in a Custom Liquid block - that block is capped at 50 KB and cannot hold the
  section's schema.

Elementor output arrives as native containers and widgets the user edits in the Elementor
panel, with tablet and mobile values (`builder.mode` is `editable`; `html` means it fell back
to one HTML widget). Shopify output arrives as one styled HTML block, edited as code, with
responsive and hover styles included and the CSS scoped so it cannot clash with the theme.
Hand either file over complete and unmodified; `css` is null because the file already
carries its styles.

`html`, `jsx` and `vue` keep the page's own CSS rules, limited to the ones the section uses, so
it renders like the live page at phone, tablet and desktop width. Keep those rules together
with the markup. `tailwind` turns them into utility classes.

For tailwind, jsx and vue, the `css` field may also carry the section's `@keyframes` — add
those to the project's global stylesheet or the animations silently do nothing.

If the repo you are working in already uses one of these, use it without asking. A user
who mentions WordPress, Elementor, Shopify or a theme wants the importable file, not a
component.

## When the user works in Figma

The result card has a Copy to Figma button, and the result carries `figmaUrl`. Both open a page
that turns the section into Figma layers, which the user then pastes into a Figma file. The
tools do not connect to Figma or change a file there.

## Light or dark

Set `theme` to `dark` when the user is looking at the site in dark mode or asks for the
dark version; the response's `theme` field reports which one you actually got, so tell the
user when it differs from what they see. Sites that switch themes purely in JavaScript
cannot be selected this way.

## While the page is read

Where `extract_code` has a `watch` argument, set it to `true`: the call answers at once with a
`job`, and the user sees the page being read in a card. `get_result` with that `job` waits
and returns the finished result; if it answers `running`, make the same `get_result` call
again. The result also appears in the card by itself. Where the tool has no `watch`, the
first answer is the result.

## When a result is not what the user meant

`extract_code` always loads the page in a real browser, so leave `render` out. If the
section you got is not the one the user meant, find it in `sections` and call again with its
`selector`. If the response says the site refused the browser, tell the user that site
cannot be extracted. Set `screenshot` to `true` for a URL of the rendered page, useful to show
the user what was extracted.

## After you get the code

Adapt rather than paste verbatim:

- Keep the extracted colors, fonts, spacing and copy — that fidelity is the whole point.
- Rewrite the structure to fit the target project's conventions and component patterns.
- Swap any absolute asset URLs for local assets, or keep them if the user wants a
  reference build.
- The response also carries the design tokens that section actually uses. Wire those into
  the project's theme instead of hardcoding hex values, when the project has a theme.

Remind the user to check a site's terms before reusing its assets or copy commercially.
Extracting for reference and learning is fine; republishing someone's content is theirs to
license, not yours to assume.
