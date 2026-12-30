import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Gauge,
  Heart,
  ListMusic,
  ListPlus,
  Loader2,
  Moon,
  Pause,
  Play,
  Repeat,
  Repeat1,
  ShieldCheck,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  SunMedium,
  Trash2,
  Video,
} from 'lucide-react';
import type { AmbientKey, LyricsResult, QualityTier, RepeatMode, SleepTimerConfig, Track } from '../types';
import { formatCountdown, formatTime, parseLrc } from '../utils/format';
import { Artwork } from './Artwork';
import { AmbientMixerPanel } from './AmbientMixerPanel';

interface NowPlayingViewProps {
  track: Track | null;
  queue: Track[];
  playerState: 'playing' | 'paused' | 'buffering' | 'ended' | 'idle';
  currentTime: number;
  duration: number;
  shuffle: boolean;
  repeat: RepeatMode;
  playbackRate: number;
  qualityTier: QualityTier;
  activeQuality: string;
  autoRadio: boolean;
  showVideo: boolean;
  wakeLockActive: boolean;
  loopA: number | null;
  loopB: number | null;
  isFavorite: boolean;
  sleepConfig: SleepTimerConfig;
  sleepRemainingMs: number;
  lyrics: LyricsResult | null;
  lyricsLoading: boolean;
  ambientLevels: Record<AmbientKey, number>;
  onCloseMobile?: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleFavorite: () => void;
  onAddToPlaylist: (track: Track) => void;
  onOpenSleep: () => void;
  onChangeRate: (rate: number) => void;
  onChangeQuality: (q: QualityTier) => void;
  onToggleAutoRadio: () => void;
  onToggleVideo: () => void;
  onToggleWakeLock: () => void;
  onOpenAmoled: () => void;
  onSetLoopA: () => void;
  onSetLoopB: () => void;
  onClearLoop: () => void;
  onPlayFromQueue: (track: Track) => void;
  onRemoveFromQueue: (trackId: string) => void;
  onAmbientChange: (key: AmbientKey, value: number) => void;
  onAmbientStopAll: () => void;
}

type StudioTab = 'lyrics' | 'queue' | 'tools';

const SPEEDS = [0.75, 0.9, 1, 1.15, 1.25, 1.5, 1.75, 2];

