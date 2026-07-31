// lib/sheets.js
//
// Thin wrapper around the Google Sheets REST API, authenticated with a
// service account. Deliberately avoids the full `googleapis` package
// (heavy) in favor of `google-auth-library` + native fetch.
//
// Required env vars (see .env.example):
//   GOOGLE_SERVICE_ACCOUNT_KEY_BASE64  – base64-encoded service account JSON
//     (or GOOGLE_SERVICE_ACCOUNT_KEY   – raw JSON, if you prefer)
//   GOOGLE_MEMBERS_SHEET_ID            – spreadsheet ID holding the "Members" tab (roster)
//   GOOGLE_SHEET_ID                    – spreadsheet ID holding the "Main" tab (poll results)
//
// These can be the same spreadsheet or two different ones — the roster and
// the poll results are looked up independently, each via its own env var.

const { JWT } = require('google-auth-library');

const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];
const MEMBERS_SHEET = 'Members';
const MAIN_SHEET = 'Main'; // one row per vote: choices + admission number (in Remarks), not anonymous
const MAIN_HEADERS = ['Vote', 'Remarks', 'Timestamp', 'Session'];

let cachedClient = null;
let membersCache = { data: null, at: 0 };
const MEMBERS_TTL_MS = 60 * 1000;

function loadCredentials() {
  const b64 = process.env.GOOGLE_SERVICE_ACCOUNT_KEY_BASE64;
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;

  let jsonStr;
  if (b64) {
    jsonStr = Buffer.from(b64, 'base64').toString('utf8');
  } else if (raw) {
    jsonStr = raw;
  } else {
    throw new Error(
      'Missing service account credentials. Set GOOGLE_SERVICE_ACCOUNT_KEY_BASE64 (recommended) or GOOGLE_SERVICE_ACCOUNT_KEY.'
    );
  }

  try {
    return JSON.parse(jsonStr);
  } catch (err) {
    throw new Error('Could not parse service account JSON: ' + err.message);
  }
}

// Spreadsheet ID for the poll results ("Main" tab: votes get appended here).
function getSheetId() {
  const id = process.env.GOOGLE_SHEET_ID;
  if (!id) throw new Error('Missing GOOGLE_SHEET_ID env var.');
  return id;
}

// Spreadsheet ID for the member roster ("Members" tab). Separate from the
// poll-results sheet above — set this to the same ID if both tabs live in
// one spreadsheet, or a different one if the roster is kept elsewhere.
function getMembersSheetId() {
  const id = process.env.GOOGLE_MEMBERS_SHEET_ID;
  if (!id) throw new Error('Missing GOOGLE_MEMBERS_SHEET_ID env var.');
  return id;
}

async function getClient() {
  if (cachedClient) return cachedClient;
  const creds = loadCredentials();
  // TEMP DIAGNOSTIC — remove once the permission issue is resolved.
  console.log('[sheets.js] authenticating as client_email:', creds.client_email);
  console.log('[sheets.js] GOOGLE_SHEET_ID:', process.env.GOOGLE_SHEET_ID);
  console.log('[sheets.js] GOOGLE_MEMBERS_SHEET_ID:', process.env.GOOGLE_MEMBERS_SHEET_ID);
  const client = new JWT({
    email: creds.client_email,
    key: creds.private_key,
    scopes: SCOPES,
  });
  cachedClient = client;
  return client;
}

