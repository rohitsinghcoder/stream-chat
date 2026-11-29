import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Headphones, Mic, ShieldCheck, Video, Volume2, X } from "lucide-react";
import { VOICE_MESH_SOFT_VIDEO_CAP, type DuckingLevel } from "../../../shared/voiceMath";
import type { MediaDeviceOption } from "../../hooks/useVoiceChannels";

interface VoiceSettingsPopoverProps {
  open: boolean;
  onClose: () => void;
  duckingLevel: DuckingLevel;
  onDuckingChange: (level: DuckingLevel) => void;
  pushToTalkEnabled: boolean;
  onPushToTalkChange: (enabled: boolean) => void;
  audioInputs: MediaDeviceOption[];
  videoInputs: MediaDeviceOption[];
  selectedAudioInputId: string;
  selectedVideoInputId: string;
  onSelectAudioInput: (deviceId: string) => void;
  onSelectVideoInput: (deviceId: string) => void;
  iceProvider: "cloudflare-turn" | "stun";
  activePeerCount: number;
  activeVideoCount: number;
}

const DUCKING_OPTIONS: Array<{ value: DuckingLevel; label: string }> = [
  { value: "off", label: "Off" },
  { value: "gentle", label: "Gentle" },
  { value: "standard", label: "Smart" },
  { value: "strong", label: "Deep" },
];

export function VoiceSettingsPopover({
  open,
  onClose,
  duckingLevel,
  onDuckingChange,
  pushToTalkEnabled,
  onPushToTalkChange,
  audioInputs,
  videoInputs,
  selectedAudioInputId,
  selectedVideoInputId,
  onSelectAudioInput,
  onSelectVideoInput,
  iceProvider,
  activePeerCount,
  activeVideoCount,
}: VoiceSettingsPopoverProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  const portalTarget = document.fullscreenElement || document.body;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/55 p-2 backdrop-blur-[1px] sm:items-end sm:justify-end sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Voice and video settings"
        onClick={(e) => e.stopPropagation()}
        className="world-card max-h-[calc(100dvh-24px)] w-full max-w-[360px] overflow-y-auto border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-xs text-[var(--text-primary)] shadow-2xl sm:max-w-[320px]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
          <span className="font-display-world text-sm font-bold">Voice &amp; Video Settings</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close voice settings"
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 space-y-3.5">
          {/* Smart Watch-Party Audio Ducking */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                <Volume2 className="h-3.5 w-3.5 text-[var(--accent-amber)]" />
                <span>Smart Film Ducking</span>
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
              Smoothly dips movie volume while friends speak so voices stay crisp.
            </p>
            <div className="grid grid-cols-4 gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] p-1">
              {DUCKING_OPTIONS.map((opt) => {
                const active = duckingLevel === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onDuckingChange(opt.value)}
                    className={`rounded py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? "bg-[var(--accent-amber)] text-[var(--accent-ink)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Push-to-Talk Mode */}
          <div className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2">
            <div className="min-w-0">
              <p className="font-semibold text-[var(--text-primary)]">Push-to-Talk</p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Hold{" "}
                <kbd className="font-mono-tabular rounded border border-[var(--border-strong)] px-1 text-[10px]">
                  V
                </kbd>{" "}
                to transmit mic
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={pushToTalkEnabled}
              onClick={() => onPushToTalkChange(!pushToTalkEnabled)}
              className={`relative h-5 w-9 shrink-0 rounded-full border transition-colors cursor-pointer ${
                pushToTalkEnabled
                  ? "border-[var(--accent-amber)] bg-[var(--accent-amber)]"
                  : "border-[var(--border-strong)] bg-[var(--bg-input)]"
              }`}
            >
              <span
                className={`block h-3.5 w-3.5 rounded-full transition-transform ${
                  pushToTalkEnabled
                    ? "translate-x-4 bg-[var(--accent-ink)]"
                    : "translate-x-0.5 bg-[var(--text-secondary)]"
                }`}
              />
            </button>
          </div>

          {/* Microphone Selector */}
          {audioInputs.length > 0 && (
            <div className="space-y-1">
              <label
                htmlFor="voice-mic-select"
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]"
              >
                <Mic className="h-3 w-3" />
                <span>Microphone</span>
              </label>
              <select
                id="voice-mic-select"
                value={selectedAudioInputId}
                onChange={(e) => onSelectAudioInput(e.target.value)}
                className="world-control h-8 w-full border border-[var(--border-strong)] bg-[var(--bg-input)] px-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-amber)] focus:outline-none"
              >
                <option value="">System Default Mic</option>
                {audioInputs.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Camera Selector */}
          {videoInputs.length > 0 && (
            <div className="space-y-1">
              <label
                htmlFor="voice-cam-select"
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]"
              >
                <Video className="h-3 w-3" />
                <span>Camera</span>
              </label>
              <select
                id="voice-cam-select"
                value={selectedVideoInputId}
                onChange={(e) => onSelectVideoInput(e.target.value)}
                className="world-control h-8 w-full border border-[var(--border-strong)] bg-[var(--bg-input)] px-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-amber)] focus:outline-none"
              >
                <option value="">System Default Camera</option>
                {videoInputs.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Mesh bandwidth advisory when >6 video feeds */}
          {activeVideoCount > VOICE_MESH_SOFT_VIDEO_CAP && (
            <div className="rounded-md border border-[var(--sync-warn)]/35 bg-[var(--sync-warn)]/10 px-2.5 py-2 text-[11px] text-[var(--sync-warn-text)]">
              {activeVideoCount} cameras active — bitrates are automatically throttled to keep P2P
              playback smooth.
            </div>
          )}

          {/* Transport & Headphone Hint */}
          <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5 text-[11px] text-[var(--text-muted)]">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--sync-green)]" />
                <span>
                  {iceProvider === "cloudflare-turn"
                    ? "Cloudflare TURN + DTLS"
                    : "WebRTC P2P + AEC3"}
                </span>
              </span>
              <span className="font-mono-tabular">
                {activePeerCount} {activePeerCount === 1 ? "peer" : "peers"}
              </span>
            </div>
            <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-[var(--text-muted)]">
              <Headphones className="mt-0.5 h-3 w-3 shrink-0" />
              <span>Headphones recommended during watch parties to eliminate movie echo.</span>
            </p>
          </div>
        </div>
      </div>
    </div>,
    portalTarget
  );
}
