'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import AmbientBackground from './components/AmbientBackground';
import Reveal from './components/Reveal';
import Ballot from './components/Ballot';
import useCardTilt from './components/useCardTilt';

// useSearchParams() opts this tree into client-side rendering, which the
// App Router requires wrapping in a Suspense boundary for.
export default function VotePage() {
  return (
    <Suspense fallback={<AmbientBackground />}>
      <VoteApp />
    </Suspense>
  );
}

function VoteApp() {
  const searchParams = useSearchParams();
  const voterId = (searchParams.get('id') || '').trim();

  const [view, setView] = useState('loading');
  const [prompt, setPrompt] = useState(voterId ? `verifying id=${voterId}` : 'no voter id in link');
  const [closedMessage, setClosedMessage] = useState(
    "Check back once the current session opens, or ask an admin if you think this is a mistake."
  );
  const [errorMessage, setErrorMessage] = useState(
    'Please refresh the page. If this keeps happening, contact an admin.'
  );
  const [member, setMember] = useState(null);
  const [election, setElection] = useState(null);
  const [displayName, setDisplayName] = useState(''); // for success / already-voted headings

  const cardRef = useRef(null);
  const glowRef = useRef(null);
  useCardTilt(cardRef, glowRef);

  function shakeCard() {
    const card = cardRef.current;
    if (!card) return;
    card.classList.remove('shake');
    void card.offsetWidth; // restart animation
    card.classList.add('shake');
  }

  useEffect(() => {
    let cancelled = false;

    async function init() {
      if (!voterId) {
        setView('invalid');
        setPrompt('error: missing ?id= parameter');
        return;
      }

      let data;
      try {
        const res = await fetch(`/api/verify?id=${encodeURIComponent(voterId)}`);
        data = await res.json();
      } catch (err) {
        if (cancelled) return;
        setView('error');
        setErrorMessage('Could not reach the server. Check your connection and refresh.');
        setPrompt('error: network request failed');
        return;
      }
      if (cancelled) return;

      switch (data.status) {
        case 'closed':
          setView('closed');
          if (data.title) {
            setClosedMessage(
              `${data.title}${data.session ? ' — ' + data.session : ''} is not currently accepting votes.`
            );
          }
          setPrompt('status: voting closed');
          return;

        case 'invalid_link':
          setView('invalid');
          setPrompt('error: missing ?id= parameter');
          return;

        case 'not_found':
          setView('notfound');
          setPrompt(`error: id=${voterId} not on members list`);
          return;

        case 'already_voted':
          setView('alreadyvoted');
          setDisplayName(data.member?.name || '');
          setPrompt(`welcome back, ${data.member?.name || 'member'} — ballot already recorded`);
          return;

        case 'rate_limited':
          setView('error');
          setErrorMessage(data.message || 'Too many requests — please wait a moment and refresh.');
          setPrompt('error: rate limited, try again shortly');
          return;

        case 'ok':
          setMember(data.member);
          setElection(data.election);
          setView('ballot');
          setPrompt(`welcome, ${data.member?.name || 'member'} — ballot ready`);
          return;

        default:
          setView('error');
          setErrorMessage(data.message || 'Unexpected response from the server.');
          setPrompt('error: unexpected response');
      }
    }

    init();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voterId]);

  return (
    <>
      <AmbientBackground />

      <main className="wrap" id="wrap">
        <Reveal index={0} as="header" className="masthead">
          <img
            className="masthead__logo"
            src="/logo.png"
            alt="Innovation Club, DPS Newtown logo"
            width={64}
            height={64}
          />
          <div className="masthead__text">
            <p className="masthead__eyebrow">Innovation Club — DPS Newtown</p>
            <h1 className="masthead__title">Vote</h1>
          </div>
        </Reveal>

        <Reveal index={1} as="p" className="prompt" aria-live="polite">
          <span className="prompt__glyph">$</span>
          <span>{prompt}</span>
          <span className="cursor">▍</span>
        </Reveal>

        <Reveal index={2} as="section" className="card tilt" aria-live="polite" ref={cardRef}>
          <div className="card__glow" ref={glowRef} aria-hidden="true" />

          {view === 'loading' && (
            <div className="state">
              <p className="state__body">Checking your link…</p>
            </div>
          )}

          {view === 'invalid' && (
            <div className="state">
              <p className="state__tag state__tag--warn">Link error</p>
              <h2 className="state__title">This link is missing your voter ID</h2>
              <p className="state__body">
                Open the personalised voting link that was sent to your school email — it should end with{' '}
                <code>?id=</code> followed by your admission number. A generic link like this one can&apos;t
                identify you.
              </p>
            </div>
          )}

          {view === 'closed' && (
            <div className="state">
              <p className="state__tag">Status</p>
              <h2 className="state__title">Voting isn&apos;t open right now</h2>
              <p className="state__body">{closedMessage}</p>
            </div>
          )}

          {view === 'notfound' && (
            <div className="state">
              <p className="state__tag state__tag--warn">Not recognised</p>
              <h2 className="state__title">We couldn&apos;t match your ID to a member</h2>
              <p className="state__body">
                Your ID wasn&apos;t found on the members list. Double-check the link, or contact an
                Innovation Club admin to confirm your admission number.
              </p>
            </div>
          )}

          {view === 'alreadyvoted' && (
            <div className="state">
              <p className="state__tag state__tag--ok">Recorded</p>
              <h2 className="state__title">You&apos;ve already voted, {displayName}</h2>
              <p className="state__body">Only one ballot is accepted per member. Thanks for taking part.</p>
            </div>
          )}

          {view === 'error' && (
            <div className="state">
              <p className="state__tag state__tag--warn">Something went wrong</p>
              <h2 className="state__title">Couldn&apos;t load the ballot</h2>
              <p className="state__body">{errorMessage}</p>
            </div>
          )}

          {view === 'success' && (
            <div className="state">
              <p className="state__tag state__tag--ok">Ballot recorded</p>
              <h2 className="state__title">Thanks for voting, {displayName}</h2>
              <p className="state__body">Your response has been logged. You can close this page now.</p>
            </div>
          )}

          {view === 'ballot' && member && election && (
            <Ballot
              voterId={voterId}
              member={member}
              election={election}
              shakeCard={shakeCard}
              onSuccess={() => {
                setView('success');
                setDisplayName(member.name || '');
                setPrompt(`ballot recorded for ${member.name || 'member'}`);
              }}
              onAlreadyVoted={() => {
                setDisplayName(member.name || '');
                setView('alreadyvoted');
              }}
            />
          )}
        </Reveal>

        <Reveal index={3} as="footer" className="footer">
          Innovation Club · DPS Newtown — one vote per member, verified against the official members list.
        </Reveal>
      </main>
    </>
  );
}
