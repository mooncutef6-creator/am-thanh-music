import React, { useState } from 'react';
import { Check, FolderPlus, Link2, Loader2, X } from 'lucide-react';
import type { Playlist, Track } from '../types';
import { Artwork } from './Artwork';

interface PlaylistModalProps {
  open: boolean;
  onClose: () => void;
  trackToAdd: Track | null;
  playlists: Playlist[];
  onCreatePlaylist: (name: string, firstTrack?: Track) => void;
  onToggleTrackInPlaylist: (playlistId: string, track: Track) => void;
  onImportYouTubePlaylist?: (url: string) => Promise<void>;
}

export const PlaylistModal: React.FC<PlaylistModalProps> = ({
  open,
  onClose,
  trackToAdd,
  playlists,
  onCreatePlaylist,
  onToggleTrackInPlaylist,
  onImportYouTubePlaylist,
}) => {
  const [newName, setNewName] = useState('');
  const [importUrl, setImportUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  if (!open) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onCreatePlaylist(trimmed, trackToAdd || undefined);
    setNewName('');
    if (trackToAdd) onClose();
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onImportYouTubePlaylist || !importUrl.trim()) return;
    setImporting(true);
    setImportError(null);
    try {
      await onImportYouTubePlaylist(importUrl.trim());
      setImportUrl('');
      onClose();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Không thể nhập danh sách.');
    } finally {
      setImporting(false);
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
          <h2 className="text-lg font-semibold text-zinc-100">
            {trackToAdd ? 'Thêm vào danh sách' : 'Tạo danh sách phát'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {trackToAdd && (
          <div className="mt-4 flex items-center gap-3 border-b border-white/[0.07] pb-4">
            <Artwork src={trackToAdd.thumbnail} alt={trackToAdd.title} className="h-11 w-11 shrink-0" rounded="rounded-lg" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-zinc-100">{trackToAdd.title}</p>
              <p className="truncate text-xs text-zinc-400">{trackToAdd.artist}</p>
            </div>
          </div>
        )}

        <form onSubmit={handleCreate} className="mt-4 flex items-center gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            maxLength={60}
            placeholder="Tên danh sách mới (VD: Nghe trước khi ngủ)"
            className="h-11 flex-1 rounded-xl border border-white/10 bg-[#0D0D11] px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/60 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!newName.trim()}
            className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-sm font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-40"
          >
            <FolderPlus className="h-4 w-4" />
            <span>Tạo</span>
          </button>
        </form>

        {trackToAdd && playlists.length > 0 && (
          <div className="mt-4 max-h-60 space-y-1 overflow-y-auto pr-1">
            {playlists.map((pl) => {
              const exists = pl.tracks.some((t) => t.id === trackToAdd.id);
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => onToggleTrackInPlaylist(pl.id, trackToAdd)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left transition-colors ${
                    exists ? 'bg-amber-500/10 text-amber-200' : 'hover:bg-white/[0.06] text-zinc-200'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{pl.name}</p>
                    <p className="text-xs text-zinc-400 tabular-nums">{pl.tracks.length} bài hát</p>
                  </div>
                  <div
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
                      exists ? 'border-amber-500 bg-amber-500 text-zinc-950' : 'border-white/20'
                    }`}
                  >
                    {exists && <Check className="h-4 w-4" />}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {!trackToAdd && onImportYouTubePlaylist && (
          <form onSubmit={handleImport} className="mt-5 border-t border-white/[0.07] pt-4">
            <label className="flex items-center gap-2 text-xs font-medium text-zinc-300">
              <Link2 className="h-3.5 w-3.5 text-amber-400" />
              <span>Nhập danh sách phát có sẵn từ YouTube</span>
            </label>
            <div className="mt-2 flex items-center gap-2">
              <input
                type="url"
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
                placeholder="https://youtube.com/playlist?list=..."
                className="h-11 flex-1 rounded-xl border border-white/10 bg-[#0D0D11] px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={importing || !importUrl.trim()}
                className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-white/10 px-4 text-sm font-medium text-zinc-100 hover:bg-white/15 disabled:opacity-40"
              >
                {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Nhập'}
              </button>
            </div>
            {importError && <p className="mt-2 text-xs text-red-400">{importError}</p>}
          </form>
        )}
      </div>
    </div>
  );
};
