import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DIST_DIR = fs.existsSync(path.resolve(__dirname, 'dist/index.html'))
  ? path.resolve(__dirname, 'dist')
  : path.resolve(__dirname, '../dist');
const IS_PROD =
  process.env.NODE_ENV === 'production' || fs.existsSync(path.join(DIST_DIR, 'index.html'));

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

// Simple bounded in-memory cache (avoids redundant YouTube hits, stays fresh)
const cache = new Map<string, { expires: number; data: unknown }>();
function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expires) {
    cache.delete(key);
    return null;
  }
  return entry.data as T;
}
function setCached(key: string, data: unknown, ttlMs: number) {
  if (cache.size > 200) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { expires: Date.now() + ttlMs, data });
}

const VALID_VIDEO_ID = /^[a-zA-Z0-9_-]{11}$/;
const VALID_PLAYLIST_ID = /^[a-zA-Z0-9_-]{10,64}$/;

function parseDurationToSec(text?: string): number {
  if (!text) return 0;
  const parts = text
    .trim()
    .split(':')
    .map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function formatSec(sec: number): string {
  if (!sec || sec < 0) return '';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function upgradeThumbnail(url: string | undefined, videoId: string): string {
  if (!url) return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  if (!/^https:\/\//i.test(url)) return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  // Request sharper square thumbnail from Google/YouTube CDN when applicable
  if (url.includes('googleusercontent.com') && /=w\d+-h\d+/.test(url)) {
    return url.replace(/=w\d+-h\d+[^&?]*/, '=w544-h544-l90-rj');
  }
  return url;
}

function extractVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (VALID_VIDEO_ID.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (!['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'].includes(host)) {
      return null;
    }
    if (host === 'youtu.be') {
      const id = parsed.pathname.slice(1).split('/')[0];
      return VALID_VIDEO_ID.test(id) ? id : null;
    }
    const v = parsed.searchParams.get('v');
    if (v && VALID_VIDEO_ID.test(v)) return v;
    const match = parsed.pathname.match(/\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})/);
    if (match && VALID_VIDEO_ID.test(match[1])) return match[1];
  } catch {
    return null;
  }
  return null;
}

