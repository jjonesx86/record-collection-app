/**
 * One place for "look this album up": Discogs first (exact pressings, labels),
 * MusicBrainz + Cover Art Archive as the backup when Discogs finds nothing or
 * fails (busy, network). Covers have a third source: Apple (official art,
 * same artist + same title only). Screens should call these, not the source clients.
 */
import * as discogs from './discogs';
import * as musicbrainz from './musicbrainz';
import { fetchAppleCover } from './supabase';
import { DiscogsResult, Track, VinylRecord } from '../types';

export type Query = { artist?: string; album?: string };

/** Discogs results, or MusicBrainz results if Discogs has none or errors. */
export async function searchAlbums(query: Query): Promise<DiscogsResult[]> {
  let discogsError: unknown;
  try {
    const results = await discogs.searchDiscogsImmediate(query);
    if (results.length) return results;
  } catch (e) {
    discogsError = e;
  }
  try {
    return await musicbrainz.searchAlbums(query);
  } catch (e) {
    throw discogsError ?? e;
  }
}

export async function lookupBarcode(barcode: string): Promise<DiscogsResult[]> {
  let discogsError: unknown;
  try {
    const results = await discogs.lookupByBarcode(barcode);
    if (results.length) return results;
  } catch (e) {
    discogsError = e;
  }
  try {
    return await musicbrainz.lookupBarcode(barcode);
  } catch (e) {
    throw discogsError ?? e;
  }
}

/**
 * Cover art URL: Discogs, then Cover Art Archive for a clearly matching
 * album, then Apple's official art for an exact artist + title match.
 */
export async function findAlbumArt(query: { artist: string; album: string }): Promise<string | undefined> {
  try {
    const url = await discogs.findAlbumArt(query);
    if (url) return url;
  } catch {
    // fall through to MusicBrainz
  }
  try {
    const album = await musicbrainz.findAlbum(query);
    const url = album?.musicbrainz_id ? await musicbrainz.findCover(album.musicbrainz_id) : undefined;
    if (url) return url;
  } catch {
    // fall through to Apple
  }
  return (await fetchAppleCover(query.artist, query.album)) ?? undefined;
}

/**
 * Tracklist for a record: from its Discogs release if linked, else its
 * MusicBrainz album, else a clearly matching MusicBrainz album (whose id is
 * returned so the caller can save it).
 */
export async function findTracklist(
  record: Pick<VinylRecord, 'artist' | 'album' | 'discogs_id' | 'musicbrainz_id'>
): Promise<{ tracklist: Track[] | null; musicbrainz_id?: string }> {
  if (record.discogs_id) {
    try {
      const details = await discogs.fetchReleaseDetails(record.discogs_id);
      if (details.tracklist.length) return { tracklist: details.tracklist };
    } catch {
      // fall through to MusicBrainz
    }
  }
  let mbid = record.musicbrainz_id;
  if (!mbid) {
    const album = await musicbrainz.findAlbum({ artist: record.artist, album: record.album });
    mbid = album?.musicbrainz_id;
  }
  if (!mbid) return { tracklist: null };
  return { tracklist: await musicbrainz.getTracklist(mbid), musicbrainz_id: mbid };
}
