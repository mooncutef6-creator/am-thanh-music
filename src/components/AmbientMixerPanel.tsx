import React from 'react';
import { CloudRain, Flame, Waves, Wind } from 'lucide-react';
import type { AmbientKey } from '../types';

interface AmbientMixerPanelProps {
  levels: Record<AmbientKey, number>;
  onChange: (key: AmbientKey, value: number) => void;
  onStopAll: () => void;
}

const CHANNELS: { key: AmbientKey; label: string; desc: string; icon: React.ReactNode }[] = [
  { key: 'rain', label: 'Tiếng mưa rơi', desc: 'Dịu mắt, dễ ngủ', icon: <CloudRain className="h-4 w-4" /> },
  { key: 'brown', label: 'Brown Noise', desc: 'Tập trung sâu, chặn ồn', icon: <Wind className="h-4 w-4" /> },
  { key: 'ocean', label: 'Sóng biển đêm', desc: 'Nhịp thở thư giãn', icon: <Waves className="h-4 w-4" /> },
  { key: 'fire', label: 'Lửa trại ấm', desc: 'Tách tách nhẹ nhàng', icon: <Flame className="h-4 w-4" /> },
];

export const AmbientMixerPanel: React.FC<AmbientMixerPanelProps> = ({ levels, onChange, onStopAll }) => {
  const anyActive = Object.values(levels).some((v) => v > 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-zinc-100">Âm thanh nền trộn kèm</h3>
          <p className="text-xs text-zinc-400">Nghe song song với nhạc YouTube — không tốn dung lượng mạng</p>
        </div>
        {anyActive && (
          <button
            type="button"
            onClick={onStopAll}
            className="whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium text-amber-400 hover:bg-amber-500/10"
          >
            Tắt tất cả
          </button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {CHANNELS.map((ch) => {
          const val = levels[ch.key];
          const active = val > 0;
          return (
            <div
              key={ch.key}
              className={`rounded-xl border px-3.5 py-3 transition-colors ${
                active
                  ? 'border-amber-500/35 bg-amber-500/[0.06]'
                  : 'border-white/[0.07] bg-white/[0.02]'
              }`}
            >
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => onChange(ch.key, active ? 0 : 0.4)}
                  className="flex items-center gap-2 text-left"
                >
                  <span className={active ? 'text-amber-400' : 'text-zinc-400'}>{ch.icon}</span>
                  <div>
                    <p className="text-sm font-medium text-zinc-100">{ch.label}</p>
                    <p className="text-[11px] text-zinc-500">{ch.desc}</p>
                  </div>
                </button>
                <span className="font-mono text-xs tabular-nums text-zinc-400">
                  {Math.round(val * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={val}
                aria-label={`Âm lượng ${ch.label}`}
                onChange={(e) => onChange(ch.key, Number(e.target.value))}
                className="studio-slider mt-3 w-full"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
};
