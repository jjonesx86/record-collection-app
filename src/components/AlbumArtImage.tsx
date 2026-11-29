import React, { useState, useEffect } from 'react';
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors } from '../theme';
import { thumbUrl } from '../services/images';

interface Props {
  uri?: string;
  size?: number;
  style?: object;
}

export function AlbumArtImage({ uri, size = 60, style }: Props) {
  const [mounted, setMounted] = useState(false);
  const [failed, setFailed] = useState(false);
  // Try the resized thumbnail first; if that fails, the original; then give up.
  const [useOriginal, setUseOriginal] = useState(false);

  // Only render the real image client-side to avoid SSR hydration mismatches.
  // During static rendering, we output a neutral placeholder box.
  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setFailed(false);
    setUseOriginal(false);
  }, [uri]);
  const src = useOriginal ? uri : thumbUrl(uri, size);

  const [loaded, setLoaded] = useState(false);
  useEffect(() => setLoaded(false), [src]);

  // Dark tile (not a bright grey square) so missing covers sit quietly in the grid.
  const containerStyle = [{ width: size, height: size, borderRadius: 4, overflow: 'hidden' as const, backgroundColor: colors.placeholder }, style as object];

  if (!mounted) return <View style={containerStyle} />;
  if (!uri || failed) {
    return (
      <View style={[containerStyle, { alignItems: 'center', justifyContent: 'center' }]}>
        <Ionicons name="disc-outline" size={Math.max(16, Math.round(size * 0.32))} color="rgba(255,255,255,0.18)" />
      </View>
    );
  }

  return (
    <View style={containerStyle}>
      <img
        src={src}
        loading="lazy"
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={() => (useOriginal || src === uri ? setFailed(true) : setUseOriginal(true))}
        // Fade in as it arrives (cached images are already complete: no flash).
        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', opacity: loaded ? 1 : 0, transition: 'opacity 220ms ease-out' }}
        ref={(el) => { if (el?.complete && el.naturalWidth > 0 && !loaded) setLoaded(true); }}
      />
    </View>
  );
}
