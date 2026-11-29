import type { ChangeEvent, ReactNode, RefObject } from "react";
import {
  CheckCircle2,
  FolderOpen,
  Keyboard,
  Pause,
  Play,
  ShieldAlert,
  AlertTriangle,
  X,
} from "lucide-react";
import type {
  LocalFileFingerprint,
  RoomPlaybackState,
  RoomReaction,
} from "../../../shared/types";
import { formatTimecode } from "../../lib/format";

export type LocalFileMatchState =
  | { status: "idle" }
  | { status: "matched"; label: string }
  | { status: "warning"; label: string };

interface PlayerOverlaysProps {
  roomState: RoomPlaybackState;
  effectiveSrc: string;
  isHost: boolean;
  isLocalSyncMode: boolean;
  localObjectUrl: string;
  localFileInputRef: RefObject<HTMLInputElement | null>;
  localFileMatch: LocalFileMatchState;
  centerFlash: "play" | "pause" | "back" | "forward" | null;
  lastActionNotice: string;
  needsInteraction: boolean;
  mediaError: string;
  reactions: RoomReaction[];
  shortcutsOpen: boolean;
  fullscreenChatOpen: boolean;
  isFullscreen: boolean;
  fullscreenChatSlot?: ReactNode;
  computeExpectedTime: (state: RoomPlaybackState | null) => number;
  onLocalFilePick: (e: ChangeEvent<HTMLInputElement>) => void;
  onManualResync: () => void;
  onCloseShortcuts: () => void;
  onCloseFullscreenChat: () => void;
}

export function compareLocalFiles(
  hostMeta: LocalFileFingerprint | null | undefined,
  mine: LocalFileFingerprint | null
): LocalFileMatchState {
  if (!mine) return { status: "idle" };
  if (!hostMeta) return { status: "idle" };
  if (mine.hash === hostMeta.hash) {
    return { status: "matched", label: "Exact file match verified" };
  }
  const durDiff = Math.abs(mine.durationSec - hostMeta.durationSec);
  if (hostMeta.durationSec > 0 && mine.durationSec > 0 && durDiff > 2) {
    return {
      status: "warning",
      label: `Duration differs by ${Math.round(durDiff)}s from host's file — check if same cut`,
    };
  }
  return {
    status: "matched",
    label: "Same runtime as host (different encode)",
  };
}