async function authedFetch(url, options = {}) {
  const client = await getClient();
  const token = await client.getAccessToken();
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token.token || token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Sheets API ${res.status}: ${body}`);
  }
  return res.json();
}

function sheetsBase(sheetId) {
  return `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}`;
}

// --- schema helpers -------------------------------------------------

// Normalizes a header cell like "Admission Number" -> "admissionnumber"
function normalizeHeader(h) {
  return String(h || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

const HEADER_MAP = {
  name: 'name',
  class: 'class',
  section: 'section',
  admissionnumber: 'admissionNumber',
  registrationnumber: 'registrationNumber',
  email: 'email',
  attendance: 'attendance',
  levels: 'levels',
  level: 'levels',
};

// --- Members ----------------------------------------------------------

async function fetchMembers() {
  const now = Date.now();
  if (membersCache.data && now - membersCache.at < MEMBERS_TTL_MS) {
    return membersCache.data;
  }

  const sheetId = getMembersSheetId();
  const range = encodeURIComponent(`${MEMBERS_SHEET}!A1:Z`);
  const data = await authedFetch(`${sheetsBase(sheetId)}/values/${range}`);
  const rows = data.values || [];
  if (rows.length === 0) {
    membersCache = { data: [], at: now };
    return [];
  }

  const headers = rows[0].map(normalizeHeader);
  const members = rows.slice(1).filter(r => r.length > 0).map(row => {
    const record = {};
    headers.forEach((h, i) => {
      const key = HEADER_MAP[h];
      if (key) record[key] = (row[i] || '').toString().trim();
    });
    return record;
  });

  membersCache = { data: members, at: now };
  return members;
}

// Finds a member by registration number, admission number, or email
// (case-insensitive, exact match). This is the field looked up from the
// `?id=` query param on the voting link.
//
// Note: `member.attendance` and `member.levels` are pulled in from the
// sheet but unused here. If eligibility should depend on them (e.g. only
// members above an attendance threshold can vote), that check belongs in
// api/vote.js right after this lookup — add it there rather than filtering
// members out of the roster entirely, so ineligible members still get a
// clear reason instead of a generic "not found".
async function findMember(identifier) {
  if (!identifier) return null;
  const needle = identifier.trim().toLowerCase();
  if (!needle) return null;
  const members = await fetchMembers();
  return (
    members.find(
      m =>
        (m.registrationNumber || '').toLowerCase() === needle ||
        (m.admissionNumber || '').toLowerCase() === needle ||
        (m.email || '').toLowerCase() === needle
    ) || null
  );
}

// --- tab bootstrap ------------------------------------------------------

async function getSpreadsheetTabs(sheetId) {
  const data = await authedFetch(
    `${sheetsBase(sheetId)}?fields=sheets.properties.title`
  );
  return (data.sheets || []).map(s => s.properties.title);
}

async function ensureTab(sheetId, title, headerRow) {
  const tabs = await getSpreadsheetTabs(sheetId);
  if (tabs.includes(title)) return;

  await authedFetch(`${sheetsBase(sheetId)}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: [{ addSheet: { properties: { title } } }],
    }),
  });

  await authedFetch(
    `${sheetsBase(sheetId)}/values/${encodeURIComponent(
      `${title}!A1`
    )}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [headerRow] }),
    }
  );
}

async function ensureVotingTabs() {
  const sheetId = getSheetId();
  await ensureTab(sheetId, MAIN_SHEET, MAIN_HEADERS);
}

// --- Main (one row per vote; Remarks holds the admission number) --------

// The sheet has no dedicated identity columns — column A is "Vote" (the
// joined choices) and column B is "Remarks", which this app uses to store
// the voter's admission number so a repeat visit can be detected. Members
// can look up via admission number, registration number, or email (see
// findMember), but this column always stores the actual admission number,
// so the duplicate-vote check stays consistent regardless of which
// identifier a member's link happened to use.
async function hasVoted(admissionNumber) {
  const sheetId = getSheetId();
  const range = encodeURIComponent(`${MAIN_SHEET}!B:B`);
  let data;
  try {
    data = await authedFetch(`${sheetsBase(sheetId)}/values/${range}`);
  } catch (err) {
    // Tab probably doesn't exist yet -> nobody has voted
    return false;
  }
  const needle = (admissionNumber || '').trim().toLowerCase();
  if (!needle) return false;
  const rows = data.values || [];
  return rows.some(r => (r[0] || '').toString().trim().toLowerCase() === needle);
}

// 1 -> "1st", 2 -> "2nd", 3 -> "3rd", 4 -> "4th", 11-13 -> "11th"/"12th"/"13th", etc.
function ordinal(n) {
  const rem100 = n % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
}

// positions: array of {id, title} in a fixed order (from election.config.json)
// choices: { [positionId]: candidateName }
// session: the election's session label (election.config.json's `session`,
//   e.g. "Session 2026") — this is the election's session, not a per-member
//   field, so it's passed in explicitly rather than read off `member`.
//
// Writes one row per ballot:
//   Vote     - every choice joined together, e.g.
//              "Club President: Candidate A, Vice President: Candidate C"
//              For a multi-select ("allowMultiple") position, the choices
//              array is in the order the voter tapped them — i.e. their
//              preference ranking — so each one is prefixed with its rank:
//              "Domain: 1st: Robotics, 2nd: Programming"
//   Remarks  - the voter's admission number, used only for the
//              duplicate-vote check above (not a free-text admin field —
//              see the security note in README if you want to change this)
//   Timestamp
//   Session
async function recordVote(member, positions, choices, session) {
  const sheetId = getSheetId();

  const voteSummary = positions
    .map(p => {
      const val = choices[p.id];
      const text = Array.isArray(val)
        ? val.map((v, i) => `${ordinal(i + 1)}: ${v}`).join(', ')
        : (val || '');
      return `${p.title}: ${text}`;
    })
    .join(', ');

  await authedFetch(
    `${sheetsBase(sheetId)}/values/${encodeURIComponent(
      `${MAIN_SHEET}!A1`
    )}:append?valueInputOption=USER_ENTERED`,
    {
      method: 'POST',
      body: JSON.stringify({
        values: [
          [
            voteSummary,
            member.admissionNumber || '',
            new Date().toISOString(),
            session || '',
          ],
        ],
      }),
    }
  );
}

module.exports = {
  fetchMembers,
  findMember,
  ensureVotingTabs,
  hasVoted,
  recordVote,
  getSheetId,
  getMembersSheetId,
};