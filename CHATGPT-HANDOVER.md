# Wijha — handover for UI/UX work (ChatGPT) · updated 2026-12-28

GitHub (`gerdoukla-bit/Project2-1-15`) is the single source of truth. Read this file before every change.
**Live task status, owners and branches are in [`design/CHANGE-TRACKER.md`](design/CHANGE-TRACKER.md).** The D01 audit is in `design/D01-UI-UX-Audit.html`.

## 1. Who does what

| Area | Owner |
|---|---|
| Look and feel: colours, fonts, spacing, layout, CSS, visual design of screens, copy tone | **ChatGPT** |
| Database, security, business logic, server functions, integrations, JavaScript behaviour, data flows, deployment | **Claude** |
| Product decisions, approvals, merging to `main` | **Gerrard** |

If a design change needs new data, a new button action or a new field, write it as a request (section 8). Do not add the logic yourself.

## 2. Branches and what is live

| Branch | State | Notes |
|---|---|---|
| `main` | **Live / production.** Last change 2026-11-17 (`b74109c`). | Vercel deploys every push to `main` to production (project2-1-15.vercel.app). |
| `security-offer-review-2026-11` | 4 commits ahead of `main`, **not merged**. Preview-deployed only. | See section 7. Do not edit it, merge it or delete it. |
| `main-2` | Old snapshot from 2026-09-08 (3 files). | Obsolete. Ignore it. |
| `docs/chatgpt-handover` | This document, plus the server-function source code. | Docs only, no change to the site. |

**Latest working version = `main`.** Repositories `Project2-1-14`, `Project2-1-16` and older are previous copies. Do not use them.

### Rules to prevent overlap
1. Never commit or upload straight to `main`. Uploading files on GitHub's website with "commit to main" puts them live immediately.
2. Work on a branch named `ui/<topic>` (for example `ui/theme-refresh`). Vercel gives every branch a private preview link.
3. Open a pull request into `main`. Gerrard merges it after checking the preview. Claude checks that nothing functional broke.
4. One topic per branch. Before starting, check the open pull requests so two branches don't change the same file.
5. **This repository is public.** Never commit keys, passwords, client data or the `research/` notes.

## 3. Features

### Built and live on `main`
- **Public site:** home page, trips list with filters, trip page (itinerary, hotels, included/excluded, room-mix price calculator), side-by-side compare, hotel page with review summary, company profiles.
- **Accounts:** client sign-up, drop-down sign-in with "forgot password", client account page, company sign-up, Cloudflare Turnstile captcha.
- **Company console:** company dashboard; team management with two roles (admin, agent) through the `wijha-team` function; offer editor (data, stages, included/excluded, hotels, visa/notes, FAQ, photos).
- **Offer intake:** upload in any form (PDF, Word, image, Excel template, text, link), turned into draft offers by AI through `wijha-extract` (Gemini first, then DeepSeek, Claude as fallback). Separate secure upload page ("vault") on its own domain through `wijha-vault-bridge`.
- **Preview of draft offers** exactly as clients will see them (`#/preview/<id>`), with "send for review".
- **One Messenger-style chat** for clients and companies, with contact-detail blocking.
- **Tailored trip request** (honeymoon, group, family), with company quotes.
- **"Price confirmed X days ago"** freshness stamps, plus a "needs update" list for staff.
- **Legal pages** (terms, privacy, cookies, refund) and a cookie notice.
- **Command centre** (admin.html) for Wijha staff: offers, review, intake, companies, chats.
- **Email templates** (emails.html).
- **Security:** the "mark as read" chat check was applied to the database on 2026-12-09 and tested with 8 role cases. Only people in a conversation can mark it read, and people who aren't signed in are blocked.

### In progress
- **Offer document review panel:** on branch `security-offer-review-2026-11`, not live (section 7).

