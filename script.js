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

    // -- canvas: reactive neural network background, echoes the club's neon palette --
    const canvas = document.getElementById('bg-canvas');
    if (canvas && !prefersReducedMotion) {
      const ctx = canvas.getContext('2d');
      let W, H, nodes = [];
      const mouse = { x: -9999, y: -9999 };
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      function cssVar(name, fallback) {
        const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
        return v || fallback;
      }
      function hexToRgb(hex) {
        const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        return m
          ? `${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)}`
          : '138,114,255';
      }
      const PRIMARY = hexToRgb(cssVar('--purple-soft', '#8a72ff'));
      const ACCENT = hexToRgb(cssVar('--pink', '#ff2471'));

      function resize() {
        W = canvas.width = window.innerWidth * dpr;
        H = canvas.height = window.innerHeight * dpr;
        canvas.style.width = window.innerWidth + 'px';
        canvas.style.height = window.innerHeight + 'px';
        build();
      }

      function build() {
        // Density-based, not a flat count — so an unusually tall viewport
        // (e.g. a full-page screenshot tool temporarily expanding the
        // window to the full document height) still gets a proportionate
        // number of particles instead of spreading a fixed count too thin.
        const cssArea = (W / dpr) * (H / dpr);
        const count = Math.max(35, Math.min(120, Math.round(cssArea / 9000)));
        nodes = Array.from({ length: count }, () => ({
          x: Math.random() * W,
          y: Math.random() * H,
          vx: (Math.random() - 0.5) * 0.35 * dpr,
          vy: (Math.random() - 0.5) * 0.35 * dpr,
          r: (1 + Math.random() * 1.8) * dpr,
        }));
      }

      if (hasFinePointer) {
        window.addEventListener('mousemove', ev => {
          mouse.x = ev.clientX * dpr;
          mouse.y = ev.clientY * dpr;
        });
        window.addEventListener('mouseleave', () => { mouse.x = -9999; mouse.y = -9999; });
      }

      function draw() {
        ctx.clearRect(0, 0, W, H);

        for (const n of nodes) {
          n.x += n.vx;
          n.y += n.vy;
          if (n.x < 0 || n.x > W) n.vx *= -1;
          if (n.y < 0 || n.y > H) n.vy *= -1;

          const dx = mouse.x - n.x, dy = mouse.y - n.y;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < 160 * dpr) {
            const f = (1 - d / (160 * dpr)) * 0.6;
            n.x -= dx * f * 0.02;
            n.y -= dy * f * 0.02;
          }
        }

        const maxDist = 130 * dpr;
        for (let i = 0; i < nodes.length; i++) {
          for (let j = i + 1; j < nodes.length; j++) {
            const a = nodes[i], b = nodes[j];
            const dx = a.x - b.x, dy = a.y - b.y;
            const d = Math.sqrt(dx * dx + dy * dy);
            if (d < maxDist) {
              const op = (1 - d / maxDist) * 0.35;
              ctx.strokeStyle = `rgba(${PRIMARY},${op})`;
              ctx.lineWidth = dpr * 0.6;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
            }
          }
          const dx = mouse.x - nodes[i].x, dy = mouse.y - nodes[i].y;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < 160 * dpr) {
            ctx.strokeStyle = `rgba(${ACCENT},${(1 - d / (160 * dpr)) * 0.5})`;
            ctx.lineWidth = dpr * 0.7;
            ctx.beginPath();
            ctx.moveTo(mouse.x, mouse.y);
            ctx.lineTo(nodes[i].x, nodes[i].y);
            ctx.stroke();
          }
        }

        for (const n of nodes) {
          const grd = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r * 4);
          grd.addColorStop(0, `rgba(${PRIMARY},0.9)`);
          grd.addColorStop(1, `rgba(${PRIMARY},0)`);
          ctx.fillStyle = grd;
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r * 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#e8e4ff';
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
          ctx.fill();
        }

        requestAnimationFrame(draw);
      }

      window.addEventListener('resize', resize);
      resize();
      requestAnimationFrame(draw);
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

    const WRITE_IN_KEY = '__write_in__';

    election.positions.forEach((position, idx) => {
      const wrap = document.createElement('div');
      wrap.className = 'position';

      const eyebrow = document.createElement('span');
      eyebrow.className = 'position__eyebrow';
      eyebrow.textContent = `Position ${String(idx + 1).padStart(2, '0')} — ${position.title}`;
      wrap.appendChild(eyebrow);

      const isMulti = !!position.allowMultiple;

      if (isMulti) {
        const hint = document.createElement('p');
        hint.className = 'position__hint';
        hint.textContent = 'Tap in order of preference — your first tap is your 1st choice, second tap your 2nd, and so on.';
        wrap.appendChild(hint);
      }

      const group = document.createElement('div');
      if (isMulti) {
        group.setAttribute('role', 'group');
        group.setAttribute('aria-label', position.title);
      } else {
        group.setAttribute('role', 'radiogroup');
        group.setAttribute('aria-label', position.title);
      }

      // Per-position state, kept separate from `selections` so write-in
      // text can be edited freely without fighting the candidate-button
      // toggle logic below; syncSelection() is the single place that
      // reconciles both into `selections[position.id]`.
      //
      // For multi-select positions, `order` holds the keys (candidate
      // names, or WRITE_IN_KEY) in the order they were tapped — that tap
      // order *is* the preference ranking (1st tap = 1st preference).
      const state = { picked: null, order: [], customText: '' };
      const buttonsByKey = {};

      function updateBadges() {
        if (!isMulti) return;
        Object.entries(buttonsByKey).forEach(([key, btn]) => {
          const rank = state.order.indexOf(key);
          const box = btn.querySelector('.candidate__box');
          if (rank === -1) {
            btn.setAttribute('aria-checked', 'false');
            btn.classList.remove('candidate--ranked');
            box.textContent = '[ ]';
          } else {
            btn.setAttribute('aria-checked', 'true');
            btn.classList.add('candidate--ranked');
            box.textContent = String(rank + 1);
          }
        });
      }

      function syncSelection() {
        if (isMulti) {
          const arr = state.order
            .map(key => (key === WRITE_IN_KEY ? state.customText.trim() : key))
            .filter(Boolean);
          if (arr.length) selections[position.id] = arr;
          else delete selections[position.id];
        } else if (state.customOn) {
          const custom = state.customText.trim();
          if (custom) selections[position.id] = custom;
          else delete selections[position.id];
        } else if (state.picked) {
          selections[position.id] = state.picked;
        } else {
          delete selections[position.id];
        }
      }

      function toggleMulti(key) {
        const i = state.order.indexOf(key);
        if (i === -1) state.order.push(key);
        else state.order.splice(i, 1);
        updateBadges();
        syncSelection();
      }

      position.candidates.forEach(name => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'candidate';
        btn.setAttribute('aria-checked', 'false');
        if (isMulti) btn.setAttribute('role', 'checkbox');
        else btn.setAttribute('role', 'radio');
        btn.innerHTML = `<span class="candidate__box">[ ]</span><span>${escapeHtml(name)}</span>`;
        buttonsByKey[name] = btn;
        btn.addEventListener('click', () => {
          if (isMulti) {
            toggleMulti(name);
          } else {
            state.picked = name;
            state.customOn = false;
            group.querySelectorAll('.candidate').forEach(c => {
              c.setAttribute('aria-checked', 'false');
              c.querySelector('.candidate__box').textContent = '[ ]';
            });
            btn.setAttribute('aria-checked', 'true');
            btn.querySelector('.candidate__box').textContent = '[x]';
            setWriteInActive(false);
            syncSelection();
          }
        });
        group.appendChild(btn);
      });

      wrap.appendChild(group);

      // ---- write-in (freeform short-text) option ----
      let writeInInput = null;
      let setWriteInActive = () => {};
      if (position.allowWriteIn) {
        const otherBtn = document.createElement('button');
        otherBtn.type = 'button';
        otherBtn.className = 'candidate candidate--other';
        otherBtn.setAttribute('aria-checked', 'false');
        otherBtn.setAttribute('role', isMulti ? 'checkbox' : 'radio');
        otherBtn.innerHTML = `<span class="candidate__box">[ ]</span><span>${escapeHtml(position.writeInLabel || 'Other — write your own')}</span>`;
        buttonsByKey[WRITE_IN_KEY] = otherBtn;
        group.appendChild(otherBtn);

        writeInInput = document.createElement('input');
        writeInInput.type = 'text';
        writeInInput.className = 'write-in-input';
        writeInInput.placeholder = 'Type your answer…';
        writeInInput.maxLength = 60;
        writeInInput.hidden = true;
        writeInInput.setAttribute('aria-label', `${position.title} — write-in answer`);
        wrap.appendChild(writeInInput);

        const showInput = on => {
          writeInInput.hidden = !on;
          if (on) writeInInput.focus();
          else {
            state.customText = '';
            writeInInput.value = '';
          }
        };

        setWriteInActive = on => {
          state.customOn = on;
          otherBtn.setAttribute('aria-checked', String(on));
          otherBtn.querySelector('.candidate__box').textContent = on ? '[x]' : '[ ]';
          showInput(on);
        };

        otherBtn.addEventListener('click', () => {
          if (isMulti) {
            const wasOn = state.order.includes(WRITE_IN_KEY);
            toggleMulti(WRITE_IN_KEY);
            showInput(!wasOn);
          } else {
            if (state.customOn) {
              setWriteInActive(false);
            } else {
              state.picked = null;
              group.querySelectorAll('.candidate:not(.candidate--other)').forEach(c => {
                c.setAttribute('aria-checked', 'false');
                c.querySelector('.candidate__box').textContent = '[ ]';
              });
              setWriteInActive(true);
            }
            syncSelection();
          }
        });

        writeInInput.addEventListener('input', () => {
          state.customText = writeInInput.value;
          syncSelection();
        });
      }

      container.appendChild(wrap);
    });

    show('ballot');

    const form = el('#state-ballot');
    form.onsubmit = async ev => {
      ev.preventDefault();

      const missing = election.positions.filter(p => {
        if (p.allowMultiple) {
          const val = selections[p.id];
          return !val || (Array.isArray(val) ? val.length === 0 : true);
        }
        return !selections[p.id];
      });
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