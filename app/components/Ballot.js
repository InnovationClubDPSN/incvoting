'use client';

import { useRef, useState } from 'react';
import Position from './Position';

export default function Ballot({ voterId, member, election, onSuccess, onAlreadyVoted, shakeCard }) {
  const selectionsRef = useRef({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function handleChange(positionId, value) {
    if (value === undefined) delete selectionsRef.current[positionId];
    else selectionsRef.current[positionId] = value;
  }

  async function handleSubmit(ev) {
    ev.preventDefault();
    const selections = selectionsRef.current;

    const missing = election.positions.filter(p => {
      if (p.allowMultiple) {
        const val = selections[p.id];
        return !val || (Array.isArray(val) ? val.length === 0 : true);
      }
      return !selections[p.id];
    });

    if (missing.length > 0) {
      setFormError(`Please choose a candidate for: ${missing.map(p => p.title).join(', ')}.`);
      shakeCard();
      return;
    }
    setFormError('');
    setSubmitting(true);

    try {
      const res = await fetch('/api/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: voterId, choices: selections }),
      });
      const result = await res.json();

      if (result.status === 'success') {
        onSuccess();
        return;
      }

      if (result.status === 'already_voted') {
        onAlreadyVoted();
        return;
      }

      setFormError(result.message || 'Something went wrong submitting your ballot. Please try again.');
      setSubmitting(false);
      shakeCard();
    } catch (err) {
      setFormError('Network error — please try again.');
      setSubmitting(false);
      shakeCard();
    }
  }

  return (
    <form className="state" onSubmit={handleSubmit}>
      <div className="voter">
        <span className="voter__label">Voting as</span>
        <span className="voter__name">{member.name || ''}</span>
        <span className="voter__meta">
          {[member.class && `Class ${member.class}`, member.section].filter(Boolean).join(' · ')}
        </span>
      </div>

      <div>
        {election.positions.map((position, idx) => (
          <Position key={position.id} position={position} index={idx} onChange={handleChange} />
        ))}
      </div>

      <button type="submit" className="submit-btn" disabled={submitting}>
        <span>{submitting ? '[ submitting… ]' : '[ submit ballot ]'}</span>
      </button>
      {formError && <p className="form-error">{formError}</p>}
    </form>
  );
}
