# The page background system

Reference for what paints the page, what is allowed to reach it, and what a
store that never opened the panel renders. Written against the code, not the
intent: every claim here has a test named next to it.

## 1. Ownership — one variable, one owner

| Layer | Variable | Written by | Read by |
|---|---|---|---|
| Shell (`.app-inner`) | `background-color` | `app.css` → `var(--bg-store)`; day/night faces in `01-settings/global-settings.scss` | the element that covers the viewport |
| Page canvas | `--gs-canvas` / `--gs-canvas-night` | `globalVars()` — the flat-colour element, else the preset | `--bg-store`, `--bg-page` |
| Night shell | `--gs-shell-night` | `globalVars()` — **only** when the type is a flat colour | `html.dark .app-inner` |
| Media layer | `--gs-bg-media-day` / `-night`, `-size`, `-position`, `-repeat` | `globalVars()` from `backgroundLayer()` | `.store-bg` |
| Veil | `--gs-bg-scrim` / `-night` | same | `.store-bg__scrim` |
| Switch | `data-bg-media="<type>"` | `globalAttributes()` — only when a media type is usable | `background.scss` |
| Surfaces 1–3 | `--gs-surface-N` / `-night` | one row of `ELEMENT_SPECS` | the bridge (`--surface-N`) |
| Muted ink | `--gs-ink-3` / `-night` | its own row | `--ink-3` |

The element table (`ELEMENT_SPECS` in `app/lib/storeSettings.ts`) is the registry:
one row per element, naming the three manifest fields it reads and the two
variables it may write. Reading and emitting both walk it, so an element cannot
reach a neighbour's variable — it does not know its name.

**Priority, one chain, no `!important`:**

```
element (mode = custom, valid colour)
  → the preset (surface_preset / text_tone)
    → the theme's own token
```

`tests/settings/element-separation.test.ts` asserts the emitted **key set** per
setting, not just the values: a change that moves a neighbour fails there.

## 2. The layer, and why it is a fixed sibling

`body` already paints `--bg-store`. A `background-attachment: fixed` image on it
is broken on iOS and repaints the page per frame. So a media background is a
`position: fixed` element **before** `.app-inner` in the DOM (`ThemeLayout`),
`z-index: -1`, `pointer-events: none`, `aria-hidden`. It costs nothing while
off-screen because it never leaves the viewport.

It is rendered only when the chosen type actually produces a layer. A flat
colour, a gradient and a pattern are painted from variables with **no DOM at
all**; the element exists for a still image (the poster), a video, and the
scrubbed video.

Both modes are mapped in the stylesheet (`html:not(.dark)` / `html.dark`), never
inline, because an inline declaration on `<html>` out-ranks every rule and a day
string could never be replaced by its night face.

### The gutter

`app.css` reserves the viewport scrollbar gutter (`scrollbar-gutter: stable`) so
opening a drawer never shifts the page. A fixed box is clipped to the scrollport,
which that gutter makes narrower than the viewport — measured by reading pixels
out of a screenshot: the layer's box ended at 640 while the last ~15px of the
page stayed canvas-coloured. Nothing on the layer can paint there; only the
canvas reaches it. So `html[data-bg-media]` paints the canvas with the page's own
colour and `body` gives up its background (it would otherwise paint as a box
above a negative `z-index` child and hide the layer).

Result: that band is the page's canvas colour, **never white by accident**. On a
scrolling page it is the scrollbar's own track; on a short page it is the same
colour the page would have had without a media background.

## 3. `.app-inner` — the audit

`.app-inner` is the only element that covers the viewport. It used to be painted
`@apply bg-white`, a hard white that ignored every token; it is now
`background-color: var(--bg-store)` with explicit mode rules, and the utility
class is gone. That matters beyond tidiness: `html.dark .bg-white { … !important }`
in `02-generic/dark.scss` could not be overridden by any selector, so the one
case that must repaint this sheet — a media background, which needs it
transparent — could only have won by shouting back with a second `!important`.

What paints at page level across the routes:

| Level | Paints? | Consequence when a media background is on |
|---|---|---|
| `html` / canvas | yes, `--bg-store` (day) / shell night | covers the scrollbar gutter, which the layer cannot reach; sits **under** the layer |
| `body` | yes — **transparent** under `[data-bg-media]` | stops the white sheet from painting above the layer |
| `.app-inner` | yes — **transparent** under `[data-bg-media]` | the layer shows through |
| `main#main-content` | no | — |
| `.s-block` | `--bg-section`, default `transparent` | blocks become windows onto the background; a block that sets a band still paints it |
| `.selia` sections | no (a night tint only) | as above |
| Cards and panels (`bg-white`, `--bg-card`, `--pc-bg`) | yes | they stay opaque; that is the point of a surface |
| Header | yes — own palette (`--morph-*`) | unaffected |
| Footer | yes — own palette (`--ft-*`) | unaffected |

