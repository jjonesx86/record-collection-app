import type { Track } from '../types';

export interface FlipCoverProps {
  uri?: string | null;
  size: number;
  style?: object;
  /** null/undefined = not known yet; [] = none found. */
  tracks?: Track[] | null;
  /** Tracklist lookup in progress. */
  loading?: boolean;
  /** Owner only: "Find tracklist" on the back. Omit for visitors. */
  onFind?: () => void;
  /** Result of the last find, shown on the back. */
  message?: { text: string; isError: boolean } | null;
}
