'use client';

import { useEffect, useRef } from 'react';

// Purely cosmetic — never blocks or delays the verify/vote flow. Ported
// from the original script.js's setupAmbientAnimations(), swapping
// getElementById lookups for refs since React owns the DOM now.
export default function AmbientBackground() {
  const canvasRef = useRef(null);
  const dotRef = useRef(null);
  const ringRef = useRef(null);

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const hasFinePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const cleanups = [];

    // -- custom cursor: dot snaps to mouse, ring lerps behind it --
    if (!prefersReducedMotion && hasFinePointer && dotRef.current && ringRef.current) {
      const dot = dotRef.current;
      const ring = ringRef.current;
      document.body.classList.add('has-custom-cursor');
      let mx = window.innerWidth / 2, my = window.innerHeight / 2;
      let rx = mx, ry = my;
      let raf;

      const onMouseMove = ev => {
        mx = ev.clientX;
        my = ev.clientY;
        dot.style.transform = `translate(${mx}px, ${my}px) translate(-50%, -50%)`;
      };
      window.addEventListener('mousemove', onMouseMove);

      const interactive = 'a, button, .candidate, input, textarea, [role="radio"]';
      const onMouseOver = ev => {
        if (ev.target.closest(interactive)) ring.classList.add('hover');
      };
      const onMouseOut = ev => {
        if (ev.target.closest(interactive)) ring.classList.remove('hover');
      };
      document.addEventListener('mouseover', onMouseOver);
      document.addEventListener('mouseout', onMouseOut);

      (function tickRing() {
        rx += (mx - rx) * 0.18;
        ry += (my - ry) * 0.18;
        ring.style.transform = `translate(${rx}px, ${ry}px) translate(-50%, -50%)`;
        raf = requestAnimationFrame(tickRing);
      })();

      cleanups.push(() => {
        document.body.classList.remove('has-custom-cursor');
        window.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseover', onMouseOver);
        document.removeEventListener('mouseout', onMouseOut);
        cancelAnimationFrame(raf);
      });
    }

    // -- canvas: reactive neural network background, echoes the club's neon palette --
    const canvas = canvasRef.current;
    if (canvas && !prefersReducedMotion) {
      const ctx = canvas.getContext('2d');
      let W, H, nodes = [];
      const mouse = { x: -9999, y: -9999 };
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      let raf;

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

      function build() {
        // Density-based, not a flat count — so an unusually tall viewport
        // still gets a proportionate number of particles instead of
        // spreading a fixed count too thin.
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

      function resize() {
        W = canvas.width = window.innerWidth * dpr;
        H = canvas.height = window.innerHeight * dpr;
        canvas.style.width = window.innerWidth + 'px';
        canvas.style.height = window.innerHeight + 'px';
        build();
      }

      const onMouseMove = ev => {
        mouse.x = ev.clientX * dpr;
        mouse.y = ev.clientY * dpr;
      };
      const onMouseLeave = () => { mouse.x = -9999; mouse.y = -9999; };
      if (hasFinePointer) {
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseleave', onMouseLeave);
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

        raf = requestAnimationFrame(draw);
      }

      window.addEventListener('resize', resize);
      resize();
      raf = requestAnimationFrame(draw);

      cleanups.push(() => {
        window.removeEventListener('resize', resize);
        if (hasFinePointer) {
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseleave', onMouseLeave);
        }
        cancelAnimationFrame(raf);
      });
    }

    return () => cleanups.forEach(fn => fn());
  }, []);

  return (
    <>
      <canvas ref={canvasRef} id="bg-canvas" aria-hidden="true" />
      <div className="bg-glow" aria-hidden="true" />
      <div className="cursor-dot" ref={dotRef} aria-hidden="true" />
      <div className="cursor-ring" ref={ringRef} aria-hidden="true" />
    </>
  );
}
