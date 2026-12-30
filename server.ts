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

// Fresh cache + 24h stale fallback cache + in-flight deduplication
const cache = new Map<string, { expires: number; staleUntil: number; data: unknown }>();
const inFlight = new Map<string, Promise<unknown>>();

function getCached<T>(key: string): { data: T; fresh: boolean } | null {
  const entry = cache.get(key);
  if (!entry) return null;
  const now = Date.now();
  if (now <= entry.expires) return { data: entry.data as T, fresh: true };
  if (now <= entry.staleUntil) return { data: entry.data as T, fresh: false };
  cache.delete(key);
  return null;
}

function setCached(key: string, data: unknown, ttlMs: number, staleMs = 24 * 60 * 60 * 1000) {
  if (cache.size > 250) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  const now = Date.now();
  cache.set(key, { expires: now + ttlMs, staleUntil: now + staleMs, data });
}

async function runDeduped<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inFlight.get(key);
  if (existing) return existing as Promise<T>;
  const promise = fn().finally(() => {
    inFlight.delete(key);
  });
  inFlight.set(key, promise);
  return promise;
}

const VALID_VIDEO_ID = /^[a-zA-Z0-9_-]{11}$/;
const VALID_PLAYLIST_ID = /^[a-zA-Z0-9_-]{10,64}$/;

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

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
  if (!url || !/^https:\/\//i.test(url)) {
    return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  }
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
    if (!['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'].includes(host)) {
      return null;
    }
    const list = parsed.searchParams.get('list');
    if (list && VALID_PLAYLIST_ID.test(list)) return list;
  } catch {
    return null;
  }
  return null;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 5500
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function safeJson(res: Response): Promise<any | null> {
  if (!res.ok) return null;
  const ct = res.headers.get('content-type') || '';
  const text = await res.text();
  if (!ct.includes('json') && !text.trimStart().startsWith('{') && !text.trimStart().startsWith('[')) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function extractVideosFromSearchData(data: any, limit: number, source: 'music' | 'video'): Track[] {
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
        source,
      });
      if (tracks.length >= limit) break;
    }
    if (tracks.length >= limit) break;
  }
  return tracks;
}

/**
 * Primary fast strategy (~500–800ms): parses ytInitialData directly from YouTube search HTML.
 * Far more reliable and faster from datacenter IPs than youtubei/v1/search which often returns HTML challenges.
 */
async function searchYouTubeHtml(
  query: string,
  limit = 24,
  sortByDate = false,
  source: 'music' | 'video' = 'video'
): Promise<Track[]> {
  const params = new URLSearchParams({
    search_query: query,
    sp: sortByDate ? 'CAISAhAB' : 'EgIQAQ%3D%3D',
    hl: 'vi',
    gl: 'VN',
    persist_hl: '1',
  });
  // Fix double-encoding of sp param
  const url = `https://www.youtube.com/results?${params.toString().replace('%253D%253D', '%3D%3D')}`;
  const res = await fetchWithTimeout(
    url,
    {
      headers: {
        'User-Agent': DESKTOP_UA,
        'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.5',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    },
    6500
  );
  if (!res.ok) return [];
  const html = await res.text();
  const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  if (!match?.[1]) return [];
  try {
    const data = JSON.parse(match[1]);
    return extractVideosFromSearchData(data, limit, source);
  } catch {
    return [];
  }
}

async function searchYouTubeMusic(query: string, limit = 24): Promise<Track[]> {
  const res = await fetchWithTimeout(
    'https://music.youtube.com/youtubei/v1/search?prettyPrint=false',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.5',
        'User-Agent': DESKTOP_UA,
        Origin: 'https://music.youtube.com',
        Referer: 'https://music.youtube.com/',
      },
      body: JSON.stringify({
        query,
        params: 'EgWKAQIIAWoKEAMQBBAJEAoQBQ%3D%3D',
        context: {
          client: {
            clientName: 'WEB_REMIX',
            clientVersion: '1.20260101.01.00',
            hl: 'vi',
            gl: 'VN',
          },
        },
      }),
    },
    4500
  );
  const data = await safeJson(res);
  if (!data) return [];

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