function extractPlaylistId(input: string): string | null {
  const trimmed = input.trim();
  if (VALID_PLAYLIST_ID.test(trimmed) && /^(PL|OL|RD|UU|FL)/.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (!['youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) {
      return null;
    }
    const list = parsed.searchParams.get('list');
    if (list && VALID_PLAYLIST_ID.test(list)) return list;
  } catch {
    return null;
  }
  return null;
}

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function searchYouTubeMusic(query: string, limit = 24): Promise<Track[]> {
  const res = await fetchWithTimeout('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.5',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    },
    body: JSON.stringify({
      query,
      // Filter specifically for Songs (audio-first official tracks)
      params: 'EgWKAQIIAWoKEAMQBBAJEAoQBQ%3D%3D',
      context: {
        client: {
          clientName: 'WEB_REMIX',
          clientVersion: '1.20250101.01.00',
          hl: 'vi',
          gl: 'VN',
        },
      },
    }),
  });
  if (!res.ok) throw new Error(`YouTube Music search failed: ${res.status}`);
  const data = (await res.json()) as any;
  const tabs = data?.contents?.tabbedSearchResultsRenderer?.tabs || [];
  const sections = tabs[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
  const tracks: Track[] = [];
  const seen = new Set<string>();

  for (const section of sections) {
    const items = section?.musicShelfRenderer?.contents || [];
    for (const item of items) {
      const renderer = item?.musicResponsiveListItemRenderer;
      if (!renderer) continue;
      const cols = renderer.flexColumns || [];
      const titleRuns = cols[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
      const title = titleRuns.map((r: any) => r.text).join('').trim();
      const videoId =
        titleRuns[0]?.navigationEndpoint?.watchEndpoint?.videoId ||
        renderer?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
          ?.playNavigationEndpoint?.watchEndpoint?.videoId ||
        renderer?.playlistItemData?.videoId;
      if (!videoId || !VALID_VIDEO_ID.test(videoId) || seen.has(videoId) || !title) continue;

      const metaRuns: any[] = cols[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
      const metaParts = metaRuns
        .map((r) => String(r.text || '').trim())
        .join('')
        .split('•')
        .map((s) => s.trim())
        .filter(Boolean);

      // Extract artist, album, duration cleanly from "Artist • Album • 4:21" or "Artist • 12M views • 4:21"
      let artist = metaParts[0] || 'YouTube Music';
      let duration = '';
      let album = '';
      let views = '';

      for (let i = 1; i < metaParts.length; i++) {
        const part = metaParts[i];
        if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(part)) {
          duration = part;
        } else if (/lượt xem|views/i.test(part)) {
          views = part;
        } else if (!album && !/^(bài hát|song|video|đĩa đơn|single)$/i.test(part)) {
          album = part;
        }
      }
      if (/^(bài hát|song|video)$/i.test(artist) && metaParts[1]) {
        artist = metaParts[1];
      }

      const thumbs = renderer?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
      const rawThumb = thumbs[thumbs.length - 1]?.url;

      seen.add(videoId);
      tracks.push({
        id: videoId,
        title,
        artist,
        album: album || undefined,
        duration: duration || '',
        durationSec: parseDurationToSec(duration),
        thumbnail: upgradeThumbnail(rawThumb, videoId),
        views: views || undefined,
        source: 'music',
      });
      if (tracks.length >= limit) break;
    }
    if (tracks.length >= limit) break;
  }

  return tracks;
}

async function searchYouTubeVideos(query: string, limit = 24, sortByDate = false): Promise<Track[]> {
  const res = await fetchWithTimeout('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.5',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    },
    body: JSON.stringify({
      query,
      // EgIQAQ== -> Videos only; CAI%253D -> sort by upload date
      params: sortByDate ? 'CAISAhAB' : 'EgIQAQ%3D%3D',
      context: {
        client: {
          clientName: 'WEB',
          clientVersion: '2.20250101.00.00',
          hl: 'vi',
          gl: 'VN',
        },
      },
    }),
  });
  if (!res.ok) throw new Error(`YouTube video search failed: ${res.status}`);
  const data = (await res.json()) as any;
  const contents =
    data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
  const tracks: Track[] = [];
  const seen = new Set<string>();

  for (const section of contents) {
    const items = section?.itemSectionRenderer?.contents || [];
    for (const item of items) {
      const v = item?.videoRenderer;
      if (!v?.videoId || !VALID_VIDEO_ID.test(v.videoId) || seen.has(v.videoId)) continue;
      const title = (v.title?.runs || []).map((r: any) => r.text).join('').trim();
      if (!title) continue;
      const artist = v.ownerText?.runs?.[0]?.text || v.longBylineText?.runs?.[0]?.text || 'YouTube';
      const duration = v.lengthText?.simpleText || '';
      const views = v.viewCountText?.simpleText || v.shortViewCountText?.simpleText || '';
      const published = v.publishedTimeText?.simpleText || '';
      const thumbs = v.thumbnail?.thumbnails || [];
      const rawThumb = thumbs[thumbs.length - 1]?.url;

      seen.add(v.videoId);
      tracks.push({
        id: v.videoId,
        title,
        artist,
        duration,
        durationSec: parseDurationToSec(duration),
        thumbnail: upgradeThumbnail(rawThumb, v.videoId),
        views: views || undefined,
        published: published || undefined,
        source: 'video',
      });
      if (tracks.length >= limit) break;
    }
    if (tracks.length >= limit) break;
  }

  return tracks;
}

async function fetchRelatedTracks(videoId: string): Promise<Track[]> {
  const res = await fetchWithTimeout('https://music.youtube.com/youtubei/v1/next?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.5',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    },
    body: JSON.stringify({
      videoId,
      playlistId: `RDAMVM${videoId}`,
      context: {
        client: {
          clientName: 'WEB_REMIX',
          clientVersion: '1.20250101.01.00',
          hl: 'vi',
          gl: 'VN',
        },
      },
    }),
  });
  if (!res.ok) throw new Error(`Related fetch failed: ${res.status}`);
  const data = (await res.json()) as any;
  const items =
    data?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer
      ?.tabs?.[0]?.tabRenderer?.content?.musicQueueRenderer?.content?.playlistPanelRenderer?.contents || [];

  const tracks: Track[] = [];
  const seen = new Set<string>([videoId]);
  for (const item of items) {
    const v = item?.playlistPanelVideoRenderer;
    if (!v?.videoId || !VALID_VIDEO_ID.test(v.videoId) || seen.has(v.videoId)) continue;
    const title = (v.title?.runs || []).map((r: any) => r.text).join('').trim();
    const artist = (v.longBylineText?.runs || [])
      .map((r: any) => r.text)
      .join('')
      .split('•')[0]
      .trim();
    const duration = v.lengthText?.runs?.[0]?.text || '';
    const thumbs = v.thumbnail?.thumbnails || [];
    const rawThumb = thumbs[thumbs.length - 1]?.url;

    seen.add(v.videoId);
    tracks.push({
      id: v.videoId,
      title,
      artist: artist || 'YouTube Music',
      duration,
      durationSec: parseDurationToSec(duration),
      thumbnail: upgradeThumbnail(rawThumb, v.videoId),
      source: 'music',
    });
    if (tracks.length >= 25) break;
  }
  return tracks;
}

