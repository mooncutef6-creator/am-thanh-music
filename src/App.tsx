import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Download,
  Heart,
  History,
  Library,
  Link2,
  Loader2,
  Moon,
  Music2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Shuffle,
  Trash2,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  AmbientKey,
  LyricsResult,
  NavTab,
  Playlist,
  QualityTier,
  RepeatMode,
  SleepTimerConfig,
  Track,
} from './types';
import {
  fetchLyrics,
  fetchRelated,
  fetchSuggestions,
  fetchTrending,
  importYouTubePlaylist,
  lookupTrackByUrl,
  searchTracks,
} from './services/api';
import { ambientEngine } from './services/ambientEngine';
import { formatCountdown, loadStorage, saveStorage } from './utils/format';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { AudioEngine, type AudioEngineHandle } from './components/AudioEngine';
import { Artwork } from './components/Artwork';
import { TrackRow } from './components/TrackRow';
import { PlayerBar } from './components/PlayerBar';
import { NowPlayingView } from './components/NowPlayingView';
import { SleepTimerModal } from './components/SleepTimerModal';
import { PlaylistModal } from './components/PlaylistModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AmoledNightOverlay } from './components/AmoledNightOverlay';

const HERO_IMG = '/src/assets/images/hero_audiophile_1798604241371.jpg';
const CHILL_IMG = '/src/assets/images/playlist_night_chill_1798604240139.jpg';
const VINYL_IMG = '/src/assets/images/playlist_acoustic_warm_1798604240747.jpg';

const CATEGORIES = [
  { id: 'all', label: 'Thịnh hành' },
  { id: 'vpop', label: 'V-Pop' },
  { id: 'ballad', label: 'Ballad' },
  { id: 'lofi', label: 'Lo-fi ngủ ngon' },
  { id: 'acoustic', label: 'Acoustic' },
  { id: 'remix', label: 'Remix' },
  { id: 'usuk', label: 'US-UK' },
  { id: 'kpop', label: 'K-Pop' },
];

const QUICK_SEARCHES = [
  'Sơn Tùng M-TP',
  'Đen Vâu',
  'Vũ.',
  'Hà Anh Tuấn',
  'Bích Phương',
  'Lofi chill buồn ngủ ngon',
  'Acoustic quán cà phê',
  'Nhạc không lời làm việc',
];

const STORAGE_KEYS = {
  favorites: 'amthanh_favorites_v1',
  playlists: 'amthanh_playlists_v1',
  history: 'amthanh_history_v1',
  recentSearches: 'amthanh_recent_searches_v1',
  prefs: 'amthanh_prefs_v1',
  trendingCache: 'amthanh_trending_cache_v1',
};

interface CachedTrendingEntry {
  tracks: Track[];
  updatedAt: string;
}

interface StoredPrefs {
  volume: number;
  qualityTier: QualityTier;
  autoRadio: boolean;
  playbackRate: number;
}

