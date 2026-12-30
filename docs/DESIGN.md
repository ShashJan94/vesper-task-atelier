# DESIGN.md — Vesper "Gothic Iconic" design system

Source of truth for the visual system shipped in `src/web/styles/`. Tokens live in `tokens.css`; nothing in the UI hard-codes a colour, radius or font outside that file except SVG chart palettes, which mirror the same values.

## 1. Concept

**Vesper** is a task *atelier* for developers who work in the dark: a candle-lit scriptorium. The interface should feel like an illuminated manuscript rendered in glass and gilt — obsidian ground, bone text, gold leaf for structure, crimson for action, stained-glass accent strips for ceremony. Gothic is reserved for **display and chrome**; body copy stays in a neutral humanist sans so the tool remains dense and legible for eight-hour use.

Signature devices:
- **Rose window** — 12-petal stained-glass mandala; used as brand mark, favicon and slowly rotating hero emblem on the sign-in screen.
- **Lancet arch** — `--arch` radius (semicircular top, small square foot) on auth cards, modal, Vigil stage and empty-state panels; small arch avatars in lists.
- **Stained-glass leads** — a 3 px hard-stop gradient strip on card tops (crimson → gold → violet → verdigris).
- **Gilded hairlines & glows** — 1 px `--line` borders, gold focus/glow on hover, crimson bloom on primary actions.
- **Candle flame** — animated Vigil flame (CSS `flicker`, respects reduced motion) and candle icons.
- **Engraved serif display** — Cormorant Garamond 700 in tracking-widened capitals for the wordmark, page titles and modal titles. Blackletter (Pirata One) was dropped after review: it read as decorative and shallow; gothic character is carried by the rose window, lancet arches, stained glass, gilt and crimson instead of by an ornamental face. Body and data text stay Inter / JetBrains Mono.

## 2. Tokens

| Role | Value | Use |
|---|---|---|
| `--ink` | `#07060b` | page ground |
| `--obsidian` / `--crypt` / `--reliquary` / `--vault` | `#0d0b14` / `#14111d` / `#1b1727` / `#241d34` | layered surfaces, sidebar, cards |
| `--bone` | `#efe7d8` | primary text |
| `--ash` / `--ash-dim` | `#a79fb9` / `#736c88` | secondary / tertiary text (never sole carrier of meaning) |
| `--gold` / `--gold-bright` / `--gold-deep` | `#d9b45f` / `#f4dc97` / `#8f6f2f` | structure, refs, headings, focus |
| `--crimson` / `--ember` | `#b3153d` / `#e8556c` | primary action, alerts, blocked |
| `--violet` | `#7d5cff` | "ready", created series |
| `--verdant` | `#2fb3a0` | done, completion series |
| `--azure` | `#5b8def` | review state |

Status colours map 1:1 to workflow stages: backlog `#7a7391`, ready `#7d5cff`, in progress `#d9b45f`, review `#5b8def`, blocked `#e8556c`, done `#2fb3a0`. Priority: P0 `#e8556c`, P1 `#d98a3f`, P2 `#d9b45f`, P3 `#8a84a0`.

## 3. Type

| Token | Family | Role |
|---|---|---|
| `--font-display` | Cormorant Garamond 700 | wordmark, page titles, modal titles, card headings for letters — uppercase, letter-spacing 0.07–0.12em |
| `--font-serif` | Cormorant Garamond 500/600/700 + italic | card titles, KPI numbers, task titles, descriptions, subtitles |
| `--font-sans` | Inter 400–700 | UI labels, controls, tables, badges (uppercase 10–11px, 0.14–0.22em tracking for kickers/labels) |
| `--font-mono` | JetBrains Mono 400/600 | refs (VES-12), timers, metric values, tokens |

Scale: page title `clamp(32px, 3.2vw, 46px)`; hero wordmark `clamp(64px, 9vw, 148px)`; KPI value 33px (28px mobile); card title 20px; body 14.5px/1.55; small 11–12px.

## 4. Geometry & spacing

- Radii: 6 / 12 / 18 px; arch `999px 999px 14px 14px / 120px 120px 14px 14px`; small arch `… / 46px`.
- Spacing rhythm: 6, 8, 10, 12, 14, 18, 24 px; page padding 30px desktop / 20px tablet / 14px phone; grid gap 18px.
- Elevation: `--shadow-card` + directional glow; gold glow on hover (`--glow-gold`), crimson bloom on primary (`--glow-crimson`).
- No blobs, no rounded-everything: corners are square-ish except where a gothic device is intended.

## 5. Components (state coverage)

