---
name: "elementor-section"
description: "Turn a section of any live website into an Elementor template the user imports into WordPress. Use when the user builds with WordPress or Elementor and wants a hero, pricing table, header, footer, features, testimonials, FAQ or CTA \"like <site>\" on their own site, or asks for an Elementor template or JSON from a website."
---

# Website section → Elementor template

MiroMiro reads the live page, resolves its real CSS (colors, fonts, spacing, responsive and
hover styles) and returns a complete Elementor template file. The user imports it once and
the section is on their WordPress site, styled like the original.

## 1. Get the template

Call `extract_code`
with the page, `framework: "elementor"` and, when the user named a part of the page, `section`.

`section` is one of `hero`, `header`, `footer`, `pricing`, `features`, `testimonials`,
`faq`, `cta`. Omit it for the hero. Never guess a CSS selector: the response lists the
page's other sections in `sections`, each with a ready `selector` for a second call.

A call costs 10 credits. The page is always loaded in a real browser, so leave
`render` out.

Where `extract_code` has a `watch` argument, set it to `true`: the call answers at once with
a `job`, and the user sees the page being read in a card. `get_result` with that `job` waits
and returns the finished file; if it answers `running`, make the same `get_result` call
again.

## 2. Hand over the file

`code` is the whole template JSON. Give it to the user **complete and unmodified** - an
edited or shortened file fails to import. Save it as `<site>-<section>.json`.
`css` is null on purpose: the styles are inside the file.

## 3. Tell them how to import it

1. WordPress admin → **Templates → Saved Templates → Import Templates**, choose the `.json`
   file, **Import Now**.
2. Open the page in Elementor, click the folder icon (**Add Template**) → **My Templates**,
   **Insert** the section.

## 4. Set expectations

- The section arrives as **native Elementor containers and widgets** (Heading, Text Editor,
  Button, Image), measured at desktop, tablet and phone width, so text, images, colors and
  spacing are changed in the Elementor panel. Icons and shapes with no matching widget come
  as small HTML widgets in place. `builder.mode` in the result says `editable`; `html` means
  the section was too large and arrived as one styled HTML widget instead.
- Hover styles are kept as Elementor hover settings, and responsive values as Elementor's own
  tablet and mobile settings.
- The text and images belong to the site it came from. Unless it is the user's own site,
  tell them to replace the copy, logo and photos with their own before publishing.

## Good to know

- Want the same section for a non-WordPress project? Call again with `framework` set to
  `tailwind`, `html`, `jsx` or `vue` (a new 25-credit extraction).
- `theme: "dark"` returns the site's dark version when it has one; the response's `theme`
  field says which you got.