export const NowPlayingView: React.FC<NowPlayingViewProps> = ({
  track,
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
  isFavorite,
  sleepConfig,
  sleepRemainingMs,
  lyrics,
  lyricsLoading,
  ambientLevels,
  onCloseMobile,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onToggleShuffle,
  onCycleRepeat,
  onToggleFavorite,
  onAddToPlaylist,
  onOpenSleep,
  onChangeRate,
  onChangeQuality,
  onToggleAutoRadio,
  onToggleVideo,
  onToggleWakeLock,
  onOpenAmoled,
  onSetLoopA,
  onSetLoopB,
  onClearLoop,
  onPlayFromQueue,
  onRemoveFromQueue,
  onAmbientChange,
  onAmbientStopAll,
}) => {
  const [tab, setTab] = useState<StudioTab>('lyrics');
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  const syncedLines = useMemo(() => {
    if (!lyrics?.syncedLyrics) return [];
    return parseLrc(lyrics.syncedLyrics);
  }, [lyrics]);

  const activeLineIndex = useMemo(() => {
    if (syncedLines.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < syncedLines.length; i++) {
      if (syncedLines[i].time <= currentTime + 0.35) idx = i;
      else break;
    }
    return idx;
  }, [syncedLines, currentTime]);

  useEffect(() => {
    if (tab === 'lyrics' && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLineIndex, tab]);

  if (!track) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03]">
          <ListMusic className="h-9 w-9 text-amber-500/70" />
        </div>
        <h2 className="mt-5 text-xl font-semibold text-zinc-100">Chưa có bài hát nào đang phát</h2>
        <p className="mt-2 max-w-sm text-sm leading-relaxed text-zinc-400">
          Hãy chọn một bài từ Khám phá hoặc Tìm kiếm trên YouTube để bắt đầu nghe nhạc chỉ âm thanh.
        </p>
      </div>
    );
  }

  const isPlaying = playerState === 'playing';
  const isBuffering = playerState === 'buffering';

  return (
    <div className="mx-auto w-full max-w-6xl pb-10">
      {onCloseMobile && (
        <div className="mb-4 flex items-center justify-between lg:hidden">
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Thu gọn"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-zinc-300 hover:bg-white/[0.08]"
          >
            <ChevronDown className="h-6 w-6" />
          </button>
          <span className="text-xs font-medium text-zinc-400">Đang phát · Chỉ âm thanh</span>
          <button
            type="button"
            onClick={onOpenSleep}
            aria-label="Hẹn giờ tắt"
            className={`flex h-10 w-10 items-center justify-center rounded-xl ${
              sleepConfig.mode !== 'off' ? 'text-amber-400 bg-amber-500/15' : 'text-zinc-300'
            }`}
          >
            <Moon className="h-5 w-5" />
          </button>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,400px)_1fr] lg:items-start">
        {/* Left: Artwork & Main Transport */}
        <div className="flex flex-col items-center lg:sticky lg:top-6">
          <div className="relative aspect-square w-full max-w-[340px] overflow-hidden rounded-2xl border border-white/10 shadow-2xl shadow-black/60">
            <Artwork src={track.thumbnail} alt={track.title} className="h-full w-full" rounded="rounded-2xl" />
          </div>

          <div className="mt-6 flex w-full max-w-[340px] items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-xl font-semibold leading-snug text-zinc-100 text-balance">
                {track.title}
              </h1>
              <p className="mt-1 truncate text-sm text-zinc-400">
                {track.artist}
                {track.album ? ` · ${track.album}` : ''}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={onToggleFavorite}
                aria-label={isFavorite ? 'Bỏ yêu thích' : 'Yêu thích'}
                className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                  isFavorite ? 'text-amber-400 bg-amber-500/10' : 'text-zinc-400 hover:bg-white/[0.06]'
                }`}
              >
                <Heart className={`h-5 w-5 ${isFavorite ? 'fill-amber-400' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => onAddToPlaylist(track)}
                aria-label="Thêm vào danh sách"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100"
              >
                <ListPlus className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Scrub bar */}
          <div className="mt-5 w-full max-w-[340px]">
            <input
              type="range"
              min={0}
              max={duration > 0 ? duration : 100}
              step={0.5}
              value={Math.min(currentTime, duration > 0 ? duration : 100)}
              aria-label="Tua bài hát"
              onChange={(e) => onSeek(Number(e.target.value))}
              className="studio-slider w-full"
            />
            <div className="mt-1.5 flex items-center justify-between font-mono text-xs tabular-nums text-zinc-400">
              <span>{formatTime(currentTime)}</span>
              {sleepConfig.mode === 'duration' && sleepRemainingMs > 0 && (
                <span className="text-amber-400">Tắt sau {formatCountdown(sleepRemainingMs)}</span>
              )}
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          {/* Transport controls (48px+ primary buttons for thumb comfort) */}
          <div className="mt-5 flex w-full max-w-[340px] items-center justify-between">
            <button
              type="button"
              onClick={onToggleShuffle}
              aria-label="Trộn bài"
              className={`flex h-11 w-11 items-center justify-center rounded-xl ${
                shuffle ? 'text-amber-400 bg-amber-500/15' : 'text-zinc-400 hover:bg-white/[0.06]'
              }`}
            >
              <Shuffle className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={onPrev}
              aria-label="Bài trước"
              className="flex h-12 w-12 items-center justify-center rounded-xl text-zinc-100 hover:bg-white/[0.06]"
            >
              <SkipBack className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Tạm dừng' : 'Phát'}
              className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-500 text-zinc-950 shadow-lg shadow-amber-500/20 transition-transform hover:bg-amber-400 active:scale-95"
            >
              {isBuffering ? (
                <Loader2 className="h-7 w-7 animate-spin" />
              ) : isPlaying ? (
                <Pause className="h-7 w-7 fill-zinc-950" />
              ) : (
                <Play className="ml-1 h-7 w-7 fill-zinc-950" />
              )}
            </button>
            <button
              type="button"
              onClick={onNext}
              aria-label="Bài tiếp theo"
              className="flex h-12 w-12 items-center justify-center rounded-xl text-zinc-100 hover:bg-white/[0.06]"
            >
              <SkipForward className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={onCycleRepeat}
              aria-label="Lặp lại"
              className={`flex h-11 w-11 items-center justify-center rounded-xl ${
                repeat !== 'off' ? 'text-amber-400 bg-amber-500/15' : 'text-zinc-400 hover:bg-white/[0.06]'
              }`}
            >
              {repeat === 'one' ? <Repeat1 className="h-5 w-5" /> : <Repeat className="h-5 w-5" />}
            </button>
          </div>

          {/* Quick studio pills row */}
          <div className="mt-5 flex w-full max-w-[340px] flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={onOpenSleep}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                sleepConfig.mode !== 'off'
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.08]'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              <span>
                {sleepConfig.mode === 'duration' && sleepRemainingMs > 0
                  ? formatCountdown(sleepRemainingMs)
                  : sleepConfig.mode === 'end_of_track'
                  ? 'Tắt hết bài'
                  : 'Hẹn giờ'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleVideo}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                showVideo
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.08]'
              }`}
            >
              <Video className="h-3.5 w-3.5" />
              <span>{showVideo ? 'Ẩn MV' : 'Xem MV nhỏ'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenAmoled}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 text-xs font-medium text-zinc-300 hover:bg-white/[0.08]"
            >
              <SunMedium className="h-3.5 w-3.5 text-amber-400" />
              <span>Màn đen AMOLED</span>
            </button>

            <button
              type="button"
              onClick={() => setTab('tools')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 font-mono text-xs font-medium tabular-nums text-zinc-300 hover:bg-white/[0.08]"
            >
              <Gauge className="h-3.5 w-3.5" />
              <span>{playbackRate}x</span>
            </button>
          </div>
        </div>

        {/* Right: Lyrics / Queue / Studio Tools */}
        <div className="min-w-0">
          <div className="flex items-center gap-1 rounded-xl border border-white/[0.07] bg-white/[0.03] p-1">
            {[
              { id: 'lyrics' as const, label: 'Lời bài hát' },
              { id: 'queue' as const, label: `Hàng đợi (${queue.length})` },
              { id: 'tools' as const, label: 'Tiện ích & Âm thanh' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                  tab === item.id
                    ? 'bg-amber-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab === 'lyrics' && (
            <div className="mt-5 max-h-[560px] overflow-y-auto rounded-2xl border border-white/[0.07] bg-[#111115] p-5 sm:p-7">
              {lyricsLoading ? (
                <div className="flex flex-col items-center justify-center py-16 text-zinc-400">
                  <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
                  <p className="mt-3 text-sm">Đang tìm lời bài hát đồng bộ...</p>
                </div>
              ) : syncedLines.length > 0 ? (
                <div className="space-y-3">
                  {syncedLines.map((line, i) => {
                    const isActive = i === activeLineIndex;
                    return (
                      <button
                        key={`${line.time}-${i}`}
                        ref={isActive ? activeLineRef : null}
                        type="button"
                        onClick={() => onSeek(line.time)}
                        className={`block w-full text-left transition-all duration-200 ${
                          isActive
                            ? 'text-xl font-semibold text-amber-400 sm:text-2xl'
                            : i < activeLineIndex
                            ? 'text-base font-medium text-zinc-500 hover:text-zinc-300'
                            : 'text-base font-medium text-zinc-300 hover:text-white'
                        }`}
                      >
                        {line.text}
                      </button>
                    );
                  })}
                </div>
              ) : lyrics?.plainLyrics ? (
                <pre className="whitespace-pre-wrap font-sans text-base leading-8 text-zinc-200">
                  {lyrics.plainLyrics}
                </pre>
              ) : (
                <div className="py-16 text-center">
                  <Sparkles className="mx-auto h-7 w-7 text-zinc-600" />
                  <p className="mt-3 text-sm font-medium text-zinc-300">
                    Chưa tìm thấy lời đồng bộ cho bài hát này
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    Thường các bản nhạc chính thức (Official Audio) sẽ có lời chạy tự động.
                  </p>
                </div>
              )}
            </div>
          )}

          {tab === 'queue' && (
            <div className="mt-5 max-h-[560px] space-y-1 overflow-y-auto rounded-2xl border border-white/[0.07] bg-[#111115] p-3">
              {queue.length === 0 ? (
                <p className="py-12 text-center text-sm text-zinc-400">Hàng đợi đang trống.</p>
              ) : (
                queue.map((qTrack, idx) => {
                  const active = qTrack.id === track.id;
                  return (
                    <div
                      key={`${qTrack.id}-${idx}`}
                      className={`flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors ${
                        active ? 'bg-amber-500/10' : 'hover:bg-white/[0.04]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onPlayFromQueue(qTrack)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <Artwork src={qTrack.thumbnail} alt={qTrack.title} className="h-11 w-11 shrink-0" rounded="rounded-lg" />
                        <div className="min-w-0 flex-1">
                          <p className={`truncate text-sm font-medium ${active ? 'text-amber-400' : 'text-zinc-100'}`}>
                            {qTrack.title}
                          </p>
                          <p className="truncate text-xs text-zinc-400">
                            {qTrack.artist}
                            {qTrack.duration ? ` · ${qTrack.duration}` : ''}
                          </p>
                        </div>
                      </button>
                      {!active && (
                        <button
                          type="button"
                          onClick={() => onRemoveFromQueue(qTrack.id)}
                          aria-label="Xóa khỏi hàng đợi"
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-red-500/10 hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'tools' && (
            <div className="mt-5 space-y-6 rounded-2xl border border-white/[0.07] bg-[#111115] p-5 sm:p-6">
              {/* Audio Quality */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="h-4 w-4 text-amber-400" />
                    <h3 className="text-sm font-semibold text-zinc-100">Chất lượng âm thanh YouTube</h3>
                  </div>
                  <span className="font-mono text-[11px] text-amber-400">
                    Đang cấp:{' '}
                    {activeQuality === 'highres' || activeQuality === 'hd2160' || activeQuality === 'hd1440' || activeQuality === 'hd1080'
                      ? `${activeQuality.toUpperCase()} · Audio cao nhất`
                      : activeQuality === 'hd720'
                      ? 'HD720 · Audio cao'
                      : activeQuality === 'large'
                      ? '480p · Cân bằng'
                      : activeQuality === 'medium' || activeQuality === 'small' || activeQuality === 'tiny'
                      ? 'Tiết kiệm dữ liệu'
                      : 'Tự động tối đa'}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  Mức <strong className="text-zinc-200">Cực cao</strong> mở khung phát ẩn chuẩn 1280×720 và ưu tiên nguồn <strong className="text-zinc-200">Nhạc gốc (YouTube Music)</strong> để YouTube trả luồng âm thanh bitrate tối đa (Opus / AAC stereo).
                </p>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {[
                    { id: 'max' as const, label: 'Cực cao', sub: 'Khung 720p · Bitrate tối đa' },
                    { id: 'balanced' as const, label: 'Cân bằng', sub: 'Ổn định khi 4G yếu' },
                    { id: 'saver' as const, label: 'Tiết kiệm', sub: 'Nhẹ dữ liệu di động' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeQuality(opt.id)}
                      className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                        qualityTier === opt.id
                          ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                          : 'border-white/[0.08] bg-white/[0.02] text-zinc-300 hover:bg-white/[0.06]'
                      }`}
                    >
                      <p className="text-sm font-semibold">{opt.label}</p>
                      <p className="mt-0.5 text-[11px] text-zinc-400">{opt.sub}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Speed & A-B Loop */}
              <div className="grid gap-5 border-t border-white/[0.07] pt-5 sm:grid-cols-2">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100">Tốc độ phát</h3>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {SPEEDS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => onChangeRate(s)}
                        className={`h-9 rounded-lg px-2.5 font-mono text-xs font-medium tabular-nums transition-colors ${
                          playbackRate === s
                            ? 'bg-amber-500 text-zinc-950'
                            : 'bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1]'
                        }`}
                      >
                        {s}x
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-zinc-100">Lặp đoạn yêu thích (A – B)</h3>
                  <p className="mt-0.5 text-xs text-zinc-400">Nghe đi nghe lại điệp khúc hoặc đoạn học ngoại ngữ</p>
                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onSetLoopA}
                      className={`h-9 flex-1 rounded-lg font-mono text-xs font-medium tabular-nums ${
                        loopA !== null
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          : 'bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1]'
                      }`}
                    >
                      {loopA !== null ? `A: ${formatTime(loopA)}` : 'Đặt A'}
                    </button>
                    <button
                      type="button"
                      onClick={onSetLoopB}
                      disabled={loopA === null}
                      className={`h-9 flex-1 rounded-lg font-mono text-xs font-medium tabular-nums disabled:opacity-40 ${
                        loopB !== null
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          : 'bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1]'
                      }`}
                    >
                      {loopB !== null ? `B: ${formatTime(loopB)}` : 'Đặt B'}
                    </button>
                    {(loopA !== null || loopB !== null) && (
                      <button
                        type="button"
                        onClick={onClearLoop}
                        className="h-9 rounded-lg px-2.5 text-xs text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100"
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Toggles */}
              <div className="grid gap-3 border-t border-white/[0.07] pt-5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={onToggleAutoRadio}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-3 text-left transition-colors ${
                    autoRadio
                      ? 'border-amber-500/35 bg-amber-500/[0.06]'
                      : 'border-white/[0.07] bg-white/[0.02]'
                  }`}
                >
                  <div>
                    <p className="text-sm font-medium text-zinc-100">Tự động nối nhạc (Radio)</p>
                    <p className="text-xs text-zinc-400">Hết bài tự nạp gợi ý YouTube Music</p>
                  </div>
                  <span className={`font-mono text-xs font-semibold ${autoRadio ? 'text-amber-400' : 'text-zinc-500'}`}>
                    {autoRadio ? 'BẬT' : 'TẮT'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onToggleWakeLock}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-3 text-left transition-colors ${
                    wakeLockActive
                      ? 'border-amber-500/35 bg-amber-500/[0.06]'
                      : 'border-white/[0.07] bg-white/[0.02]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <SunMedium className="h-4 w-4 text-zinc-400" />
                    <div>
                      <p className="text-sm font-medium text-zinc-100">Giữ sáng xem lời</p>
                      <p className="text-xs text-zinc-400">Ngăn tự tắt màn hình khi hát theo</p>
                    </div>
                  </div>
                  <span className={`font-mono text-xs font-semibold ${wakeLockActive ? 'text-amber-400' : 'text-zinc-500'}`}>
                    {wakeLockActive ? 'BẬT' : 'TẮT'}
                  </span>
                </button>
              </div>

              {/* Ambient Mixer */}
              <div className="border-t border-white/[0.07] pt-5">
                <AmbientMixerPanel
                  levels={ambientLevels}
                  onChange={onAmbientChange}
                  onStopAll={onAmbientStopAll}
                />
              </div>

              {/* Xiaomi 17 Pro Max / HyperOS CN Background & Audio Guide */}
              <div className="rounded-xl border border-white/[0.08] bg-[#0C0C10] p-4">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div className="text-xs leading-relaxed text-zinc-300">
                    <p className="font-semibold text-zinc-100">Tối ưu riêng cho Xiaomi 17 Pro Max (HyperOS nội địa TQ)</p>
                    <ul className="mt-1.5 space-y-1 text-zinc-400">
                      <li>• <strong>Quan trọng nhất (để khóa màn hình / ấn Home không mất nhạc):</strong> mở bằng <strong>Brave Browser</strong> (bật <em>Cài đặt → Phương tiện → Phát nền</em>) hoặc <strong>Firefox</strong> (+ tiện ích <em>Video Background Play Fix</em>). Chrome thường bị YouTube tự ngắt khi ẩn màn hình.</li>
                      <li>• Bật <strong>Tự khởi chạy (自启动)</strong> + chọn <strong>Tiết kiệm pin → Không hạn chế (无限制)</strong> + <strong>Khóa 🔒 trong Đa nhiệm</strong>.</li>
                      <li>• Khi ngủ: bấm nút <strong>Màn đen AMOLED</strong> (có dịch chuyển pixel nhẹ chống lưu ảnh OLED) để nghe xuyên đêm cực ổn định.</li>
                      <li>• Tai nghe Bluetooth: vào Cài đặt nhà phát triển / Bluetooth chọn codec <strong>LHDC / LDAC</strong> và để hiệu ứng âm thanh Xiaomi ở mức cân bằng để tránh méo tiếng.</li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
