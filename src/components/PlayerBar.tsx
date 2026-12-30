import React from 'react';
import {
  Heart,
  ListMusic,
  Loader2,
  Moon,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { RepeatMode, SleepTimerConfig, Track } from '../types';
import { formatCountdown, formatTime } from '../utils/format';
import { Artwork } from './Artwork';

interface PlayerBarProps {
  track: Track | null;
  playerState: 'playing' | 'paused' | 'buffering' | 'ended' | 'idle';
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  isFavorite: boolean;
  showVideo: boolean;
  sleepConfig: SleepTimerConfig;
  sleepRemainingMs: number;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleFavorite: () => void;
  onToggleVideo: () => void;
  onOpenSleep: () => void;
  onOpenNowPlaying: () => void;
}

export const PlayerBar: React.FC<PlayerBarProps> = ({
  track,
  playerState,
  currentTime,
  duration,
  volume,
  muted,
  shuffle,
  repeat,
  isFavorite,
  showVideo,
  sleepConfig,
  sleepRemainingMs,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onToggleFavorite,
  onToggleVideo,
  onOpenSleep,
  onOpenNowPlaying,
}) => {
  const [draftSeek, setDraftSeek] = React.useState<number | null>(null);
  if (!track) return null;

  const displayTime = draftSeek !== null ? draftSeek : currentTime;
  const pct = duration > 0 ? Math.min(100, (displayTime / duration) * 100) : 0;
  const isPlaying = playerState === 'playing';
  const isBuffering = playerState === 'buffering';

  return (
    <>
      {/* Mobile Mini Player docked cleanly above bottom nav */}
      <div className="fixed bottom-[calc(62px+env(safe-area-inset-bottom,0px)+8px)] left-2 right-2 z-30 overflow-hidden rounded-2xl border border-white/10 bg-[#141419]/95 backdrop-blur-xl lg:hidden">
        <div className="h-[2px] w-full bg-white/10">
          <div className="h-full bg-amber-500 transition-[width] duration-200" style={{ width: `${pct}%` }} />
        </div>
        <div className="flex h-[58px] items-center gap-2.5 px-2.5">
          <button
            type="button"
            onClick={onOpenNowPlaying}
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
          >
            <Artwork src={track.thumbnail} alt={track.title} className="h-10 w-10 shrink-0" rounded="rounded-lg" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-zinc-100">{track.title}</p>
              <p className="truncate text-xs text-zinc-400">
                {track.artist}
                {sleepConfig.mode === 'duration' && sleepRemainingMs > 0
                  ? ` · ${formatCountdown(sleepRemainingMs)}`
                  : ''}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onToggleFavorite}
            aria-label={isFavorite ? 'Bỏ yêu thích' : 'Yêu thích'}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
              isFavorite ? 'text-amber-400' : 'text-zinc-400'
            }`}
          >
            <Heart className={`h-[18px] w-[18px] ${isFavorite ? 'fill-amber-400' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Tạm dừng' : 'Phát'}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-zinc-950"
          >
            {isBuffering ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : isPlaying ? (
              <Pause className="h-5 w-5 fill-zinc-950" />
            ) : (
              <Play className="ml-0.5 h-5 w-5 fill-zinc-950" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            aria-label="Bài tiếp theo"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-zinc-200"
          >
            <SkipForward className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Desktop Docked Studio Audio Bar */}
      <footer className="fixed bottom-0 left-0 right-0 z-30 hidden h-[86px] border-t border-white/[0.08] bg-[#0D0D11]/95 px-6 backdrop-blur-xl lg:flex lg:items-center lg:gap-6">
        {/* Track Info */}
        <div className="flex w-[28%] min-w-0 items-center gap-3.5">
          <button
            type="button"
            onClick={onOpenNowPlaying}
            className="group relative h-14 w-14 shrink-0 overflow-hidden rounded-xl"
            aria-label="Mở màn hình đang phát"
          >
            <Artwork src={track.thumbnail} alt={track.title} className="h-full w-full" rounded="rounded-xl" />
          </button>
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={onOpenNowPlaying}
              className="block w-full truncate text-left text-sm font-semibold text-zinc-100 hover:text-amber-400 transition-colors"
            >
              {track.title}
            </button>
            <p className="mt-0.5 truncate text-xs text-zinc-400">{track.artist}</p>
          </div>
          <button
            type="button"
            onClick={onToggleFavorite}
            aria-label={isFavorite ? 'Bỏ yêu thích' : 'Yêu thích'}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
              isFavorite ? 'text-amber-400 hover:bg-amber-500/10' : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
            }`}
          >
            <Heart className={`h-4 w-4 ${isFavorite ? 'fill-amber-400' : ''}`} />
          </button>
        </div>

        {/* Center Transport & Scrub Bar */}
        <div className="flex flex-1 flex-col items-center gap-1.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onToggleShuffle}
              aria-label="Trộn bài"
              title="Trộn bài"
              className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                shuffle ? 'text-amber-400 bg-amber-500/10' : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
              }`}
            >
              <Shuffle className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onPrev}
              aria-label="Bài trước"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-200 hover:bg-white/[0.06]"
            >
              <SkipBack className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Tạm dừng' : 'Phát'}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-500 text-zinc-950 transition-transform hover:bg-amber-400 active:scale-95"
            >
              {isBuffering ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : isPlaying ? (
                <Pause className="h-5 w-5 fill-zinc-950" />
              ) : (
                <Play className="ml-0.5 h-5 w-5 fill-zinc-950" />
              )}
            </button>
            <button
              type="button"
              onClick={onNext}
              aria-label="Bài tiếp theo"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-200 hover:bg-white/[0.06]"
            >
              <SkipForward className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={onCycleRepeat}
              aria-label="Chế độ lặp lại"
              title="Lặp lại"
              className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                repeat !== 'off'
                  ? 'text-amber-400 bg-amber-500/10'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
              }`}
            >
              {repeat === 'one' ? <Repeat1 className="h-4 w-4" /> : <Repeat className="h-4 w-4" />}
            </button>
          </div>

          <div className="flex w-full max-w-xl items-center gap-3">
            <span className="w-10 text-right font-mono text-[11px] tabular-nums text-zinc-400">
              {formatTime(displayTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration > 0 ? duration : 100}
              step={0.5}
              value={Math.min(displayTime, duration > 0 ? duration : 100)}
              aria-label="Tua thời gian bài hát"
              onChange={(e) => setDraftSeek(Number(e.target.value))}
              onMouseUp={(e) => {
                const v = Number((e.target as HTMLInputElement).value);
                setDraftSeek(null);
                onSeek(v);
              }}
              onTouchEnd={(e) => {
                const v = Number((e.target as HTMLInputElement).value);
                setDraftSeek(null);
                onSeek(v);
              }}
              onKeyUp={(e) => {
                const v = Number((e.target as HTMLInputElement).value);
                setDraftSeek(null);
                onSeek(v);
              }}
              className="studio-slider flex-1"
            />
            <span className="w-10 font-mono text-[11px] tabular-nums text-zinc-400">
              {formatTime(duration)}
            </span>
          </div>
        </div>

        {/* Utility Controls */}
        <div className="flex w-[28%] items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={onOpenSleep}
            title="Hẹn giờ tắt"
            className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-2.5 text-xs font-medium transition-colors ${
              sleepConfig.mode !== 'off'
                ? 'bg-amber-500/15 text-amber-400'
                : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
            }`}
          >
            <Moon className="h-4 w-4" />
            {sleepConfig.mode === 'duration' && sleepRemainingMs > 0 && (
              <span className="font-mono tabular-nums">{formatCountdown(sleepRemainingMs)}</span>
            )}
            {sleepConfig.mode === 'end_of_track' && <span>Hết bài</span>}
          </button>

          <button
            type="button"
            onClick={onToggleVideo}
            title={showVideo ? 'Ẩn video (Chỉ âm thanh)' : 'Xem video MV nhỏ'}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
              showVideo
                ? 'bg-amber-500/15 text-amber-400'
                : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
            }`}
          >
            <Video className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onOpenNowPlaying}
            title="Lời bài hát & Hàng đợi"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100"
          >
            <ListMusic className="h-4 w-4" />
          </button>

          <div className="ml-1 flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Bật tiếng' : 'Tắt tiếng'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100"
            >
              {muted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={muted ? 0 : volume}
              aria-label="Âm lượng"
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              className="studio-slider w-20"
            />
          </div>
        </div>
      </footer>
    </>
  );
};
