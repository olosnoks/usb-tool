import React, { useEffect, useRef, useState } from 'react';

/** The heading the reader is in: the last one above the fold line, or the last at page end. */
export function useScrollSpy(slugs, key) {
  const [active, setActive] = useState(slugs[0] || null);
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const shown = slugs.map((s) => document.getElementById(s)).filter((el) => el && el.getClientRects().length);
      if (!shown.length) return setActive(null);
      const end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4 && window.scrollY > 0;
      let current = shown[0];
      for (const el of shown) if (el.getBoundingClientRect().top <= 120) current = el;
      setActive((end ? shown[shown.length - 1] : current).id);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return active;
}

/** "On this page" links. */
export default function Toc({ toc, active, hrefFor, onPick, className = '' }) {
  const list = useRef(null);
  // some articles use only ### headings: indent those only under a ##
  const nested = toc.some((h) => h.level === 2);
  useEffect(() => {
    const box = list.current;
    const link = box?.querySelector('[aria-current="location"]');
    if (!link) return;
    const top = link.offsetTop;
    if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 28) box.scrollTop = top - box.clientHeight / 2;
  }, [active]);

  return (
    <ul ref={list} className={`relative border-l border-slate-800 ${className}`}>
      {toc.map((h) => (
        <li key={h.slug}>
          <a
            href={hrefFor(h.slug)}
            onClick={(e) => onPick(e, h.slug)}
            aria-current={active === h.slug ? 'location' : undefined}
            className={`-ml-px block border-l-2 py-1 pr-2 text-[13px] leading-5 ${nested && h.level === 3 ? 'pl-6' : 'pl-3'} ${active === h.slug
              ? 'border-amber-400 font-semibold text-amber-200'
              : 'border-transparent text-slate-300 hover:border-slate-600 hover:text-slate-50'}`}
          >
            {h.text}
          </a>
        </li>
      ))}
    </ul>
  );
}