async function searchYouTubeVideosApi(query: string, limit = 24, sortByDate = false): Promise<Track[]> {
  const res = await fetchWithTimeout(
    'https://www.youtube.com/youtubei/v1/search?prettyPrint=false',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.5',
        'User-Agent': DESKTOP_UA,
        Origin: 'https://www.youtube.com',
      },
      body: JSON.stringify({
        query,
        params: sortByDate ? 'CAISAhAB' : 'EgIQAQ%3D%3D',
        context: {
          client: {
            clientName: 'WEB',
            clientVersion: '2.20260101.00.00',
            hl: 'vi',
            gl: 'VN',
          },
        },
      }),
    },
    4500
  );
  const data = await safeJson(res);
  if (!data) return [];
  return extractVideosFromSearchData(data, limit, 'video');
}

/**
 * Resilient multi-tier track search:
 * - music mode: tries YouTube Music official songs first, seamlessly falls back to fast HTML search with "official audio"
 * - video mode: uses fast HTML search first, falls back to InnerTube API
 * Never crashes on non-JSON challenge responses.
 */
async function resilientSearch(
  query: string,
  mode: 'music' | 'video',
  limit = 24,
  sortByDate = false
): Promise<Track[]> {
  if (mode === 'music' && !sortByDate) {
    // Race YouTube Music API vs fast HTML backup (never block waiting 8s on blocked JSON API!)
    const ytMusicPromise = searchYouTubeMusic(query, limit).catch(() => [] as Track[]);
    const ytHtmlFallback = async () => searchYouTubeHtml(`${query} official audio`, limit, false, 'music').catch(() => [] as Track[]);

    const musicTracks = await ytMusicPromise;
    if (musicTracks.length >= 4) return musicTracks;

    const htmlTracks = await ytHtmlFallback();
    if (htmlTracks.length > 0) return htmlTracks;
    if (musicTracks.length > 0) return musicTracks;

    return searchYouTubeVideosApi(query, limit, false).catch(() => [] as Track[]);
  }

  // Video or sortByDate mode: fast HTML search first (~600ms)
  const htmlTracks = await searchYouTubeHtml(query, limit, sortByDate, mode).catch(() => [] as Track[]);
  if (htmlTracks.length > 0) return htmlTracks;

  return searchYouTubeVideosApi(query, limit, sortByDate).catch(() => [] as Track[]);
}

async function fetchRelatedTracks(videoId: string): Promise<Track[]> {
  try {
    const res = await fetchWithTimeout(
      'https://music.youtube.com/youtubei/v1/next?prettyPrint=false',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.5',
          'User-Agent': DESKTOP_UA,
          Origin: 'https://music.youtube.com',
          Referer: 'https://music.youtube.com/',
        },
        body: JSON.stringify({
          videoId,
          playlistId: `RDAMVM${videoId}`,
          context: {
            client: {
              clientName: 'WEB_REMIX',
              clientVersion: '1.20260101.01.00',
              hl: 'vi',
              gl: 'VN',
            },
          },
        }),
      },
      4500
    );
    const data = await safeJson(res);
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
    if (tracks.length > 0) return tracks;
  } catch {
    // Fall through to oEmbed + search fallback
  }

  // Fallback: look up video title via oEmbed and search similar songs via fast HTML search
  try {
    const o = await fetchWithTimeout(
      `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`,
      {},
      4000
    );
    const info = await safeJson(o);
    const seed = info?.author_name || info?.title || '';
    if (seed) {
      const recs = await searchYouTubeHtml(`${seed} nhạc hay`, 18, false, 'music');
      return recs.filter((t) => t.id !== videoId);
    }
  } catch {
    // Ignore
  }
  return [];
}

