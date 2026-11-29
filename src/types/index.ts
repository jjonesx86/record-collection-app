export interface VinylRecord {
  /** Owner (present on rows read from the database). */
  user_id?: string;
  id: string;
  artist: string;
  album: string;
  genre?: string;
  album_art_url?: string;
  discogs_id?: string;
  year?: number;
  label?: string;
  is_wishlist?: boolean;
  musicbrainz_id?: string;
  tracklist?: Track[] | null;
  created_at?: string;
  updated_at?: string;
}

/** A lookup result from Discogs (default) or MusicBrainz (fallback). */
export interface DiscogsResult {
  id: number | string;
  title: string;
  artist: string;
  year?: number;
  label?: string;
  thumb?: string;
  cover_image?: string;
  genre?: string[];
  style?: string[];
  /** Empty for MusicBrainz results. */
  discogs_id: string;
  source?: 'discogs' | 'musicbrainz';
  /** MusicBrainz release-group (album) id, for MusicBrainz results. */
  musicbrainz_id?: string;
}

export interface Track {
  position: string;   // "A1", "B2", or "1"
  title: string;
  duration?: string;  // "3:41"
}

export interface DiscogsSearchResponse {
  results: DiscogsRawResult[];
  pagination: {
    page: number;
    pages: number;
    per_page: number;
    items: number;
  };
}

export interface DiscogsRawResult {
  id: number;
  title: string;
  year?: string;
  label?: string[];
  genre?: string[];
  style?: string[];
  thumb?: string;
  cover_image?: string;
  resource_url?: string;
  country?: string;
  type: string;
}
