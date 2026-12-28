---
name: rebuild-page
description: Rebuild a complete page from a live website in the user's project. Use when the user asks to clone, copy, port, recreate or rebuild a landing page, homepage, or another full page in React, Vue, Tailwind or HTML. For one block only, use rebuild-section. For a multi-page site, first discover and select pages with list_site_pages.
homepage: https://miromiro.app/api/website-to-code-api
metadata: {"openclaw": {"emoji": "🧱", "homepage": "https://miromiro.app/api/website-to-code-api", "primaryEnv": "MIROMIRO_API_KEY"}}
---

# Rebuild a whole page from its extracted sections

Use the page extraction tool once for a known page URL, then build and check the result
in the user's project. Keep extraction, local implementation, and local preview distinct:
the API's `pagePreviewUrl` shows the extracted page, while the project's running preview
shows your implementation.

## 1. Choose the right extraction

- For a known URL and one page, call `extract_page` directly. Do not call
  `list_site_pages` first; that tool is for discovering URLs across a site.
- `extract_page` is part of the paid plans and costs 30 credits a page, whatever its
  length. On a free plan it returns a `site_requires_plan` error with `reason` and
  `upgradeUrl`: tell the user, and offer to rebuild the page section by section with
  `extract_code` (10 credits a section, on every plan), working down the `sections` list
  its first result returns.
- Match the user's stack. For React, set `framework: "jsx"` and
  `intent: "rebuild_page"`. Respect an explicitly requested stack over defaults.
- Start with the default output size, even when building files. A whole page at full size
  can create a very large tool response and slow down or crowd out implementation.
  Inspect each section's `truncated` flag; if omitted code matters, re-extract only that
  selector with `full: true` (up to 1,500 elements) or split it into smaller selectors.
- Do not add separate brand, token, font, or media calls by default. The page result is
  the first source of truth. Make another call only when the code is missing something
  needed by the requested implementation.

## While the page is read

Where `extract_page` has a `watch` argument, set it to `true`: the call answers at once with a
`job`, and the user sees the page being read in a card. `get_result` with that `job` waits
and returns the finished result; if it answers `running`, make the same `get_result` call
again. The result also appears in the card by itself. Where the tool has no `watch`, the
first answer is the result.

## 2. Check the extraction before building

Inspect `complete`, `pending`, `skipped`, `failed`, section-level `truncated`,
`notShown`, `truncation_note`, and `note`:

- If `pending` has sections, retry `extract_page` once with the same URL and options.
- If `notShown` is present, those sections were read but did not fit in the reply, which is
  normal for a long page. Get each one with `extract_code`, the same page and framework, and
  its `selector`.
- Extract only the needed `skipped` or `failed` selectors with `extract_code`.
- For a truncated section, use `full: true`; if it remains too large, extract it by
  selector and keep the returned structure intact.
- Do not describe the capture as complete while any of these omissions remain. Tell the
  user what could not be captured instead of filling the gap with invented source details.

`complete: true` means no section is still pending. A finished page can still leave parts
out: `skipped` (sections after the first 14), `failed`, and `truncated: true` on a section
cut at the element limit; `note` says which in one sentence. It does not mean the
resulting project has compiled or visually matched the live page.

## 3. Build in the user's project

Inspect the existing app and follow its entry points, package manager, styling setup, and
component conventions. Preserve the extracted section order, wording, layout, responsive
rules, CSS, and image references. For JSX, create a coherent page component and keep
section styles scoped so they do not leak into unrelated routes. Add extracted keyframe
CSS to the project's global stylesheet when the result includes it.

Avoid rewriting the extracted layout from memory or replacing real content with generic
placeholders. Adapt only what the target framework requires, and keep a short record of
material changes such as asset localization or unsupported interactions.

## 4. Run and inspect the local preview

If the current client has no project files or shell, return the extracted sections in
order with `pagePreviewUrl` and say that no local implementation or visual check was
performed. Do not imply the API preview is a working app.

Use the project's existing commands. Start its development server, open the rebuilt route
in the available browser, and check at desktop and phone widths. Compare with the live
page at the same viewport. Fix visible layout, typography, spacing, and asset mismatches
before reporting completion. Check that the app compiles and that the browser console has
no implementation errors. If browser inspection is unavailable, state that the local
preview was not visually checked.

Do not treat the API's `pagePreviewUrl` as the local project preview or as proof that the
React project works. It is the reference rendering of the extracted API output.

## 5. Report clearly

Give the user the changed files, the local preview route, and what was checked. Report any
remaining missing or truncated sections, interactions that still need implementation,
and material differences from the live page. The page's text, images, logos and
fonts belong to the site's owner: on a site that is not the user's own, a client's or
licensed to them, say that these need replacing before the result is published.