async function fetchYouTubePlaylist(playlistId: string): Promise<{ title: string; tracks: Track[] }> {
  const cleanId = playlistId.replace(/^VL/, '');
  // Strategy 1: fast HTML playlist page parse
  try {
    const htmlRes = await fetchWithTimeout(
      `https://www.youtube.com/playlist?list=${encodeURIComponent(cleanId)}&hl=vi`,
      { headers: { 'User-Agent': DESKTOP_UA, 'Accept-Language': 'vi-VN,vi;q=0.9' } },
      6500
    );
    if (htmlRes.ok) {
      const html = await htmlRes.text();
      const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
      if (match?.[1]) {
        const parsed = parsePlaylistData(JSON.parse(match[1]));
        if (parsed.tracks.length > 0) return parsed;
      }
    }
  } catch {
    // Fallback to InnerTube browse
  }

  // Strategy 2: InnerTube browse
  const res = await fetchWithTimeout(
    'https://www.youtube.com/youtubei/v1/browse?prettyPrint=false',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.5',
        'User-Agent': DESKTOP_UA,
      },
      body: JSON.stringify({
        browseId: `VL${cleanId}`,
        context: {
          client: {
            clientName: 'WEB',
            clientVersion: '2.20260101.00.00',
            hl: 'vi',
            gl: 'VN',
          },
        },
      }),
    },
    6000
  );
  const data = await safeJson(res);
  if (!data) throw new Error('Không thể đọc danh sách phát từ YouTube.');
  return parsePlaylistData(data);
}

