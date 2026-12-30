import type { LyricsResult, Track } from '../types';

export async function fetchTrending(
  category: string,
  mode: 'music' | 'video',
  refresh = false
): Promise<{ tracks: Track[]; updatedAt: string }> {
  const params = new URLSearchParams({ category, mode });
  if (refresh) params.set('refresh', '1');
  const res = await fetch(`/api/trending?${params.toString()}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || 'Không thể tải danh sách nhạc mới.');
  }
  return res.json();
}

export async function searchTracks(
  query: string,
  mode: 'music' | 'video',
  sortByDate = false
): Promise<Track[]> {
  const params = new URLSearchParams({ q: query, mode });
  if (sortByDate) params.set('sort', 'date');
  const res = await fetch(`/api/search?${params.toString()}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || 'Tìm kiếm thất bại.');
  }
  const data = await res.json();
  return Array.isArray(data.tracks) ? data.tracks : [];
}

export async function fetchSuggestions(query: string): Promise<string[]> {
  if (query.trim().length < 2) return [];
  const res = await fetch(`/api/suggest?q=${encodeURIComponent(query.trim())}`);
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data.suggestions) ? data.suggestions : [];
}

export async function fetchRelated(videoId: string): Promise<Track[]> {
  const res = await fetch(`/api/related?id=${encodeURIComponent(videoId)}`);
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data.tracks) ? data.tracks : [];
}

export async function lookupTrackByUrl(url: string): Promise<Track> {
  const res = await fetch(`/api/track?url=${encodeURIComponent(url)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.track) {
    throw new Error(data.error || 'Không tìm thấy bài hát từ đường dẫn này.');
  }
  return data.track as Track;
}

export async function importYouTubePlaylist(url: string): Promise<{ title: string; tracks: Track[] }> {
  const res = await fetch(`/api/playlist?url=${encodeURIComponent(url)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !Array.isArray(data.tracks)) {
    throw new Error(data.error || 'Không thể nhập danh sách phát YouTube.');
  }
  return data as { title: string; tracks: Track[] };
}

export async function fetchLyrics(
  title: string,
  artist: string,
  durationSec: number
): Promise<LyricsResult> {
  const params = new URLSearchParams({ title, artist });
  if (durationSec > 0) params.set('duration', String(Math.round(durationSec)));
  const res = await fetch(`/api/lyrics?${params.toString()}`);
  if (!res.ok) return { syncedLyrics: null, plainLyrics: null };
  return res.json();
}