async function fetchYouTubePlaylist(playlistId: string): Promise<{ title: string; tracks: Track[] }> {
  const res = await fetchWithTimeout('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.5',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    },
    body: JSON.stringify({
      browseId: playlistId.startsWith('VL') ? playlistId : `VL${playlistId}`,
      context: {
        client: {
          clientName: 'WEB',
          clientVersion: '2.20250101.00.00',
          hl: 'vi',
          gl: 'VN',
        },
      },
    }),
  });
  if (!res.ok) throw new Error(`Playlist browse failed: ${res.status}`);
  const data = (await res.json()) as any;
  const title =
    data?.metadata?.playlistMetadataRenderer?.title ||
    data?.header?.playlistHeaderRenderer?.title?.simpleText ||
    'Danh sách YouTube';

  const sections =
    data?.contents?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer
      ?.contents || [];
  const tracks: Track[] = [];
  const seen = new Set<string>();

  for (const s of sections) {
    const list = s?.itemSectionRenderer?.contents?.[0]?.playlistVideoListRenderer?.contents || [];
    for (const entry of list) {
      const v = entry?.playlistVideoRenderer;
      if (!v?.videoId || !VALID_VIDEO_ID.test(v.videoId) || seen.has(v.videoId)) continue;
      const tTitle = (v.title?.runs || []).map((r: any) => r.text).join('').trim();
      const artist = v.shortBylineText?.runs?.[0]?.text || 'YouTube';
      const duration = v.lengthText?.simpleText || '';
      const thumbs = v.thumbnail?.thumbnails || [];
      seen.add(v.videoId);
      tracks.push({
        id: v.videoId,
        title: tTitle || 'Bài hát YouTube',
        artist,
        duration,
        durationSec: parseDurationToSec(duration),
        thumbnail: upgradeThumbnail(thumbs[thumbs.length - 1]?.url, v.videoId),
        source: 'video',
      });
    }
  }

  return { title, tracks };
}