**The known consequence, stated plainly:** text that sits directly on a block
with no card behind it now sits on the image. The mitigation is the veil
(`تعتيم فوق الصورة`, four levels), which is a property of the background rather
than of every block that happens to sit on it. A merchant who picks an image
without a veil owns that decision; the theme does not silently paper over it.

`tests/styles/background-shell.test.ts` pins the three structural facts: both
mode faces, the two transparency selectors (day and night), and that the layer
is a sibling of the shell.

## 4. Area boundaries

The global elements are **defaults**, not a coat of paint over areas that have
their own identity:

- **Header** — `--morph-glass-color: var(--surface-1, #ffffff)` is the default;
  `header_glass_color` is written inline on the header root by `headerVars()`,
  so a merchant's header colour wins in both modes. Chain: merchant → global
  surface → design fallback.
- **Footer** — `--ft-*` only, written from `footerSettings` as `--ft-*-user`.
  It reads **no** global surface, canvas or ink token; the reference face is its
  own. `data-footer-dark` selects the face, because `footer_is_dark` is a colour
  choice, not the visitor's mode.
- **Product card** — `--pc-bg` / `--pc-image-bg` are inline and win over the
  global surface; the global element only supplies their default (see
  `tokens.scss` and `product-card.scss`).
- **Neither the header nor the footer reads `--gs-bg-*`, `--gs-shell-night` or
  `data-bg-media`** — asserted in `background-shell.test.ts`, so a future edit
  cannot quietly put a page background behind the two areas that own their
  palette.

## 5. Compatibility — what an untouched store renders

- `globalVars()` on an empty payload returns `{}` and `globalAttributes()` returns
  `{}`. No variable, no attribute, no element. (`element-separation.test.ts`)
- The preset still emits the same thirteen variables with the same values; the
  flat-colour element adds `--gs-shell-night` **only when it is chosen**, so a
  preset store's night shell stays on `--surface-1`, the level it has always
  painted. (`element-separation.test.ts`, `storeSettings.test.ts`)
- A media type whose field is empty produces no layer and therefore no
  `data-bg-media`: the shell stays opaque instead of turning the page
  see-through behind an empty layer. (`storeBackground.test.ts`)
- The saved-value compatibility rule: every new field is additive. No existing
  `global_*` id changed meaning, and `surface_preset` / `text_tone` still own
  exactly what they owned before.

## 6. Scroll-driven video

Measured before it was built, and gated on the result:
[`SCROLL-VIDEO-FEASIBILITY.md`](./SCROLL-VIDEO-FEASIBILITY.md). Desktop p95 frame
lag 242–295ms, mid-range-phone emulation 448–473ms at 17fps. The type ships with
a ≥1024px gate and a poster fallback below it; the gate is the finding, not a
preference.

## 7. Where the merchant puts the picture in

`global_bg_image` (and the two posters and the night logo) is
`type: "string"`, `format: "image"`. That single line means an **uploader** in
the hosted panel — `THEME-SETTINGS.md` §2 lists `image` as a `string` format and
says the panel stores a title/URL for it. The theme reads the URL and nothing
else, so both panels write the same kind of value.

Two panels, two sources for that value:

| Panel | How the file gets in | What is stored |
|---|---|---|
| Salla's hosted editor | the media library button | a CDN URL |
| `SettingsStudio` (the dev FAB) | «رفع صورة» → `POST /__twilight/preview/image` | `/__twilight/preview/image/<hash>.<ext>` |

The dev upload route is the engine's own (the one its built-in editor uses): it
accepts png/jpeg/webp/gif/avif up to 5 MB, writes the bytes to
`twilight-preview-assets/` next to `twilight.json`, and answers with a short
URL. That is why the studio does **not** inline the file as a `data:` URL — the
preview state has a 2 MB ceiling, and one base64 picture would spend all of it
and slow every later save. `isCssUrl()` rejects `data:` for the same reason
(`tests/lib/cssUrl.test.ts`).

The field is conditional (`global_bg_type = image`), and the dev panel states
that in words — «يظهر عندما: نوع خلفية الصفحة = صورة» — instead of the generic
«إعداد مشروط بقيم أخرى», because a merchant looking at a field that paints
nothing needs the unlocking value, not the fact that one exists.
