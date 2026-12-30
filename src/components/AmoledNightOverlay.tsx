import React, { useEffect, useState } from 'react';
import { Moon, Pause, Play, SkipForward, X } from 'lucide-react';
import type { SleepTimerConfig, Track } from '../types';
import { formatCountdown } from '../utils/format';

interface AmoledNightOverlayProps {
  open: boolean;
  track: Track | null;
  isPlaying: boolean;
  sleepConfig: SleepTimerConfig;
  sleepRemainingMs: number;
  onClose: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
}

/**
 * Pure true-black (#000000) AMOLED bedside overlay with subtle pixel shift
 * to prevent screen burn-in while keeping audio active on HyperOS / iOS devices
 * that aggressively suspend background browser tabs when the screen locks.
 */
export const AmoledNightOverlay: React.FC<AmoledNightOverlayProps> = ({
  open,
  track,
  isPlaying,
  sleepConfig,
  sleepRemainingMs,
  onClose,
  onTogglePlay,
  onNext,
}) => {
  const [now, setNow] = useState(() => new Date());
  const [shift, setShift] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (!open) return;
    const t = window.setInterval(() => setNow(new Date()), 10000);
    // Gentle pixel shift every 60s to protect OLED panel from static burn-in
    const s = window.setInterval(() => {
      setShift({
        x: Math.round((Math.random() - 0.5) * 28),
        y: Math.round((Math.random() - 0.5) * 36),
      });
    }, 60000);
    return () => {
      window.clearInterval(t);
      window.clearInterval(s);
    };
  }, [open]);

  if (!open) return null;

  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col items-center justify-between bg-black px-6 py-[calc(32px+env(safe-area-inset-top,0px))] pb-[calc(32px+env(safe-area-inset-bottom,0px))] text-zinc-500 select-none"
      role="dialog"
      aria-label="Chế độ màn hình đen AMOLED"
    >
      <div className="flex w-full max-w-md items-center justify-between">
        <span className="text-xs text-zinc-700">Chế độ tối bảo vệ màn AMOLED</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Thoát chế độ đen"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-zinc-900 text-zinc-500 hover:border-zinc-700 hover:text-zinc-200"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div
        className="flex max-w-sm flex-col items-center text-center transition-transform duration-1000"
        style={{ transform: `translate(${shift.x}px, ${shift.y}px)` }}
      >
        <p className="font-mono text-7xl font-medium tracking-tight tabular-nums text-zinc-700/80 sm:text-8xl">
          {hh}:{mm}
        </p>

        {sleepConfig.mode === 'duration' && sleepRemainingMs > 0 && (
          <p className="mt-4 inline-flex items-center gap-1.5 font-mono text-xs tabular-nums text-amber-600/80">
            <Moon className="h-3.5 w-3.5" />
            <span>Tắt sau {formatCountdown(sleepRemainingMs)}</span>
          </p>
        )}

        {track && (
          <div className="mt-8">
            <p className="line-clamp-2 text-base font-medium text-zinc-500">{track.title}</p>
            <p className="mt-1 truncate text-xs text-zinc-700">{track.artist}</p>
          </div>
        )}

        <div className="mt-8 flex items-center gap-5">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Tạm dừng' : 'Phát'}
            className="flex h-14 w-14 items-center justify-center rounded-full border border-zinc-800 text-zinc-400 hover:border-amber-600/50 hover:text-amber-500"
          >
            {isPlaying ? <Pause className="h-6 w-6" /> : <Play className="ml-0.5 h-6 w-6" />}
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label="Bài tiếp theo"
            className="flex h-12 w-12 items-center justify-center rounded-full border border-zinc-900 text-zinc-500 hover:border-zinc-700 hover:text-zinc-300"
          >
            <SkipForward className="h-5 w-5" />
          </button>
        </div>
      </div>

      <p className="text-[11px] text-zinc-800">
        Gợi ý: bật chế độ này giúp nghe xuyên đêm trên HyperOS CN mà không bị ngắt nền và không hao pin màn hình.
      </p>
    </div>
  );
};