| Component | Default · hover · focus · active · disabled | Notes |
|---|---|---|
| `.btn` / `.btn--primary` / `--ghost` / `--danger` / `--sm` | lift + glow on hover, 2px gold focus ring, press reset, 45% opacity disabled | icons 15px |
| `.nav-item` | ash → bone on hover; active: crimson→violet wash + gold inset bar + gold icon | collapses to icon rail ≤1080px, bottom bar ≤720px |
| `.card` + `.card--glass` / `--glow` / `--arch` | static; `--glass` adds stained strip; `--glow` gilded border | |
| `.kpi` | tone glow top-right; value in Cormorant; delta chip encodes direction+goodness | over-limit WIP turns crimson |
| `.st` / `.pr` / `.type-chip` / `.role-chip` | colour-mixed tint + border + dot; always paired with text | never colour alone |
| `.input/.select/.textarea` | border → gold on focus + 3px halo; `aria-invalid` crimson; inline `.field-error` | labels uppercase |
| `.table` | row hover wash; `.num` mono right-aligned; `.clickable` rows are focusable + Enter | wrapped in `.table-wrap` for overflow |
| `.modal` | arch top, crimson bloom, 260ms rise-in; Esc and scrim close; first field focused | `role=dialog aria-modal` |
| `.toast` | ok (verdant border) / error (ember border), 3.8 s / 6.5 s | `aria-live=polite` host |
| `.vigil-stage` | idle vs `lit` (ember bloom); flame flickers; timer mono 68px | |
| Charts | SVG, each mark carries `<title>`; `role=img aria-label` summary; legend with SVG swatches | see §7 |

## 6. Layout & responsive

- Shell: 272px sticky sidebar (Observe / Work / Governance) + sticky translucent topbar (crumb, Vigil pill) + 1480px max content.
- Breakpoints: 1200px (KPI 3-col, cards span 6), 1080px (icon rail), 980px (single-column detail/vigil/admin, stacked auth), 720px (KPI 2-col, bottom nav bar 44px targets, single-column forms).
- States per view: loading skeleton, empty state with a written line (`.empty`), error banner/card, forbidden "Sealed door" page, 401 → sign-in.
- Forms: labels, in-line field errors mapped from server `fields`, single submit in flight (`disabled`), modal focus return.

## 7. Charts (semantic colour roles)

| Chart | Marks | Palette | Reading note (on screen) |
|---|---|---|---|
| Burn-up | gold dashed scope line, teal area completion | gold/verdant | "gap = scope outpacing completion" |
| Status donut | segments + 24 gold rose ticks + 12-petal tracery rings | status palette | centre = task count |
| Created vs completed | grouped bars | violet / verdant | "two weeks violet over teal is a signal" |
| Cumulative flow | stacked area per status | status palette | "widest band = bottleneck" |
| Cycle time by member | horizontal bars | gold | diagnostic, not a score |
| Estimate vs actual | scatter + gold dashed y=x ideal | ember dots | "below diagonal = less logged focus" |
| WIP aging | 4 buckets, 11+ turns ember | violet / ember | oldest list with age pills |
| Vigil focus hours | single-series bars | ember | totals + interruptions |
| Priority mix | 4 horizontal bars | priority palette | open tasks only |

Tick rule: 4 divisions, integer y-values where possible. No pie charts except the rose donut.

## 8. Motion

- `breathe` on brand rose, `spin` 260 s on auth rose, `flicker` 2.6 s on flame, `pulse` on burning pill, `shimmer` on skeletons, `modalIn`/`toastIn` 260–280 ms `cubic-bezier(.22,.61,.36,1)`.
- `prefers-reduced-motion: reduce` zeroes every animation/transition and scroll-behavior at the base layer.

## 9. Accessibility & performance notes

- Contrast: bone on obsidian ≈ 15:1; ash on crypt ≈ 6:1; gold on obsidian ≈ 8:1; ember/delta chips are paired with arrows and text.
- Keyboard: focus-visible 2px `--gold-bright` ring on every control; skip-free linear DOM order; board move buttons are real buttons with `aria-label`; table rows focusable via `tabindex` + Enter.
- No inline `style` attributes anywhere (CSP `style-src 'self'`); dynamic paint happens through CSSOM (`.style.width`, `.style.background`) or SVG presentation attributes.
- Motion budget: three keyframes on the login screen; no animation in data tables or nav.
- Fonts: 3 families / 10 woff2 files (Cormorant Garamond, Inter, JetBrains Mono), latin subset, self-hosted, `font-display: swap` via Google's CSS.