function parsePlaylistData(data: any): { title: string; tracks: Track[] } {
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
    music: 'nhạc trẻ việt nam official audio',
    video: 'nhạc trẻ việt nam mới nhất MV official',
  },
  vpop: {
    music: 'vpop hits sơn tùng vũ đen vâu hà anh tuấn',
    video: 'MV Vpop moi nhat official',
  },
  ballad: {
    music: 'ballad việt buồn sâu lắng official audio',
    video: 'ballad viet nam live acoustic moi nhat',
  },
  lofi: {
    music: 'lofi chill việt nhẹ nhàng ngủ ngon',
    video: 'lofi chill viet mix thu gian',
  },
  acoustic: {
    music: 'acoustic guitar việt mộc mạc cover',
    video: 'live acoustic session viet nam',
  },
  remix: {
    music: 'nhạc remix việt hay nhất official',
    video: 'nhac tre remix hot tiktok',
  },
  usuk: {
    music: 'top pop hits us uk billboard official audio',
    video: 'us uk pop hits official music video',
  },
  kpop: {
    music: 'kpop popular songs official audio',
    video: 'kpop comeback official mv',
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
    const rawCat = String(req.query.category || 'all').toLowerCase();
    const category = CATEGORY_QUERIES[rawCat] ? rawCat : 'all';
    const mode = req.query.mode === 'video' ? 'video' : 'music';
    const cacheKey = `trending:${category}:${mode}`;
    const forceRefresh = req.query.refresh === '1';

    const cached = getCached<{ tracks: Track[]; updatedAt: string }>(cacheKey);
    if (cached?.fresh && !forceRefresh) {
      res.json(cached.data);
      return;
    }

    try {
      const payload = await runDeduped(cacheKey, async () => {
        const q = CATEGORY_QUERIES[category][mode];
        const tracks = await resilientSearch(q, mode, 24, false);
        if (tracks.length === 0) throw new Error('Empty YouTube result');
        // Keep singles crisp in music mode when plenty of results exist
        const filtered =
          mode === 'music' && tracks.filter((t) => t.durationSec === 0 || t.durationSec <= 600).length >= 10
            ? tracks.filter((t) => t.durationSec === 0 || t.durationSec <= 600)
            : tracks;
        const out = { tracks: filtered.slice(0, 20), updatedAt: new Date().toISOString() };
        setCached(cacheKey, out, 15 * 60 * 1000);
        return out;
      });
      res.json(payload);
    } catch (err) {
      console.error('Trending error:', err);
      // Graceful stale fallback instead of showing a broken red error card
      if (cached?.data) {
        res.json({ ...cached.data, stale: true });
        return;
      }
      res.status(502).json({ error: 'Kết nối YouTube đang chậm, anh bấm Thử lại giúp em nhé.' });
    }
  });

  app.get('/api/search', async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 120);
    if (!q) {
      res.json({ tracks: [] });
      return;
    }
    const mode = req.query.mode === 'video' ? 'video' : 'music';
    const sort = req.query.sort === 'date';
    const cacheKey = `search:${mode}:${sort ? 'new' : 'rel'}:${q.toLowerCase()}`;

    const cached = getCached<Track[]>(cacheKey);
    if (cached?.fresh) {
      res.json({ tracks: cached.data });
      return;
    }

    try {
      const tracks = await runDeduped(cacheKey, async () => {
        const list = await resilientSearch(q, mode, 24, sort);
        if (list.length > 0) setCached(cacheKey, list, 10 * 60 * 1000);
        return list;
      });
      if (tracks.length === 0 && cached?.data) {
        res.json({ tracks: cached.data, stale: true });
        return;
      }
      res.json({ tracks });
    } catch (err) {
      console.error('Search error:', err);
      if (cached?.data) {
        res.json({ tracks: cached.data, stale: true });
        return;
      }
      res.status(502).json({ error: 'Không thể tìm kiếm trên YouTube lúc này. Thử lại sau vài giây.' });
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
      if (cached?.fresh) {
        res.json({ suggestions: cached.data });
        return;
      }

      const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=vi&gl=VN&q=${encodeURIComponent(q)}`;
      const r = await fetchWithTimeout(url, {}, 3500);
      const data = await safeJson(r);
      const list = Array.isArray(data?.[1]) ? data[1].map((x: any) => String(x)).slice(0, 7) : [];
      if (list.length > 0) setCached(cacheKey, list, 20 * 60 * 1000);
      res.json({ suggestions: list });
    } catch {
      res.json({ suggestions: [] });
    }
  });

  app.get('/api/related', async (req, res) => {
    const id = String(req.query.id || '').trim();
    if (!VALID_VIDEO_ID.test(id)) {
      res.status(400).json({ error: 'Mã bài hát không hợp lệ.' });
      return;
    }
    const cacheKey = `related:${id}`;
    const cached = getCached<Track[]>(cacheKey);
    if (cached?.fresh) {
      res.json({ tracks: cached.data });
      return;
    }

    try {
      const tracks = await runDeduped(cacheKey, async () => {
        const list = await fetchRelatedTracks(id);
        if (list.length > 0) setCached(cacheKey, list, 30 * 60 * 1000);
        return list;
      });
      res.json({ tracks: tracks.length > 0 ? tracks : cached?.data || [] });
    } catch {
      res.json({ tracks: cached?.data || [] });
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
      const r = await fetchWithTimeout(oembedUrl, {}, 5000);
      const data = await safeJson(r);
      if (!data) {
        res.status(404).json({ error: 'Không tìm thấy bài hát hoặc video này trên YouTube.' });
        return;
      }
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
    } catch {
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
    } catch {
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
      const cleanTitle = rawTitle
        .replace(/\(.*?(official|mv|lyrics|audio|live|video|karaoke|feat|ft\.|prod).*?\)/gi, '')
        .replace(/\[.*?(official|mv|lyrics|audio|live|video|karaoke|4k|hd).*?\]/gi, '')
        .split('|')[0]
        .trim();
      const cacheKey = `lyrics:${cleanTitle.toLowerCase()}:${rawArtist.toLowerCase()}`;
      const cached = getCached<any>(cacheKey);
      if (cached?.fresh) {
        res.json(cached.data);
        return;
      }

      const query = `${cleanTitle} ${rawArtist}`.trim();
      const r = await fetchWithTimeout(
        `https://lrclib.net/api/search?q=${encodeURIComponent(query)}`,
        { headers: { 'User-Agent': 'AmThanhAudioApp/1.0' } },
        5000
      );
      const list = (await safeJson(r)) as any[] | null;
      if (!Array.isArray(list) || list.length === 0) {
        const r2 = await fetchWithTimeout(
          `https://lrclib.net/api/search?q=${encodeURIComponent(cleanTitle)}`,
          { headers: { 'User-Agent': 'AmThanhAudioApp/1.0' } },
          5000
        );
        const list2 = ((await safeJson(r2)) as any[] | null) || [];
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