export function PlayerOverlays({
  roomState,
  effectiveSrc,
  isHost,
  isLocalSyncMode,
  localObjectUrl,
  localFileInputRef,
  localFileMatch,
  centerFlash,
  lastActionNotice,
  needsInteraction,
  mediaError,
  reactions,
  shortcutsOpen,
  fullscreenChatOpen,
  isFullscreen,
  fullscreenChatSlot,
  computeExpectedTime,
  onLocalFilePick,
  onManualResync,
  onCloseShortcuts,
  onCloseFullscreenChat,
}: PlayerOverlaysProps) {
  return (
    <>
      {/* Subtle tactile click / double-tap feedback icon */}
      {centerFlash && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <div className="flex h-14 min-w-14 items-center justify-center rounded-full border border-white/15 bg-[#090a0d]/80 px-3 text-[#f3f4f6] backdrop-blur-sm">
            {centerFlash === "play" ? (
              <Play className="h-6 w-6 translate-x-0.5 fill-current" />
            ) : centerFlash === "pause" ? (
              <Pause className="h-6 w-6 fill-current" />
            ) : centerFlash === "back" ? (
              <span className="font-mono-tabular text-xs font-bold">-10s</span>
            ) : (
              <span className="font-mono-tabular text-xs font-bold">+10s</span>
            )}
          </div>
        </div>
      )}

      {/* Floating Ephemeral Cinema Reactions */}
      {reactions.length > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-20 right-5 z-20 flex flex-col items-end gap-1.5 overflow-visible"
        >
          {reactions.map((r, idx) => (
            <div
              key={r.id}
              style={{ marginRight: `${(idx % 3) * 14}px` }}
              className="animate-reaction-float flex items-center gap-1.5 rounded-full border border-white/12 bg-[#090a0d]/75 px-2.5 py-1 text-sm shadow-lg backdrop-blur-sm"
            >
              <span className="text-base leading-none">{r.emoji}</span>
              <span className="max-w-[90px] truncate text-[11px] font-semibold text-[#f3f4f6]">
                {r.userName}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Host Action / Presence Toast */}
      {lastActionNotice && (
        <div className="pointer-events-none absolute top-4 left-4 z-20 rounded-md border border-white/15 bg-[#090a0d]/85 px-3 py-1.5 text-xs font-medium text-[#f3f4f6] backdrop-blur-sm">
          {lastActionNotice}
        </div>
      )}

      {/* Local-Sync File Verification Pill */}
      {isLocalSyncMode && localObjectUrl && !isHost && localFileMatch.status !== "idle" && (
        <div
          className={`pointer-events-none absolute top-4 right-4 z-20 flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium backdrop-blur-sm ${
            localFileMatch.status === "matched"
              ? "border-emerald-500/35 bg-[#090a0d]/85 text-emerald-300"
              : "border-amber-500/45 bg-[#090a0d]/90 text-amber-200"
          }`}
        >
          {localFileMatch.status === "matched" ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>{localFileMatch.label}</span>
        </div>
      )}

      {/* Strict Mode Auto-Pause Banner */}
      {roomState.pausedForBuffer && (
        <div className="pointer-events-none absolute top-4 right-4 z-20 flex items-center gap-2 rounded-md border border-[var(--sync-warn)]/40 bg-[#090a0d]/90 px-3 py-1.5 text-xs font-medium text-amber-200 backdrop-blur-sm">
          <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--sync-warn)]" />
          <span>Waiting for {roomState.bufferingUser || "a viewer"} to finish buffering…</span>
        </div>
      )}

      {/* Fullscreen Translucent Chat Drawer */}
      {isFullscreen && fullscreenChatOpen && fullscreenChatSlot && (
        <div
          data-theme="dark"
          className="animate-drawer-in absolute top-3 right-3 bottom-24 z-40 flex w-[320px] max-w-[88vw] flex-col overflow-hidden rounded-xl border border-white/15 bg-[#090a0d]/88 text-[#f3f4f6] shadow-2xl backdrop-blur-md"
        >
          <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
            <span className="text-xs font-bold tracking-tight text-[#f3f4f6]">Fullscreen Chat</span>
            <button
              type="button"
              onClick={onCloseFullscreenChat}
              aria-label="Close fullscreen chat"
              className="rounded p-1 text-[#a3acb9] hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">{fullscreenChatSlot}</div>
        </div>
      )}

      {/* Synced Local File Picker Overlay */}
      {isLocalSyncMode && !localObjectUrl && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#090a0d]/92 px-6 text-center">
          <input
            ref={localFileInputRef}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={onLocalFilePick}
          />
          <FolderOpen className="mb-3 h-9 w-9 text-[#f0a528]" strokeWidth={1.6} />
          <h3 className="text-base font-bold text-[#f3f4f6]">
            Select your local copy of &ldquo;{roomState.videoTitle}&rdquo;
          </h3>
          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#a3acb9]">
            Pick the matching video file on your computer—it stays local on your device while
            staying frame-synced with the room host.
          </p>
          {roomState.localFileMeta && (
            <p className="font-mono-tabular mt-2 rounded border border-white/12 bg-white/5 px-2.5 py-1 text-[11px] text-[#d1d5db]">
              Host file: {roomState.localFileMeta.fileName} (
              {formatTimecode(roomState.localFileMeta.durationSec)})
            </p>
          )}
          <button
            type="button"
            onClick={() => localFileInputRef.current?.click()}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-md bg-[#f0a528] px-5 text-sm font-bold text-[#090a0d] transition-colors hover:bg-[#f7b94b] cursor-pointer"
          >
            <FolderOpen className="h-4 w-4" />
            <span>Choose Local Video File</span>
          </button>
        </div>
      )}

      {/* Browser Autoplay Gate Overlay */}
      {needsInteraction && effectiveSrc && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#090a0d]/85 px-6 text-center backdrop-blur-xs">
          <p className="text-sm font-semibold text-[#f3f4f6]">
            Screening is live at{" "}
            <span className="font-mono-tabular text-[#f0a528]">
              {formatTimecode(computeExpectedTime(roomState))}
            </span>
          </p>
          <p className="mt-1 text-xs text-[#a3acb9]">
            Click once to unlock audio and lock onto the host&apos;s exact timestamp.
          </p>
          <button
            type="button"
            onClick={onManualResync}
            className="mt-4 inline-flex h-10 items-center gap-2 rounded-md bg-[#f0a528] px-5 text-sm font-bold text-[#090a0d] transition-colors hover:bg-[#f7b94b] cursor-pointer"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>Join Screening &amp; Sync Audio</span>
          </button>
        </div>
      )}

      {/* Media Decode Error Overlay */}
      {mediaError && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#090a0d]/92 px-6 text-center">
          <ShieldAlert className="mb-2.5 h-8 w-8 text-[#ef4444]" />
          <p className="max-w-md text-sm font-semibold text-[#f3f4f6]">{mediaError}</p>
          {isLocalSyncMode && (
            <button
              type="button"
              onClick={() => localFileInputRef.current?.click()}
              className="mt-3 rounded-md border border-white/20 px-3.5 py-2 text-xs font-semibold text-[#f3f4f6] hover:bg-white/10 cursor-pointer"
            >
              Pick a different file
            </button>
          )}
        </div>
      )}

      {/* Keyboard Shortcuts Cheat Sheet Modal */}
      {shortcutsOpen && (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={onCloseShortcuts}
        >
          <div
            role="dialog"
            aria-label="Keyboard shortcuts"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl border border-white/15 bg-[#111318] p-5 text-[#f3f4f6] shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Keyboard className="h-4 w-4 text-[#f0a528]" />
                <h3 className="text-sm font-bold">Theater Shortcuts</h3>
              </div>
              <button
                type="button"
                onClick={onCloseShortcuts}
                aria-label="Close shortcuts"
                className="rounded p-1 text-[#a3acb9] hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {[
                { key: "Space / K", desc: isHost ? "Play / Pause room" : "Host only" },
                { key: "← / →", desc: isHost ? "Seek -10s / +10s" : "Host only" },
                { key: "↑ / ↓", desc: "Personal volume ±10%" },
                { key: "M", desc: "Mute / unmute your audio" },
                { key: "F", desc: "Toggle fullscreen" },
                { key: "C", desc: "Toggle loaded subtitles" },
                { key: "P", desc: "Picture-in-Picture" },
                { key: "V", desc: "Push-to-Talk (when enabled in Voice)" },
                { key: "?", desc: "Show / hide shortcuts" },
              ].map((row) => (
                <div
                  key={row.key}
                  className="flex items-center justify-between border-b border-white/8 py-1.5 last:border-b-0"
                >
                  <span className="text-[#a3acb9]">{row.desc}</span>
                  <kbd className="font-mono-tabular rounded border border-white/20 bg-[#181b23] px-2 py-0.5 text-[11px] font-semibold text-[#f3f4f6]">
                    {row.key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
