(() => {
  'use strict';

  // ---- ambient UI animation (cursor, canvas, reveal, tilt) ----
  // Purely cosmetic — never blocks or delays the verify/vote flow below.
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasFinePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  // ---- premium interactive neural-network hero background ----
  // Self-contained: reads its palette from the site's CSS custom properties
  // (--purple / --purple-soft / --pink) so it always matches the theme.
  function initHeroNetwork(canvas, { prefersReducedMotion, hasFinePointer }) {
    const ctx = canvas.getContext('2d');

    // -- palette, pulled from the site's own design tokens --
    function cssVar(name, fallback) {
      const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return v || fallback;
    }
    function hexToRgb(hex) {
      const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
      return m
        ? { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) }
        : { r: 138, g: 114, b: 255 };
    }
    const purple = hexToRgb(cssVar('--purple', '#6845f6'));
    const purpleSoft = hexToRgb(cssVar('--purple-soft', '#8a72ff'));
    const pink = hexToRgb(cssVar('--pink', '#ff2471'));
    const rgba = (c, a) => `rgba(${c.r},${c.g},${c.b},${a})`;

    // -- device tier: particle count + connection threshold --
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = 0, h = 0;
    let particleCount = 0;
    let connectThreshold = 140;

    function tierFor(width) {
      if (width < 640) return { count: 40, threshold: 100 };
      if (width < 1024) return { count: 60, threshold: 120 };
      return { count: 108, threshold: 140 };
    }

    let particles = [];
    let ripples = [];
    let sparks = [];

    // fieldAngle drifts imperceptibly over minutes so the whole field never
    // looks like it's settled into a repeating loop
    let fieldAngle = Math.random() * Math.PI * 2;

    const mouse = { x: -9999, y: -9999, active: false, speed: 0, lastX: 0, lastY: 0, lastT: 0 };
    let lastRippleAt = 0;

    // nebula blobs: a handful of enormous, very-low-opacity radial glows
    // that drift over several minutes — background depth, never foreground.
    const NEBULA_COLORS = [purple, pink, purpleSoft];
    const nebulaBlobs = Array.from({ length: 4 }, (_, i) => ({
      baseX: Math.random(),
      baseY: Math.random(),
      ampX: 0.12 + Math.random() * 0.1,
      ampY: 0.12 + Math.random() * 0.1,
      period: 180000 + Math.random() * 120000, // 3–5 min
      phase: Math.random() * Math.PI * 2,
      radius: 500 + Math.random() * 400,
      color: NEBULA_COLORS[i % NEBULA_COLORS.length],
    }));

    // -- adaptive performance: quietly drop effects if FPS sags --
    let frameTimes = [];
    let degraded = false;

    function makeParticles() {
      const tier = tierFor(window.innerWidth);
      particleCount = tier.count;
      connectThreshold = tier.threshold;
      particles = Array.from({ length: particleCount }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.7,
        vy: (Math.random() - 0.5) * 0.7,
        r: 1 + Math.random() * 2,
        glowMul: 4 + Math.random() * 2,
        baseOpacity: 0.45 + Math.random() * 0.3,
        phase: Math.random() * Math.PI * 2,
        pulseSpeed: (Math.PI * 2) / (3000 + Math.random() * 3000), // 3–6s cycle
      }));
    }

    function resize() {
      w = canvas.width = Math.floor(window.innerWidth * dpr);
      h = canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = window.innerWidth + 'px';
      canvas.style.height = window.innerHeight + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      w = window.innerWidth;
      h = window.innerHeight;
      makeParticles();
    }

    function spawnRipple(x, y) {
      ripples.push({ x, y, start: performance.now(), duration: 700, maxRadius: 150 });
    }

    function spawnSpark() {
      if (particles.length === 0) return;
      const p = particles[Math.floor(Math.random() * particles.length)];
      sparks.push({
        x: p.x,
        y: p.y,
        vy: -0.15 - Math.random() * 0.15,
        start: performance.now(),
        duration: 900 + Math.random() * 300,
      });
    }

    function updateParticles(dtScale) {
      // imperceptible whole-field drift so motion never quite repeats
      fieldAngle += 0.00002 * dtScale;

      particles.forEach((p, i) => {
        // gentle ambient nudge, different per-particle so it reads as
        // organic rather than a uniform rotation
        const nudge = Math.sin(fieldAngle + i) * 0.0015;
        p.vx += nudge * dtScale;
        p.vy += Math.cos(fieldAngle + i) * 0.0015 * dtScale;

        // mouse repulsion — soft falloff, no snapping
        if (mouse.active && hasFinePointer) {
          const dx = p.x - mouse.x, dy = p.y - mouse.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 170 && dist > 0.01) {
            const force = (1 - dist / 170) * 0.03;
            p.vx += (dx / dist) * force * dtScale;
            p.vy += (dy / dist) * force * dtScale;
          }
        }

        // gentle speed cap so repulsion/nudges never accelerate forever
        const speed = Math.hypot(p.vx, p.vy);
        const maxSpeed = 0.45;
        if (speed > maxSpeed) {
          p.vx = (p.vx / speed) * maxSpeed;
          p.vy = (p.vy / speed) * maxSpeed;
        }

        p.x += p.vx * dtScale;
        p.y += p.vy * dtScale;

        // gentle bounce, not a teleport
        if (p.x < 0) { p.x = 0; p.vx *= -1; }
        else if (p.x > w) { p.x = w; p.vx *= -1; }
        if (p.y < 0) { p.y = 0; p.vy *= -1; }
        else if (p.y > h) { p.y = h; p.vy *= -1; }
      });
    }

    function drawNebula(now) {
      if (degraded) return;
      nebulaBlobs.forEach(b => {
        const t = (now / b.period) * Math.PI * 2 + b.phase;
        const x = (b.baseX + Math.sin(t) * b.ampX) * w;
        const y = (b.baseY + Math.cos(t * 0.8) * b.ampY) * h;
        const grad = ctx.createRadialGradient(x, y, 0, x, y, b.radius);
        grad.addColorStop(0, rgba(b.color, 0.10));
        grad.addColorStop(1, rgba(b.color, 0));
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      });
    }

    function drawConnections() {
      const threshold = connectThreshold;
      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const a = particles[i], b = particles[j];
          const dx = a.x - b.x, dy = a.y - b.y;
          const distSq = dx * dx + dy * dy;
          if (distSq > threshold * threshold) continue;
          const dist = Math.sqrt(distSq);
          const alpha = Math.max(0, (1 - dist / threshold) * 0.3);
          if (alpha <= 0.004) continue;
          const grad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
          grad.addColorStop(0, rgba(purpleSoft, alpha));
          grad.addColorStop(1, rgba(pink, alpha));
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }

    function drawMouseConnections() {
      if (!mouse.active || !hasFinePointer) return;
      const radius = 170;
      particles.forEach(p => {
        const dx = p.x - mouse.x, dy = p.y - mouse.y;
        const dist = Math.hypot(dx, dy);
        if (dist >= radius) return;
        const alpha = (1 - dist / radius) * 0.35;
        const grad = ctx.createLinearGradient(mouse.x, mouse.y, p.x, p.y);
        grad.addColorStop(0, rgba(purpleSoft, alpha));
        grad.addColorStop(1, rgba(pink, alpha * 0.6));
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(mouse.x, mouse.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      });

      // soft glow around the cursor — brighter while moving, near-invisible still
      const glowAlpha = 0.02 + Math.min(mouse.speed, 1) * 0.1;
      const glowRadius = 120 + Math.min(mouse.speed, 1) * 60;
      const grad = ctx.createRadialGradient(mouse.x, mouse.y, 0, mouse.x, mouse.y, glowRadius);
      grad.addColorStop(0, rgba(purpleSoft, glowAlpha));
      grad.addColorStop(1, rgba(purpleSoft, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    function drawRipples(now) {
      ripples = ripples.filter(r => now - r.start < r.duration);
      ripples.forEach(r => {
        const t = (now - r.start) / r.duration;
        const eased = 1 - Math.pow(1 - t, 3); // ease-out
        const radius = eased * r.maxRadius;
        const alpha = 0.25 * (1 - t);
        ctx.beginPath();
        ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(purpleSoft, alpha);
        ctx.lineWidth = 1;
        ctx.stroke();
      });
    }

    function drawSparks(now) {
      sparks = sparks.filter(s => now - s.start < s.duration);
      sparks.forEach(s => {
        const t = (now - s.start) / s.duration;
        const y = s.y + s.vy * (now - s.start);
        const alpha = 0.5 * (1 - t);
        ctx.beginPath();
        ctx.arc(s.x, y, 0.8, 0, Math.PI * 2);
        ctx.fillStyle = rgba(purpleSoft, alpha);
        ctx.fill();
      });
    }

    function drawParticles(now) {
      particles.forEach(p => {
        const pulse = 1 + Math.sin(now * p.pulseSpeed + p.phase) * 0.15;
        const opacity = Math.min(1, p.baseOpacity * pulse);

        // soft purple glow
        if (!degraded) {
          const glowR = p.r * p.glowMul;
          const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowR);
          grad.addColorStop(0, rgba(purple, opacity * 0.35));
          grad.addColorStop(1, rgba(purple, 0));
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, glowR, 0, Math.PI * 2);
          ctx.fill();
        }

        // tiny white center
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${opacity})`;
        ctx.fill();
      });
    }

    let lastFrame = performance.now();
    let lastSparkAt = 0;

    function animate(now) {
      const dt = now - lastFrame;
      lastFrame = now;
      const dtScale = Math.min(dt / 16.67, 3); // frame-rate independent, clamped

      // rolling FPS check — quietly drop the priciest effects if it sags
      frameTimes.push(dt);
      if (frameTimes.length > 60) frameTimes.shift();
      if (frameTimes.length === 60) {
        const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
        degraded = avg > 1000 / 30; // sustained sub-30fps
      }

      ctx.clearRect(0, 0, w, h);
      drawNebula(now);
      updateParticles(dtScale);
      drawConnections();
      drawMouseConnections();
      drawRipples(now);
      if (!degraded) {
        drawSparks(now);
        if (now - lastSparkAt > 2500 + Math.random() * 2500) {
          lastSparkAt = now;
          spawnSpark();
        }
      }
      drawParticles(now);

      requestAnimationFrame(animate);
    }

    function drawStaticFrame() {
      // reduced-motion: one calm, still constellation — no movement,
      // no ripples, no sparks, still pretty.
      ctx.clearRect(0, 0, w, h);
      drawNebula(0);
      drawConnections();
      drawParticles(0);
    }

    function onMouseMove(ev) {
      const now = performance.now();
      const dtMs = now - (mouse.lastT || now);
      const dx = ev.clientX - (mouse.lastX || ev.clientX);
      const dy = ev.clientY - (mouse.lastY || ev.clientY);
      const dist = Math.hypot(dx, dy);
      mouse.speed = dtMs > 0 ? Math.min(dist / dtMs, 2) : 0;
      mouse.x = ev.clientX;
      mouse.y = ev.clientY;
      mouse.active = true;
      mouse.lastX = ev.clientX;
      mouse.lastY = ev.clientY;
      mouse.lastT = now;

      if (mouse.speed > 0.6 && now - lastRippleAt > 220) {
        lastRippleAt = now;
        spawnRipple(mouse.x, mouse.y);
      }
    }

    resize();

    if (prefersReducedMotion) {
      drawStaticFrame();
      window.addEventListener('resize', () => { resize(); drawStaticFrame(); });
      return;
    }

    if (hasFinePointer) {
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseleave', () => { mouse.active = false; });
    }

    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(() => resize());
      ro.observe(document.body);
    } else {
      window.addEventListener('resize', resize);
    }

    requestAnimationFrame(animate);
  }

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

    // -- canvas: premium interactive neural-network hero background --
    const canvas = document.getElementById('bg-canvas');
    if (canvas) {
      initHeroNetwork(canvas, { prefersReducedMotion, hasFinePointer });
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