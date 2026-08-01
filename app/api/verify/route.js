// GET /api/verify?id=<admission number>
//
// This is the endpoint behind the "URL data injection": the voting page
// reads ?id= from its own URL and calls this endpoint to pull the
// member's identity straight from the Members sheet (via the service
// account) instead of trusting a freeform, editable form field.

import { findMember, hasVoted } from '../../../lib/sheets';
import { rateLimited } from '../../../lib/rateLimit';
import { getElectionConfig } from '../../../lib/electionConfig';

// Generous enough for a member re-checking their link a few times, tight
// enough to blunt someone scripting through the members list guessing IDs.
const LIMIT = { limit: 20, windowMs: 60 * 1000 };

// Never cache — every call must re-check live sheet state (open/closed,
// already-voted, roster changes).
export const dynamic = 'force-dynamic';

export async function GET(request) {
  const blocked = rateLimited(request, 'verify', LIMIT);
  if (blocked) return blocked;

  let election;
  try {
    election = await getElectionConfig();
  } catch (err) {
    console.error(err);
    return Response.json(
      { status: 'error', message: 'Election configuration is invalid or unavailable.' },
      { status: 500 }
    );
  }

  const { searchParams } = new URL(request.url);
  const id = (searchParams.get('id') || '').toString().trim();

  if (!election.open) {
    return Response.json({
      status: 'closed',
      title: election.title,
      session: election.session,
    });
  }

  if (!id) {
    return Response.json({ status: 'invalid_link' }, { status: 400 });
  }

  let member;
  try {
    member = await findMember(id);
  } catch (err) {
    console.error(err);
    return Response.json(
      { status: 'error', message: 'Could not reach the members list.' },
      { status: 500 }
    );
  }

  if (!member) {
    return Response.json({ status: 'not_found' }, { status: 404 });
  }

  let voted = false;
  try {
    // hasVoted checks the "Main" sheet's Admission number column (see
    // lib/sheets.js), so it uses member.admissionNumber from the verified
    // member record instead of trusting the raw ?id= input.
    if (member.admissionNumber) {
      voted = await hasVoted(member.admissionNumber);
    }
  } catch (err) {
    console.error(err);
    // fail open on the read-check; the write-time check in /api/vote is
    // the real guard against double voting
  }

  if (voted) {
    return Response.json({
      status: 'already_voted',
      member: { name: member.name, class: member.class, section: member.section },
    });
  }

  return Response.json({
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
}
