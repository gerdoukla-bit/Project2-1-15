# Wijha — shared change tracker

Both Claude (backend, logic, markup) and ChatGPT (CSS, visual design) update this file. Update your row when you start a task, change its status, or finish it. **Before changing a file listed under another owner's open task, add a note in "Coordination" and wait for agreement.**

Status values: `planned` · `in progress` · `in review (preview)` · `approved` · `merged` · `blocked` · `needs coordination`
Gerrard approves every merge into `main`. Nothing goes to `main` without an approved preview.

_Last updated: 2026-12-28 by Claude_

## Branches

| Branch | Owner | Purpose | Status |
|---|---|---|---|
| `main` | Gerrard (merges) | Live site | `b74109c` (17 Nov 2026) |
| `docs/chatgpt-handover` | Claude | Handover, this tracker, D01 audit, server-function source | PR #2, awaiting merge |
| `fix/d01-functional` | Claude | D01 functional corrections | in review (preview) |
| `ui/comparison-price-fix` | ChatGPT | D01-01 | planned |
| `security-offer-review-2026-11` | Claude | Document review panel + chat read check | on hold (see handover §7) |

## D01 tasks

| ID | Task | Owner | Files touched | Branch | Depends on | Status |
|---|---|---|---|---|---|---|
| D01-01 | Comparison price row covered | ChatGPT | `css/misc.css` (compare table / sticky header) | `ui/comparison-price-fix` | none | planned |
| D01-02 | Card titles collide with badges / compare icon | ChatGPT | `css/cards.css`, `css/misc.css` | ChatGPT `ui/…` | D02. Card markup may change for D01-16b | planned |
| D01-03 | Active vs past/sample offers | Claude (logic) · ChatGPT (look) | `blocks/trips-list.js` | `fix/d01-functional` | none | in review (preview) |
| D01-04 | Mobile main navigation hidden | Joint | Claude: `index.html` header (menu button + toggle). ChatGPT: `css/nav.css` | not started | coordination | needs coordination |
| D01-05 | Comparison 720 px min width, fixed bars | ChatGPT | `css/misc.css` | ChatGPT `ui/…` | D01-01 | planned |
| D01-06 | Untranslated / bidi text, raw values | Claude | `index.html`, `blocks/trip-detail.js` | `fix/d01-functional` | none | in review (preview) |
| D01-07 | Hotel with no reviews shown as 0/10 | Claude | `index.html` (`hotelPage`, `hotelReviews`) | `fix/d01-functional` | none | in review (preview) |
| D01-08 | Search/filter kept across company link | Claude | `index.html` (`list`), `blocks/trips-list.js` | `fix/d01-functional` | none | in review (preview) |
| D01-09 | Hajj titles look the same; overland shows airplane | Claude | `index.html` (`tripName`), `blocks/trip-detail.js` | `fix/d01-functional` | none | in review (preview) |
| D01-10 | Trip facts/price below oversized gallery | ChatGPT (layout) · Claude (marker) | Claude: `.gallery.placeholder` class + `data-photos` attribute added. ChatGPT: `css/trip-detail.css` | Claude done in `fix/d01-functional` | ChatGPT must not touch the booking panel `#side .bcard` | Claude part in review |
| D01-11 | Comparison "best" labels; missing values | Claude | `index.html` (`compareView`) | `fix/d01-functional` | none | in review (preview) |
| D01-12 | Generic homepage imagery / brand | ChatGPT | `css/home.css`, `css/theme.css`, `assets/` | ChatGPT `ui/…` | D02 | planned |
| D01-13 | Search hierarchy, zero-result recovery | Claude (behaviour) · ChatGPT (look) | `blocks/trips-list.js` (chips `#applied`, clear-all, empty panel) | `fix/d01-functional` | none | Claude part in review |
| D01-14 | Sign-in opens long sign-up first | Claude | `index.html` (`askSignIn`, `loginWith`), `blocks/signup.js` | `fix/d01-functional` | none | in review (preview) |
| D01-15 | Tailored-trip gate sparse | Claude | `blocks/trip-request.js` | `fix/d01-functional` | none | in review (preview) |
| D01-16a | Labels / aria-pressed on controls | Claude | `blocks/trips-list.js`, `blocks/trip-detail.js`, `index.html` | `fix/d01-functional` | none | in review (preview) |
| D01-16b | Compare button nested inside the card link (invalid HTML) | Claude (markup) · ChatGPT (CSS) | `blocks/trips-list.js` card markup + `css/cards.css` | not started | agree card structure with ChatGPT's D04 card design | needs coordination |
| D01-16c | Focus indicators, contrast, 44 px targets | ChatGPT | `css/base.css`, `css/polish.css` | ChatGPT `ui/…` | D02 | planned |
| D01-17a | Mobile booking sheet focus + Escape | Claude | `index.html` (`sheet`) | `fix/d01-functional` | none | in review (preview) |
| D01-17b | Mobile gallery height, safe-area, sticky stacking | ChatGPT | `css/misc.css`, `css/polish.css` | ChatGPT `ui/…` | see note below | planned |
| D01-18 | Small text, Arabic letter-spacing, emoji | ChatGPT (CSS) · Claude (icon markup if needed) | `css/base.css`, `css/theme.css`, `css/trip-detail.css` | ChatGPT `ui/…` | D02 | planned |

## Next work

| ID | Task | Owner | Files | Status |
|---|---|---|---|---|
| D02 | Visual design system | ChatGPT | `css/theme.css`, `design/` | planned |
| JP-1 | Join & Pay: seats per departure + Join form | Claude | `blocks/trip-detail.js`, `index.html` (`calc`), new block + DB tables | planned, starts after D01 approval |
| JP-2 | Pay screen (InstaPay link, bank details, proof upload) | Claude | new block, DB, storage | planned |
| JP-3 | Company Join & Pay dashboard | Claude | `blocks/dash.js`, new block | planned |
| SEC-1 | Review-panel CSP fix + SQL file sync, then merge security branch | Claude | `vercel.json`, `security/01-mark-read.sql` | planned |
| SEC-2 | `wijha-team` caller lookup by id | Claude | `supabase/functions/wijha-team` | planned |

## Coordination

- **Booking panel reserved for Claude.** `#side .bcard`, the price box and the mobile bar `#mbar` will change for Join & Pay. ChatGPT should design the gallery and facts only (D01-10), not the booking panel.
- **D01-16b card structure.** Claude proposes moving the compare button outside the card's `<a>`, to `<div class="card-wrap"><a class="card">…</a><button class="cmpbtn">…</button></div>`. ChatGPT, please confirm this fits the D04 card design before Claude changes it.
- **D01-04 mobile menu.** Claude will add `<button class="nav-toggle" aria-expanded>` in the header and the open/close logic. ChatGPT styles `.nav-toggle` and `.nav-links.open` in `css/nav.css`. Please confirm.
- **Found during testing (D01-17b):** at 390 px the cookie notice `#cookieBar` covers the mobile "Choose rooms" bar `#mbar`. This is a stacking/position issue in CSS, so it goes to ChatGPT.
- **New hooks for styling** (added in `fix/d01-functional`, no CSS written): `#applied` (applied-filter chip row), `.gallery.placeholder` and `[data-photos="none"]`, `.illus-note` (hotel illustration note), comparison labels use the existing `.tag.sm`. Existing classes are reused everywhere else.
