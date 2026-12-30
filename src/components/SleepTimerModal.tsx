import React, { useState } from 'react';
import { Moon, Timer, X } from 'lucide-react';
import type { SleepTimerConfig } from '../types';
import { formatCountdown } from '../utils/format';

interface SleepTimerModalProps {
  open: boolean;
  onClose: () => void;
  config: SleepTimerConfig;
  remainingMs: number;
  onSetDuration: (minutes: number, fadeOut: boolean) => void;
  onSetEndOfTrack: (fadeOut: boolean) => void;
  onClear: () => void;
  onToggleFadeOut: (fadeOut: boolean) => void;
}

const PRESETS = [5, 10, 15, 30, 45, 60, 90, 120];

export const SleepTimerModal: React.FC<SleepTimerModalProps> = ({
  open,
  onClose,
  config,
  remainingMs,
  onSetDuration,
  onSetEndOfTrack,
  onClear,
  onToggleFadeOut,
}) => {
  const [customMin, setCustomMin] = useState('20');
  if (!open) return null;

  const applyCustom = () => {
    const val = Number(customMin);
    if (Number.isFinite(val) && val >= 1 && val <= 480) {
      onSetDuration(Math.round(val), config.fadeOut);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl border border-white/10 bg-[#131318] p-6 pb-8 sm:rounded-2xl sm:pb-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/15 sm:hidden" />

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Moon className="h-5 w-5 text-amber-400" />
            <h2 className="text-lg font-semibold text-zinc-100">Hẹn giờ tắt nhạc</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {config.mode !== 'off' && (
          <div className="mt-4 flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <Timer className="h-4 w-4 text-amber-400" />
              <span className="text-sm text-amber-100">
                {config.mode === 'end_of_track' ? (
                  'Sẽ tắt khi hết bài hiện tại'
                ) : (
                  <>
                    Tự động tắt sau{' '}
                    <strong className="font-mono tabular-nums text-amber-400">
                      {formatCountdown(remainingMs)}
                    </strong>
                  </>
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={onClear}
              className="whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
            >
              Hủy
            </button>
          </div>
        )}

        <div className="mt-5 grid grid-cols-4 gap-2">
          {PRESETS.map((min) => {
            const active = config.mode === 'duration' && config.durationMinutes === min;
            return (
              <button
                key={min}
                type="button"
                onClick={() => {
                  onSetDuration(min, config.fadeOut);
                  onClose();
                }}
                className={`h-11 rounded-xl font-mono text-sm font-medium tabular-nums transition-colors ${
                  active
                    ? 'bg-amber-500 text-zinc-950'
                    : 'bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1]'
                }`}
              >
                {min >= 60 ? `${min / 60} giờ` : `${min}p`}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            onSetEndOfTrack(config.fadeOut);
            onClose();
          }}
          className={`mt-2.5 h-11 w-full rounded-xl text-sm font-medium transition-colors ${
            config.mode === 'end_of_track'
              ? 'bg-amber-500 text-zinc-950'
              : 'bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1]'
          }`}
        >
          Tắt khi hết bài hiện tại
        </button>

        <div className="mt-4 flex items-center gap-2">
          <input
            type="number"
            min={1}
            max={480}
            value={customMin}
            onChange={(e) => setCustomMin(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') applyCustom();
            }}
            placeholder="Số phút tùy chỉnh (1–480)"
            className="h-11 flex-1 rounded-xl border border-white/10 bg-[#0D0D11] px-3.5 font-mono text-sm tabular-nums text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/60 focus:outline-none"
          />
          <button
            type="button"
            onClick={applyCustom}
            className="h-11 shrink-0 rounded-xl bg-white/10 px-4 text-sm font-medium text-zinc-100 hover:bg-white/15"
          >
            Đặt phút
          </button>
        </div>

        <label className="mt-5 flex cursor-pointer items-center justify-between border-t border-white/[0.07] pt-4">
          <div>
            <p className="text-sm font-medium text-zinc-100">Giảm dần âm lượng trước khi tắt</p>
            <p className="text-xs text-zinc-400">Hạ nhỏ êm ái trong 15 giây cuối để không giật mình</p>
          </div>
          <input
            type="checkbox"
            checked={config.fadeOut}
            onChange={(e) => onToggleFadeOut(e.target.checked)}
            className="h-5 w-5 rounded accent-amber-500"
          />
        </label>
      </div>
    </div>
  );
};
