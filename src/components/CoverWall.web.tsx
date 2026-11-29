import React, { useEffect, useState } from 'react';
import { fetchCoverWall } from '../services/supabase';
import { thumbUrl } from '../services/images';
import { colors } from '../theme';

const TILE = 132;   // px
const GAP = 10;
const ROWS = 5;

/**
 * Sign-in background: rows of album covers from shared collections drifting
 * slowly sideways (alternate directions), dimmed so the form stays readable.
 * Loads after the page is up and fades in; with "reduce motion" it stands
 * still. Plain DOM + CSS animation (smooth, no React re-renders).
 */
export function CoverWall() {
  const [covers, setCovers] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetchCoverWall(36).then((c) => { if (!cancelled) setCovers(c); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (!covers.length) return;
    const t = setTimeout(() => setReady(true), 60);
    return () => clearTimeout(t);
  }, [covers.length]);

  const rows = Array.from({ length: ROWS }, (_, r) =>
    covers.filter((_, i) => i % ROWS === r).map((u) => thumbUrl(u, TILE) ?? u)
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
                  src={src}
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
