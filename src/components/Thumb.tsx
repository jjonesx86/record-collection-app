import React, { useEffect, useState } from 'react';
import { Image, ImageStyle, StyleProp } from 'react-native';
import { thumbUrl } from '../services/images';

/**
 * An image from our storage shown at `size` CSS pixels, using its stored
 * thumbnail (see services/images.ts). Falls back to the original if the
 * thumbnail isn't there yet (a new image gets one within a minute).
 */
export function Thumb({ uri, size, style, blurRadius }: { uri?: string | null; size: number; style?: StyleProp<ImageStyle>; blurRadius?: number }) {
  const [fallback, setFallback] = useState(false);
  useEffect(() => setFallback(false), [uri]);
  if (!uri) return null;
  const src = fallback ? uri : thumbUrl(uri, size) ?? uri;
  return <Image source={{ uri: src }} style={style} blurRadius={blurRadius} onError={() => { if (!fallback && src !== uri) setFallback(true); }} />;
}
