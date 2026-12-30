import React from 'react';
import { Heart, ListPlus, Play, Pause, PlusCircle, Trash2 } from 'lucide-react';
import type { Track } from '../types';
import { Artwork } from './Artwork';

interface TrackRowProps {
  track: Track;
  index?: number;
  isCurrent: boolean;
  isPlaying: boolean;
  isFavorite: boolean;
  onPlay: () => void;
  onToggleFavorite: () => void;
  onAddToPlaylist: () => void;
  onPlayNext?: () => void;
  onRemove?: () => void;
}

export const TrackRow: React.FC<TrackRowProps> = ({
  track,
  index,
  isCurrent,
  isPlaying,
  isFavorite,
  onPlay,
  onToggleFavorite,
  onAddToPlaylist,
  onPlayNext,
  onRemove,
}) => {
  return (
    <div
      className={`group flex min-h-[64px] items-center gap-3 rounded-xl px-2.5 py-2 transition-colors ${
        isCurrent ? 'bg-white/[0.06]' : 'hover:bg-white/[0.04]'
      }`}
    >
      <button
        type="button"
        onClick={onPlay}
        className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 rounded-lg"
        aria-label={`Phát ${track.title}`}
      >
        {typeof index === 'number' && (
          <span className="hidden w-6 shrink-0 text-center font-mono text-xs tabular-nums text-zinc-500 sm:block">
            {isCurrent && isPlaying ? (
              <span className="inline-flex h-3.5 items-end justify-center gap-[2px]" aria-hidden="true">
                <span className="h-3.5 w-[2px] rounded-full bg-amber-400 animate-eq-1" />
                <span className="h-3.5 w-[2px] rounded-full bg-amber-400 animate-eq-2" />
                <span className="h-3.5 w-[2px] rounded-full bg-amber-400 animate-eq-3" />
              </span>
            ) : (
              String(index + 1).padStart(2, '0')
            )}
          </span>
        )}

        <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg">
          <Artwork src={track.thumbnail} alt={track.title} className="h-full w-full" rounded="rounded-lg" />
          <div
            className={`absolute inset-0 flex items-center justify-center bg-black/45 transition-opacity ${
              isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            }`}
          >
            {isCurrent && isPlaying ? (
              <Pause className="h-4 w-4 fill-amber-400 text-amber-400" />
            ) : (
              <Play className="h-4 w-4 fill-white text-white ml-0.5" />
            )}
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <p
            className={`truncate text-[15px] font-medium leading-snug ${
              isCurrent ? 'text-amber-400' : 'text-zinc-100'
            }`}
          >
            {track.title}
          </p>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-zinc-400">
            <span className="truncate">{track.artist}</span>
            {track.duration && (
              <>
                <span aria-hidden="true">·</span>
                <span className="shrink-0 font-mono tabular-nums">{track.duration}</span>
              </>
            )}
            {track.published && (
              <>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span className="hidden shrink-0 sm:inline">{track.published}</span>
              </>
            )}
          </p>
        </div>
      </button>

      <div className="flex shrink-0 items-center">
        <button
          type="button"
          onClick={onToggleFavorite}
          aria-label={isFavorite ? 'Bỏ yêu thích' : 'Thêm vào yêu thích'}
          title={isFavorite ? 'Bỏ yêu thích' : 'Yêu thích'}
          className={`flex h-10 w-10 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 ${
            isFavorite ? 'text-amber-400 hover:bg-amber-500/10' : 'text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200'
          }`}
        >
          <Heart className={`h-[18px] w-[18px] ${isFavorite ? 'fill-amber-400' : ''}`} />
        </button>

        {onPlayNext && (
          <button
            type="button"
            onClick={onPlayNext}
            aria-label="Phát tiếp theo"
            title="Phát tiếp theo"
            className="hidden h-10 w-10 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 sm:flex"
          >
            <PlusCircle className="h-[18px] w-[18px]" />
          </button>
        )}

        <button
          type="button"
          onClick={onAddToPlaylist}
          aria-label="Thêm vào danh sách phát"
          title="Thêm vào danh sách phát"
          className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
        >
          <ListPlus className="h-[18px] w-[18px]" />
        </button>

        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label="Xóa khỏi danh sách"
            title="Xóa khỏi danh sách"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-red-500/10 hover:text-red-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
          >
            <Trash2 className="h-[16px] w-[16px]" />
          </button>
        )}
      </div>
    </div>
  );
};
