// POST /api/vote
// body: { id: string, choices: { [positionId]: candidateName } }
//
// Every check here happens server-side against the Members sheet and the
// live election config — the client payload is never trusted on its own.

const { findMember, hasVoted, recordVote, ensureVotingTabs } = require('../lib/sheets');
const { rateLimited } = require('../lib/rateLimit');
const election = require('../election.config.json');

// A real voter submits successfully once; this only needs to cover a
// handful of retries after a network blip or validation error, not
// repeated scripted attempts.
const LIMIT = { limit: 8, windowMs: 60 * 1000 };

// Write-in answers are freeform, so cap their length and collapse
// whitespace before anything touches the spreadsheet.
const MAX_WRITE_IN_LEN = 60;

function sanitizeWriteIn(value) {
  return value.toString().replace(/\s+/g, ' ').trim().slice(0, MAX_WRITE_IN_LEN);
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  if (rateLimited(req, res, 'vote', LIMIT)) return;

  if (!election.open) {
    res.status(403).json({ status: 'closed' });
    return;
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  body = body || {};

  const id = (body.id || '').toString().trim();
  const choices = body.choices || {};

  if (!id) {
    res.status(400).json({ status: 'invalid_link' });
    return;
  }

  let member;
  try {
    member = await findMember(id);
  } catch (err) {
    console.error(err);
    res.status(500).json({ status: 'error', message: 'Could not reach the members list.' });
    return;
  }

  if (!member) {
    res.status(404).json({ status: 'not_found' });
    return;
  }

  if (!member.admissionNumber) {
    // The "Main" sheet's duplicate-vote guard and identity column are both
    // keyed on admission number (see lib/sheets.js). A member row missing
    // one can't be safely deduplicated or recorded — surface this as a
    // data problem rather than silently risking a double vote.
    console.error(`Member matched by "${id}" has no admission number on file.`);
    res.status(500).json({
      status: 'error',
      message: 'Your member record is missing an admission number. Please contact an admin.',
    });
    return;
  }

  try {
    if (await hasVoted(member.admissionNumber)) {
      res.status(409).json({ status: 'already_voted' });
      return;
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ status: 'error', message: 'Could not verify voting status.' });
    return;
  }

  // Validate every position is answered with an allowed candidate, or (if
  // the position permits it) a short freeform write-in answer. Builds a
  // sanitized copy of `choices` so the spreadsheet never sees raw,
  // un-trimmed/un-capped user input.
  const sanitizedChoices = {};
  for (const position of election.positions) {
    const picked = choices[position.id];
    const allowWriteIn = !!position.allowWriteIn;

    const isValidPick = name =>
      typeof name === 'string' &&
      (position.candidates.includes(name) ||
        (allowWriteIn && sanitizeWriteIn(name).length > 0));

    if (position.allowMultiple) {
      if (!Array.isArray(picked) || picked.length === 0 || !picked.every(isValidPick)) {
        res.status(400).json({
          status: 'invalid_ballot',
          message: `Missing or invalid choice for "${position.title}".`,
        });
        return;
      }
      sanitizedChoices[position.id] = picked.map(name =>
        position.candidates.includes(name) ? name : sanitizeWriteIn(name)
      );
    } else {
      if (!isValidPick(picked)) {
        res.status(400).json({
          status: 'invalid_ballot',
          message: `Missing or invalid choice for "${position.title}".`,
        });
        return;
      }
      sanitizedChoices[position.id] = position.candidates.includes(picked)
        ? picked
        : sanitizeWriteIn(picked);
    }
  }

  try {
    // A single row is written per ballot (choices + admission number —
    // see lib/sheets.js). The pre-write ensureTab + hasVoted check above
    // is still the guard against double voting; there's no separate
    // "record the voter" step to sequence against a later failure since
    // it's all one write now.
    await ensureVotingTabs();
    await recordVote(member, election.positions, sanitizedChoices, election.session);
  } catch (err) {
    console.error(err);
    res.status(500).json({ status: 'error', message: 'Could not record your vote. Please try again.' });
    return;
  }

  res.status(200).json({ status: 'success' });
};