export default function App() {
  const isOnline = useOnlineStatus();
  const audioRef = useRef<AudioEngineHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const consecutiveErrorsRef = useRef(0);

  // Navigation
  const [navTab, setNavTab] = useState<NavTab>('home');
  const [mobileNowPlayingOpen, setMobileNowPlayingOpen] = useState(false);

  // Discovery state
  const [category, setCategory] = useState('all');
  const [sourceMode, setSourceMode] = useState<'music' | 'video'>('music');
  const [trendingTracks, setTrendingTracks] = useState<Track[]>([]);
  const [trendingLoading, setTrendingLoading] = useState(true);
  const [trendingRefreshing, setTrendingRefreshing] = useState(false);
  const [trendingError, setTrendingError] = useState<string | null>(null);
  const [trendingUpdatedAt, setTrendingUpdatedAt] = useState<string | null>(null);
  const trendingReqIdRef = useRef(0);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMode, setSearchMode] = useState<'music' | 'video'>('music');
  const [sortByDate, setSortByDate] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    loadStorage(STORAGE_KEYS.recentSearches, [])
  );

  // Library state (persisted locally + JSON backup/restore)
  const [favorites, setFavorites] = useState<Track[]>(() => loadStorage(STORAGE_KEYS.favorites, []));
  const [playlists, setPlaylists] = useState<Playlist[]>(() => loadStorage(STORAGE_KEYS.playlists, []));
  const [history, setHistory] = useState<Track[]>(() => loadStorage(STORAGE_KEYS.history, []));
  const [librarySection, setLibrarySection] = useState<'playlists' | 'favorites' | 'history'>('playlists');
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);

  // Playback state
  const savedPrefs = useMemo(
    () =>
      loadStorage<StoredPrefs>(STORAGE_KEYS.prefs, {
        volume: 85,
        qualityTier: 'max',
        autoRadio: true,
        playbackRate: 1,
      }),
    []
  );
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [playerState, setPlayerState] = useState<'playing' | 'paused' | 'buffering' | 'ended' | 'idle'>('idle');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(savedPrefs.volume);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [playbackRate, setPlaybackRate] = useState(savedPrefs.playbackRate);
  const [qualityTier, setQualityTier] = useState<QualityTier>(savedPrefs.qualityTier);
  const [activeQuality, setActiveQuality] = useState('default');
  const [autoRadio, setAutoRadio] = useState(savedPrefs.autoRadio);
  const [showVideo, setShowVideo] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  // A-B Loop
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);

  // Sleep Timer
  const [sleepModalOpen, setSleepModalOpen] = useState(false);
  const [sleepConfig, setSleepConfig] = useState<SleepTimerConfig>({
    mode: 'off',
    targetEndMs: null,
    durationMinutes: null,
    fadeOut: true,
  });
  const [sleepRemainingMs, setSleepRemainingMs] = useState(0);
  const [fadeMultiplier, setFadeMultiplier] = useState(1);

  // Lyrics & Ambient
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [ambientLevels, setAmbientLevels] = useState<Record<AmbientKey, number>>({
    rain: 0,
    brown: 0,
    ocean: 0,
    fire: 0,
  });

  // Modals & Toast
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);
  const [trackForPlaylistModal, setTrackForPlaylistModal] = useState<Track | null>(null);
  const [amoledOpen, setAmoledOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Persist user library & preferences
  useEffect(() => saveStorage(STORAGE_KEYS.favorites, favorites), [favorites]);
  useEffect(() => saveStorage(STORAGE_KEYS.playlists, playlists), [playlists]);
  useEffect(() => saveStorage(STORAGE_KEYS.history, history), [history]);
  useEffect(() => saveStorage(STORAGE_KEYS.recentSearches, recentSearches), [recentSearches]);
  useEffect(
    () => saveStorage(STORAGE_KEYS.prefs, { volume, qualityTier, autoRadio, playbackRate }),
    [volume, qualityTier, autoRadio, playbackRate]
  );

  // Fetch live trending music/videos with instant localStorage cache + silent refresh
  const loadTrending = useCallback(
    async (cat: string, mode: 'music' | 'video', refresh = false) => {
      const reqId = ++trendingReqIdRef.current;
      const cacheKey = `${cat}:${mode}`;
      const cacheMap = loadStorage<Record<string, CachedTrendingEntry>>(STORAGE_KEYS.trendingCache, {});
      const cached = cacheMap[cacheKey];
      const hasCached = Boolean(cached && Array.isArray(cached.tracks) && cached.tracks.length > 0);

      if (hasCached && cached) {
        setTrendingTracks(cached.tracks);
        setTrendingUpdatedAt(cached.updatedAt);
        setTrendingError(null);
        setTrendingLoading(false);
        setTrendingRefreshing(true);
      } else {
        setTrendingLoading(true);
        setTrendingRefreshing(false);
        setTrendingError(null);
      }

      try {
        const res = await fetchTrending(cat, mode, refresh);
        if (reqId !== trendingReqIdRef.current) return;
        setTrendingTracks(res.tracks);
        setTrendingUpdatedAt(res.updatedAt);
        setTrendingError(null);
        if (res.tracks.length > 0) {
          const latestMap = loadStorage<Record<string, CachedTrendingEntry>>(STORAGE_KEYS.trendingCache, {});
          latestMap[cacheKey] = { tracks: res.tracks, updatedAt: res.updatedAt };
          saveStorage(STORAGE_KEYS.trendingCache, latestMap);
        }
      } catch (err) {
        if (reqId !== trendingReqIdRef.current) return;
        if (hasCached) {
          if (refresh) {
            showToast('Máy chủ đang bận, tạm hiển thị danh sách đã lưu.');
          }
        } else {
          setTrendingError(err instanceof Error ? err.message : 'Không thể tải nhạc mới từ YouTube.');
        }
      } finally {
        if (reqId === trendingReqIdRef.current) {
          setTrendingLoading(false);
          setTrendingRefreshing(false);
        }
      }
    },
    [showToast]
  );

  useEffect(() => {
    void loadTrending(category, sourceMode);
  }, [category, sourceMode, loadTrending]);

  // Search suggestions debounce
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2 || /^https?:\/\//i.test(q)) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void fetchSuggestions(q).then(setSuggestions);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // Execute search or direct YouTube URL/Playlist import
  const executeSearch = useCallback(
    async (rawQuery: string, mode: 'music' | 'video' = searchMode, byDate = sortByDate) => {
      const q = rawQuery.trim();
      if (!q) return;
      setShowSuggestions(false);
      setSearchLoading(true);
      setSearchError(null);

      try {
        // Detect direct YouTube playlist URL
        if (/youtube\.com\/playlist\?list=|music\.youtube\.com\/playlist\?list=/i.test(q)) {
          const imported = await importYouTubePlaylist(q);
          const now = Date.now();
          const newPl: Playlist = {
            id: `pl_${now}`,
            name: imported.title,
            tracks: imported.tracks,
            createdAt: now,
            updatedAt: now,
          };
          setPlaylists((prev) => [newPl, ...prev]);
          setSearchResults(imported.tracks);
          showToast(`Đã nhập danh sách "${imported.title}" (${imported.tracks.length} bài)`);
          return;
        }

        // Detect direct YouTube video/song URL
        if (/youtube\.com\/watch|youtu\.be\/|music\.youtube\.com\/watch|youtube\.com\/shorts/i.test(q)) {
          const track = await lookupTrackByUrl(q);
          setSearchResults([track]);
          setCurrentTrack(track);
          setQueue((prev) => (prev.some((t) => t.id === track.id) ? prev : [track, ...prev]));
          showToast(`Đang phát trực tiếp: ${track.title}`);
          return;
        }

        const results = await searchTracks(q, mode, byDate);
        setSearchResults(results);
        setRecentSearches((prev) => [q, ...prev.filter((item) => item.toLowerCase() !== q.toLowerCase())].slice(0, 8));
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : 'Tìm kiếm thất bại.');
      } finally {
        setSearchLoading(false);
      }
    },
    [searchMode, sortByDate, showToast]
  );

  // Fetch synced lyrics whenever current track changes
  useEffect(() => {
    if (!currentTrack) {
      setLyrics(null);
      return;
    }
    let cancelled = false;
    setLyricsLoading(true);
    setLyrics(null);
    setLoopA(null);
    setLoopB(null);
    void fetchLyrics(currentTrack.title, currentTrack.artist, currentTrack.durationSec)
      .then((res) => {
        if (!cancelled) setLyrics(res);
      })
      .finally(() => {
        if (!cancelled) setLyricsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentTrack]);

  // Add current track to history
  useEffect(() => {
    if (!currentTrack) return;
    setHistory((prev) => [currentTrack, ...prev.filter((t) => t.id !== currentTrack.id)].slice(0, 60));
  }, [currentTrack]);

  // Sleep timer ticker + gentle 15-second fade out
  useEffect(() => {
    if (sleepConfig.mode !== 'duration' || !sleepConfig.targetEndMs) {
      setSleepRemainingMs(0);
      setFadeMultiplier(1);
      ambientEngine.setMasterMultiplier(1);
      return;
    }
    const tick = () => {
      const rem = sleepConfig.targetEndMs! - Date.now();
      if (rem <= 0) {
        audioRef.current?.pause();
        ambientEngine.stopAll();
        setAmbientLevels({ rain: 0, brown: 0, ocean: 0, fire: 0 });
        setSleepConfig((prev) => ({ ...prev, mode: 'off', targetEndMs: null, durationMinutes: null }));
        setSleepRemainingMs(0);
        setFadeMultiplier(1);
        ambientEngine.setMasterMultiplier(1);
        showToast('Đã tự động tắt nhạc theo hẹn giờ.');
        return;
      }
      setSleepRemainingMs(rem);
      if (sleepConfig.fadeOut && rem < 15000) {
        const mult = Math.max(0.05, rem / 15000);
        setFadeMultiplier(mult);
        ambientEngine.setMasterMultiplier(mult);
      } else {
        setFadeMultiplier(1);
        ambientEngine.setMasterMultiplier(1);
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [sleepConfig, showToast]);

  // Wake Lock API helper (keep screen on while reading lyrics)
  const toggleWakeLock = useCallback(async () => {
    try {
      if (wakeLockActive) {
        await wakeLockRef.current?.release();
        wakeLockRef.current = null;
        setWakeLockActive(false);
        return;
      }
      if (!('wakeLock' in navigator)) {
        showToast('Trình duyệt này chưa hỗ trợ giữ sáng màn hình.');
        return;
      }
      const sentinel = await navigator.wakeLock.request('screen');
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
      sentinel.addEventListener('release', () => setWakeLockActive(false));
    } catch {
      showToast('Không thể bật chế độ giữ sáng màn hình.');
    }
  }, [wakeLockActive, showToast]);

  // Re-acquire Wake Lock when returning to foreground
  useEffect(() => {
    const onVis = async () => {
      if (document.visibilityState === 'visible' && wakeLockActive && !wakeLockRef.current && 'wakeLock' in navigator) {
        try {
          const sentinel = await navigator.wakeLock.request('screen');
          wakeLockRef.current = sentinel;
          sentinel.addEventListener('release', () => setWakeLockActive(false));
        } catch {
          setWakeLockActive(false);
        }
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [wakeLockActive]);

  // Play track helper
  const playTrack = useCallback(
    (track: Track, list?: Track[]) => {
      consecutiveErrorsRef.current = 0;
      if (currentTrack?.id === track.id) {
        if (playerState === 'playing') {
          audioRef.current?.pause();
        } else if (playerState === 'ended') {
          audioRef.current?.seekTo(0);
          audioRef.current?.play();
        } else {
          audioRef.current?.play();
        }
        return;
      }
      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(track.durationSec || 0);
      if (list && list.length > 0) {
        setQueue(list);
      } else {
        setQueue((prev) => (prev.some((t) => t.id === track.id) ? prev : [track, ...prev]));
      }
      if (autoRadio) {
        void fetchRelated(track.id).then((related) => {
          if (related.length === 0) return;
          setQueue((prev) => {
            const ids = new Set(prev.map((t) => t.id));
            const fresh = related.filter((r) => !ids.has(r.id));
            return prev.length <= 1 ? [track, ...fresh] : [...prev, ...fresh.slice(0, 10)];
          });
        });
      }
    },
    [currentTrack, playerState, autoRadio]
  );

  const playNextInQueue = useCallback(
    (track: Track) => {
      setQueue((prev) => {
        const filtered = prev.filter((t) => t.id !== track.id);
        const curIdx = currentTrack ? filtered.findIndex((t) => t.id === currentTrack.id) : -1;
        if (curIdx >= 0) {
          filtered.splice(curIdx + 1, 0, track);
          return filtered;
        }
        return [track, ...filtered];
      });
      showToast(`Đã xếp "${track.title}" phát tiếp theo`);
    },
    [currentTrack, showToast]
  );

  const handleNext = useCallback(async () => {
    if (queue.length === 0) return;
    const idx = currentTrack ? queue.findIndex((t) => t.id === currentTrack.id) : -1;

    if (shuffle && queue.length > 1) {
      let nextIdx = idx;
      while (nextIdx === idx) {
        nextIdx = Math.floor(Math.random() * queue.length);
      }
      const next = queue[nextIdx];
      setCurrentTrack(next);
      setCurrentTime(0);
      setDuration(next.durationSec || 0);
      return;
    }

    if (idx >= 0 && idx < queue.length - 1) {
      const next = queue[idx + 1];
      setCurrentTrack(next);
      setCurrentTime(0);
      setDuration(next.durationSec || 0);
      return;
    }

    if (repeat === 'all') {
      const first = queue[0];
      setCurrentTrack(first);
      setCurrentTime(0);
      setDuration(first.durationSec || 0);
      return;
    }

    if (autoRadio && currentTrack) {
      const related = await fetchRelated(currentTrack.id);
      if (related.length > 0) {
        const ids = new Set(queue.map((t) => t.id));
        const nextList = related.filter((r) => !ids.has(r.id));
        const pick = nextList[0] || related[0];
        setQueue((prev) => [...prev, ...(nextList.length ? nextList : related)]);
        setCurrentTrack(pick);
        setCurrentTime(0);
        setDuration(pick.durationSec || 0);
      }
    }
  }, [queue, currentTrack, shuffle, repeat, autoRadio]);

  const handlePrev = useCallback(() => {
    if (currentTime > 4) {
      audioRef.current?.seekTo(0);
      setCurrentTime(0);
      return;
    }
    if (queue.length === 0) return;
    const idx = currentTrack ? queue.findIndex((t) => t.id === currentTrack.id) : 0;
    const prevIdx = idx > 0 ? idx - 1 : queue.length - 1;
    const prev = queue[prevIdx];
    setCurrentTrack(prev);
    setCurrentTime(0);
    setDuration(prev.durationSec || 0);
  }, [currentTime, queue, currentTrack]);

  const handleTrackStateChange = useCallback(
    (state: 'playing' | 'paused' | 'buffering' | 'ended' | 'idle') => {
      setPlayerState(state);
      if (state === 'playing') {
        consecutiveErrorsRef.current = 0;
      }
      if (state === 'ended') {
        if (sleepConfig.mode === 'end_of_track') {
          setSleepConfig((prev) => ({ ...prev, mode: 'off', targetEndMs: null, durationMinutes: null }));
          ambientEngine.stopAll();
          setAmbientLevels({ rain: 0, brown: 0, ocean: 0, fire: 0 });
          showToast('Đã tắt nhạc sau khi kết thúc bài hát.');
          return;
        }
        if (repeat === 'one') {
          audioRef.current?.seekTo(0);
          audioRef.current?.play();
          return;
        }
        void handleNext();
      }
    },
    [sleepConfig.mode, repeat, handleNext, showToast]
  );

  const handleProgress = useCallback(
    (cur: number, dur: number) => {
      setCurrentTime(cur);
      if (dur > 0) setDuration(dur);
      if (loopA !== null && loopB !== null && loopB > loopA && cur >= loopB) {
        audioRef.current?.seekTo(loopA);
      }
    },
    [loopA, loopB]
  );

  const handlePlayerError = useCallback(
    (code: number) => {
      consecutiveErrorsRef.current += 1;
      if (consecutiveErrorsRef.current >= 3) {
        setPlayerState('paused');
        showToast('Nhiều bài liên tiếp không phát được. Anh kiểm tra mạng hoặc chọn bài khác nhé.');
        return;
      }
      if (code === 101 || code === 150) {
        showToast('Video này chặn phát nhúng, đang tự chuyển sang bài kế tiếp...');
        void handleNext();
      } else {
        showToast('Không thể phát bài này, đang thử bài tiếp theo.');
        void handleNext();
      }
    },
    [handleNext, showToast]
  );

  // Keyboard shortcuts (Space = play/pause, arrows = seek)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.code === 'Space' && currentTrack) {
        e.preventDefault();
        if (playerState === 'playing') audioRef.current?.pause();
        else audioRef.current?.play();
      } else if (e.code === 'ArrowRight' && currentTrack && e.shiftKey) {
        audioRef.current?.seekTo(currentTime + 10);
      } else if (e.code === 'ArrowLeft' && currentTrack && e.shiftKey) {
        audioRef.current?.seekTo(Math.max(0, currentTime - 10));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentTrack, playerState, currentTime]);

  // Favorites & Playlist handlers
  const favoriteIds = useMemo(() => new Set(favorites.map((t) => t.id)), [favorites]);

  const toggleFavorite = useCallback(
    (track: Track) => {
      setFavorites((prev) => {
        const exists = prev.some((t) => t.id === track.id);
        if (exists) {
          showToast('Đã bỏ khỏi Yêu thích');
          return prev.filter((t) => t.id !== track.id);
        }
        showToast('Đã thêm vào Yêu thích');
        return [track, ...prev];
      });
    },
    [showToast]
  );

  const openAddToPlaylist = useCallback((track: Track) => {
    setTrackForPlaylistModal(track);
    setPlaylistModalOpen(true);
  }, []);

  const createPlaylist = useCallback(
    (name: string, firstTrack?: Track) => {
      const now = Date.now();
      const pl: Playlist = {
        id: `pl_${now}`,
        name,
        cover: firstTrack?.thumbnail,
        tracks: firstTrack ? [firstTrack] : [],
        createdAt: now,
        updatedAt: now,
      };
      setPlaylists((prev) => [pl, ...prev]);
      showToast(`Đã tạo danh sách "${name}"`);
    },
    [showToast]
  );

  const toggleTrackInPlaylist = useCallback(
    (playlistId: string, track: Track) => {
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          const exists = pl.tracks.some((t) => t.id === track.id);
          const nextTracks = exists ? pl.tracks.filter((t) => t.id !== track.id) : [track, ...pl.tracks];
          showToast(exists ? `Đã xóa khỏi "${pl.name}"` : `Đã thêm vào "${pl.name}"`);
          return {
            ...pl,
            tracks: nextTracks,
            cover: nextTracks[0]?.thumbnail || pl.cover,
            updatedAt: Date.now(),
          };
        })
      );
    },
    [showToast]
  );

  const deletePlaylist = useCallback(
    (playlistId: string) => {
      setPlaylists((prev) => prev.filter((pl) => pl.id !== playlistId));
      if (activePlaylistId === playlistId) setActivePlaylistId(null);
      showToast('Đã xóa danh sách phát');
    },
    [activePlaylistId, showToast]
  );

  const handleImportPlaylist = useCallback(
    async (url: string) => {
      const imported = await importYouTubePlaylist(url);
      const now = Date.now();
      const newPl: Playlist = {
        id: `pl_${now}`,
        name: imported.title,
        cover: imported.tracks[0]?.thumbnail,
        tracks: imported.tracks,
        createdAt: now,
        updatedAt: now,
      };
      setPlaylists((prev) => [newPl, ...prev]);
      setActivePlaylistId(newPl.id);
      setLibrarySection('playlists');
      showToast(`Đã nhập "${imported.title}" (${imported.tracks.length} bài)`);
    },
    [showToast]
  );

  // Backup / Restore JSON
  const handleExportLibrary = () => {
    const data = { version: 1, exportedAt: new Date().toISOString(), favorites, playlists, history };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `am-thanh-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Đã xuất bản sao lưu danh sách phát.');
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (Array.isArray(parsed.favorites)) setFavorites(parsed.favorites);
        if (Array.isArray(parsed.playlists)) setPlaylists(parsed.playlists);
        if (Array.isArray(parsed.history)) setHistory(parsed.history);
        showToast('Đã khôi phục thư viện thành công.');
      } catch {
        showToast('Tệp sao lưu không hợp lệ.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Ambient handler
  const handleAmbientChange = (key: AmbientKey, value: number) => {
    setAmbientLevels((prev) => ({ ...prev, [key]: value }));
    ambientEngine.setLevel(key, value);
  };

  const handleAmbientStopAll = () => {
    ambientEngine.stopAll();
    setAmbientLevels({ rain: 0, brown: 0, ocean: 0, fire: 0 });
  };

  const activePlaylist = useMemo(
    () => playlists.find((p) => p.id === activePlaylistId) || null,
    [playlists, activePlaylistId]
  );

  const playMoodShortcut = (query: string) => {
    setNavTab('search');
    setSearchQuery(query);
    void executeSearch(query, 'music', false);
  };

  const nowPlayingProps = {
    track: currentTrack,
    queue,
    playerState,
    currentTime,
    duration,
    shuffle,
    repeat,
    playbackRate,
    qualityTier,
    activeQuality,
    autoRadio,
    showVideo,
    wakeLockActive,
    loopA,
    loopB,
    isFavorite: currentTrack ? favoriteIds.has(currentTrack.id) : false,
    sleepConfig,
    sleepRemainingMs,
    lyrics,
    lyricsLoading,
    ambientLevels,
    onTogglePlay: () => {
      if (playerState === 'playing') audioRef.current?.pause();
      else audioRef.current?.play();
    },
    onPrev: handlePrev,
    onNext: () => void handleNext(),
    onSeek: (sec: number) => {
      audioRef.current?.seekTo(sec);
      setCurrentTime(sec);
    },
    onToggleShuffle: () => setShuffle((s) => !s),
    onCycleRepeat: () => setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')),
    onToggleFavorite: () => currentTrack && toggleFavorite(currentTrack),
    onAddToPlaylist: openAddToPlaylist,
    onOpenSleep: () => setSleepModalOpen(true),
    onChangeRate: setPlaybackRate,
    onChangeQuality: (q: QualityTier) => {
      setQualityTier(q);
      showToast(
        q === 'max'
          ? 'Đã chuyển sang chất lượng âm thanh tối đa'
          : q === 'balanced'
          ? 'Đã chuyển sang chế độ cân bằng'
          : 'Đã chuyển sang tiết kiệm dữ liệu'
      );
    },
    onToggleAutoRadio: () => setAutoRadio((a) => !a),
    onToggleVideo: () => setShowVideo((v) => !v),
    onToggleWakeLock: () => void toggleWakeLock(),
    onOpenAmoled: () => setAmoledOpen(true),
    onSetLoopA: () => {
      setLoopA(currentTime);
      setLoopB(null);
      showToast(`Đã đặt điểm A tại ${Math.floor(currentTime)}s`);
    },
    onSetLoopB: () => {
      if (loopA !== null && currentTime > loopA + 1) {
        setLoopB(currentTime);
        showToast('Đang lặp đoạn A–B');
      } else {
        showToast('Điểm B phải sau điểm A ít nhất 1 giây');
      }
    },
    onClearLoop: () => {
      setLoopA(null);
      setLoopB(null);
    },
    onPlayFromQueue: (t: Track) => playTrack(t, queue),
    onRemoveFromQueue: (id: string) => setQueue((prev) => prev.filter((t) => t.id !== id)),
    onAmbientChange: handleAmbientChange,
    onAmbientStopAll: handleAmbientStopAll,
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-[#F5F5F7]">
      {/* Persistent Audio-Only Engine */}
      <AudioEngine
        ref={audioRef}
        track={currentTrack}
        volume={muted ? 0 : volume}
        fadeMultiplier={fadeMultiplier}
        playbackRate={playbackRate}
        qualityTier={qualityTier}
        showVideo={showVideo}
        onStateChange={handleTrackStateChange}
        onProgress={handleProgress}
        onQualityChange={setActiveQuality}
        onError={handlePlayerError}
        onMediaNext={() => void handleNext()}
        onMediaPrev={handlePrev}
      />

      {/* Offline Banner */}
      {!isOnline && (
        <div className="sticky top-0 z-50 flex items-center justify-center gap-2 bg-amber-500 px-4 pt-[calc(6px+env(safe-area-inset-top,0px))] pb-1.5 text-xs font-semibold text-zinc-950">
          <WifiOff className="h-3.5 w-3.5" />
          <span>Bạn đang ngoại tuyến — Danh sách đã lưu vẫn hiển thị</span>
        </div>
      )}

      {/* Top Navigation Bar (Desktop 3-Zone Contract / Safe-area aware on Xiaomi 17 Pro Max) */}
      <header className="sticky top-0 z-30 flex min-h-[56px] items-center justify-between gap-4 border-b border-white/[0.07] bg-[#09090B]/90 px-4 pt-[env(safe-area-inset-top,0px)] backdrop-blur-xl lg:h-[64px] lg:gap-6 lg:px-8">
        <button
          type="button"
          onClick={() => setNavTab('home')}
          className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-left focus-visible:outline-none"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
            <Music2 className="h-4 w-4" />
          </span>
          <span className="text-lg font-bold tracking-tight text-zinc-100">Âm Thanh</span>
        </button>

        <nav className="hidden items-center gap-7 lg:flex" aria-label="Điều hướng chính">
          {[
            { id: 'home' as const, label: 'Khám phá' },
            { id: 'search' as const, label: 'Tìm kiếm' },
            { id: 'library' as const, label: 'Thư viện' },
            { id: 'playing' as const, label: 'Đang phát' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setNavTab(item.id)}
              className={`relative whitespace-nowrap shrink-0 py-1.5 text-sm font-medium transition-colors ${
                navTab === item.id ? 'text-amber-400' : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {item.label}
              {navTab === item.id && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-amber-400" />
              )}
            </button>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setSleepModalOpen(true)}
            aria-label="Hẹn giờ tắt"
            className={`inline-flex h-10 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border px-3 text-xs font-medium transition-colors ${
              sleepConfig.mode !== 'off'
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                : 'border-white/10 bg-white/[0.03] text-zinc-200 hover:bg-white/[0.08]'
            }`}
          >
            <Moon className="h-4 w-4 text-amber-400" />
            <span className="font-mono tabular-nums">
              {sleepConfig.mode === 'duration' && sleepRemainingMs > 0
                ? formatCountdown(sleepRemainingMs)
                : sleepConfig.mode === 'end_of_track'
                ? 'Hết bài'
                : 'Hẹn giờ'}
            </span>
          </button>
          <PWAInstallButton compact />
        </div>
      </header>

      {/* Main Content Container */}
      <main
        className={`mx-auto w-full max-w-7xl px-4 pt-5 lg:px-8 lg:pt-8 ${
          currentTrack ? 'pb-[calc(152px+env(safe-area-inset-bottom,0px))] lg:pb-28' : 'pb-[calc(88px+env(safe-area-inset-bottom,0px))] lg:pb-14'
        }`}
      >
        {/* HOME / DISCOVERY */}
        {navTab === 'home' && (
          <div className="space-y-8">
            {/* Hero Spotlight */}
            <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121216]">
              <img
                src={HERO_IMG}
                alt="Tai nghe phòng thu và đồng hồ âm thanh"
                className="absolute inset-0 h-full w-full object-cover object-center opacity-55"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/65 to-transparent sm:bg-gradient-to-r sm:from-[#09090B] sm:via-[#09090B]/75 sm:to-transparent" />
              <div className="relative z-10 flex min-h-[260px] flex-col justify-end p-5 sm:min-h-[280px] sm:justify-center sm:p-8 lg:min-h-[300px] lg:max-w-2xl">
                <p className="text-xs font-medium text-amber-400">
                  Chỉ âm thanh · Cập nhật trực tiếp từ YouTube
                </p>
                <h1 className="mt-2 text-2xl font-bold leading-tight tracking-tight text-zinc-100 text-balance sm:text-3xl lg:text-4xl">
                  Nghe nhạc chất lượng cao, nhẹ nhàng cả khi khóa màn hình
                </h1>
                <p className="mt-2 max-w-lg text-sm leading-relaxed text-zinc-300">
                  Tìm kiếm bài hát gốc từ YouTube Music và video mới nhất, tạo playlist riêng, hẹn giờ tắt giảm dần âm lượng và hát theo lời đồng bộ.
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (trendingTracks.length > 0) {
                        playTrack(trendingTracks[0], trendingTracks);
                      } else {
                        setNavTab('search');
                      }
                    }}
                    className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-xl bg-amber-500 px-5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-amber-400"
                  >
                    <Play className="h-4 w-4 fill-zinc-950" />
                    <span>Phát thịnh hành</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNavTab('search')}
                    className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-xl border border-white/15 bg-black/40 px-4 text-sm font-medium text-zinc-100 backdrop-blur-sm transition-colors hover:bg-white/[0.1]"
                  >
                    <Search className="h-4 w-4" />
                    <span>Tìm bài hoặc dán link</span>
                  </button>
                </div>
              </div>
            </section>

            {/* Quick Curated Mood Shortcuts */}
            <section className="grid gap-4 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => playMoodShortcut('lofi chill việt nhẹ nhàng dễ ngủ')}
                className="group flex items-center gap-4 overflow-hidden rounded-2xl border border-white/[0.07] bg-[#121216] p-3 text-left transition-colors hover:border-amber-500/30 hover:bg-[#17171D]"
              >
                <img
                  src={CHILL_IMG}
                  alt="Nhạc đêm thư giãn"
                  className="h-16 w-16 shrink-0 rounded-xl object-cover"
                />
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-semibold text-zinc-100 group-hover:text-amber-400 transition-colors">
                    Đêm mưa & Dễ ngủ
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    Lo-fi chill, ballad êm · Kết hợp tiếng mưa & hẹn giờ tắt
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => playMoodShortcut('acoustic guitar việt mộc mạc live session')}
                className="group flex items-center gap-4 overflow-hidden rounded-2xl border border-white/[0.07] bg-[#121216] p-3 text-left transition-colors hover:border-amber-500/30 hover:bg-[#17171D]"
              >
                <img
                  src={VINYL_IMG}
                  alt="Đĩa than acoustic ấm áp"
                  className="h-16 w-16 shrink-0 rounded-xl object-cover"
                />
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-semibold text-zinc-100 group-hover:text-amber-400 transition-colors">
                    Acoustic mộc & Tập trung
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    Live session ấm áp, không lời · Nghe cả buổi không mỏi tai
                  </p>
                </div>
              </button>
            </section>

            {/* Trending Live Feed */}
            <section>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-zinc-100 sm:text-xl">
                    Cập nhật trực tiếp từ YouTube
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    {sourceMode === 'music' ? 'Nhạc gốc trên YouTube Music' : 'Video & MV mới đăng trên YouTube'}
                    {trendingUpdatedAt
                      ? ` · Làm mới lúc ${new Date(trendingUpdatedAt).toLocaleTimeString('vi-VN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`
                      : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center rounded-xl border border-white/[0.08] bg-white/[0.03] p-1">
                    <button
                      type="button"
                      onClick={() => setSourceMode('music')}
                      className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                        sourceMode === 'music' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      Nhạc gốc
                    </button>
                    <button
                      type="button"
                      onClick={() => setSourceMode('video')}
                      className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                        sourceMode === 'video' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      Video mới
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => void loadTrending(category, sourceMode, true)}
                    aria-label="Làm mới danh sách"
                    title="Tải mới từ YouTube"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-zinc-300 hover:bg-white/[0.08]"
                  >
                    <RefreshCw className={`h-4 w-4 ${trendingLoading || trendingRefreshing ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Category Filter Bar */}
              <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto pb-1">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`h-9 shrink-0 whitespace-nowrap rounded-lg px-3.5 text-xs font-medium transition-colors ${
                      category === cat.id
                        ? 'bg-zinc-100 text-zinc-950'
                        : 'bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {/* Results */}
              <div className="mt-4">
                {trendingLoading ? (
                  <div className="grid gap-1 sm:grid-cols-2">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div key={i} className="flex h-16 items-center gap-3 rounded-xl bg-white/[0.03] px-3 animate-pulse">
                        <div className="h-12 w-12 rounded-lg bg-white/[0.07]" />
                        <div className="flex-1 space-y-2">
                          <div className="h-3.5 w-3/4 rounded bg-white/[0.08]" />
                          <div className="h-3 w-1/2 rounded bg-white/[0.05]" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : trendingError ? (
                  <div className="rounded-2xl border border-red-500/20 bg-red-500/[0.05] p-8 text-center">
                    <p className="text-sm text-red-200">{trendingError}</p>
                    <button
                      type="button"
                      onClick={() => void loadTrending(category, sourceMode, true)}
                      className="mt-4 h-10 rounded-xl bg-white/10 px-4 text-sm font-medium text-zinc-100 hover:bg-white/15"
                    >
                      Thử lại
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.04] rounded-2xl border border-white/[0.06] bg-[#101014] p-1.5 sm:grid sm:grid-cols-2 sm:gap-x-3 sm:divide-y-0 sm:p-2">
                    {trendingTracks.map((track, i) => (
                      <TrackRow
                        key={track.id}
                        track={track}
                        index={i}
                        isCurrent={currentTrack?.id === track.id}
                        isPlaying={playerState === 'playing'}
                        isFavorite={favoriteIds.has(track.id)}
                        onPlay={() => playTrack(track, trendingTracks)}
                        onToggleFavorite={() => toggleFavorite(track)}
                        onAddToPlaylist={() => openAddToPlaylist(track)}
                        onPlayNext={() => playNextInQueue(track)}
                      />
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* SEARCH */}
        {navTab === 'search' && (
          <div className="mx-auto max-w-4xl space-y-6">
            <div>
              <h1 className="text-2xl font-bold text-zinc-100">Tìm kiếm & Dán link YouTube</h1>
              <p className="mt-1 text-sm text-zinc-400">
                Gõ tên bài hát, ca sĩ hoặc dán trực tiếp đường dẫn video / playlist YouTube để nghe ngay.
              </p>
            </div>

            <div className="relative">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void executeSearch(searchQuery, searchMode, sortByDate);
                }}
                className="flex items-center gap-2"
              >
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onFocus={() => setShowSuggestions(true)}
                    onBlur={() => window.setTimeout(() => setShowSuggestions(false), 180)}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setShowSuggestions(true);
                    }}
                    placeholder="Tên bài hát, ca sĩ hoặc https://youtu.be/..."
                    className="h-12 w-full rounded-xl border border-white/12 bg-[#121216] pl-10 pr-10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/60 focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSuggestions([]);
                        setSearchResults([]);
                      }}
                      aria-label="Xóa từ khóa"
                      className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-100"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  className="h-12 shrink-0 whitespace-nowrap rounded-xl bg-amber-500 px-5 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
                >
                  Tìm
                </button>
              </form>

              {showSuggestions && suggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-[54px] z-20 overflow-hidden rounded-xl border border-white/10 bg-[#15151B] shadow-2xl">
                  {suggestions.map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onMouseDown={() => {
                        setSearchQuery(sug);
                        void executeSearch(sug, searchMode, sortByDate);
                      }}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-zinc-200 hover:bg-white/[0.06]"
                    >
                      <Search className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                      <span className="truncate">{sug}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-xl border border-white/[0.08] bg-white/[0.03] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setSearchMode('music');
                    setSortByDate(false);
                    if (searchQuery.trim()) void executeSearch(searchQuery, 'music', false);
                  }}
                  className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    searchMode === 'music' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  Nhạc gốc (YouTube Music)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSearchMode('video');
                    if (searchQuery.trim()) void executeSearch(searchQuery, 'video', sortByDate);
                  }}
                  className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    searchMode === 'video' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  Video / Live / Remix
                </button>
              </div>

              {searchMode === 'video' && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !sortByDate;
                    setSortByDate(next);
                    if (searchQuery.trim()) void executeSearch(searchQuery, 'video', next);
                  }}
                  className={`h-9 rounded-lg border px-3 text-xs font-medium transition-colors ${
                    sortByDate
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                      : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.08]'
                  }`}
                >
                  Ưu tiên mới đăng
                </button>
              )}
            </div>

            {searchLoading ? (
              <div className="flex flex-col items-center justify-center py-16 text-zinc-400">
                <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
                <p className="mt-3 text-sm">Đang tìm kiếm trên YouTube...</p>
              </div>
            ) : searchError ? (
              <div className="rounded-2xl border border-red-500/20 bg-red-500/[0.05] p-6 text-center text-sm text-red-200">
                {searchError}
              </div>
            ) : searchResults.length > 0 ? (
              <div className="divide-y divide-white/[0.05] rounded-2xl border border-white/[0.06] bg-[#101014] p-2">
                {searchResults.map((track) => (
                  <TrackRow
                    key={track.id}
                    track={track}
                    isCurrent={currentTrack?.id === track.id}
                    isPlaying={playerState === 'playing'}
                    isFavorite={favoriteIds.has(track.id)}
                    onPlay={() => playTrack(track, searchResults)}
                    onToggleFavorite={() => toggleFavorite(track)}
                    onAddToPlaylist={() => openAddToPlaylist(track)}
                    onPlayNext={() => playNextInQueue(track)}
                  />
                ))}
              </div>
            ) : (
              <div className="space-y-6">
                {recentSearches.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-zinc-300">Tìm kiếm gần đây</h2>
                      <button
                        type="button"
                        onClick={() => setRecentSearches([])}
                        className="text-xs text-zinc-500 hover:text-zinc-200"
                      >
                        Xóa lịch sử
                      </button>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {recentSearches.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => {
                            setSearchQuery(q);
                            void executeSearch(q, searchMode, sortByDate);
                          }}
                          className="h-9 rounded-lg bg-white/[0.05] px-3 text-xs text-zinc-200 hover:bg-white/[0.1]"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <h2 className="text-sm font-semibold text-zinc-300">Gợi ý nhanh</h2>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {QUICK_SEARCHES.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          setSearchQuery(q);
                          void executeSearch(q, 'music', false);
                        }}
                        className="h-9 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3.5 text-xs text-zinc-200 hover:border-amber-500/40 hover:text-amber-300"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* LIBRARY */}
        {navTab === 'library' && (
          <div className="mx-auto max-w-5xl space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h1 className="text-2xl font-bold text-zinc-100">Thư viện của bạn</h1>
                <p className="mt-1 text-sm text-zinc-400">
                  {playlists.length} danh sách · {favorites.length} bài yêu thích · {history.length} đã nghe
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTrackForPlaylistModal(null);
                    setPlaylistModalOpen(true);
                  }}
                  className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-xl bg-amber-500 px-4 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
                >
                  <Plus className="h-4 w-4" />
                  <span>Tạo danh sách</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportLibrary}
                  title="Sao lưu danh sách ra tệp JSON"
                  className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/10 bg-white/[0.03] px-3 text-xs font-medium text-zinc-200 hover:bg-white/[0.08]"
                >
                  <Download className="h-4 w-4" />
                  <span>Sao lưu</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Khôi phục từ tệp JSON"
                  className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/10 bg-white/[0.03] px-3 text-xs font-medium text-zinc-200 hover:bg-white/[0.08]"
                >
                  <Upload className="h-4 w-4" />
                  <span>Khôi phục</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={handleImportBackup}
                />
              </div>
            </div>

            <div className="flex items-center gap-1 rounded-xl border border-white/[0.07] bg-white/[0.03] p-1 sm:w-fit">
              {[
                { id: 'playlists' as const, label: 'Danh sách phát', icon: <Library className="h-4 w-4" /> },
                { id: 'favorites' as const, label: `Yêu thích (${favorites.length})`, icon: <Heart className="h-4 w-4" /> },
                { id: 'history' as const, label: 'Gần đây', icon: <History className="h-4 w-4" /> },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setLibrarySection(t.id);
                    setActivePlaylistId(null);
                  }}
                  className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors sm:flex-initial sm:text-sm ${
                    librarySection === t.id ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            {librarySection === 'playlists' && (
              activePlaylist ? (
                <div className="space-y-4">
                  <div className="flex flex-col gap-4 rounded-2xl border border-white/[0.08] bg-[#121216] p-5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-4">
                      <Artwork
                        src={activePlaylist.tracks[0]?.thumbnail || activePlaylist.cover}
                        alt={activePlaylist.name}
                        className="h-20 w-20 shrink-0"
                        rounded="rounded-xl"
                      />
                      <div>
                        <button
                          type="button"
                          onClick={() => setActivePlaylistId(null)}
                          className="text-xs font-medium text-amber-400 hover:underline"
                        >
                          ← Quay lại danh sách
                        </button>
                        <h2 className="mt-1 text-xl font-bold text-zinc-100">{activePlaylist.name}</h2>
                        <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
                          {activePlaylist.tracks.length} bài hát
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {activePlaylist.tracks.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => playTrack(activePlaylist.tracks[0], activePlaylist.tracks)}
                            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
                          >
                            <Play className="h-4 w-4 fill-zinc-950" />
                            <span>Phát tất cả</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShuffle(true);
                              const rand = activePlaylist.tracks[Math.floor(Math.random() * activePlaylist.tracks.length)];
                              playTrack(rand, activePlaylist.tracks);
                            }}
                            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-white/10 px-3.5 text-sm font-medium text-zinc-100 hover:bg-white/15"
                          >
                            <Shuffle className="h-4 w-4" />
                            <span>Trộn bài</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => deletePlaylist(activePlaylist.id)}
                        aria-label="Xóa danh sách phát"
                        className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 text-zinc-400 hover:bg-red-500/10 hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {activePlaylist.tracks.length === 0 ? (
                    <div className="rounded-2xl border border-white/[0.06] bg-[#101014] p-12 text-center text-sm text-zinc-400">
                      Danh sách chưa có bài hát nào. Hãy bấm biểu tượng thêm bài khi tìm kiếm nhạc nhé.
                    </div>
                  ) : (
                    <div className="divide-y divide-white/[0.05] rounded-2xl border border-white/[0.06] bg-[#101014] p-2">
                      {activePlaylist.tracks.map((track, idx) => (
                        <TrackRow
                          key={track.id}
                          track={track}
                          index={idx}
                          isCurrent={currentTrack?.id === track.id}
                          isPlaying={playerState === 'playing'}
                          isFavorite={favoriteIds.has(track.id)}
                          onPlay={() => playTrack(track, activePlaylist.tracks)}
                          onToggleFavorite={() => toggleFavorite(track)}
                          onAddToPlaylist={() => openAddToPlaylist(track)}
                          onRemove={() => toggleTrackInPlaylist(activePlaylist.id, track)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ) : playlists.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.07] bg-[#111115] p-10 text-center">
                  <Link2 className="mx-auto h-8 w-8 text-amber-500/70" />
                  <h2 className="mt-3 text-base font-semibold text-zinc-100">Chưa có danh sách phát riêng</h2>
                  <p className="mx-auto mt-1 max-w-md text-sm text-zinc-400">
                    Tạo danh sách bài hay nghe theo tâm trạng, hoặc nhập thẳng một playlist công khai từ YouTube bằng đường dẫn.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setTrackForPlaylistModal(null);
                      setPlaylistModalOpen(true);
                    }}
                    className="mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Tạo danh sách đầu tiên</span>
                  </button>
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {playlists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => setActivePlaylistId(pl.id)}
                      className="group flex items-center gap-4 rounded-2xl border border-white/[0.07] bg-[#121216] p-3.5 text-left transition-colors hover:border-amber-500/35 hover:bg-[#17171D]"
                    >
                      <Artwork
                        src={pl.tracks[0]?.thumbnail || pl.cover}
                        alt={pl.name}
                        className="h-16 w-16 shrink-0"
                        rounded="rounded-xl"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-base font-semibold text-zinc-100 group-hover:text-amber-400 transition-colors">
                          {pl.name}
                        </p>
                        <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">{pl.tracks.length} bài hát</p>
                      </div>
                    </button>
                  ))}
                </div>
              )
            )}

            {librarySection === 'favorites' && (
              favorites.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.07] bg-[#111115] p-12 text-center text-sm text-zinc-400">
                  Nhấn biểu tượng trái tim ở bất kỳ bài hát nào để lưu vào mục Yêu thích.
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => playTrack(favorites[0], favorites)}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
                    >
                      <Play className="h-4 w-4 fill-zinc-950" />
                      <span>Phát tất cả</span>
                    </button>
                  </div>
                  <div className="divide-y divide-white/[0.05] rounded-2xl border border-white/[0.06] bg-[#101014] p-2">
                    {favorites.map((track, idx) => (
                      <TrackRow
                        key={track.id}
                        track={track}
                        index={idx}
                        isCurrent={currentTrack?.id === track.id}
                        isPlaying={playerState === 'playing'}
                        isFavorite={true}
                        onPlay={() => playTrack(track, favorites)}
                        onToggleFavorite={() => toggleFavorite(track)}
                        onAddToPlaylist={() => openAddToPlaylist(track)}
                      />
                    ))}
                  </div>
                </div>
              )
            )}

            {librarySection === 'history' && (
              history.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.07] bg-[#111115] p-12 text-center text-sm text-zinc-400">
                  Lịch sử các bài bạn vừa nghe sẽ hiển thị tại đây.
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setHistory([])}
                      className="text-xs text-zinc-400 hover:text-zinc-100"
                    >
                      Xóa lịch sử nghe
                    </button>
                  </div>
                  <div className="divide-y divide-white/[0.05] rounded-2xl border border-white/[0.06] bg-[#101014] p-2">
                    {history.map((track) => (
                      <TrackRow
                        key={track.id}
                        track={track}
                        isCurrent={currentTrack?.id === track.id}
                        isPlaying={playerState === 'playing'}
                        isFavorite={favoriteIds.has(track.id)}
                        onPlay={() => playTrack(track, history)}
                        onToggleFavorite={() => toggleFavorite(track)}
                        onAddToPlaylist={() => openAddToPlaylist(track)}
                      />
                    ))}
                  </div>
                </div>
              )
            )}
          </div>
        )}

        {/* DESKTOP NOW PLAYING */}
        {navTab === 'playing' && <NowPlayingView {...nowPlayingProps} />}
      </main>

      {/* Mobile Full-Screen Now Playing Sheet */}
      {mobileNowPlayingOpen && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-[#09090B] px-4 pb-[calc(40px+env(safe-area-inset-bottom,0px))] pt-[calc(16px+env(safe-area-inset-top,0px))] lg:hidden">
          <NowPlayingView {...nowPlayingProps} onCloseMobile={() => setMobileNowPlayingOpen(false)} />
        </div>
      )}

      {/* Persistent Player Bar */}
      <PlayerBar
        track={currentTrack}
        playerState={playerState}
        currentTime={currentTime}
        duration={duration}
        volume={volume}
        muted={muted}
        shuffle={shuffle}
        repeat={repeat}
        isFavorite={currentTrack ? favoriteIds.has(currentTrack.id) : false}
        showVideo={showVideo}
        sleepConfig={sleepConfig}
        sleepRemainingMs={sleepRemainingMs}
        onTogglePlay={() => {
          if (playerState === 'playing') audioRef.current?.pause();
          else audioRef.current?.play();
        }}
        onPrev={handlePrev}
        onNext={() => void handleNext()}
        onSeek={(sec) => {
          audioRef.current?.seekTo(sec);
          setCurrentTime(sec);
        }}
        onVolumeChange={(v) => {
          setMuted(false);
          setVolume(v);
        }}
        onToggleMute={() => setMuted((m) => !m)}
        onToggleShuffle={() => setShuffle((s) => !s)}
        onCycleRepeat={() => setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'))}
        onToggleFavorite={() => currentTrack && toggleFavorite(currentTrack)}
        onToggleVideo={() => setShowVideo((v) => !v)}
        onOpenSleep={() => setSleepModalOpen(true)}
        onOpenNowPlaying={() => {
          if (window.innerWidth < 1024) setMobileNowPlayingOpen(true);
          else setNavTab('playing');
        }}
      />

      {/* Mobile Bottom Tab Navigation (Natural Thumb Zone) */}
      <nav
        aria-label="Thanh điều hướng di động"
        className="fixed bottom-0 left-0 right-0 z-30 grid min-h-[62px] grid-cols-4 items-center border-t border-white/[0.08] bg-[#0B0B0F]/95 backdrop-blur-xl lg:hidden pb-[env(safe-area-inset-bottom,0px)]"
      >
        {[
          { id: 'home' as const, label: 'Khám phá', icon: Compass },
          { id: 'search' as const, label: 'Tìm kiếm', icon: Search },
          { id: 'library' as const, label: 'Thư viện', icon: Library },
          { id: 'playing' as const, label: 'Đang phát', icon: Music2 },
        ].map((item) => {
          const Icon = item.icon;
          const active = item.id === 'playing' ? mobileNowPlayingOpen : navTab === item.id && !mobileNowPlayingOpen;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id === 'playing') {
                  setMobileNowPlayingOpen(true);
                } else {
                  setMobileNowPlayingOpen(false);
                  setNavTab(item.id);
                }
              }}
              className={`flex h-full flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                active ? 'text-amber-400' : 'text-zinc-500'
              }`}
            >
              <Icon className="h-[21px] w-[21px]" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <SleepTimerModal
        open={sleepModalOpen}
        onClose={() => setSleepModalOpen(false)}
        config={sleepConfig}
        remainingMs={sleepRemainingMs}
        onSetDuration={(minutes, fadeOut) => {
          setSleepConfig({
            mode: 'duration',
            durationMinutes: minutes,
            targetEndMs: Date.now() + minutes * 60 * 1000,
            fadeOut,
          });
          showToast(`Đã hẹn tắt nhạc sau ${minutes} phút`);
        }}
        onSetEndOfTrack={(fadeOut) => {
          setSleepConfig({ mode: 'end_of_track', durationMinutes: null, targetEndMs: null, fadeOut });
          showToast('Sẽ tự động tắt sau khi hết bài hiện tại');
        }}
        onClear={() => {
          setSleepConfig((prev) => ({ ...prev, mode: 'off', targetEndMs: null, durationMinutes: null }));
          setFadeMultiplier(1);
          ambientEngine.setMasterMultiplier(1);
          showToast('Đã hủy hẹn giờ tắt');
        }}
        onToggleFadeOut={(fadeOut) => setSleepConfig((prev) => ({ ...prev, fadeOut }))}
      />

      <PlaylistModal
        open={playlistModalOpen}
        onClose={() => setPlaylistModalOpen(false)}
        trackToAdd={trackForPlaylistModal}
        playlists={playlists}
        onCreatePlaylist={createPlaylist}
        onToggleTrackInPlaylist={toggleTrackInPlaylist}
        onImportYouTubePlaylist={handleImportPlaylist}
      />

      {/* AMOLED Night Dimmer Overlay */}
      <AmoledNightOverlay
        open={amoledOpen}
        track={currentTrack}
        isPlaying={playerState === 'playing'}
        sleepConfig={sleepConfig}
        sleepRemainingMs={sleepRemainingMs}
        onClose={() => setAmoledOpen(false)}
        onTogglePlay={() => {
          if (playerState === 'playing') audioRef.current?.pause();
          else audioRef.current?.play();
        }}
        onNext={() => void handleNext()}
      />

      {/* Non-intrusive Toast */}
      {toast && (
        <div
          role="status"
          className="fixed left-1/2 top-[calc(72px+env(safe-area-inset-top,0px))] z-50 -translate-x-1/2 whitespace-nowrap rounded-xl border border-white/15 bg-[#1B1B22]/95 px-4 py-2.5 text-xs font-medium text-zinc-100 shadow-2xl backdrop-blur-md"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
