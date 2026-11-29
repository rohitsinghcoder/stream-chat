import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  Captions,
  Check,
  ChevronDown,
  FolderOpen,
  Keyboard,
  Lock,
  Maximize,
  MessageSquare,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  SkipForward,
  Smile,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  BufferingPolicy,
  LocalFileFingerprint,
  ParticipantRole,
  ReactionEmoji,
  RoomPlaybackState,
  RoomReaction,
  SyncStatus,
} from "../../shared/types";
import { evaluateDriftCorrection } from "../../shared/syncMath";
import { ALLOWED_REACTIONS, convertSubtitlesToVtt } from "../../shared/validation";
import { computeDuckedVolume, type DuckingLevel } from "../../shared/voiceMath";
import { computeLocalFileFingerprint, formatTimecode } from "../lib/format";
import { useHlsSource } from "../hooks/useHlsSource";
import {
  compareLocalFiles,
  PlayerOverlays,
  type LocalFileMatchState,
} from "./player/PlayerOverlays";

interface SyncedPlayerProps {
  roomState: RoomPlaybackState;
  role: ParticipantRole;
  rttMs: number;
  lastActionNotice: string;
  reactions: RoomReaction[];
  unreadChatCount?: number;
  fullscreenChatSlot?: ReactNode;
  voiceStripSlot?: ReactNode;
  voiceOverlaySlot?: ReactNode;
  duckingActive?: boolean;
  duckingLevel?: DuckingLevel;
  mediaTimeRef: MutableRefObject<number>;
  computeExpectedTime: (state: RoomPlaybackState | null) => number;
  onHostPlay: (mediaTime: number) => void;
  onHostPause: (mediaTime: number) => void;
  onHostSeek: (mediaTime: number) => void;
  onHostHeartbeat: (mediaTime: number) => void;
  onHostRate: (rate: number, mediaTime: number) => void;
  onHostPolicy: (policy: BufferingPolicy) => void;
  onHostQueueNext: () => void;
  onHostShareFileMeta: (meta: LocalFileFingerprint) => void;
  onSendReaction: (emoji: ReactionEmoji) => void;
  onTelemetry: (payload: {
    rttMs: number;
    driftMs: number;
    syncStatus: SyncStatus;
    buffering: boolean;
  }) => void;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const VOLUME_STORAGE_KEY = "streamchat_volume";
const MUTED_STORAGE_KEY = "streamchat_muted";

function readStoredVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_STORAGE_KEY);
    if (raw !== null) {
      const n = parseFloat(raw);
      if (Number.isFinite(n) && n >= 0 && n <= 1) return n;
    }
  } catch {
    // ignore
  }
  return 0.9;
}

function readStoredMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function SyncedPlayer({
  roomState,
  role,
  rttMs,
  lastActionNotice,
  reactions,
  unreadChatCount = 0,
  fullscreenChatSlot,
  voiceStripSlot,
  voiceOverlaySlot,
  duckingActive = false,
  duckingLevel = "off",
  mediaTimeRef,
  computeExpectedTime,
  onHostPlay,
  onHostPause,
  onHostSeek,
  onHostHeartbeat,
  onHostRate,
  onHostPolicy,
  onHostQueueNext,
  onHostShareFileMeta,
  onSendReaction,
  onTelemetry,
}: SyncedPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const localFileInputRef = useRef<HTMLInputElement | null>(null);
  const subtitleInputRef = useRef<HTMLInputElement | null>(null);
  const scrubTrackRef = useRef<HTMLDivElement | null>(null);
  const volumeTrackRef = useRef<HTMLDivElement | null>(null);
  const speedMenuRef = useRef<HTMLDivElement | null>(null);
  const subtitleMenuRef = useRef<HTMLDivElement | null>(null);
  const reactionMenuRef = useRef<HTMLDivElement | null>(null);

  const [localObjectUrl, setLocalObjectUrl] = useState<string>("");
  const [localFileName, setLocalFileName] = useState<string>("");
  const [localFileRefObj, setLocalFileRefObj] = useState<File | null>(null);
  const [myLocalMeta, setMyLocalMeta] = useState<LocalFileFingerprint | null>(null);

  const [subtitleRawText, setSubtitleRawText] = useState<string>("");
  const [subtitleName, setSubtitleName] = useState<string>("");
  const [subtitleOffsetSec, setSubtitleOffsetSec] = useState<number>(0);
  const [subtitleEnabled, setSubtitleEnabled] = useState<boolean>(true);
  const [subtitleVttUrl, setSubtitleVttUrl] = useState<string>("");

  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [bufferedPct, setBufferedPct] = useState<number>(0);
  const [volume, setVolume] = useState<number>(readStoredVolume);
  const [muted, setMuted] = useState<boolean>(readStoredMuted);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [fullscreenChatOpen, setFullscreenChatOpen] = useState<boolean>(false);
  const [needsInteraction, setNeedsInteraction] = useState<boolean>(false);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("synced");
  const [driftMs, setDriftMs] = useState<number>(0);
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);
  const [scrubValue, setScrubValue] = useState<number>(0);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPct, setHoverPct] = useState<number>(0);
  const [speedMenuOpen, setSpeedMenuOpen] = useState<boolean>(false);
  const [subtitleMenuOpen, setSubtitleMenuOpen] = useState<boolean>(false);
  const [reactionMenuOpen, setReactionMenuOpen] = useState<boolean>(false);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [centerFlash, setCenterFlash] = useState<"play" | "pause" | "back" | "forward" | null>(
    null
  );
  const [mediaError, setMediaError] = useState<string>("");
  const [isMobileLandscape, setIsMobileLandscape] = useState<boolean>(false);
  const [controlsVisible, setControlsVisible] = useState<boolean>(true);

  const isHost = role === "host";
  const isLocalSyncMode = roomState.sourceType === "local-sync";
  const effectiveSrc = isLocalSyncMode ? localObjectUrl : roomState.videoUrl;
  const isImmersive = isFullscreen || isMobileLandscape;
  const pipSupported = typeof document !== "undefined" && Boolean(document.pictureInPictureEnabled);

  const lastTelemetryRef = useRef<{ ts: number; status: SyncStatus; buffering: boolean }>({
    ts: 0,
    status: "synced",
    buffering: false,
  });
  const lastHeartbeatTsRef = useRef<number>(0);
  const wasNudgingRef = useRef<boolean>(false);
  const flashTimerRef = useRef<number | null>(null);
  const hideControlsTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ ts: number; side: "left" | "right" | "center" }>({
    ts: 0,
    side: "center",
  });
  const roomStateRef = useRef(roomState);
  roomStateRef.current = roomState;

  const localFileMatch: LocalFileMatchState = compareLocalFiles(
    roomState.localFileMeta,
    myLocalMeta
  );

  // Dynamically load hls.js only for .m3u8 streams with automatic recovery
  const handleMediaError = useCallback((msg: string) => setMediaError(msg), []);
  useHlsSource(videoRef, effectiveSrc, handleMediaError);

  // Close popovers on outside click / Escape
  useEffect(() => {
    if (!speedMenuOpen && !subtitleMenuOpen && !reactionMenuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (speedMenuOpen && speedMenuRef.current && !speedMenuRef.current.contains(target)) {
        setSpeedMenuOpen(false);
      }
      if (
        subtitleMenuOpen &&
        subtitleMenuRef.current &&
        !subtitleMenuRef.current.contains(target)
      ) {
        setSubtitleMenuOpen(false);
      }
      if (
        reactionMenuOpen &&
        reactionMenuRef.current &&
        !reactionMenuRef.current.contains(target)
      ) {
        setReactionMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSpeedMenuOpen(false);
        setSubtitleMenuOpen(false);
        setReactionMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [speedMenuOpen, subtitleMenuOpen, reactionMenuOpen]);

  // Reset local file & timers on video switch
  useEffect(() => {
    setLocalObjectUrl("");
    setLocalFileName("");
    setLocalFileRefObj(null);
    setMyLocalMeta(null);
    setMediaError("");
    setCurrentTime(0);
    mediaTimeRef.current = 0;
    setDuration(0);
    setBufferedPct(0);
    wasNudgingRef.current = false;
  }, [roomState.videoId, mediaTimeRef]);

  useEffect(() => {
    return () => {
      if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    };
  }, [localObjectUrl]);

  // Rebuild WebVTT Blob URL whenever subtitle file or timing offset changes
  useEffect(() => {
    if (!subtitleRawText) {
      setSubtitleVttUrl("");
      return;
    }
    const vtt = convertSubtitlesToVtt(subtitleRawText, subtitleOffsetSec);
    const blob = new Blob([vtt], { type: "text/vtt" });
    const url = URL.createObjectURL(blob);
    setSubtitleVttUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [subtitleRawText, subtitleOffsetSec]);

  // Sync <track> visibility mode cleanly with subtitleEnabled
  useEffect(() => {
    const video = videoRef.current;
    if (!video || video.textTracks.length === 0) return;
    for (let i = 0; i < video.textTracks.length; i++) {
      video.textTracks[i].mode = subtitleEnabled && subtitleVttUrl ? "showing" : "hidden";
    }
  }, [subtitleEnabled, subtitleVttUrl]);

  // Apply & persist personal volume + mute independently per viewer, with smooth Smart Audio Ducking
  useEffect(() => {
    try {
      localStorage.setItem(VOLUME_STORAGE_KEY, String(Number(volume.toFixed(3))));
      localStorage.setItem(MUTED_STORAGE_KEY, muted ? "1" : "0");
    } catch {
      // ignore storage errors
    }
  }, [volume, muted]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = muted;
    const targetVol = muted ? 0 : computeDuckedVolume(volume, duckingActive, duckingLevel);

    if (muted || Math.abs(video.volume - targetVol) < 0.01) {
      video.volume = targetVol;
      return;
    }

    const startVol = video.volume;
    const startTs = performance.now();
    const durationMs = duckingActive ? 160 : 320;
    let rafId = 0;

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTs) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      video.volume = Math.min(1, Math.max(0, startVol + (targetVol - startVol) * eased));
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [volume, muted, duckingActive, duckingLevel]);

  // Fullscreen & mobile horizontal landscape listener
  useEffect(() => {
    const onFsChange = () => {
      const fs = Boolean(document.fullscreenElement);
      setIsFullscreen(fs);
      if (!fs) setFullscreenChatOpen(false);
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
      !speedMenuOpen &&
      !subtitleMenuOpen &&
      !reactionMenuOpen &&
      !fullscreenChatOpen
    ) {
      hideControlsTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 2800);
    }
  }, [
    isFullscreen,
    isMobileLandscape,
    isScrubbing,
    speedMenuOpen,
    subtitleMenuOpen,
    reactionMenuOpen,
    fullscreenChatOpen,
  ]);

  useEffect(() => {
    if (
      !isImmersive ||
      !roomState.isPlaying ||
      roomState.pausedForBuffer ||
      isScrubbing ||
      speedMenuOpen ||
      subtitleMenuOpen ||
      reactionMenuOpen ||
      fullscreenChatOpen
    ) {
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
  }, [
    isImmersive,
    roomState.isPlaying,
    roomState.pausedForBuffer,
    isScrubbing,
    speedMenuOpen,
    subtitleMenuOpen,
    reactionMenuOpen,
    fullscreenChatOpen,
    revealControls,
  ]);

  const triggerCenterFlash = useCallback((kind: "play" | "pause" | "back" | "forward") => {
    setCenterFlash(kind);
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setCenterFlash(null), 440);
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
          mediaTimeRef.current = targetTime;
        } catch {
          // ignore if metadata not ready
        }
      }
    }

    video.playbackRate = roomState.playbackRate;

    if (shouldPlay) {
      if (video.paused) void attemptPlay(video);
    } else if (!video.paused) {
      video.pause();
    }
  }, [roomState, effectiveSrc, computeExpectedTime, attemptPlay, mediaTimeRef]);

  // Continuous proportional drift correction + host self-stall heartbeat (every 250ms)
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
      mediaTimeRef.current = nowTime;
      if (!isScrubbing) setCurrentTime(nowTime);

      const now = Date.now();
      let nextStatus: SyncStatus = "synced";
      let computedDriftMs = Math.round((expected - nowTime) * 1000);

      if (!isHost) {
        if (shouldPlay && video.paused && !needsInteraction) {
          void attemptPlay(video);
        } else if (!shouldPlay && !video.paused) {
          video.pause();
        }

        const decision = evaluateDriftCorrection({
          expectedSec: expected,
          actualSec: nowTime,
          shouldPlay,
          playbackRate: state.playbackRate,
          wasNudging: wasNudgingRef.current,
          isBuffering,
        });

        computedDriftMs = decision.driftMs;
        nextStatus = decision.syncStatus;
        wasNudgingRef.current = decision.action === "nudge";

        if (decision.action === "seek") {
          try {
            video.currentTime = expected;
          } catch {
            // ignore
          }
          video.playbackRate = state.playbackRate;
        } else if (video.playbackRate !== decision.targetRate) {
          video.playbackRate = decision.targetRate;
        }
      } else {
        if (state.pausedForBuffer && !video.paused) {
          video.pause();
        } else if (shouldPlay && video.paused && !isScrubbing && !needsInteraction) {
          void attemptPlay(video);
        }

        // If host's own playback stalled or drifted >300ms from DO clock, silently re-anchor everyone
        if (
          shouldPlay &&
          !isBuffering &&
          !isScrubbing &&
          Math.abs(expected - nowTime) > 0.3 &&
          now - lastHeartbeatTsRef.current >= 2200
        ) {
          lastHeartbeatTsRef.current = now;
          onHostHeartbeat(nowTime);
        }

        computedDriftMs = 0;
        nextStatus = isBuffering ? "buffering" : "synced";
      }

      setDriftMs(computedDriftMs);
      setSyncStatus(nextStatus);

      // Dirty-gated telemetry: immediate on state change, otherwise every 6s (saves WS/DO budget)
      const prev = lastTelemetryRef.current;
      const changed = prev.status !== nextStatus || prev.buffering !== isBuffering;
      if (changed || now - prev.ts >= 6000) {
        lastTelemetryRef.current = { ts: now, status: nextStatus, buffering: isBuffering };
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
    mediaTimeRef,
    computeExpectedTime,
    attemptPlay,
    onHostHeartbeat,
    onTelemetry,
  ]);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    const video = videoRef.current as
      | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
      | null;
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

  const togglePip = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      // browser blocked PiP
    }
  }, []);

  // Optimistic Host Play/Pause — responds instantly without waiting for server RTT
  const handleHostPlayToggle = useCallback(() => {
    const video = videoRef.current;
    if (!video || !isHost) return;
    if (roomStateRef.current.isPlaying && !roomStateRef.current.pausedForBuffer) {
      video.pause();
      onHostPause(video.currentTime);
      triggerCenterFlash("pause");
    } else {
      void attemptPlay(video);
      onHostPlay(video.currentTime);
      triggerCenterFlash("play");
    }
  }, [isHost, attemptPlay, onHostPause, onHostPlay, triggerCenterFlash]);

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
      mediaTimeRef.current = target;
      onHostSeek(target);
      triggerCenterFlash(deltaSec < 0 ? "back" : "forward");
    },
    [isHost, duration, mediaTimeRef, onHostSeek, triggerCenterFlash]
  );

  // Keyboard shortcuts (ignores interactive elements so Space never double-fires on buttons)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
        return;
      }

      if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((o) => !o);
        return;
      }
      if (e.key === "Escape" && shortcutsOpen) {
        setShortcutsOpen(false);
        return;
      }
      if (e.code === "Space" && (tag === "BUTTON" || tag === "A" || target?.getAttribute("role") === "slider")) {
        return;
      }

      if (e.code === "KeyM") {
        e.preventDefault();
        setMuted((m) => !m);
      } else if (e.code === "KeyF") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.code === "KeyC" && subtitleVttUrl) {
        e.preventDefault();
        setSubtitleEnabled((s) => !s);
      } else if (e.code === "KeyP" && pipSupported) {
        e.preventDefault();
        void togglePip();
      } else if (e.code === "ArrowUp") {
        e.preventDefault();
        setMuted(false);
        setVolume((v) => Math.min(1, Number((v + 0.1).toFixed(2))));
      } else if (e.code === "ArrowDown") {
        e.preventDefault();
        setVolume((v) => Math.max(0, Number((v - 0.1).toFixed(2))));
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
  }, [
    isHost,
    shortcutsOpen,
    subtitleVttUrl,
    pipSupported,
    toggleFullscreen,
    togglePip,
    handleHostPlayToggle,
    handleJump,
  ]);

  const handleManualResync = () => {
    const video = videoRef.current;
    if (!video) return;
    const expected = computeExpectedTime(roomState);
    video.currentTime = expected;
    video.playbackRate = roomState.playbackRate;
    setCurrentTime(expected);
    mediaTimeRef.current = expected;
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
    setLocalFileRefObj(file);
    setMyLocalMeta(null);
    setNeedsInteraction(false);
  };

  const handleSubtitlePick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setSubtitleRawText(text);
      setSubtitleName(file.name);
      setSubtitleOffsetSec(0);
      setSubtitleEnabled(true);
    } catch {
      // ignore read failure
    }
    e.target.value = "";
  };

  // Precision pointer-driven scrubber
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
    if (isScrubbing && isHost) setScrubValue(time);
  };

  const handleScrubPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isScrubbing || !isHost) return;
    const { time } = calcTimeFromClientX(e.clientX);
    setIsScrubbing(false);
    setCurrentTime(time);
    mediaTimeRef.current = time;
    if (videoRef.current) videoRef.current.currentTime = time;
    onHostSeek(time);
  };

  const handleScrubKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!isHost || !effectiveSrc || duration <= 0) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      handleJump(5);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      handleJump(-5);
    } else if (e.key === "Home") {
      e.preventDefault();
      if (videoRef.current) videoRef.current.currentTime = 0;
      setCurrentTime(0);
      mediaTimeRef.current = 0;
      onHostSeek(0);
    } else if (e.key === "End") {
      e.preventDefault();
      const target = Math.max(0, duration - 1);
      if (videoRef.current) videoRef.current.currentTime = target;
      setCurrentTime(target);
      mediaTimeRef.current = target;
      onHostSeek(target);
    }
  };

  const updateVolumeFromClientX = (clientX: number) => {
    const rect = volumeTrackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const next = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    setVolume(next);
    if (next > 0 && muted) setMuted(false);
  };

  const handleVolumeKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      setMuted(false);
      setVolume((v) => Math.min(1, Number((v + 0.05).toFixed(2))));
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      setVolume((v) => Math.max(0, Number((v - 0.05).toFixed(2))));
    }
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

  const handleStageTap = (clientX: number, rect: DOMRect) => {
    const now = Date.now();
    const rel = (clientX - rect.left) / Math.max(1, rect.width);
    const side = rel < 0.3 ? "left" : rel > 0.7 ? "right" : "center";

    // Host double-tap left/right edge for ±10s skip on touchscreens
    if (
      isHost &&
      effectiveSrc &&
      side !== "center" &&
      lastTapRef.current.side === side &&
      now - lastTapRef.current.ts < 320
    ) {
      lastTapRef.current = { ts: 0, side: "center" };
      handleJump(side === "left" ? -10 : 10);
      return;
    }
    lastTapRef.current = { ts: now, side };

    if (isImmersive && !controlsVisible) {
      revealControls();
      return;
    }
    if (isImmersive) revealControls();
    if (isHost && effectiveSrc) handleHostPlayToggle();
  };

  const displayedTime = isScrubbing ? scrubValue : currentTime;
  const progressPct =
    duration > 0 ? Math.min(100, Math.max(0, (displayedTime / duration) * 100)) : 0;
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
      {/* Hidden subtitle file picker */}
      <input
        ref={subtitleInputRef}
        type="file"
        accept=".srt,.vtt,text/vtt"
        className="hidden"
        onChange={(e) => void handleSubtitlePick(e)}
      />

      {/* Collapsible Voice / Video Call Strip (Social Watch Mode) */}
      {voiceStripSlot}

      {/* Main Video Stage */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black">
        <video
          ref={videoRef}
          poster={roomState.posterUrl || undefined}
          playsInline
          preload="auto"
          onClick={(e) => handleStageTap(e.clientX, e.currentTarget.getBoundingClientRect())}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (Number.isFinite(v.duration)) {
              setDuration(v.duration);
              if (isLocalSyncMode && localFileRefObj) {
                void computeLocalFileFingerprint(localFileRefObj, v.duration).then((fp) => {
                  setMyLocalMeta(fp);
                  if (isHost) onHostShareFileMeta(fp);
                });
              }
            }
            updateBufferedProgress(v);
            const expected = computeExpectedTime(roomStateRef.current);
            if (expected > 0.2) {
              v.currentTime = expected;
              setCurrentTime(expected);
              mediaTimeRef.current = expected;
            }
            if (roomStateRef.current.isPlaying && !roomStateRef.current.pausedForBuffer) {
              void attemptPlay(v);
            }
          }}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime;
            mediaTimeRef.current = t;
            if (!isScrubbing) setCurrentTime(t);
          }}
          onProgress={(e) => updateBufferedProgress(e.currentTarget)}
          onWaiting={() => {
            setIsBuffering(true);
            lastTelemetryRef.current = { ts: Date.now(), status: "buffering", buffering: true };
            onTelemetry({ rttMs, driftMs, syncStatus: "buffering", buffering: true });
          }}
          onPlaying={() => {
            setIsBuffering(false);
            setNeedsInteraction(false);
            lastTelemetryRef.current = { ts: Date.now(), status: "synced", buffering: false };
            onTelemetry({ rttMs, driftMs, syncStatus: "synced", buffering: false });
          }}
          onCanPlay={() => {
            // Immediately signal ready so strict-mode pause never hangs waiting for periodic telemetry
            if (isBuffering) {
              setIsBuffering(false);
              lastTelemetryRef.current = { ts: Date.now(), status: "synced", buffering: false };
              onTelemetry({ rttMs, driftMs, syncStatus: "synced", buffering: false });
            }
          }}
          onEnded={() => {
            if (isHost && roomStateRef.current.queue.length > 0) {
              onHostQueueNext();
            }
          }}
          onError={() => {
            if (effectiveSrc) {
              setMediaError(
                "Could not decode this video file. Ensure it uses browser-compatible H.264/VP9/AV1 video and AAC/Opus audio."
              );
            }
          }}
          className={`h-full w-full object-contain ${isHost ? "cursor-pointer" : "cursor-default"}`}
        >
          {subtitleVttUrl && (
            <track
              key={subtitleVttUrl}
              kind="subtitles"
              label={subtitleName || "Subtitles"}
              src={subtitleVttUrl}
              default={subtitleEnabled}
            />
          )}
        </video>

        <PlayerOverlays
          roomState={roomState}
          effectiveSrc={effectiveSrc}
          isHost={isHost}
          isLocalSyncMode={isLocalSyncMode}
          localObjectUrl={localObjectUrl}
          localFileInputRef={localFileInputRef}
          localFileMatch={localFileMatch}
          centerFlash={centerFlash}
          lastActionNotice={lastActionNotice}
          needsInteraction={needsInteraction}
          mediaError={mediaError}
          reactions={reactions}
          shortcutsOpen={shortcutsOpen}
          fullscreenChatOpen={fullscreenChatOpen}
          isFullscreen={isFullscreen}
          fullscreenChatSlot={fullscreenChatSlot}
          computeExpectedTime={computeExpectedTime}
          onLocalFilePick={handleLocalFilePick}
          onManualResync={handleManualResync}
          onCloseShortcuts={() => setShortcutsOpen(false)}
          onCloseFullscreenChat={() => setFullscreenChatOpen(false)}
        />

        {/* Voice / Video Call Focus Grid or Minimized Active Speaker Pill */}
        {voiceOverlaySlot}
      </div>

      {/* Role-Honest Cinema Control Deck */}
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
        className={`px-3 py-2.5 transition-all duration-200 ease-out sm:px-4 sm:py-3 ${
          isImmersive
            ? `absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-[#090a0d]/95 via-[#090a0d]/82 to-transparent pt-8 text-[#f3f4f6] ${
                showControls
                  ? "pointer-events-auto translate-y-0 opacity-100"
                  : "pointer-events-none translate-y-3 opacity-0"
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
            onKeyDown={handleScrubKeyDown}
            className={`group relative flex h-5 flex-1 items-center touch-none ${
              isHost && effectiveSrc ? "cursor-pointer" : "cursor-default"
            }`}
          >
            {isHost && hoverTime !== null && (
              <div
                style={{ left: `${Math.min(96, Math.max(4, hoverPct))}%` }}
                className="font-mono-tabular pointer-events-none absolute -top-7 -translate-x-1/2 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] shadow-md"
              >
                {formatTimecode(hoverTime)}
              </div>
            )}

            <div
              className={`relative h-1 w-full overflow-hidden rounded-full transition-all group-hover:h-1.5 ${
                isImmersive ? "bg-white/20" : "bg-[var(--track-rail)]"
              }`}
            >
              <div
                className={`absolute inset-y-0 left-0 ${
                  isImmersive ? "bg-white/30" : "bg-[var(--track-buffered)]"
                }`}
                style={{ width: `${bufferedPct}%` }}
              />
              <div
                className="absolute inset-y-0 left-0 bg-[var(--accent-amber)]"
                style={{ width: `${progressPct}%` }}
              />
            </div>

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

                {roomState.queue.length > 0 && (
                  <button
                    type="button"
                    onClick={onHostQueueNext}
                    title={`Play next in queue: ${roomState.queue[0].videoTitle}`}
                    aria-label="Play next video in queue"
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-amber)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                    <span className="hidden md:inline">Next</span>
                  </button>
                )}

                {/* Upward Speed Menu */}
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
                  className="hidden h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium leading-none text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer sm:inline-flex"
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
                    Synced to{" "}
                    <strong className="text-[var(--text-primary)]">{roomState.hostName}</strong>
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

          {/* Right: Reactions, Subtitles, Local Audio, Sync Chip, PiP, Fullscreen */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {isLocalSyncMode && localFileName && (
              <button
                type="button"
                onClick={() => localFileInputRef.current?.click()}
                className="hidden h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] px-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer md:inline-flex"
                title={localFileName}
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span className="max-w-[100px] truncate">{localFileName}</span>
              </button>
            )}

            {/* Quick Emoji Reactions Popover */}
            <div ref={reactionMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setReactionMenuOpen((o) => !o)}
                aria-label="Send emoji reaction"
                aria-expanded={reactionMenuOpen}
                title="Send floating reaction"
                className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Smile className="h-3.5 w-3.5" />
              </button>
              {reactionMenuOpen && (
                <div className="absolute right-0 bottom-full z-40 mb-2 flex items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1 shadow-xl">
                  {ALLOWED_REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        onSendReaction(emoji);
                        setReactionMenuOpen(false);
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-full text-base transition-transform hover:scale-125 hover:bg-[var(--bg-hover)] cursor-pointer"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Subtitles (.srt / .vtt) Popover */}
            <div ref={subtitleMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setSubtitleMenuOpen((o) => !o)}
                aria-label="Subtitles and captions"
                aria-expanded={subtitleMenuOpen}
                title={subtitleName ? `Subtitles: ${subtitleName} (C)` : "Load .srt or .vtt subtitles"}
                className={`flex h-8 w-8 items-center justify-center rounded-md border transition-colors cursor-pointer ${
                  subtitleVttUrl && subtitleEnabled
                    ? "border-[var(--accent-amber)] bg-[var(--accent-soft)] text-[var(--accent-amber)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Captions className="h-3.5 w-3.5" />
              </button>

              {subtitleMenuOpen && (
                <div className="absolute right-0 bottom-full z-40 mb-2 w-56 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 text-xs shadow-xl">
                  <p className="font-semibold text-[var(--text-primary)]">Subtitles (.srt / .vtt)</p>
                  {subtitleName ? (
                    <div className="mt-2 space-y-2.5">
                      <p className="truncate text-[11px] text-[var(--text-secondary)]">
                        {subtitleName}
                      </p>
                      <div className="flex items-center justify-between">
                        <span className="text-[var(--text-secondary)]">Display</span>
                        <button
                          type="button"
                          onClick={() => setSubtitleEnabled((s) => !s)}
                          className="rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 py-0.5 font-semibold text-[var(--text-primary)] cursor-pointer"
                        >
                          {subtitleEnabled ? "On" : "Off"}
                        </button>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[var(--text-secondary)]">Sync offset</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSubtitleOffsetSec((o) => Number((o - 0.5).toFixed(1)))}
                            className="font-mono-tabular rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)] cursor-pointer"
                          >
                            -0.5s
                          </button>
                          <span className="font-mono-tabular min-w-[38px] text-center text-[11px]">
                            {subtitleOffsetSec > 0 ? `+${subtitleOffsetSec}s` : `${subtitleOffsetSec}s`}
                          </span>
                          <button
                            type="button"
                            onClick={() => setSubtitleOffsetSec((o) => Number((o + 0.5).toFixed(1)))}
                            className="font-mono-tabular rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)] cursor-pointer"
                          >
                            +0.5s
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => subtitleInputRef.current?.click()}
                          className="flex-1 rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent-amber)] cursor-pointer"
                        >
                          Replace
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSubtitleRawText("");
                            setSubtitleName("");
                            setSubtitleMenuOpen(false);
                          }}
                          className="rounded border border-[var(--border-subtle)] px-2 py-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--sync-error-text)] cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        subtitleInputRef.current?.click();
                        setSubtitleMenuOpen(false);
                      }}
                      className="mt-2.5 w-full rounded-md bg-[var(--accent-amber)] px-3 py-1.5 text-xs font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-amber-hover)] cursor-pointer"
                    >
                      Load Subtitle File
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Personal Volume */}
            <div className="flex items-center gap-1.5" title="Your personal volume (does not affect friends)">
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
                onKeyDown={handleVolumeKeyDown}
                className="group relative flex h-5 w-14 cursor-pointer items-center touch-none sm:w-20"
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
                className={`font-mono-tabular hidden h-8 items-center gap-1.5 rounded-md px-2 text-xs leading-none sm:inline-flex ${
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

            {/* Fullscreen Translucent Chat Toggle (visible only in fullscreen) */}
            {isFullscreen && fullscreenChatSlot && (
              <button
                type="button"
                onClick={() => setFullscreenChatOpen((o) => !o)}
                aria-label={fullscreenChatOpen ? "Hide fullscreen chat" : "Show fullscreen chat"}
                title="Room chat overlay"
                className={`relative flex h-8 w-8 items-center justify-center rounded-md border transition-colors cursor-pointer ${
                  fullscreenChatOpen
                    ? "border-[var(--accent-amber)] bg-[var(--accent-soft)] text-[var(--accent-amber)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                {!fullscreenChatOpen && unreadChatCount > 0 && (
                  <span className="font-mono-tabular absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent-amber)] px-1 text-[9px] font-bold text-[var(--accent-ink)]">
                    {unreadChatCount > 9 ? "9+" : unreadChatCount}
                  </span>
                )}
              </button>
            )}

            {/* Picture-in-Picture */}
            {pipSupported && (
              <button
                type="button"
                onClick={() => void togglePip()}
                aria-label="Picture in Picture"
                title="Picture-in-Picture (P)"
                className="hidden h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer md:flex"
              >
                <PictureInPicture2 className="h-3.5 w-3.5" />
              </button>
            )}

            {/* Keyboard Shortcuts Button */}
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts (?)"
              className="hidden h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer lg:flex"
            >
              <Keyboard className="h-3.5 w-3.5" />
            </button>

            {/* Fullscreen */}
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              title="Fullscreen (F)"
              className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize className="h-3.5 w-3.5" />
              ) : (
                <Maximize className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