### Pending (not started)
1. **Join & Pay** (agreed 2026-11-30). Inside offer pages:
   - seats for each departure date and a "Join this trip" form
   - a pay screen with the company's InstaPay link and bank details, a booking reference, and a screenshot upload
   - the company confirms receipt
   - a company dashboard: upcoming trips, seats sold, paid / overdue / outstanding amounts, upcoming payments, activity feed, traveller list export
   - reminders and instalments

   Clients pay the company directly. Wijha takes no fee for now. **Claude builds the logic; ChatGPT may design the screens once Claude has added the markup and class names.**
2. Fix: the review panel's PDF preview will be blocked by the site's security policy (CSP `frame-src` does not allow `blob:`). Claude will fix this before merging.
3. Security check: `wijha-team` should look up the caller's profile by their own id rather than "first visible row". Claude will check this.
4. Move the last three features out of `index.html` into blocks: compare (`compareView`), hotel page (`hotelPage`), booking price maths (`calc`).
5. Missing from GitHub (they exist only in earlier work sessions): `sql/` (database change history), `tests/`, `vault/` (secure upload project). Claude will rebuild or add them. `research/` must stay out of this public repository.
6. Later phases: visa tools, sales to other markets (Gulf countries, local currency), social-media post generator, AI trip-research service, B2B partner offers (Bokun-style), online payment through Wijha with payouts.

**Hosting note:** the database (Supabase, free plan) pauses after about a week with no visitors. While it is paused, the live site shows no offers. Restore it from the Supabase dashboard, or move to the paid plan.

## 4. Frontend architecture

There is no framework and no build step: plain HTML, CSS and JavaScript files served by Vercel. Data comes from Supabase over its REST API.

```
index.html     public site shell: menu, routes (#/trips, #/trip/<id>, #/company …), data loading, translations, + compare / hotel page / price maths
admin.html     command centre + company console (its CSS is INLINE in this file, ~9 KB <style> block)
emails.html    email templates (own inline CSS)
vercel.json    hosting + security headers (CSP). Claude only.
blocks/        one feature per file, loaded with <script defer>. core.js is the engine.
css/           the public site's look, one file per area
supabase/functions/   server functions (wijha-extract, wijha-vault-bridge, wijha-team)
security/      (on the security branch) database security changes
```

### Blocks (all JavaScript, owned by Claude)
`core.js` (engine: slots, error boundary, `?blocks_off=<name>` switch) ·
public: `home`, `trips-list`, `trip-detail`, `signup`, `login-drop`, `account`, `dash`, `offer-popup`, `preview`, `chat` (injects its own styles), `trip-request`, `company-team`, `vault-intake`, `faq`, `photos`, `freshness`, `legal` ·
admin: `admin-faq`, `admin-photos`, `admin-freshness`, `vault-intake` ·
branch only: `offer-review`.
Details: `blocks/README.md`. Note that its table lists only some of the blocks.

### CSS (`index.html` loads these in this order; later files override earlier ones)
`base.css` → `nav.css` → `hero.css` → `categories.css` → `cards.css` → `companies.css` → `filters.css` → `trip-detail.css` → `forms.css` → `dashboard.css` → `chat.css` → `misc.css` → `polish.css` → `home.css` → **`theme.css`** (last).
- **`theme.css` is the main restyle file.** All colours, fonts and corner rounding are `:root` variables here. Change the values to restyle the whole site. Deleting its `<link>` line returns the site to the older look.
- Per-area files are described in `css/README.md`. `theme.css` is missing from that table.

### Design rules (must keep)
- Keep every class name, `id` and `data-*` attribute. JavaScript depends on them.
- Arabic is the main language (RTL) and English is the second. Use `margin-inline-*`, `padding-inline-*` and `inset-inline-*`, never left/right.
- Phone layout must keep working (≤ 700 px). Check 390 px and 1280 px, in both languages.
- Arabic copy is formal (فصحى). No decorative emoji on the public site.
- Prices show in the visitor's market currency (EGP in Egypt). Never write "in Egyptian pounds" in descriptions. Never claim every publisher is licensed (no "شركة مرخّصة" badge).
- Fonts may only come from Google Fonts or be self-hosted; the security policy blocks other hosts. No new external scripts.
- The brand name must stay changeable in one place, so don't hard-code "Wijha" or "وجهة" in new text.
- Visual references: trav.guide (trip page), GetYourGuide and Viator (cards and search).

