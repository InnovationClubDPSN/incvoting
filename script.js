(() => {
  'use strict';

  // ---- ambient UI animation (cursor, canvas, reveal, tilt) ----
  // Purely cosmetic — never blocks or delays the verify/vote flow below.
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasFinePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  function setupAmbientAnimations() {
    // -- custom cursor: dot snaps to mouse, ring lerps behind it --
    if (!prefersReducedMotion && hasFinePointer) {
      const dot = document.getElementById('cursor-dot');
      const ring = document.getElementById('cursor-ring');
      if (dot && ring) {
        document.body.classList.add('has-custom-cursor');
        let mx = window.innerWidth / 2, my = window.innerHeight / 2;
        let rx = mx, ry = my;

        window.addEventListener('mousemove', ev => {
          mx = ev.clientX;
          my = ev.clientY;
          dot.style.transform = `translate(${mx}px, ${my}px) translate(-50%, -50%)`;
        });

        const interactive = 'a, button, .candidate, input, textarea, [role="radio"]';
        document.addEventListener('mouseover', ev => {
          if (ev.target.closest(interactive)) ring.classList.add('hover');
        });
        document.addEventListener('mouseout', ev => {
          if (ev.target.closest(interactive)) ring.classList.remove('hover');
        });

        (function tickRing() {
          rx += (mx - rx) * 0.18;
          ry += (my - ry) * 0.18;
          ring.style.transform = `translate(${rx}px, ${ry}px) translate(-50%, -50%)`;
          requestAnimationFrame(tickRing);
        })();
      }
    }

    // -- canvas: drifting particle network, echoes the club's neon palette --
    const canvas = document.getElementById('bg-canvas');
    if (canvas && !prefersReducedMotion) {
      const ctx = canvas.getContext('2d');
      let w, h, particles;
      const COLORS = ['rgba(104,69,246,0.6)', 'rgba(255,36,113,0.6)'];

      function resize() {
        w = canvas.width = window.innerWidth;
        h = canvas.height = window.innerHeight;
      }

      function makeParticles() {
        const count = Math.min(60, Math.floor((w * h) / 22000));
        particles = Array.from({ length: count }, () => ({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.3,
          vy: (Math.random() - 0.5) * 0.3,
          r: Math.random() * 1.6 + 0.6,
          c: COLORS[Math.random() < 0.5 ? 0 : 1],
        }));
      }

      function step() {
        ctx.clearRect(0, 0, w, h);
        particles.forEach(p => {
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < 0 || p.x > w) p.vx *= -1;
          if (p.y < 0 || p.y > h) p.vy *= -1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fillStyle = p.c;
          ctx.fill();
        });
        for (let i = 0; i < particles.length; i++) {
          for (let j = i + 1; j < particles.length; j++) {
            const a = particles[i], b = particles[j];
            const dx = a.x - b.x, dy = a.y - b.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 110) {
              ctx.beginPath();
              ctx.strokeStyle = `rgba(138,114,255,${0.12 * (1 - dist / 110)})`;
              ctx.lineWidth = 1;
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
            }
          }
        }
        requestAnimationFrame(step);
      }

      resize();
      makeParticles();
      window.addEventListener('resize', () => { resize(); makeParticles(); });
      requestAnimationFrame(step);
    }

    // -- reveal-on-load: masthead, prompt, card, footer fade+rise in sequence --
    const revealEls = document.querySelectorAll('.reveal');
    revealEls.forEach((node, i) => {
      node.style.animationDelay = prefersReducedMotion ? '0s' : `${i * 90}ms`;
    });
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0.1 });
      revealEls.forEach(node => io.observe(node));
    } else {
      revealEls.forEach(node => node.classList.add('in'));
    }

    // -- card tilt + cursor-following glow --
    if (!prefersReducedMotion && hasFinePointer) {
      const card = document.getElementById('card');
      const glow = document.getElementById('card-glow');
      if (card) {
        card.addEventListener('mousemove', ev => {
          const rect = card.getBoundingClientRect();
          const px = ev.clientX - rect.left;
          const py = ev.clientY - rect.top;
          const rotY = ((px / rect.width) - 0.5) * 6;
          const rotX = ((py / rect.height) - 0.5) * -6;
          card.style.transform = `perspective(800px) rotateX(${rotX}deg) rotateY(${rotY}deg)`;
          if (glow) {
            glow.style.setProperty('--glow-x', `${px}px`);
            glow.style.setProperty('--glow-y', `${py}px`);
          }
        });
        card.addEventListener('mouseleave', () => {
          card.style.transform = 'perspective(800px) rotateX(0) rotateY(0)';
        });
      }
    }
  }

  setupAmbientAnimations();

  // ---- the "URL data injection" ----
  // A personalised link looks like:  https://vote.innovationclub.example/?id=REG12345
  // ?id= is matched server-side against registration number, admission
  // number, or email in the Members sheet — nothing about the voter is
  // ever typed in by hand.
  const params = new URLSearchParams(window.location.search);
  const voterId = (params.get('id') || '').trim();

  const el = sel => document.querySelector(sel);
  const states = [
    'loading', 'invalid', 'closed', 'notfound',
    'alreadyvoted', 'error', 'success', 'ballot',
  ];

  function show(state) {
    states.forEach(s => {
      const node = el(`#state-${s}`);
      if (node) node.hidden = s !== state;
    });
  }

  function setPrompt(text) {
    el('#prompt-text').textContent = text;
  }

  async function init() {
    setPrompt(voterId ? `verifying id=${voterId}` : 'no voter id in link');

    if (!voterId) {
      show('invalid');
      setPrompt('error: missing ?id= parameter');
      return;
    }

    let data;
    try {
      const res = await fetch(`/api/verify?id=${encodeURIComponent(voterId)}`);
      data = await res.json();
    } catch (err) {
      show('error');
      el('#error-message').textContent = 'Could not reach the server. Check your connection and refresh.';
      setPrompt('error: network request failed');
      return;
    }

    switch (data.status) {
      case 'closed':
        show('closed');
        if (data.title) {
          el('#closed-message').textContent =
            `${data.title}${data.session ? ' — ' + data.session : ''} is not currently accepting votes.`;
        }
        setPrompt('status: voting closed');
        return;

      case 'invalid_link':
        show('invalid');
        setPrompt('error: missing ?id= parameter');
        return;

      case 'not_found':
        show('notfound');
        setPrompt(`error: id=${voterId} not on members list`);
        return;

      case 'already_voted':
        show('alreadyvoted');
        el('#alreadyvoted-name').textContent = data.member?.name || '';
        setPrompt(`welcome back, ${data.member?.name || 'member'} — ballot already recorded`);
        return;

      case 'rate_limited':
        show('error');
        el('#error-message').textContent = data.message || 'Too many requests — please wait a moment and refresh.';
        setPrompt('error: rate limited, try again shortly');
        return;

      case 'ok':
        renderBallot(data);
        setPrompt(`welcome, ${data.member?.name || 'member'} — ballot ready`);
        return;

      default:
        show('error');
        el('#error-message').textContent = data.message || 'Unexpected response from the server.';
        setPrompt('error: unexpected response');
    }
  }

  function renderBallot(data) {
    const { member, election } = data;

    el('#voter-name').textContent = member.name || '';
    el('#voter-meta').textContent = [member.class && `Class ${member.class}`, member.section]
      .filter(Boolean)
      .join(' · ');

    const container = el('#positions');
    container.innerHTML = '';
    const selections = {};

    election.positions.forEach((position, idx) => {
      const wrap = document.createElement('div');
      wrap.className = 'position';

      const eyebrow = document.createElement('span');
      eyebrow.className = 'position__eyebrow';
      eyebrow.textContent = `Position ${String(idx + 1).padStart(2, '0')} — ${position.title}`;
      wrap.appendChild(eyebrow);

      const group = document.createElement('div');
      group.setAttribute('role', 'radiogroup');
      group.setAttribute('aria-label', position.title);

      position.candidates.forEach(name => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'candidate';
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', 'false');
        btn.innerHTML = `<span class="candidate__box">[ ]</span><span>${escapeHtml(name)}</span>`;
        btn.addEventListener('click', () => {
          selections[position.id] = name;
          group.querySelectorAll('.candidate').forEach(c => {
            c.setAttribute('aria-checked', 'false');
            c.querySelector('.candidate__box').textContent = '[ ]';
          });
          btn.setAttribute('aria-checked', 'true');
          btn.querySelector('.candidate__box').textContent = '[x]';
        });
        group.appendChild(btn);
      });

      wrap.appendChild(group);
      container.appendChild(wrap);
    });

    show('ballot');

    const form = el('#state-ballot');
    form.onsubmit = async ev => {
      ev.preventDefault();

      const missing = election.positions.filter(p => !selections[p.id]);
      const formError = el('#form-error');
      if (missing.length > 0) {
        formError.hidden = false;
        formError.textContent = `Please choose a candidate for: ${missing.map(p => p.title).join(', ')}.`;
        shakeCard();
        return;
      }
      formError.hidden = true;

      const submitBtn = el('#submit-btn');
      submitBtn.disabled = true;
      submitBtn.querySelector('span').textContent = '[ submitting… ]';

      try {
        const res = await fetch('/api/vote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: voterId, choices: selections }),
        });
        const result = await res.json();

        if (result.status === 'success') {
          show('success');
          el('#success-name').textContent = member.name || '';
          setPrompt(`ballot recorded for ${member.name || 'member'}`);
          return;
        }

        if (result.status === 'already_voted') {
          show('alreadyvoted');
          el('#alreadyvoted-name').textContent = member.name || '';
          return;
        }

        formError.hidden = false;
        formError.textContent = result.message || 'Something went wrong submitting your ballot. Please try again.';
        submitBtn.disabled = false;
        submitBtn.querySelector('span').textContent = '[ submit ballot ]';
        shakeCard();
      } catch (err) {
        formError.hidden = false;
        formError.textContent = 'Network error — please try again.';
        submitBtn.disabled = false;
        submitBtn.querySelector('span').textContent = '[ submit ballot ]';
        shakeCard();
      }
    };
  }

  function shakeCard() {
    const card = el('#card');
    if (!card) return;
    card.classList.remove('shake');
    // eslint-disable-next-line no-unused-expressions
    void card.offsetWidth; // restart animation
    card.classList.add('shake');
  }

  function escapeHtml(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }

  init();
})();
