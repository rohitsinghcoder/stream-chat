import { useState } from "react";
import {
  HeadphoneOff,
  Headphones,
  LayoutGrid,
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  SlidersHorizontal,
  Video,
  VideoOff,
} from "lucide-react";
import type { VoiceChannelInfo } from "../../../shared/types";
import type { DuckingLevel } from "../../../shared/voiceMath";
import type { MediaDeviceOption } from "../../hooks/useVoiceChannels";
import { VoiceSettingsPopover } from "./VoiceSettingsPopover";

export type CallStageMode = "strip" | "focus" | "minimized";

interface VoiceDockProps {
  activeChannel: VoiceChannelInfo;
  connectedPeerCount: number;
  activeVideoCount: number;
  muted: boolean;
  deafened: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  listenOnly: boolean;
  isDuckingActive: boolean;
  duckingLevel: DuckingLevel;
  pushToTalkEnabled: boolean;
  pttPressed: boolean;
  stageMode: CallStageMode;
  iceProvider: "cloudflare-turn" | "stun";
  audioInputs: MediaDeviceOption[];
  videoInputs: MediaDeviceOption[];
  selectedAudioInputId: string;
  selectedVideoInputId: string;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleCamera: () => void;
  onToggleScreenShare: () => void;
  onLeave: () => void;
  onStageModeChange: (mode: CallStageMode) => void;
  onDuckingChange: (level: DuckingLevel) => void;
  onPushToTalkChange: (enabled: boolean) => void;
  onPttActiveChange: (active: boolean) => void;
  onSelectAudioInput: (deviceId: string) => void;
  onSelectVideoInput: (deviceId: string) => void;
}

/**
 * Persistent Discord-style "Voice Connected" dock pinned at the bottom of the sidebar
 * so users keep instant call controls while reading Room Chat or Audience telemetry.
 */
