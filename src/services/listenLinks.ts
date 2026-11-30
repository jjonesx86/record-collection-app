/**
 * "Listen" links for any album: a search for "<artist> <album>" on Spotify
 * and Apple Music. Plain links, no APIs or keys (Nov 2026, owner's request).
 * They open the search results with the album at or near the top, not the
 * album itself: exact album links would need Spotify's API (a developer
 * key) or Apple's lookup, which the browser can't call directly.
 *
 * - Spotify: open.spotify.com/search/… opens the Spotify app on phones that
 *   have it, the web player otherwise.
 * - Apple Music: the search link below is only the fallback. On iPhones it
 *   opens the Music app WITHOUT the search (owner, Nov 30 2026), so
 *   ListenLinks swaps in the album's own page from edge function apple-music
 *   (fetchAppleMusicUrl), or the artist's page when Apple lacks the album.
 */
export interface ListenLink {
  service: 'Spotify' | 'Apple Music';
  url: string;
}

const query = (artist: string, album: string) => `${artist} ${album}`.replace(/\s+\(\d+\)(?=\s|$)/g, '').replace(/\s+/g, ' ').trim();

export function spotifyUrl(artist: string, album: string): string {
  return `https://open.spotify.com/search/${encodeURIComponent(query(artist, album))}`;
}

export function appleMusicUrl(artist: string, album: string): string {
  return `https://music.apple.com/us/search?term=${encodeURIComponent(query(artist, album))}`;
}

export function listenLinks(artist: string, album: string): ListenLink[] {
  // Apple Music first, then Spotify (owner's choice, Nov 30 2026).
  return [
    { service: 'Apple Music', url: appleMusicUrl(artist, album) },
    { service: 'Spotify', url: spotifyUrl(artist, album) },
  ];
}
