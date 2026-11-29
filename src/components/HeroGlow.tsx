import React from 'react';
import { colors } from '../theme';
import { thumbUrl } from '../services/images';

/**
 * Soft colour glow behind an album cover: the cover itself, heavily blurred,
 * fading into the page. Drawn with plain CSS (blur filter + gradient) because
 * React Native's blurRadius and stacked fade bands looked striped on desktop.
 */
export function HeroGlow({ uri }: { uri?: string | null }) {
  if (!uri) return null;
  const src = thumbUrl(uri, 64) ?? uri;
  return (
    <div aria-hidden style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
      <div
        style={{
          position: 'absolute', inset: -60,
          backgroundImage: `url("${src}")`, backgroundSize: 'cover', backgroundPosition: 'center',
          filter: 'blur(48px) saturate(1.4)', opacity: 0.55,
        }}
      />
      <div
        style={{
          position: 'absolute', inset: 0,
          background: `linear-gradient(to bottom, ${colors.bg} 0%, rgba(26,26,46,0.35) 30%, rgba(26,26,46,0.55) 70%, ${colors.bg} 100%)`,
        }}
      />
    </div>
  );
}
