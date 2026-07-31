'use client';

import { useState } from 'react';

const WRITE_IN_KEY = '__write_in__';

// One position's worth of the ballot. Reports its current value up via
// `onChange(positionId, value | undefined)` any time it changes —
// `undefined` means "not yet answered", mirroring `delete
// selections[position.id]` in the original script.js.
//
// For a single-select position, value is a string (candidate name or
// write-in text). For allowMultiple, value is an array of strings in tap
// order — that order *is* the preference ranking (1st tap = 1st choice).
export default function Position({ position, index, onChange }) {
  const isMulti = !!position.allowMultiple;
  const [picked, setPicked] = useState(null); // single-select candidate name
  const [order, setOrder] = useState([]); // multi-select: keys in tap order
  const [customOn, setCustomOn] = useState(false); // single-select write-in active
  const [customText, setCustomText] = useState('');

  function syncSelection(next) {
    let value;
    if (isMulti) {
      const arr = next.order
        .map(key => (key === WRITE_IN_KEY ? next.customText.trim() : key))
        .filter(Boolean);
      value = arr.length ? arr : undefined;
    } else if (next.customOn) {
      const custom = next.customText.trim();
      value = custom || undefined;
    } else {
      value = next.picked || undefined;
    }
    onChange(position.id, value);
  }

  function selectSingle(name) {
    setPicked(name);
    setCustomOn(false);
    syncSelection({ picked: name, order, customOn: false, customText });
  }

  function toggleMulti(key) {
    const i = order.indexOf(key);
    const next = i === -1 ? [...order, key] : order.filter(k => k !== key);
    setOrder(next);
    syncSelection({ picked, order: next, customOn, customText });
  }

  function toggleWriteIn() {
    if (isMulti) {
      toggleMulti(WRITE_IN_KEY);
    } else if (customOn) {
      setCustomOn(false);
      setCustomText('');
      syncSelection({ picked, order, customOn: false, customText: '' });
    } else {
      setPicked(null);
      setCustomOn(true);
      syncSelection({ picked: null, order, customOn: true, customText });
    }
  }

  function onWriteInInput(ev) {
    const text = ev.target.value;
    setCustomText(text);
    syncSelection({ picked, order, customOn, customText: text });
  }

  const writeInActive = isMulti ? order.includes(WRITE_IN_KEY) : customOn;

  return (
    <div className="position">
      <span className="position__eyebrow">
        {`Position ${String(index + 1).padStart(2, '0')} — ${position.title}`}
      </span>

      {isMulti && (
        <p className="position__hint">
          Tap in order of preference — your first tap is your 1st choice, second tap your 2nd, and so on.
        </p>
      )}

      <div role={isMulti ? 'group' : 'radiogroup'} aria-label={position.title}>
        {position.candidates.map(name => {
          const rank = isMulti ? order.indexOf(name) : -1;
          const checked = isMulti ? rank !== -1 : picked === name;
          return (
            <button
              key={name}
              type="button"
              role={isMulti ? 'checkbox' : 'radio'}
              className={`candidate${isMulti && checked ? ' candidate--ranked' : ''}`}
              aria-checked={checked}
              onClick={() => (isMulti ? toggleMulti(name) : selectSingle(name))}
            >
              <span className="candidate__box">
                {isMulti ? (rank === -1 ? '[ ]' : String(rank + 1)) : checked ? '[x]' : '[ ]'}
              </span>
              <span>{name}</span>
            </button>
          );
        })}

        {position.allowWriteIn && (
          <button
            type="button"
            role={isMulti ? 'checkbox' : 'radio'}
            className="candidate candidate--other"
            aria-checked={writeInActive}
            onClick={toggleWriteIn}
          >
            <span className="candidate__box">
              {isMulti
                ? order.includes(WRITE_IN_KEY)
                  ? String(order.indexOf(WRITE_IN_KEY) + 1)
                  : '[ ]'
                : writeInActive
                ? '[x]'
                : '[ ]'}
            </span>
            <span>{position.writeInLabel || 'Other — write your own'}</span>
          </button>
        )}
      </div>

      {position.allowWriteIn && writeInActive && (
        <input
          type="text"
          className="write-in-input"
          placeholder="Type your answer…"
          maxLength={60}
          aria-label={`${position.title} — write-in answer`}
          value={customText}
          onChange={onWriteInInput}
          autoFocus
        />
      )}
    </div>
  );
}
