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

  // Validate every position is answered with allowed candidate(s).
  for (const position of election.positions) {
    const picked = choices[position.id];
    if (position.allowMultiple) {
      if (!Array.isArray(picked) || picked.length === 0) {
        res.status(400).json({
          status: 'invalid_ballot',
          message: `Missing or invalid choice for "${position.title}".`,
        });
        return;
      }
      // every selected candidate must be a valid option
      for (const name of picked) {
        if (!position.candidates.includes(name)) {
          res.status(400).json({
            status: 'invalid_ballot',
            message: `Invalid candidate selected for "${position.title}".`,
          });
          return;
        }
      }
    } else {
      if (!picked || !position.candidates.includes(picked)) {
        res.status(400).json({
          status: 'invalid_ballot',
          message: `Missing or invalid choice for "${position.title}".`,
        });
        return;
      }
    }
  }

  try {
    // A single row is written per ballot (choices + admission number —
    // see lib/sheets.js). The pre-write ensureTab + hasVoted check above
    // is still the guard against double voting; there's no separate
    // "record the voter" step to sequence against a later failure since
    // it's all one write now.
    await ensureVotingTabs();
    await recordVote(member, election.positions, choices, election.session);
  } catch (err) {
    console.error(err);
    res.status(500).json({ status: 'error', message: 'Could not record your vote. Please try again.' });
    return;
  }

  res.status(200).json({ status: 'success' });
};
