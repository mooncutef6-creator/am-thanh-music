import React, { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import type { QualityTier, Track } from '../types';

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          height?: string | number;
          width?: string | number;
          videoId?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (event: { target: YTPlayer }) => void;
            onStateChange?: (event: { data: number; target: YTPlayer }) => void;
            onPlaybackQualityChange?: (event: { data: string; target: YTPlayer }) => void;
            onError?: (event: { data: number }) => void;
          };
        }
      ) => YTPlayer;
      PlayerState: {
        UNSTARTED: number;
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
        CUED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayer {
  loadVideoById: (opts: { videoId: string; suggestedQuality?: string }) => void;
  cueVideoById: (opts: { videoId: string; suggestedQuality?: string }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  getVolume: () => number;
  setPlaybackRate: (rate: number) => void;
  setPlaybackQuality: (quality: string) => void;
  setPlaybackQualityRange?: (minQuality: string, maxQuality: string) => void;
  getPlaybackQuality: () => string;
  getAvailableQualityLevels?: () => string[];
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

export interface AudioEngineHandle {
  play: () => void;
  pause: () => void;
  seekTo: (sec: number) => void;
  setVolume: (vol: number) => void;
  setPlaybackRate: (rate: number) => void;
}

interface AudioEngineProps {
  track: Track | null;
  volume: number; // 0..100
  fadeMultiplier: number; // 0..1 for sleep timer fade out
  playbackRate: number;
  qualityTier: QualityTier;
  showVideo: boolean;
  onReady?: () => void;
  onStateChange: (state: 'playing' | 'paused' | 'buffering' | 'ended' | 'idle') => void;
  onProgress: (currentSec: number, durationSec: number) => void;
  onQualityChange?: (activeQuality: string) => void;
  onError: (code: number) => void;
  onMediaNext: () => void;
  onMediaPrev: () => void;
}

const QUALITY_MAP: Record<QualityTier, string> = {
  // hd1080/highres prompts YouTube to negotiate its highest-bitrate audio track (Opus 251 / AAC 140+)
  max: 'hd1080',
  balanced: 'large',
  saver: 'small',
};

/**
 * Generates a tiny 1-second silent PCM WAV blob URL once.
 * Keeps a native HTML5 <audio> session active alongside the YouTube iframe
 * so mobile OS notification shades, HyperIsland, and Bluetooth headsets stay bound to this app.
 */
let cachedSilentWavUrl: string | null = null;
function getSilentWavUrl(): string {
  if (cachedSilentWavUrl) return cachedSilentWavUrl;
  const sampleRate = 8000;
  const numSamples = sampleRate; // 1 second
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  const blob = new Blob([buffer], { type: 'audio/wav' });
  cachedSilentWavUrl = URL.createObjectURL(blob);
  return cachedSilentWavUrl;
}

function requestPreferredQuality(player: YTPlayer, tier: QualityTier) {
  const target = QUALITY_MAP[tier];
  try {
    player.setPlaybackQuality(target);
  } catch {
    // Deprecated on some browsers; viewport sizing + suggestedQuality handle ABR
  }
  try {
    if (tier === 'max' && typeof player.setPlaybackQualityRange === 'function') {
      player.setPlaybackQualityRange('hd720', 'highres');
    } else if (tier === 'balanced' && typeof player.setPlaybackQualityRange === 'function') {
      player.setPlaybackQualityRange('medium', 'hd720');
    }
  } catch {
    // Ignore unsupported method
  }
}

let ytApiPromise: Promise<void> | null = null;
function loadYouTubeApi(): Promise<void> {
  if (typeof window !== 'undefined' && window.YT && window.YT.Player) {
    return Promise.resolve();
  }
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prev) prev();
      resolve();
    };
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      document.head.appendChild(script);
    }
  });
  return ytApiPromise;
}

