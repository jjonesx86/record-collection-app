import React, { useEffect, useState } from 'react';
import { fetchCoverWall } from '../services/supabase';
import { thumbUrl } from '../services/images';
import { colors } from '../theme';

const TILE = 120;   // px
const COUNT = 24;
const GAP = 10;
const ROWS = 5;

/**
 * Sign-in background: rows of album covers from shared collections drifting
 * slowly sideways (alternate directions), dimmed so the form stays readable.
 * Loads after the page is up and fades in; with "reduce motion" it stands
 * still. Plain DOM + CSS animation (smooth, no React re-renders).
 */
export function CoverWall({ staticCovers }: { staticCovers?: string[] } = {}) {
  // staticCovers: the landing page's own optimized covers, in the
  // pre-rendered HTML from the start (no database call, no fade-in wait).
  const [fetched, setFetched] = useState<string[]>([]);
  const covers = staticCovers ?? fetched;
  const [ready, setReady] = useState(!!staticCovers);
  useEffect(() => {
    if (staticCovers) return;
    // Start only once the page has loaded and the browser is idle, so the
    // covers never compete with the app code the sign-in form needs.
    let cancelled = false;
    const go = () => fetchCoverWall(COUNT).then((c) => { if (!cancelled) setFetched(c); }).catch(() => {});
    const idle = (cb: () => void) =>
      ('requestIdleCallback' in window ? (window as unknown as { requestIdleCallback: (f: () => void, o?: object) => number }).requestIdleCallback(cb, { timeout: 1500 }) : setTimeout(cb, 300));
    if (document.readyState === 'complete') idle(go);
    else window.addEventListener('load', () => idle(go), { once: true });
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (!covers.length || ready) return;
    const t = setTimeout(() => setReady(true), 60);
    return () => clearTimeout(t);
  }, [covers.length]);

  const rows = Array.from({ length: ROWS }, (_, r) =>
    // Small (200 px) copies: the wall is dimmed, so they look the same at a quarter of the bytes.
    covers.filter((_, i) => i % ROWS === r).map((u) => (staticCovers ? { small: u, fallback: u } : { small: thumbUrl(u, 100) ?? u, fallback: thumbUrl(u, TILE) ?? u }))
  ).filter((r) => r.length);

  return (
    <div aria-hidden style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', background: colors.bg }}>
      <style>{`
        @keyframes vinyly-drift-left { from { transform: translateX(0) } to { transform: translateX(-50%) } }
        @keyframes vinyly-drift-right { from { transform: translateX(-50%) } to { transform: translateX(0) } }
        .vinyly-wall-row { display: flex; gap: ${GAP}px; width: max-content; will-change: transform; }
        @media (prefers-reduced-motion: reduce) { .vinyly-wall-row { animation: none !important; } }
      `}</style>
      <div
        style={{
          position: 'absolute', inset: '-40px -40px', display: 'flex', flexDirection: 'column', gap: GAP,
          transform: 'rotate(-6deg) scale(1.15)', opacity: ready ? 1 : 0, transition: 'opacity 900ms ease',
        }}
      >
        {rows.map((row, r) => {
          // Repeat the row so it's wider than any screen, then twice more for a seamless loop.
          const filled = Array.from({ length: Math.max(1, Math.ceil(14 / row.length)) }, () => row).flat();
          const loop = [...filled, ...filled];
          return (
            <div
              key={r}
              className="vinyly-wall-row"
              style={{ animation: `${r % 2 ? 'vinyly-drift-right' : 'vinyly-drift-left'} ${110 + r * 18}s linear infinite` }}
            >
              {loop.map((src, i) => (
                <img
                  key={i}
                  src={src.small}
                  // A brand-new cover may not have its small copy yet.
                  onError={(e) => { const el = e.currentTarget; if (el.src !== src.fallback) el.src = src.fallback; }}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  style={{ width: TILE, height: TILE, objectFit: 'cover', borderRadius: 8, flex: 'none', background: colors.placeholder }}
                />
              ))}
            </div>
          );
        })}
      </div>
      {/* Navy wash so the form stays readable; darker at the edges. */}
      <div
        style={{
          position: 'absolute', inset: 0,
          background: `radial-gradient(ellipse at center, rgba(26,26,46,0.55) 0%, rgba(26,26,46,0.82) 60%, ${colors.bg} 100%)`,
        }}
      />
    </div>
  );
}
