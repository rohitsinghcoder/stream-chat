import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import Hls from "hls.js";
import {
  Check,
  ChevronDown,
  FolderOpen,
  Lock,
  Maximize,
  Minimize,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  BufferingPolicy,
  ParticipantRole,
  RoomPlaybackState,
  SyncStatus,
} from "../../shared/types";
import { formatTimecode } from "../lib/format";

interface SyncedPlayerProps {
  roomState: RoomPlaybackState;
  role: ParticipantRole;
  rttMs: number;
  lastActionNotice: string;
  computeExpectedTime: (state: RoomPlaybackState | null) => number;
  onHostPlay: (mediaTime: number) => void;
  onHostPause: (mediaTime: number) => void;
  onHostSeek: (mediaTime: number) => void;
  onHostRate: (rate: number, mediaTime: number) => void;
  onHostPolicy: (policy: BufferingPolicy) => void;
  onTelemetry: (payload: {
    rttMs: number;
    driftMs: number;
    syncStatus: SyncStatus;
    buffering: boolean;
  }) => void;
  onMediaTimeUpdate?: (timeSec: number) => void;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export function SyncedPlayer({
  roomState,
  role,
  rttMs,
  lastActionNotice,
  computeExpectedTime,
  onHostPlay,
  onHostPause,
  onHostSeek,
  onHostRate,
  onHostPolicy,
  onTelemetry,
  onMediaTimeUpdate,
}: SyncedPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const localFileInputRef = useRef<HTMLInputElement | null>(null);
  const scrubTrackRef = useRef<HTMLDivElement | null>(null);
  const volumeTrackRef = useRef<HTMLDivElement | null>(null);
  const speedMenuRef = useRef<HTMLDivElement | null>(null);

  const [localObjectUrl, setLocalObjectUrl] = useState<string>("");
  const [localFileName, setLocalFileName] = useState<string>("");
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [bufferedPct, setBufferedPct] = useState<number>(0);
  const [volume, setVolume] = useState<number>(0.9);
  const [muted, setMuted] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [needsInteraction, setNeedsInteraction] = useState<boolean>(false);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("synced");
  const [driftMs, setDriftMs] = useState<number>(0);
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);
  const [scrubValue, setScrubValue] = useState<number>(0);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPct, setHoverPct] = useState<number>(0);
  const [speedMenuOpen, setSpeedMenuOpen] = useState<boolean>(false);
  const [centerFlash, setCenterFlash] = useState<"play" | "pause" | null>(null);
  const [mediaError, setMediaError] = useState<string>("");
  const [isMobileLandscape, setIsMobileLandscape] = useState<boolean>(false);
  const [controlsVisible, setControlsVisible] = useState<boolean>(true);

  const isHost = role === "host";
  const isLocalSyncMode = roomState.sourceType === "local-sync";
  const effectiveSrc = isLocalSyncMode ? localObjectUrl : roomState.videoUrl;
  const isImmersive = isFullscreen || isMobileLandscape;

  const lastTelemetryRef = useRef<number>(0);
  const flashTimerRef = useRef<number | null>(null);
  const hideControlsTimerRef = useRef<number | null>(null);
  const roomStateRef = useRef(roomState);
  roomStateRef.current = roomState;

  // Close speed menu on outside click
  useEffect(() => {
    if (!speedMenuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (speedMenuRef.current && !speedMenuRef.current.contains(e.target as Node)) {
        setSpeedMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, [speedMenuOpen]);

  // Reset local file & timers on video switch
  useEffect(() => {
    setLocalObjectUrl("");
    setLocalFileName("");
    setMediaError("");
    setCurrentTime(0);
    setDuration(0);
    setBufferedPct(0);
  }, [roomState.videoId]);

  useEffect(() => {
    return () => {
      if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    };
  }, [localObjectUrl]);

  // Attach MP4/WebM or HLS source to <video>
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    if (!effectiveSrc) {
      video.removeAttribute("src");
      video.load();
      return;
    }

    setMediaError("");
    const isHls = /\.m3u8(\?|$)/i.test(effectiveSrc);

    if (isHls && Hls.isSupported()) {
      const hls = new Hls({ lowLatencyMode: true, maxBufferLength: 20 });
      hls.loadSource(effectiveSrc);
      hls.attachMedia(video);
      hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (data.fatal) {
          setMediaError("Stream source failed to load. Check the video link or codec.");
        }
      });
      hlsRef.current = hls;
    } else {
      video.src = effectiveSrc;
      video.load();
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [effectiveSrc]);

  // Apply local volume & mute independently per viewer
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = muted ? 0 : volume;
    video.muted = muted;
  }, [volume, muted]);

  // Fullscreen & mobile horizontal landscape listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    const checkLandscape = () => {
      setIsMobileLandscape(window.innerWidth > window.innerHeight && window.innerHeight <= 540);
    };
    checkLandscape();
    document.addEventListener("fullscreenchange", onFsChange);
    window.addEventListener("resize", checkLandscape);
    window.addEventListener("orientationchange", checkLandscape);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      window.removeEventListener("resize", checkLandscape);
      window.removeEventListener("orientationchange", checkLandscape);
    };
  }, []);

  // Auto-hide controls after 2.8s of inactivity in fullscreen or horizontal mobile mode while playing
  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
    if (
      (isFullscreen || isMobileLandscape) &&
      roomStateRef.current.isPlaying &&
      !roomStateRef.current.pausedForBuffer &&
      !isScrubbing &&
      !speedMenuOpen
    ) {
      hideControlsTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 2800);
    }
  }, [isFullscreen, isMobileLandscape, isScrubbing, speedMenuOpen]);

  useEffect(() => {
    if (!isImmersive || !roomState.isPlaying || roomState.pausedForBuffer || isScrubbing || speedMenuOpen) {
      setControlsVisible(true);
      if (hideControlsTimerRef.current) {
        window.clearTimeout(hideControlsTimerRef.current);
        hideControlsTimerRef.current = null;
      }
      return;
    }
    revealControls();
    return () => {
      if (hideControlsTimerRef.current) {
        window.clearTimeout(hideControlsTimerRef.current);
        hideControlsTimerRef.current = null;
      }
    };
  }, [isImmersive, roomState.isPlaying, roomState.pausedForBuffer, isScrubbing, speedMenuOpen, revealControls]);

  const triggerCenterFlash = useCallback((kind: "play" | "pause") => {
    setCenterFlash(kind);
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setCenterFlash(null), 420);
  }, []);

  const attemptPlay = useCallback(async (video: HTMLVideoElement) => {
    try {
      await video.play();
      setNeedsInteraction(false);
    } catch (err) {
      if (err instanceof DOMException && err.name === "NotAllowedError") {
        setNeedsInteraction(true);
      }
    }
  }, []);

  // Immediate sync response whenever authoritative roomState updates
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !effectiveSrc) return;

    const targetTime = computeExpectedTime(roomState);
    const shouldPlay = roomState.isPlaying && !roomState.pausedForBuffer;

    if (video.readyState >= 1) {
      const diff = Math.abs(targetTime - video.currentTime);
      if (diff > 0.45 || !shouldPlay) {
        try {
          video.currentTime = targetTime;
          setCurrentTime(targetTime);
        } catch {
          // ignore if metadata not ready
        }
      }
    }

    video.playbackRate = roomState.playbackRate;

    if (shouldPlay) {
      if (video.paused) {
        void attemptPlay(video);
      }
    } else if (!video.paused) {
      video.pause();
    }
  }, [roomState, effectiveSrc, computeExpectedTime, attemptPlay]);

  // Continuous 3-tier drift correction loop (every 250ms)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const video = videoRef.current;
      const state = roomStateRef.current;
      if (!video) return;

      if (isLocalSyncMode && !localObjectUrl) {
        setSyncStatus("local-missing");
        return;
      }

      if (!effectiveSrc || video.readyState < 1) return;

      const expected = computeExpectedTime(state);
      const shouldPlay = state.isPlaying && !state.pausedForBuffer;
      const nowTime = video.currentTime;
      if (!isScrubbing) setCurrentTime(nowTime);
      onMediaTimeUpdate?.(nowTime);

      const driftSec = expected - nowTime;
      const absDrift = Math.abs(driftSec);
      const computedDriftMs = Math.round(driftSec * 1000);
      setDriftMs(computedDriftMs);

      let nextStatus: SyncStatus = "synced";

      if (isBuffering) {
        nextStatus = "buffering";
      } else if (!isHost) {
        if (shouldPlay && video.paused && !needsInteraction) {
          void attemptPlay(video);
        } else if (!shouldPlay && !video.paused) {
          video.pause();
        }

        if (absDrift > 0.5) {
          try {
            video.currentTime = expected;
          } catch {
            // ignore
          }
          video.playbackRate = state.playbackRate;
          nextStatus = "seeking";
        } else if (absDrift >= 0.08 && shouldPlay) {
          const nudge = driftSec > 0 ? 1.06 : 0.94;
          video.playbackRate = Number((state.playbackRate * nudge).toFixed(3));
          nextStatus = "nudging";
        } else {
          if (video.playbackRate !== state.playbackRate) {
            video.playbackRate = state.playbackRate;
          }
          nextStatus = "synced";
        }
      } else {
        if (state.pausedForBuffer && !video.paused) {
          video.pause();
        } else if (shouldPlay && video.paused && !isScrubbing && !needsInteraction) {
          void attemptPlay(video);
        }
        nextStatus = "synced";
      }

      setSyncStatus(nextStatus);

      const now = Date.now();
      if (now - lastTelemetryRef.current >= 2500) {
        lastTelemetryRef.current = now;
        onTelemetry({
          rttMs,
          driftMs: isHost ? 0 : computedDriftMs,
          syncStatus: nextStatus,
          buffering: isBuffering,
        });
      }
    }, 250);

    return () => window.clearInterval(timer);
  }, [
    effectiveSrc,
    isLocalSyncMode,
    localObjectUrl,
    isHost,
    isBuffering,
    isScrubbing,
    needsInteraction,
    rttMs,
    computeExpectedTime,
    attemptPlay,
    onTelemetry,
    onMediaTimeUpdate,
  ]);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!el) return;
    if (!document.fullscreenElement) {
      if (el.requestFullscreen) {
        void el.requestFullscreen().catch(() => {
          video?.webkitEnterFullscreen?.();
        });
      } else {
        video?.webkitEnterFullscreen?.();
      }
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const handleHostPlayToggle = useCallback(() => {
    const video = videoRef.current;
    if (!video || !isHost) return;
    if (roomStateRef.current.isPlaying && !roomStateRef.current.pausedForBuffer) {
      onHostPause(video.currentTime);
      triggerCenterFlash("pause");
    } else {
      onHostPlay(video.currentTime);
      triggerCenterFlash("play");
    }
  }, [isHost, onHostPause, onHostPlay, triggerCenterFlash]);

  const handleJump = useCallback(
    (deltaSec: number) => {
      const video = videoRef.current;
      if (!video || !isHost) return;
      const target = Math.max(
        0,
        Math.min(duration || video.currentTime + deltaSec, video.currentTime + deltaSec)
      );
      video.currentTime = target;
      setCurrentTime(target);
      onHostSeek(target);
    },
    [isHost, duration, onHostSeek]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.code === "KeyM") {
        e.preventDefault();
        setMuted((m) => !m);
      } else if (e.code === "KeyF") {
        e.preventDefault();
        toggleFullscreen();
      } else if (isHost && (e.code === "Space" || e.code === "KeyK")) {
        e.preventDefault();
        handleHostPlayToggle();
      } else if (isHost && e.code === "ArrowRight") {
        e.preventDefault();
        handleJump(10);
      } else if (isHost && e.code === "ArrowLeft") {
        e.preventDefault();
        handleJump(-10);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isHost, toggleFullscreen, handleHostPlayToggle, handleJump]);

  const handleManualResync = () => {
    const video = videoRef.current;
    if (!video) return;
    const expected = computeExpectedTime(roomState);
    video.currentTime = expected;
    video.playbackRate = roomState.playbackRate;
    setCurrentTime(expected);
    setNeedsInteraction(false);
    if (roomState.isPlaying && !roomState.pausedForBuffer) {
      void attemptPlay(video);
    }
  };

  const handleLocalFilePick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
    const url = URL.createObjectURL(file);
    setLocalObjectUrl(url);
    setLocalFileName(file.name);
    setNeedsInteraction(false);
  };

  // Precision pointer-driven scrubber (pixel-accurate across all browsers)
  const calcTimeFromClientX = (clientX: number): { pct: number; time: number } => {
    const rect = scrubTrackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || duration <= 0) return { pct: 0, time: 0 };
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return { pct: ratio * 100, time: ratio * duration };
  };

  const handleScrubPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isHost || !effectiveSrc || duration <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { time } = calcTimeFromClientX(e.clientX);
    setIsScrubbing(true);
    setScrubValue(time);
  };

  const handleScrubPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    const { pct, time } = calcTimeFromClientX(e.clientX);
    if (isHost) {
      setHoverPct(pct);
      setHoverTime(time);
    }
    if (isScrubbing && isHost) {
      setScrubValue(time);
    }
  };

  const handleScrubPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isScrubbing || !isHost) return;
    const { time } = calcTimeFromClientX(e.clientX);
    setIsScrubbing(false);
    setCurrentTime(time);
    if (videoRef.current) videoRef.current.currentTime = time;
    onHostSeek(time);
  };

  // Precision pointer-driven local volume track
  const updateVolumeFromClientX = (clientX: number) => {
    const rect = volumeTrackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const next = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    setVolume(next);
    if (next > 0 && muted) setMuted(false);
  };

  const updateBufferedProgress = (video: HTMLVideoElement) => {
    if (!Number.isFinite(video.duration) || video.duration <= 0 || video.buffered.length === 0) {
      return;
    }
    try {
      const end = video.buffered.end(video.buffered.length - 1);
      setBufferedPct(Math.min(100, (end / video.duration) * 100));
    } catch {
      // ignore range read error
    }
  };

  const displayedTime = isScrubbing ? scrubValue : currentTime;
  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (displayedTime / duration) * 100)) : 0;
  const effectiveVolumePct = (muted ? 0 : volume) * 100;

  const showControls = !isImmersive || controlsVisible || needsInteraction || Boolean(mediaError);

  return (
    <div
      ref={containerRef}
      onMouseMove={() => {
        if (isImmersive) revealControls();
      }}
      onTouchStart={() => {
        if (isImmersive) revealControls();
      }}
      className={`relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-black select-none ${
        isImmersive && !showControls ? "cursor-none" : ""
      }`}
    >
      {/* Main Video Stage */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black">
        <video
          ref={videoRef}
          poster={roomState.posterUrl || undefined}
          playsInline
          preload="auto"
          onClick={() => {
            if (isImmersive && !controlsVisible) {
              revealControls();
              return;
            }
            if (isImmersive) revealControls();
            if (isHost && effectiveSrc) handleHostPlayToggle();
          }}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (Number.isFinite(v.duration)) setDuration(v.duration);
            updateBufferedProgress(v);
            const expected = computeExpectedTime(roomStateRef.current);
            if (expected > 0.2) {
              v.currentTime = expected;
              setCurrentTime(expected);
            }
            if (roomStateRef.current.isPlaying && !roomStateRef.current.pausedForBuffer) {
              void attemptPlay(v);
            }
          }}
          onTimeUpdate={(e) => {
            if (!isScrubbing) {
              const t = e.currentTarget.currentTime;
              setCurrentTime(t);
              onMediaTimeUpdate?.(t);
            }
          }}
          onProgress={(e) => updateBufferedProgress(e.currentTarget)}
          onWaiting={() => {
            setIsBuffering(true);
            onTelemetry({ rttMs, driftMs, syncStatus: "buffering", buffering: true });
          }}
          onPlaying={() => {
            setIsBuffering(false);
            setNeedsInteraction(false);
            onTelemetry({ rttMs, driftMs, syncStatus: "synced", buffering: false });
          }}
          onCanPlay={() => setIsBuffering(false)}
          onError={() => {
            if (effectiveSrc) {
              setMediaError(
                "Could not decode this video file. Ensure it uses browser-compatible H.264/VP9/AV1 video and AAC/Opus audio."
              );
            }
          }}
          className={`h-full w-full object-contain ${isHost ? "cursor-pointer" : "cursor-default"}`}
        />

        {/* Subtle tactile click feedback icon */}
        {centerFlash && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full border border-white/15 bg-[#090a0d]/80 text-[var(--text-primary)] backdrop-blur-sm">
              {centerFlash === "play" ? (
                <Play className="h-6 w-6 fill-current translate-x-0.5" />
              ) : (
                <Pause className="h-6 w-6 fill-current" />
              )}
            </div>
          </div>
        )}

        {/* Host Action Toast */}
        {lastActionNotice && (
          <div className="pointer-events-none absolute top-4 left-4 rounded-md border border-[var(--border-strong)] bg-[#090a0d]/85 px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] backdrop-blur-sm">
            {lastActionNotice}
          </div>
        )}

        {/* Strict Mode Auto-Pause Banner */}
        {roomState.pausedForBuffer && (
          <div className="pointer-events-none absolute top-4 right-4 flex items-center gap-2 rounded-md border border-[var(--sync-warn)]/40 bg-[#090a0d]/90 px-3 py-1.5 text-xs font-medium text-amber-200 backdrop-blur-sm">
            <span className="h-2 w-2 rounded-full bg-[var(--sync-warn)] animate-pulse" />
            <span>Waiting for {roomState.bufferingUser || "a viewer"} to finish buffering…</span>
          </div>
        )}

        {/* Synced Local File Picker Overlay */}
        {isLocalSyncMode && !localObjectUrl && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#090a0d]/92 px-6 text-center">
            <input
              ref={localFileInputRef}
              type="file"
              accept="video/*"
              className="hidden"
              onChange={handleLocalFilePick}
            />
            <FolderOpen className="mb-3 h-9 w-9 text-[var(--accent-amber)]" strokeWidth={1.6} />
            <h3 className="text-base font-bold text-[var(--text-primary)]">
              Select your local copy of &ldquo;{roomState.videoTitle}&rdquo;
            </h3>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
              Pick the matching video file on your computer—it stays local on your device while
              staying frame-synced with the room host.
            </p>
            <button
              type="button"
              onClick={() => localFileInputRef.current?.click()}
              className="mt-5 inline-flex h-10 items-center gap-2 rounded-md bg-[var(--accent-amber)] px-5 text-sm font-bold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-amber-hover)] cursor-pointer"
            >
              <FolderOpen className="h-4 w-4" />
              <span>Choose Local Video File</span>
            </button>
          </div>
        )}

        {/* Browser Autoplay Gate Overlay */}
        {needsInteraction && effectiveSrc && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#090a0d]/85 px-6 text-center backdrop-blur-xs">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Screening is live at{" "}
              <span className="font-mono-tabular text-[var(--accent-amber)]">
                {formatTimecode(computeExpectedTime(roomState))}
              </span>
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Click once to unlock audio and lock onto the host&apos;s exact timestamp.
            </p>
            <button
              type="button"
              onClick={handleManualResync}
              className="mt-4 inline-flex h-10 items-center gap-2 rounded-md bg-[var(--accent-amber)] px-5 text-sm font-bold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-amber-hover)] cursor-pointer"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Join Screening &amp; Sync Audio</span>
            </button>
          </div>
        )}

        {/* Media Decode Error Overlay */}
        {mediaError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#090a0d]/92 px-6 text-center">
            <ShieldAlert className="mb-2.5 h-8 w-8 text-[var(--sync-error)]" />
            <p className="max-w-md text-sm font-semibold text-[var(--text-primary)]">{mediaError}</p>
            {isLocalSyncMode && (
              <button
                type="button"
                onClick={() => localFileInputRef.current?.click()}
                className="mt-3 rounded-md border border-[var(--border-strong)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                Pick a different file
              </button>
            )}
          </div>
        )}
      </div>

      {/* Role-Honest Cinema Control Deck (auto-hides smoothly in fullscreen & mobile landscape) */}
      <div
        onMouseEnter={() => {
          if (isImmersive) {
            setControlsVisible(true);
            if (hideControlsTimerRef.current) window.clearTimeout(hideControlsTimerRef.current);
          }
        }}
        onMouseLeave={() => {
          if (isImmersive) revealControls();
        }}
        data-theme={isImmersive ? "dark" : undefined}
        className={`transition-all duration-200 ease-out px-3 py-2.5 sm:px-4 sm:py-3 ${
          isImmersive
            ? `absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-[#090a0d]/95 via-[#090a0d]/82 to-transparent pt-8 text-[#f3f4f6] ${
                showControls
                  ? "translate-y-0 opacity-100 pointer-events-auto"
                  : "translate-y-3 opacity-0 pointer-events-none"
              }`
            : "shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-bar)] text-[var(--text-primary)]"
        }`}
      >
        {/* Custom Pixel-Accurate Layered Timeline Scrubber */}
        <div className="mb-2.5 flex items-center gap-3">
          <span
            className={`font-mono-tabular w-12 shrink-0 text-xs ${
              isImmersive ? "text-[#f3f4f6]" : "text-[var(--text-primary)]"
            }`}
          >
            {formatTimecode(displayedTime)}
          </span>

          <div
            ref={scrubTrackRef}
            role="slider"
            tabIndex={isHost ? 0 : -1}
            aria-label={isHost ? "Scrub screening timeline" : "Host-controlled screening timeline"}
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(displayedTime)}
            aria-disabled={!isHost}
            onPointerDown={handleScrubPointerDown}
            onPointerMove={handleScrubPointerMove}
            onPointerUp={handleScrubPointerUp}
            onPointerLeave={() => setHoverTime(null)}
            className={`group relative flex h-5 flex-1 items-center touch-none ${
              isHost && effectiveSrc ? "cursor-pointer" : "cursor-default"
            }`}
          >
            {/* Hover Timecode Pill */}
            {isHost && hoverTime !== null && (
              <div
                style={{ left: `${Math.min(96, Math.max(4, hoverPct))}%` }}
                className="font-mono-tabular pointer-events-none absolute -top-7 -translate-x-1/2 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] shadow-md"
              >
                {formatTimecode(hoverTime)}
              </div>
            )}

            {/* Base Rail */}
            <div
              className={`relative h-1 w-full overflow-hidden rounded-full transition-all group-hover:h-1.5 ${
                isImmersive ? "bg-white/20" : "bg-[var(--track-rail)]"
              }`}
            >
              {/* Buffered Range */}
              <div
                className={`absolute inset-y-0 left-0 ${
                  isImmersive ? "bg-white/30" : "bg-[var(--track-buffered)]"
                }`}
                style={{ width: `${bufferedPct}%` }}
              />
              {/* Played Fill */}
              <div
                className="absolute inset-y-0 left-0 bg-[var(--accent-amber)]"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Precision Centered Thumb */}
            <div
              style={{ left: `${progressPct}%` }}
              className={`pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-[var(--accent-amber)] transition-transform ${
                isImmersive ? "border-[#090a0d]" : "border-[var(--bg-bar)]"
              } ${isHost ? "group-hover:scale-120" : "h-2.5 w-2.5 opacity-85"}`}
            />
          </div>

          <span
            className={`font-mono-tabular w-12 shrink-0 text-right text-xs ${
              isImmersive ? "text-[#a3acb9]" : "text-[var(--text-secondary)]"
            }`}
          >
            {formatTimecode(duration)}
          </span>
        </div>

        {/* Transport & Personal Audio Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Left: Host Transport OR Viewer Sync Lock */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {isHost ? (
              <>
                <button
                  type="button"
                  onClick={handleHostPlayToggle}
                  disabled={!effectiveSrc}
                  title="Play / Pause for everyone (Space)"
                  aria-label={roomState.isPlaying ? "Pause for everyone" : "Play for everyone"}
                  className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-[var(--accent-amber)] px-3 text-xs font-bold leading-none text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-amber-hover)] cursor-pointer disabled:opacity-40"
                >
                  {roomState.isPlaying && !roomState.pausedForBuffer ? (
                    <>
                      <Pause className="h-3.5 w-3.5 fill-current" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>Play</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleJump(-10)}
                  disabled={!effectiveSrc}
                  title="Rewind 10s (Left Arrow)"
                  aria-label="Skip back 10 seconds"
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer disabled:opacity-40"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => handleJump(10)}
                  disabled={!effectiveSrc}
                  title="Forward 10s (Right Arrow)"
                  aria-label="Skip forward 10 seconds"
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer disabled:opacity-40"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </button>

                {/* Custom Upward-Opening Speed Menu (pixel-aligned across all OS/browsers) */}
                <div ref={speedMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setSpeedMenuOpen((o) => !o)}
                    aria-label="Playback speed for room"
                    aria-expanded={speedMenuOpen}
                    title="Set playback speed for everyone in the room"
                    className="font-mono-tabular inline-flex h-8 items-center justify-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium leading-none text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] cursor-pointer"
                  >
                    <span>{roomState.playbackRate}x</span>
                    <ChevronDown
                      className={`h-3 w-3 text-[var(--text-secondary)] transition-transform ${
                        speedMenuOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {speedMenuOpen && (
                    <div
                      role="menu"
                      className="absolute bottom-full left-0 z-40 mb-2 w-24 overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] py-1 shadow-xl"
                    >
                      {SPEED_OPTIONS.map((rate) => {
                        const active = roomState.playbackRate === rate;
                        return (
                          <button
                            key={rate}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              onHostRate(rate, videoRef.current?.currentTime || currentTime);
                              setSpeedMenuOpen(false);
                            }}
                            className={`font-mono-tabular flex w-full items-center justify-between px-3 py-1.5 text-xs transition-colors hover:bg-[var(--bg-hover)] cursor-pointer ${
                              active
                                ? "font-semibold text-[var(--accent-amber)]"
                                : "text-[var(--text-primary)]"
                            }`}
                          >
                            <span>{rate}x</span>
                            {active && <Check className="h-3 w-3" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Buffering Policy Toggle */}
                <button
                  type="button"
                  onClick={() =>
                    onHostPolicy(roomState.bufferingPolicy === "catchup" ? "strict" : "catchup")
                  }
                  title={
                    roomState.bufferingPolicy === "strict"
                      ? "Wait for All: pauses the room if any friend buffers"
                      : "Auto Catch-Up: keeps playing and smoothly catches up lagging viewers"
                  }
                  className="hidden sm:inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium leading-none text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      roomState.bufferingPolicy === "strict"
                        ? "bg-[var(--accent-amber)]"
                        : "bg-[var(--sync-green)]"
                    }`}
                  />
                  <span>
                    {roomState.bufferingPolicy === "strict" ? "Wait for All" : "Auto Catch-Up"}
                  </span>
                </button>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <div className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs leading-none text-[var(--text-secondary)]">
                  <Lock className="h-3 w-3 text-[var(--accent-amber)]" />
                  <span>
                    Synced to <strong className="text-[var(--text-primary)]">{roomState.hostName}</strong>
                  </span>
                  <span className="font-mono-tabular text-[var(--text-muted)]">
                    · {roomState.playbackRate}x
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleManualResync}
                  title="Jump to host's exact timestamp now"
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium leading-none text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Resync</span>
                </button>
              </div>
            )}
          </div>

          {/* Right: Sync Status + Local Audio + Fullscreen */}
          <div className="flex items-center gap-2 sm:gap-2.5">
            {isLocalSyncMode && localFileName && (
              <button
                type="button"
                onClick={() => localFileInputRef.current?.click()}
                className="hidden md:inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] px-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                title={localFileName}
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span className="max-w-[110px] truncate">{localFileName}</span>
              </button>
            )}

            {/* Personal Volume (Custom Pixel-Aligned Track) */}
            <div className="flex items-center gap-2" title="Your personal volume (does not affect friends)">
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? "Unmute your audio" : "Mute your audio"}
                className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {muted || volume === 0 ? (
                  <VolumeX className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
              <div
                ref={volumeTrackRef}
                role="slider"
                tabIndex={0}
                aria-label="Your personal volume"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(effectiveVolumePct)}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  updateVolumeFromClientX(e.clientX);
                }}
                onPointerMove={(e) => {
                  if (e.buttons === 1) updateVolumeFromClientX(e.clientX);
                }}
                className="group relative flex h-5 w-16 items-center cursor-pointer touch-none sm:w-20"
              >
                <div className="relative h-1 w-full overflow-hidden rounded-full bg-[var(--track-rail)]">
                  <div
                    className="absolute inset-y-0 left-0 bg-[var(--vol-fill)]"
                    style={{ width: `${effectiveVolumePct}%` }}
                  />
                </div>
                <div
                  style={{ left: `${effectiveVolumePct}%` }}
                  className="pointer-events-none absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--bg-bar)] bg-[var(--accent-amber)] transition-transform group-hover:scale-115"
                />
              </div>
            </div>

            {/* Drift Telemetry Chip (Viewers) */}
            {!isHost && (
              <span
                className={`font-mono-tabular hidden sm:inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs leading-none ${
                  syncStatus === "synced"
                    ? "bg-[var(--sync-green)]/12 text-[var(--sync-green-text)]"
                    : syncStatus === "nudging"
                      ? "bg-[var(--sync-warn)]/15 text-[var(--sync-warn-text)]"
                      : "bg-[var(--sync-error)]/15 text-[var(--sync-error-text)]"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    syncStatus === "synced"
                      ? "bg-[var(--sync-green)]"
                      : syncStatus === "nudging"
                        ? "bg-[var(--sync-warn)]"
                        : "bg-[var(--sync-error)]"
                  }`}
                />
                <span>
                  {syncStatus === "synced"
                    ? `Sync ${Math.abs(driftMs)}ms`
                    : syncStatus === "nudging"
                      ? `Nudge ${driftMs > 0 ? "+" : ""}${driftMs}ms`
                      : syncStatus === "buffering"
                        ? "Buffering"
                        : "Seeking"}
                </span>
              </span>
            )}

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              title="Fullscreen (F)"
              className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {isFullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
