// GET /api/verify?id=<registration number | admission number | email>
//
// This is the endpoint behind the "URL data injection": the voting page
// reads ?id= from its own URL and calls this endpoint to pull the
// member's identity straight from the Members sheet (via the service
// account) instead of trusting a freeform, editable form field.

const { findMember, hasVoted } = require('../lib/sheets');
const { rateLimited } = require('../lib/rateLimit');
const election = require('../election.config.json');

// Generous enough for a member re-checking their link a few times, tight
// enough to blunt someone scripting through the members list guessing IDs.
const LIMIT = { limit: 20, windowMs: 60 * 1000 };

module.exports = async (req, res) => {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  if (rateLimited(req, res, 'verify', LIMIT)) return;

  const id = (req.query.id || '').toString().trim();

  if (!election.open) {
    res.status(200).json({
      status: 'closed',
      title: election.title,
      session: election.session,
    });
    return;
  }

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

  let voted = false;
  try {
    // hasVoted checks the "Main" sheet's Admission number column (see
    // lib/sheets.js), so it needs member.admissionNumber, not the raw ?id=
    // (which may have been a registration number or email instead).
    if (member.admissionNumber) {
      voted = await hasVoted(member.admissionNumber);
    }
  } catch (err) {
    console.error(err);
    // fail open on the read-check; the write-time check in /api/vote is
    // the real guard against double voting
  }

  if (voted) {
    res.status(200).json({
      status: 'already_voted',
      member: { name: member.name, class: member.class, section: member.section },
    });
    return;
  }

  res.status(200).json({
    status: 'ok',
    member: { name: member.name, class: member.class, section: member.section },
    election: {
      title: election.title,
      session: election.session,
      positions: election.positions.map(p => ({
        id: p.id,
        title: p.title,
        candidates: p.candidates,
        allowMultiple: !!p.allowMultiple,
        allowWriteIn: !!p.allowWriteIn,
        writeInLabel: p.writeInLabel || 'Other — write your own',
      })),
    },
  });
};
