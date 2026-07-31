'use client';

import { forwardRef, useEffect, useRef, useState } from 'react';

// Fades+rises an element in once it's on screen, staggered by `index`.
// Ports the .reveal / IntersectionObserver behavior from script.js,
// where each `.reveal` element's animation-delay was set to `i * 90ms`
// and the `in` class (which triggers the CSS animation) was added the
// first time it intersected the viewport.
//
// Accepts a forwarded ref so a caller (e.g. the ballot card, which also
// needs a ref for the tilt/glow effect) can get a handle on the same DOM
// node this component renders.
const Reveal = forwardRef(function Reveal(
  { index = 0, as: Tag = 'div', className = '', children, ...rest },
  forwardedRef
) {
  const localRef = useRef(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const node = localRef.current;
    if (!node) return;
    if (!('IntersectionObserver' in window)) {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            setInView(true);
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1 }
    );
    io.observe(node);
    return () => io.disconnect();
  }, []);

  const setRefs = node => {
    localRef.current = node;
    if (typeof forwardedRef === 'function') forwardedRef(node);
    else if (forwardedRef) forwardedRef.current = node;
  };

  return (
    <Tag
      ref={setRefs}
      className={`reveal ${inView ? 'in' : ''} ${className}`.trim()}
      style={{ animationDelay: `${index * 90}ms` }}
      {...rest}
    >
      {children}
    </Tag>
  );
});

export default Reveal;