const CATEGORY_QUERIES: Record<string, { music: string; video: string }> = {
  all: {
    music: 'nhạc việt hot nhất hiện nay 2026',
    video: 'nhạc trẻ việt nam mới nhất 2026 MV official',
  },
  vpop: {
    music: 'vpop hits viet nam hay nhat',
    video: 'MV Vpop moi nhat 2026 official',
  },
  ballad: {
    music: 'nhạc ballad việt buồn sâu lắng hay nhất',
    video: 'ballad viet nam live acoustic moi nhat',
  },
  lofi: {
    music: 'lofi chill việt nhẹ nhàng thư giãn ngủ ngon',
    video: 'lofi chill viet mix khong quang cao',
  },
  acoustic: {
    music: 'acoustic guitar việt mộc mạc hay nhất',
    video: 'live acoustic session viet nam',
  },
  remix: {
    music: 'nhạc remix việt bass cực căng',
    video: 'nhac tre remix hot tiktok 2026',
  },
  usuk: {
    music: 'top hits us uk billboard 2026',
    video: 'us uk pop hits official audio 2026',
  },
  kpop: {
    music: 'kpop hits 2026 popular songs',
    video: 'kpop comeback official audio 2026',
  },
};

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, time: new Date().toISOString() });
  });

  app.get('/api/trending', async (req, res) => {
    try {
      const rawCat = String(req.query.category || 'all').toLowerCase();
      const category = CATEGORY_QUERIES[rawCat] ? rawCat : 'all';
      const mode = req.query.mode === 'video' ? 'video' : 'music';
      const cacheKey = `trending:${category}:${mode}`;
      const cached = getCached<{ tracks: Track[]; updatedAt: string }>(cacheKey);
      if (cached && req.query.refresh !== '1') {
        res.json(cached);
        return;
      }

      const q = CATEGORY_QUERIES[category][mode];
      const tracks =
        mode === 'music' ? await searchYouTubeMusic(q, 24) : await searchYouTubeVideos(q, 20, false);

      // If YouTube Music returns empty for a query, fall back smoothly to video search
      const finalTracks = tracks.length > 0 ? tracks : await searchYouTubeVideos(q, 20, false);
      const payload = { tracks: finalTracks, updatedAt: new Date().toISOString() };
      setCached(cacheKey, payload, 10 * 60 * 1000);
      res.json(payload);
    } catch (err) {
      console.error('Trending error:', err);
      res.status(502).json({ error: 'Không thể tải bảng nhạc mới nhất từ YouTube.' });
    }
  });

  app.get('/api/search', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim().slice(0, 120);
      if (!q) {
        res.json({ tracks: [] });
        return;
      }
      const mode = req.query.mode === 'video' ? 'video' : 'music';
      const sort = req.query.sort === 'date';
      const cacheKey = `search:${mode}:${sort ? 'new' : 'rel'}:${q.toLowerCase()}`;
      const cached = getCached<Track[]>(cacheKey);
      if (cached) {
        res.json({ tracks: cached });
        return;
      }

      const tracks =
        mode === 'music' && !sort
          ? await searchYouTubeMusic(q, 24)
          : await searchYouTubeVideos(q, 24, sort);

      const finalTracks =
        tracks.length > 0 || mode === 'video' ? tracks : await searchYouTubeVideos(q, 24, sort);

      setCached(cacheKey, finalTracks, 5 * 60 * 1000);
      res.json({ tracks: finalTracks });
    } catch (err) {
      console.error('Search error:', err);
      res.status(502).json({ error: 'Không thể tìm kiếm trên YouTube lúc này.' });
    }
  });

  app.get('/api/suggest', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim().slice(0, 80);
      if (q.length < 2) {
        res.json({ suggestions: [] });
        return;
      }
      const cacheKey = `suggest:${q.toLowerCase()}`;
      const cached = getCached<string[]>(cacheKey);
      if (cached) {
        res.json({ suggestions: cached });
        return;
      }

      const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=vi&gl=VN&q=${encodeURIComponent(q)}`;
      const r = await fetchWithTimeout(url, {}, 4000);
      const data = (await r.json()) as any;
      const list = Array.isArray(data?.[1]) ? data[1].map((x: any) => String(x)).slice(0, 7) : [];
      setCached(cacheKey, list, 15 * 60 * 1000);
      res.json({ suggestions: list });
    } catch {
      res.json({ suggestions: [] });
    }
  });

  app.get('/api/related', async (req, res) => {
    try {
      const id = String(req.query.id || '').trim();
      if (!VALID_VIDEO_ID.test(id)) {
        res.status(400).json({ error: 'Mã bài hát không hợp lệ.' });
        return;
      }
      const cacheKey = `related:${id}`;
      const cached = getCached<Track[]>(cacheKey);
      if (cached) {
        res.json({ tracks: cached });
        return;
      }

      const tracks = await fetchRelatedTracks(id);
      setCached(cacheKey, tracks, 15 * 60 * 1000);
      res.json({ tracks });
    } catch (err) {
      console.error('Related error:', err);
      res.status(502).json({ error: 'Không thể tải danh sách gợi ý tiếp theo.' });
    }
  });

  app.get('/api/track', async (req, res) => {
    try {
      const raw = String(req.query.url || '').trim().slice(0, 300);
      const videoId = extractVideoId(raw);
      if (!videoId) {
        res.status(400).json({ error: 'Đường dẫn hoặc mã YouTube không hợp lệ.' });
        return;
      }

      const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
      const r = await fetchWithTimeout(oembedUrl, {}, 6000);
      if (!r.ok) {
        res.status(404).json({ error: 'Không tìm thấy bài hát hoặc video này trên YouTube.' });
        return;
      }
      const data = (await r.json()) as any;
      const track: Track = {
        id: videoId,
        title: String(data.title || 'Bài hát YouTube'),
        artist: String(data.author_name || 'YouTube'),
        duration: '',
        durationSec: 0,
        thumbnail: upgradeThumbnail(data.thumbnail_url, videoId),
        source: 'video',
      };
      res.json({ track });
    } catch (err) {
      console.error('Track lookup error:', err);
      res.status(502).json({ error: 'Không thể lấy thông tin video từ YouTube.' });
    }
  });

  app.get('/api/playlist', async (req, res) => {
    try {
      const raw = String(req.query.url || '').trim().slice(0, 300);
      const playlistId = extractPlaylistId(raw);
      if (!playlistId) {
        res.status(400).json({ error: 'Đường dẫn danh sách phát YouTube không hợp lệ.' });
        return;
      }
      const result = await fetchYouTubePlaylist(playlistId);
      if (result.tracks.length === 0) {
        res.status(404).json({ error: 'Danh sách phát trống hoặc đang để chế độ riêng tư.' });
        return;
      }
      res.json(result);
    } catch (err) {
      console.error('Playlist error:', err);
      res.status(502).json({ error: 'Không thể nhập danh sách phát từ YouTube.' });
    }
  });

  app.get('/api/lyrics', async (req, res) => {
    try {
      const rawTitle = String(req.query.title || '').trim().slice(0, 120);
      const rawArtist = String(req.query.artist || '').trim().slice(0, 100);
      const duration = Number(req.query.duration) || 0;
      if (!rawTitle) {
        res.json({ syncedLyrics: null, plainLyrics: null });
        return;
      }
      // Clean noise like (Official MV), [Lyrics], | Live, etc.
      const cleanTitle = rawTitle
        .replace(/\(.*?(official|mv|lyrics|audio|live|video|karaoke|feat|ft\.|prod).*?\)/gi, '')
        .replace(/\[.*?(official|mv|lyrics|audio|live|video|karaoke|4k|hd).*?\]/gi, '')
        .split('|')[0]
        .trim();
      const cacheKey = `lyrics:${cleanTitle.toLowerCase()}:${rawArtist.toLowerCase()}`;
      const cached = getCached<any>(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      const query = `${cleanTitle} ${rawArtist}`.trim();
      const r = await fetchWithTimeout(
        `https://lrclib.net/api/search?q=${encodeURIComponent(query)}`,
        { headers: { 'User-Agent': 'AmThanhAudioApp/1.0' } },
        6000
      );
      if (!r.ok) {
        res.json({ syncedLyrics: null, plainLyrics: null });
        return;
      }
      const list = (await r.json()) as any[];
      if (!Array.isArray(list) || list.length === 0) {
        // Fallback retry with title only
        const r2 = await fetchWithTimeout(
          `https://lrclib.net/api/search?q=${encodeURIComponent(cleanTitle)}`,
          { headers: { 'User-Agent': 'AmThanhAudioApp/1.0' } },
          6000
        );
        const list2 = (r2.ok ? await r2.json() : []) as any[];
        const best2 =
          list2.find((x) => x.syncedLyrics) || list2.find((x) => x.plainLyrics) || null;
        const out2 = best2
          ? {
              trackName: best2.trackName,
              artistName: best2.artistName,
              syncedLyrics: best2.syncedLyrics || null,
              plainLyrics: best2.plainLyrics || null,
            }
          : { syncedLyrics: null, plainLyrics: null };
        setCached(cacheKey, out2, 60 * 60 * 1000);
        res.json(out2);
        return;
      }

      // Prefer synced lyrics closest in duration
      const candidates = list.filter((x) => x.syncedLyrics);
      let best = candidates[0] || list.find((x) => x.plainLyrics) || list[0];
      if (duration > 0 && candidates.length > 1) {
        candidates.sort(
          (a, b) => Math.abs((a.duration || 0) - duration) - Math.abs((b.duration || 0) - duration)
        );
        best = candidates[0];
      }

      const payload = {
        trackName: best?.trackName || null,
        artistName: best?.artistName || null,
        syncedLyrics: best?.syncedLyrics || null,
        plainLyrics: best?.plainLyrics || null,
      };
      setCached(cacheKey, payload, 60 * 60 * 1000);
      res.json(payload);
    } catch {
      res.json({ syncedLyrics: null, plainLyrics: null });
    }
  });

  // Explicit 404 JSON for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Đường dẫn API không tồn tại.' });
  });

  // Expose helper formatter for clean logs
  app.locals.formatSec = formatSec;

  return app;
}

async function start() {
  const app = createApp();

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Am Thanh server listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
