import React from 'react';
import { AlbumArtImage } from './AlbumArtImage';
import type { FlipCoverProps } from './FlipCover.types';

/** Native: just the cover (the flip is web-only; see FlipCover.web.tsx). */
export function FlipCover({ uri, size, style }: FlipCoverProps) {
  return <AlbumArtImage uri={uri ?? undefined} size={size} style={style} />;
}
