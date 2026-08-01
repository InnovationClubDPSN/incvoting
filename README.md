# Innovation Club — Voting Portal (Next.js)

Next.js (App Router) port of the original static + Vercel-serverless-functions
voting portal. Same behavior, same Google Sheets backend, same look — just
restructured as a Next.js project.

## What changed vs. the original

- **`api/*.js` (Vercel functions) → `app/api/*/route.js` (Next.js Route
  Handlers).** These use the Web `Request`/`Response` API instead of Node's
  `req`/`res`, so `lib/rateLimit.js` was adapted to read the client IP from
  `request.headers.get('x-forwarded-for')` and to return a `Response` instead
  of calling `res.status().json()`. `lib/sheets.js` is unchanged — it never
  touched `req`/`res`.
- **`index.html` + `script.js` (imperative DOM) → `app/page.js` + components
  under `app/components/`.** The verify → ballot → submit state machine is
  now React state (`useState`/`useEffect`) instead of `show()`/hidden divs.
  Each ballot position (radio group, ranked multi-select, write-in) is its
  own `Position` component. The cosmetic bits (particle canvas, custom
  cursor, card tilt/glow, reveal-on-scroll) were ported 1:1 into
  `AmbientBackground.js`, `useCardTilt.js`, and `Reveal.js` — same math, same
  effect, just wired through refs instead of `getElementById`.
- **`404.html` → `app/not-found.js`**, Next's built-in not-found page.
- **`style.css` → `app/globals.css`**, imported once in `app/layout.js`.
  No changes to the CSS itself.
- **`election.config.json`** stays at the project root and is imported
  directly (`import election from '../../../election.config.json'`) by both
  route handlers, same as before.

## Local structure

```
app/
  layout.js            fonts, metadata, imports globals.css
  globals.css           (= old style.css, unchanged)
  page.js               state machine: verify → ballot → submit
  not-found.js           (= old 404.html)
  components/
    AmbientBackground.js   canvas + custom cursor
    Reveal.js               fade-up-on-scroll wrapper
    useCardTilt.js          card tilt/glow hook
    Ballot.js                form: validation + POST /api/vote
    Position.js               one ballot position (radio/multi/write-in)
  api/
    verify/route.js      GET /api/verify?id=<admission_number>
    vote/route.js         POST /api/vote
lib/
  sheets.js              Google Sheets access (service account) — unchanged
  rateLimit.js            in-memory per-IP rate limiting — adapted for Route Handlers
election.config.json
public/logo.png
```

## Setup

Same as before — see the original README's Google Cloud service account /
spreadsheet-sharing steps. Then:

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in:
   - `GOOGLE_SERVICE_ACCOUNT_KEY_BASE64`
   - `GOOGLE_MEMBERS_SHEET_ID`
   - `GOOGLE_SHEET_ID`
3. `npm run dev` for local dev, or push to a repo and import into Vercel
   (Vercel auto-detects Next.js — no config needed) for deployment.
4. Edit `election.config.json` to configure the ballot, same as before.

## Security notes

Unchanged from the original — see the "Security notes" section this project
inherited: the link-based ID scheme, server-side re-validation on every
vote, and the per-IP rate limits (20/min on verify, 8/min on vote) all work
exactly as before, just running through Next.js's Route Handlers instead of
standalone Vercel functions.
