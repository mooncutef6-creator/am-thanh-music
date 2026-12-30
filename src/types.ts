export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  duration: string;
  durationSec: number;
  thumbnail: string;
  views?: string;
  published?: string;
  source: 'music' | 'video';
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  cover?: string;
  tracks: Track[];
  createdAt: number;
  updatedAt: number;
}

export type RepeatMode = 'off' | 'all' | 'one';

export type QualityTier = 'max' | 'balanced' | 'saver';

export type NavTab = 'home' | 'search' | 'library' | 'playing';

export type AmbientKey = 'rain' | 'brown' | 'ocean' | 'fire';

export interface LyricLine {
  time: number;
  text: string;
}

export interface LyricsResult {
  trackName?: string | null;
  artistName?: string | null;
  syncedLyrics: string | null;
  plainLyrics: string | null;
}

export interface SleepTimerConfig {
  mode: 'off' | 'duration' | 'end_of_track';
  targetEndMs: number | null;
  durationMinutes: number | null;
  fadeOut: boolean;
}