export function VoiceDock({
  activeChannel,
  connectedPeerCount,
  activeVideoCount,
  muted,
  deafened,
  videoEnabled,
  screenSharing,
  listenOnly,
  isDuckingActive,
  duckingLevel,
  pushToTalkEnabled,
  pttPressed,
  stageMode,
  iceProvider,
  audioInputs,
  videoInputs,
  selectedAudioInputId,
  selectedVideoInputId,
  onToggleMute,
  onToggleDeafen,
  onToggleCamera,
  onToggleScreenShare,
  onLeave,
  onStageModeChange,
  onDuckingChange,
  onPushToTalkChange,
  onPttActiveChange,
  onSelectAudioInput,
  onSelectVideoInput,
}: VoiceDockProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const screenShareSupported =
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getDisplayMedia === "function";

  const cycleStageMode = () => {
    if (stageMode === "minimized") onStageModeChange("strip");
    else if (stageMode === "strip") onStageModeChange("focus");
    else onStageModeChange("minimized");
  };

  return (
    <div className="relative shrink-0 border-t border-[var(--border-strong)] bg-[var(--bg-bar)] px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
      <VoiceSettingsPopover
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        duckingLevel={duckingLevel}
        onDuckingChange={onDuckingChange}
        pushToTalkEnabled={pushToTalkEnabled}
        onPushToTalkChange={onPushToTalkChange}
        audioInputs={audioInputs}
        videoInputs={videoInputs}
        selectedAudioInputId={selectedAudioInputId}
        selectedVideoInputId={selectedVideoInputId}
        onSelectAudioInput={onSelectAudioInput}
        onSelectVideoInput={onSelectVideoInput}
        iceProvider={iceProvider}
        activePeerCount={connectedPeerCount}
        activeVideoCount={activeVideoCount}
      />

      {/* Status Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--sync-green)]" />
            <span className="text-[11px] font-bold tracking-tight text-[var(--sync-green-text)]">
              {listenOnly ? "Listening" : "Voice Connected"}
            </span>
            {isDuckingActive && duckingLevel !== "off" && (
              <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.2 text-[9px] font-bold uppercase tracking-wider text-[var(--accent-amber)]">
                Ducking
              </span>
            )}
          </div>
          <p className="truncate text-[11px] text-[var(--text-secondary)]">
            {activeChannel.name}
            <span className="font-mono-tabular text-[var(--text-muted)]">
              {" "}
              · {connectedPeerCount + 1} in call
            </span>
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={cycleStageMode}
            title={
              stageMode === "focus"
                ? "Minimize call stage"
                : stageMode === "strip"
                  ? "Expand full video grid"
                  : "Show call strip"
            }
            aria-label="Switch video call layout"
            className={`world-control flex h-8 w-8 items-center justify-center border transition-colors cursor-pointer sm:h-7 sm:w-7 ${
              stageMode === "focus"
                ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-amber)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen((o) => !o)}
            title="Voice & audio settings"
            aria-label="Voice and video settings"
            aria-expanded={settingsOpen}
            className={`world-control flex h-8 w-8 items-center justify-center border transition-colors cursor-pointer sm:h-7 sm:w-7 ${
              settingsOpen
                ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-amber)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onLeave}
            title="Disconnect from voice channel"
            aria-label="Disconnect from voice channel"
            className="world-control ml-0.5 flex h-8 w-8 items-center justify-center border border-[var(--sync-error)]/35 bg-[var(--sync-error)]/15 text-[var(--sync-error-text)] transition-colors hover:bg-[var(--sync-error)] hover:text-white cursor-pointer sm:h-7 sm:w-7"
          >
            <PhoneOff className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Discord Media Control Bar (adapts cleanly to 3 cols on mobile browsers without getDisplayMedia) */}
      <div
        className={`mt-2 grid gap-1.5 ${
          screenShareSupported ? "grid-cols-4" : "grid-cols-3"
        }`}
      >
        <button
          type="button"
          onClick={onToggleMute}
          title={
            listenOnly
              ? "Retry enabling microphone"
              : muted
                ? "Unmute microphone"
                : "Mute microphone"
          }
          aria-label={muted ? "Unmute microphone" : "Mute microphone"}
          className={`world-control flex h-9 items-center justify-center gap-1 border text-[11px] font-semibold transition-colors cursor-pointer sm:h-8 ${
            muted || listenOnly
              ? "border-[var(--sync-error)]/40 bg-[var(--sync-error)]/15 text-[var(--sync-error-text)]"
              : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          }`}
        >
          {muted || listenOnly ? (
            <MicOff className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Mic className="h-3.5 w-3.5 shrink-0" />
          )}
          <span className="truncate">{listenOnly ? "Mic" : muted ? "Muted" : "Mic"}</span>
        </button>

        <button
          type="button"
          onClick={onToggleDeafen}
          title={deafened ? "Undeafen audio" : "Deafen (mute friends & mic)"}
          aria-label={deafened ? "Undeafen" : "Deafen"}
          className={`world-control flex h-9 items-center justify-center gap-1 border text-[11px] font-semibold transition-colors cursor-pointer sm:h-8 ${
            deafened
              ? "border-[var(--sync-error)]/40 bg-[var(--sync-error)]/15 text-[var(--sync-error-text)]"
              : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          }`}
        >
          {deafened ? (
            <HeadphoneOff className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Headphones className="h-3.5 w-3.5 shrink-0" />
          )}
          <span className="truncate">{deafened ? "Deaf" : "Audio"}</span>
        </button>

        <button
          type="button"
          onClick={onToggleCamera}
          title={videoEnabled ? "Turn camera off" : "Turn camera on"}
          aria-label={videoEnabled ? "Turn camera off" : "Turn camera on"}
          className={`world-control flex h-9 items-center justify-center gap-1 border text-[11px] font-semibold transition-colors cursor-pointer sm:h-8 ${
            videoEnabled
              ? "border-[var(--sync-green)]/45 bg-[var(--sync-green)]/15 text-[var(--sync-green-text)]"
              : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          }`}
        >
          {videoEnabled ? (
            <Video className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <VideoOff className="h-3.5 w-3.5 shrink-0" />
          )}
          <span className="truncate">Cam</span>
        </button>

        {screenShareSupported && (
          <button
            type="button"
            onClick={onToggleScreenShare}
            title={screenSharing ? "Stop sharing screen" : "Share your screen"}
            aria-label={screenSharing ? "Stop screen share" : "Share screen"}
            className={`world-control flex h-9 items-center justify-center gap-1 border text-[11px] font-semibold transition-colors cursor-pointer sm:h-8 ${
              screenSharing
                ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-amber)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
            }`}
          >
            {screenSharing ? (
              <MonitorOff className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <MonitorUp className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="truncate">Share</span>
          </button>
        )}
      </div>

      {/* Optional Push-to-Talk Hold Strip */}
      {pushToTalkEnabled && !listenOnly && !deafened && (
        <button
          type="button"
          onPointerDown={() => onPttActiveChange(true)}
          onPointerUp={() => onPttActiveChange(false)}
          onPointerLeave={() => onPttActiveChange(false)}
          onPointerCancel={() => onPttActiveChange(false)}
          className={`world-control mt-2 flex h-7 w-full items-center justify-center gap-1.5 border text-[11px] font-semibold transition-colors select-none cursor-pointer ${
            pttPressed
              ? "border-[var(--sync-green)] bg-[var(--sync-green)]/20 text-[var(--sync-green-text)]"
              : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
          }`}
        >
          <Mic className="h-3 w-3" />
          <span>{pttPressed ? "Transmitting…" : "Hold V or Press to Talk"}</span>
        </button>
      )}
    </div>
  );
}
