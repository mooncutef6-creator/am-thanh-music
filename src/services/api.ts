import type { LyricsResult, Track } from '../types';

async function fetchJsonWithRetry(url: string, timeoutMs = 12000, retries = 1): Promise<any> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        lastError = new Error(data.error || `Lỗi máy chủ (${res.status}).`);
        // Retry only on transient 5xx errors
        if (res.status >= 500 && attempt < retries) {
          await new Promise((r) => window.setTimeout(r, 450));
          continue;
        }
        throw lastError;
      }
      return data;
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => window.setTimeout(r, 450));
        continue;
      }
    } finally {
      window.clearTimeout(timer);
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Kết nối chậm hoặc tạm gián đoạn. Vui lòng thử lại.');
}

export async function fetchTrending(
  category: string,
  mode: 'music' | 'video',
  refresh = false
): Promise<{ tracks: Track[]; updatedAt: string; stale?: boolean }> {
  const params = new URLSearchParams({ category, mode });
  if (refresh) params.set('refresh', '1');
  return fetchJsonWithRetry(`/api/trending?${params.toString()}`, 15000, 1);
}

export async function searchTracks(
  query: string,
  mode: 'music' | 'video',
  sortByDate = false
): Promise<Track[]> {
  const params = new URLSearchParams({ q: query, mode });
  if (sortByDate) params.set('sort', 'date');
  const data = await fetchJsonWithRetry(`/api/search?${params.toString()}`, 15000, 1);
  return Array.isArray(data.tracks) ? data.tracks : [];
}

export async function fetchSuggestions(query: string): Promise<string[]> {
  if (query.trim().length < 2) return [];
  try {
    const data = await fetchJsonWithRetry(`/api/suggest?q=${encodeURIComponent(query.trim())}`, 5000, 0);
    return Array.isArray(data.suggestions) ? data.suggestions : [];
  } catch {
    return [];
  }
}

export async function fetchRelated(videoId: string): Promise<Track[]> {
  try {
    const data = await fetchJsonWithRetry(`/api/related?id=${encodeURIComponent(videoId)}`, 10000, 0);
    return Array.isArray(data.tracks) ? data.tracks : [];
  } catch {
    return [];
  }
}

export async function lookupTrackByUrl(url: string): Promise<Track> {
  const data = await fetchJsonWithRetry(`/api/track?url=${encodeURIComponent(url)}`, 10000, 1);
  if (!data.track) {
    throw new Error(data.error || 'Không tìm thấy bài hát từ đường dẫn này.');
  }
  return data.track as Track;
}

export async function importYouTubePlaylist(url: string): Promise<{ title: string; tracks: Track[] }> {
  const data = await fetchJsonWithRetry(`/api/playlist?url=${encodeURIComponent(url)}`, 15000, 0);
  if (!Array.isArray(data.tracks)) {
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
  try {
    return await fetchJsonWithRetry(`/api/lyrics?${params.toString()}`, 8000, 0);
  } catch {
    return { syncedLyrics: null, plainLyrics: null };
  }
}