## 5. What ChatGPT may edit
- `css/*.css`, starting with `css/theme.css`.
- New CSS files, added with a `<link>` line after `theme.css` in `index.html` (that one line is the only allowed edit to `index.html`).
- Images and icons in a new `assets/` folder.
- Design mockups and screen proposals (in a pull request description or a `design/` folder) for Claude to wire up.

## 6. Do NOT edit (to avoid overlap)

| File | Why |
|---|---|
| `admin.html` | Changed on the unmerged security branch, so edits here will conflict. Its styling can be redesigned after that branch is merged (Claude will move its CSS into `css/admin.css` first). |
| `blocks/*.js` (all) | Logic, data and security, owned by Claude. Visual changes go through CSS classes. For new markup, ask Claude. |
| `index.html` (except one `<link>` line) | Routes, data loading, translations and price maths. The three features being moved out of it are listed in section 3. |
| `vercel.json` | Security headers. |
| `supabase/`, `security/`, `sql/` | Server and database. |
| `emails.html` | Wait until Join & Pay emails are added. Ask Claude first. |
| `wijha-offers-template.xlsx` | Read by the AI intake exactly as it is. |
| Branch `security-offer-review-2026-11` | Pending review. |
| **Upcoming:** offer page price box / booking area (`trip-detail.js`, `calc` in `index.html`) and the company dashboard (`dash.js`) | Claude is about to build Join & Pay here. Design them after Claude adds the new markup. |

## 7. Review: `security-offer-review-2026-11` (not merged, not deleted)

The branch has 4 commits on top of the current `main` and merges without conflicts today. It changes:
1. `security/01-mark-read.sql`: the chat "mark as read" protection. **Already applied to the live database on 2026-12-09**, with one difference: the live version also marks Wijha-staff messages as read when a company opens a chat (the file says `sender_role = 'client'`, the database uses `<> 'company'`). Update the file before merging so it matches the database.
2. `blocks/offer-review.js` (new) and `admin.html`: a "📄 مراجعة المستند" (document review) tab in the offer editor that shows the original uploaded document beside the extracted fields.

**Overlap with existing features:**
- **Preview (`blocks/preview.js`)**: already shows a draft offer with extractor warnings ("needs your attention"). Both show the same `checks` list; the review tab adds the original document beside it. They complement each other, but the warning list now appears in 3 places (preview banner, editor "main" tab `checksBox()`, review tab). Pick one main place before the design pass.
- **Editor "main" tab**: already has a button that opens the original file ("📎 افتح الأصل للمقارنة"). The review tab repeats this inline and repeats the main tab's fields, grouped differently. Editing the same fields in two tabs is a source of confusion; recommend making the review tab the default for uploaded offers and keeping "main" for manual offers.
- **Vault intake (`vault-intake.js`)**: no overlap. It creates the drafts; the review tab is used afterwards.
- **Bug to fix before merging:** PDF preview inside the review tab will be blocked by CSP (`frame-src 'self'` does not allow `blob:`); images will work.
- **Not covered:** has no automated test; and the panel uses an emoji in the tab label (fine for the staff console, not for the public site).

**Recommendation:** merge after (a) the CSP fix, (b) updating the SQL file to match the database, (c) a test. Claude will prepare this as a pull request. Gerrard merges.

## 8. How to ask Claude for something
Open a GitHub issue (or a note in the pull request) titled `[Claude] <what>`. Say what the screen needs: data, buttons and what happens on click. Claude adds the markup, logic and class names, then ChatGPT styles them.
