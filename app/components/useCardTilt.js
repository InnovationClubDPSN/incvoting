'use client';

import { useEffect } from 'react';

// Ports the "-- card tilt + cursor-following glow --" block from
// script.js. `cardRef`/`glowRef` point at the .card / .card__glow nodes.
export default function useCardTilt(cardRef, glowRef) {
  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const hasFinePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const card = cardRef.current;
    if (prefersReducedMotion || !hasFinePointer || !card) return;

    const onMouseMove = ev => {
      const rect = card.getBoundingClientRect();
      const px = ev.clientX - rect.left;
      const py = ev.clientY - rect.top;
      const rotY = ((px / rect.width) - 0.5) * 6;
      const rotX = ((py / rect.height) - 0.5) * -6;
      card.style.transform = `perspective(800px) rotateX(${rotX}deg) rotateY(${rotY}deg)`;
      if (glowRef.current) {
        glowRef.current.style.setProperty('--glow-x', `${px}px`);
        glowRef.current.style.setProperty('--glow-y', `${py}px`);
      }
    };
    const onMouseLeave = () => {
      card.style.transform = 'perspective(800px) rotateX(0) rotateY(0)';
    };

    card.addEventListener('mousemove', onMouseMove);
    card.addEventListener('mouseleave', onMouseLeave);
    return () => {
      card.removeEventListener('mousemove', onMouseMove);
      card.removeEventListener('mouseleave', onMouseLeave);
    };
  }, [cardRef, glowRef]);
}
