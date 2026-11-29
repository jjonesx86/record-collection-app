import { useState, useCallback, useRef } from 'react';
import { searchDiscogs } from '../services/discogs';
import * as musicbrainz from '../services/musicbrainz';
import { lookupBarcode } from '../services/albumLookup';
import { DiscogsResult } from '../types';
import { errorMessage } from '../services/notify';

/** Album search for the add screens: Discogs first, MusicBrainz if Discogs finds nothing or fails. */
export function useDiscogs() {
  const [results, setResults] = useState<DiscogsResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  // Ignore MusicBrainz answers for searches that have since been replaced.
  const searchSeq = useRef(0);

  const search = useCallback((artist: string, album: string) => {
    if (!artist.trim() && !album.trim()) {
      setResults([]);
      return;
    }

    setIsSearching(true);
    setSearchError(null);
    const seq = ++searchSeq.current;
    const query = { artist: artist || undefined, album: album || undefined };

    searchDiscogs(query, (res, err) => {
      if (seq !== searchSeq.current) return;
      if (res.length) {
        setIsSearching(false);
        setResults(res);
        return;
      }
      musicbrainz.searchAlbums(query)
        .then((mb) => {
          if (seq !== searchSeq.current) return;
          setResults(mb);
          if (!mb.length && err) setSearchError(err);
        })
        .catch(() => {
          if (seq !== searchSeq.current) return;
          setResults([]);
          if (err) setSearchError(err);
        })
        .finally(() => {
          if (seq === searchSeq.current) setIsSearching(false);
        });
    });
  }, []);

  const scanBarcode = useCallback(async (barcode: string): Promise<DiscogsResult[]> => {
    setIsSearching(true);
    setSearchError(null);
    try {
      const res = await lookupBarcode(barcode);
      setResults(res);
      return res;
    } catch (e) {
      const msg = errorMessage(e, 'Barcode lookup failed');
      setSearchError(msg);
      return [];
    } finally {
      setIsSearching(false);
    }
  }, []);

  const clearResults = useCallback(() => {
    setResults([]);
    setSearchError(null);
  }, []);

  return { results, isSearching, searchError, search, scanBarcode, clearResults };
}
