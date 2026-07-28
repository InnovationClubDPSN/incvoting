# Innovation Club — Voting Portal

A single-purpose voting site for the **Innovation Club, DPS Newtown**. It does
one thing: verify a member against the club's Google Sheet and record one
ballot from them. No announcements, no games, no admin dashboard — just
voting.

## How it works

- Each member gets a personalised link:
  `https://<your-domain>/?id=<registration number>`
  The `id` is matched (case-insensitively) against **registration number**,
  **admission number**, or **email** in the `Members` sheet — so you can
  mail-merge links using whichever of those three you already have handy.
- On load, the page calls `/api/verify?id=...`, a serverless function that
  reads the `Members` sheet with a Google service account and returns the
  member's name/class/section. Nothing is typed in by hand, so there's no
  freeform identity field to falsify.
- Submitting the ballot calls `/api/vote`, which re-verifies the member,
  checks they haven't voted yet, validates the choices against
  `election.config.json`, then appends one row to a **`Main`** sheet tab
  (created automatically the first time anyone votes, inside the "Poll"
  spreadsheet) with columns: `Vote`, `Remarks`, `Timestamp`, `Session`.
  - `Vote` — all of a member's choices joined together, e.g.
    `Club President: Aisha, Vice President: Rohan`
  - `Remarks` — the voter's admission number. This sheet has no separate
    identity columns, so the admission number doubles as the record this
    app checks to stop a member voting twice — see the security note below.

## One-time setup

### 1. Google Cloud service account

1. In [Google Cloud Console](https://console.cloud.google.com/), create (or
   reuse) a project → **APIs & Services → Library** → enable **Google Sheets
   API**.
2. **APIs & Services → Credentials → Create Credentials → Service account**.
   Give it any name, no roles needed.
3. Open the service account → **Keys → Add key → Create new key → JSON**.
   This downloads a `.json` file — keep it private.
4. This app now uses **two spreadsheets**:
   - The **Members roster** — [the sheet with member data](https://docs.google.com/spreadsheets/d/1MExQ09sgUynZR36hQBeJuqSkPoDc4iR4iOkRASbLfZo/edit)
     — must have a tab named exactly **`Members`**.
   - The **Poll results** —
     [the sheet votes get written to](https://docs.google.com/spreadsheets/d/1qMUQ1Uosv3s-oe__Iu1MFR6ew7K0HB-1k-yRd4owr2g/edit)
     — the `Main` tab is created here automatically the first time anyone votes.

   These can be the same spreadsheet or two different ones, as they are
   here. **Share both spreadsheets** with the service account's email
   address (looks like `something@your-project.iam.gserviceaccount.com`,
   found in the JSON as `client_email`) — give it **Editor** access on the
   poll spreadsheet (it needs to write the `Main` tab), Viewer is enough
   for the Members spreadsheet.
5. Make sure the `Members` tab's header row contains: `name`, `class`,
   `section`, `admission number`, `registration number`, `email`,
   `attendance`, `levels` (any capitalisation/order is fine — headers are
   matched case-insensitively). **`admission number` must be filled in for
   every member** — it's the column the `Main` sheet's duplicate-vote check
   and identity column are keyed on, even for members who log in via their
   registration number or email instead.

### 2. Encode the key for an environment variable

Run this locally with the downloaded JSON file, then copy the output:

```bash
base64 -i service-account.json | tr -d '\n'
```

(On Windows/PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("service-account.json"))`)

### 3. Deploy to Vercel

1. Push this project to a GitHub repo and import it in Vercel (or run
   `vercel` from this folder).
2. In **Project → Settings → Environment Variables**, add:
   - `GOOGLE_SERVICE_ACCOUNT_KEY_BASE64` — the base64 string from step 2
   - `GOOGLE_MEMBERS_SHEET_ID` — `1MExQ09sgUynZR36hQBeJuqSkPoDc4iR4iOkRASbLfZo`
     (the Members roster spreadsheet's ID)
   - `GOOGLE_SHEET_ID` — `1qMUQ1Uosv3s-oe__Iu1MFR6ew7K0HB-1k-yRd4owr2g`
     (the poll results spreadsheet's ID)
3. Deploy. No build step is needed — the frontend is static and everything
   under `/api` deploys automatically as serverless functions.

### 4. Configure the ballot

Edit `election.config.json` at the repo root, e.g.:

```json
{
  "title": "Innovation Club Elections",
  "session": "Session 2026",
  "open": false,
  "positions": [
    { "id": "president", "title": "Club President", "candidates": ["Aisha", "Rohan"] }
  ]
}
```

- `open` — flip to `true` when you want voting to start, `false` to close it.
  While `false`, the site tells every visitor voting isn't open yet.
- `positions[].id` must stay stable once voting opens (it's used as the
  column/key for that position's votes).
- Commit and redeploy after any change — Vercel picks it up automatically.

### 5. Generate personalised links

Any mail-merge tool (Google Sheets + a mail-merge add-on, or a quick script)
works: for each row in `Members`, build
`https://<your-domain>/?id=<registration number>` and email it to that
member.

## Security notes

- This link-based scheme is convenient but not bulletproof: whoever holds a
  member's registration number/admission number/email can vote as them —
  the same trust model as the club's earlier system, just with server-side
  verification against the real member list instead of a freeform form. If
  you want stronger guarantees later, the natural next step is a per-member
  secret token (a random column added to `Members`) instead of an
  already-somewhat-guessable ID.
- Ballots are recorded server-side only after re-checking the sheet, so a
  user can't submit a candidate that isn't in `election.config.json`, vote
  twice, or vote while `open` is `false`, regardless of what the page shows.
- **Votes are not anonymous in this schema.** `Remarks` holds the voter's
  admission number in the same row as their `Vote` — anyone with view
  access to the sheet can look up how a specific member voted. If ballot
  secrecy matters for your election, this is the main thing to change
  (e.g. moving the admission number to a separate, non-visible tab used
  only for the duplicate-vote check).
- Both endpoints are rate limited per client IP (`lib/rateLimit.js`) —
  20 requests/min on `/api/verify`, 8 requests/min on `/api/vote` — to
  blunt scripted ID-guessing or vote-spam. It's an in-memory limiter, so
  it resets on cold start and only applies per warm serverless instance
  (not a hard global cap); see the comment at the top of that file for
  when you'd want to swap it for Vercel KV/Upstash instead.

## Local structure

```
index.html        the entire site (one page, state-driven)
style.css
script.js
election.config.json
logo.png
api/verify.js     GET  /api/verify?id=...
api/vote.js       POST /api/vote
lib/sheets.js     Google Sheets access (service account)
lib/rateLimit.js  in-memory per-IP rate limiting for both api/ routes
```