export const AudioEngine = forwardRef<AudioEngineHandle, AudioEngineProps>(
  (
    {
      track,
      volume,
      fadeMultiplier,
      playbackRate,
      qualityTier,
      showVideo,
      onReady,
      onStateChange,
      onProgress,
      onQualityChange,
      onError,
      onMediaNext,
      onMediaPrev,
    },
    ref
  ) => {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const keepAliveAudioRef = useRef<HTMLAudioElement | null>(null);
    const playerRef = useRef<YTPlayer | null>(null);
    const readyRef = useRef(false);
    const loadedIdRef = useRef<string | null>(null);
    const userWantsPlayRef = useRef(false);
    const bgRetryCountRef = useRef(0);
    const callbacksRef = useRef({
      onStateChange,
      onProgress,
      onQualityChange,
      onError,
      onReady,
      onMediaNext,
      onMediaPrev,
    });
    const latestVolRef = useRef({ volume, fadeMultiplier });
    const latestRateRef = useRef(playbackRate);
    const latestQualityRef = useRef(qualityTier);
    const pendingTrackRef = useRef<Track | null>(null);

    callbacksRef.current = {
      onStateChange,
      onProgress,
      onQualityChange,
      onError,
      onReady,
      onMediaNext,
      onMediaPrev,
    };
    latestVolRef.current = { volume, fadeMultiplier };
    latestRateRef.current = playbackRate;
    latestQualityRef.current = qualityTier;

    const startKeepAlive = () => {
      const el = keepAliveAudioRef.current;
      if (!el) return;
      if (!el.src) {
        el.src = getSilentWavUrl();
      }
      el.volume = 0.001;
      void el.play().catch(() => {});
    };

    const stopKeepAlive = () => {
      const el = keepAliveAudioRef.current;
      if (!el) return;
      try {
        el.pause();
      } catch {
        // Ignore
      }
    };

    useImperativeHandle(ref, () => ({
      play: () => {
        userWantsPlayRef.current = true;
        bgRetryCountRef.current = 0;
        startKeepAlive();
        if (readyRef.current && playerRef.current) {
          playerRef.current.playVideo();
        }
      },
      pause: () => {
        userWantsPlayRef.current = false;
        stopKeepAlive();
        if (readyRef.current && playerRef.current) {
          playerRef.current.pauseVideo();
        }
      },
      seekTo: (sec: number) => {
        if (readyRef.current && playerRef.current) {
          playerRef.current.seekTo(Math.max(0, sec), true);
        }
      },
      setVolume: (vol: number) => {
        if (readyRef.current && playerRef.current) {
          playerRef.current.setVolume(Math.round(Math.max(0, Math.min(100, vol))));
        }
      },
      setPlaybackRate: (rate: number) => {
        if (readyRef.current && playerRef.current) {
          try {
            playerRef.current.setPlaybackRate(rate);
          } catch {
            // Some videos lock playback rate
          }
        }
      },
    }));

    // Initialize YouTube IFrame API once
    useEffect(() => {
      let disposed = false;
      void loadYouTubeApi().then(() => {
        if (disposed || !mountRef.current || !window.YT) return;
        const playerDiv = document.createElement('div');
        mountRef.current.innerHTML = '';
        mountRef.current.appendChild(playerDiv);

        playerRef.current = new window.YT.Player(playerDiv, {
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 1,
            controls: 1,
            disablekb: 1,
            fs: 0,
            hl: 'vi',
            iv_load_policy: 3,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: (e) => {
              readyRef.current = true;
              const effVol = latestVolRef.current.volume * latestVolRef.current.fadeMultiplier;
              e.target.setVolume(Math.round(Math.max(0, Math.min(100, effVol))));
              if (pendingTrackRef.current) {
                const t = pendingTrackRef.current;
                pendingTrackRef.current = null;
                loadedIdRef.current = t.id;
                userWantsPlayRef.current = true;
                startKeepAlive();
                e.target.loadVideoById({
                  videoId: t.id,
                  suggestedQuality: QUALITY_MAP[latestQualityRef.current],
                });
                requestPreferredQuality(e.target, latestQualityRef.current);
              }
              callbacksRef.current.onReady?.();
            },
            onPlaybackQualityChange: (e) => {
              callbacksRef.current.onQualityChange?.(e.data || 'default');
            },
            onStateChange: (e) => {
              const s = e.data;
              if (s === 1) {
                userWantsPlayRef.current = true;
                bgRetryCountRef.current = 0;
                startKeepAlive();
                callbacksRef.current.onStateChange('playing');
                requestPreferredQuality(e.target, latestQualityRef.current);
                try {
                  e.target.setPlaybackRate(latestRateRef.current);
                  const activeQ = e.target.getPlaybackQuality?.();
                  if (activeQ) callbacksRef.current.onQualityChange?.(activeQ);
                } catch {
                  // Ignore unsupported controls
                }
                if ('mediaSession' in navigator) {
                  navigator.mediaSession.playbackState = 'playing';
                }
              } else if (s === 2) {
                // If page was backgrounded/locked and the user did NOT click pause,
                // attempt gentle background resume (works on Brave / Firefox / Desktop site mode)
                if (
                  document.visibilityState === 'hidden' &&
                  userWantsPlayRef.current &&
                  bgRetryCountRef.current < 2
                ) {
                  bgRetryCountRef.current += 1;
                  window.setTimeout(() => {
                    if (userWantsPlayRef.current && playerRef.current) {
                      try {
                        startKeepAlive();
                        playerRef.current.playVideo();
                      } catch {
                        // Browser blocked background resume
                      }
                    }
                  }, 180);
                  return;
                }
                stopKeepAlive();
                callbacksRef.current.onStateChange('paused');
                if ('mediaSession' in navigator) {
                  navigator.mediaSession.playbackState = 'paused';
                }
              } else if (s === 3) {
                callbacksRef.current.onStateChange('buffering');
              } else if (s === 0) {
                callbacksRef.current.onStateChange('ended');
              } else if (s === 5) {
                requestPreferredQuality(e.target, latestQualityRef.current);
              }
            },
            onError: (e) => {
              callbacksRef.current.onError(e.data);
            },
          },
        });
      });

      return () => {
        disposed = true;
        stopKeepAlive();
        try {
          playerRef.current?.destroy();
        } catch {
          // Ignore teardown errors
        }
        playerRef.current = null;
        readyRef.current = false;
      };
    }, []);

    // Load new track when track.id changes
    useEffect(() => {
      if (!track) return;
      if (loadedIdRef.current === track.id) return;
      userWantsPlayRef.current = true;
      bgRetryCountRef.current = 0;
      startKeepAlive();
      if (readyRef.current && playerRef.current) {
        loadedIdRef.current = track.id;
        playerRef.current.loadVideoById({
          videoId: track.id,
          suggestedQuality: QUALITY_MAP[latestQualityRef.current],
        });
        requestPreferredQuality(playerRef.current, latestQualityRef.current);
      } else {
        pendingTrackRef.current = track;
      }
    }, [track]);

    // Nudge resume on visibility hidden if browser supports background audio (e.g. Brave / Firefox)
    useEffect(() => {
      const onVisibility = () => {
        if (document.visibilityState === 'hidden' && userWantsPlayRef.current) {
          startKeepAlive();
        } else if (document.visibilityState === 'visible' && userWantsPlayRef.current && playerRef.current) {
          bgRetryCountRef.current = 0;
          try {
            if (playerRef.current.getPlayerState?.() === 2) {
              playerRef.current.playVideo();
            }
          } catch {
            // Ignore
          }
        }
      };
      document.addEventListener('visibilitychange', onVisibility);
      return () => document.removeEventListener('visibilitychange', onVisibility);
    }, []);

    // Sync volume + sleep fade-out multiplier
    useEffect(() => {
      if (!readyRef.current || !playerRef.current) return;
      const eff = Math.round(Math.max(0, Math.min(100, volume * fadeMultiplier)));
      playerRef.current.setVolume(eff);
    }, [volume, fadeMultiplier]);

    // Sync playback rate
    useEffect(() => {
      if (!readyRef.current || !playerRef.current) return;
      try {
        playerRef.current.setPlaybackRate(playbackRate);
      } catch {
        // Ignore
      }
    }, [playbackRate]);

    // Sync quality tier preference
    useEffect(() => {
      if (!readyRef.current || !playerRef.current) return;
      requestPreferredQuality(playerRef.current, qualityTier);
    }, [qualityTier]);

    // Poll progress cleanly while active
    useEffect(() => {
      const timer = window.setInterval(() => {
        if (!readyRef.current || !playerRef.current) return;
        const cur = playerRef.current.getCurrentTime?.() || 0;
        const dur = playerRef.current.getDuration?.() || 0;
        callbacksRef.current.onProgress(cur, dur);
        if (
          'mediaSession' in navigator &&
          dur > 0 &&
          Number.isFinite(dur) &&
          Number.isFinite(cur) &&
          'setPositionState' in navigator.mediaSession
        ) {
          try {
            navigator.mediaSession.setPositionState({
              duration: dur,
              playbackRate: latestRateRef.current,
              position: Math.max(0, Math.min(cur, dur)),
            });
          } catch {
            // Safari/older browsers can throw on invalid position
          }
        }
      }, 350);
      return () => window.clearInterval(timer);
    }, []);

    // Wire Media Session API (Lock screen metadata, Bluetooth headset, car audio controls)
    useEffect(() => {
      if (!('mediaSession' in navigator)) return;
      if (track) {
        try {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: track.title,
            artist: track.artist,
            album: track.album || 'Âm Thanh · YouTube Audio',
            artwork: [
              { src: track.thumbnail, sizes: '512x512', type: 'image/jpeg' },
              { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            ],
          });
        } catch {
          // Ignore
        }
      }

      const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler) => {
        try {
          navigator.mediaSession.setActionHandler(action, handler);
        } catch {
          // Unsupported action
        }
      };

      safeSet('play', () => {
        userWantsPlayRef.current = true;
        startKeepAlive();
        playerRef.current?.playVideo();
      });
      safeSet('pause', () => {
        userWantsPlayRef.current = false;
        stopKeepAlive();
        playerRef.current?.pauseVideo();
      });
      safeSet('stop', () => {
        userWantsPlayRef.current = false;
        stopKeepAlive();
        playerRef.current?.pauseVideo();
      });
      safeSet('previoustrack', () => callbacksRef.current.onMediaPrev());
      safeSet('nexttrack', () => callbacksRef.current.onMediaNext());
      safeSet('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          playerRef.current?.seekTo(details.seekTime, true);
        }
      });
      safeSet('seekbackward', (details) => {
        const cur = playerRef.current?.getCurrentTime() || 0;
        playerRef.current?.seekTo(Math.max(0, cur - (details.seekOffset || 10)), true);
      });
      safeSet('seekforward', (details) => {
        const cur = playerRef.current?.getCurrentTime() || 0;
        playerRef.current?.seekTo(cur + (details.seekOffset || 10), true);
      });
    }, [track]);

    // CRITICAL FOR AUDIO QUALITY:
    // Off-screen player stays sized at 1280x720 (instead of 320x180) so YouTube's ABR
    // algorithm never clamps down to 240p/360p tiers and delivers its highest Opus/AAC audio bitrate.
    // When "Xem MV nhỏ" is toggled on, reveal the exact same DOM node without reloading playback.
    const hiddenSize =
      qualityTier === 'max'
        ? 'h-[720px] w-[1280px]'
        : qualityTier === 'balanced'
        ? 'h-[480px] w-[854px]'
        : 'h-[240px] w-[426px]';

    return (
      <>
        {/* Silent native audio element keeps OS media controls & background session alive */}
        <audio ref={keepAliveAudioRef} loop playsInline preload="auto" className="hidden" aria-hidden="true" />
        <div
          className={
            showVideo && track
              ? 'fixed bottom-[calc(132px+env(safe-area-inset-bottom,0px))] right-4 z-30 aspect-video w-64 overflow-hidden rounded-xl border border-white/15 bg-black shadow-2xl sm:w-80 lg:bottom-28 lg:right-6'
              : `pointer-events-none fixed -left-[9999px] top-0 overflow-hidden opacity-0 ${hiddenSize}`
          }
          aria-hidden={!showVideo}
        >
          <div ref={mountRef} className="h-full w-full" />
        </div>
      </>
    );
  }
);

AudioEngine.displayName = 'AudioEngine';
