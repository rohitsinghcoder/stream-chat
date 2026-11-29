import { useEffect, useMemo, useRef, useState } from "react";
import {
  Crown,
  Film,
  HeadphoneOff,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  Pin,
  PinOff,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { VoiceChannelInfo, VoiceMemberState } from "../../../shared/types";
import type { PeerConnectionHealth } from "../../hooks/useVoiceChannels";
import type { CallStageMode } from "./VoiceDock";

interface VideoTileProps {
  member: VoiceMemberState;
  isSelf: boolean;
  isSpeaking: boolean;
  stream: MediaStream | null;
  streamsVersion: number;
  health?: PeerConnectionHealth;
  compact: boolean;
  pinned: boolean;
  locallyMuted: boolean;
  onTogglePin: () => void;
  onToggleLocalMute?: () => void;
}

const TILE_AVATAR_TONES = [
  "bg-amber-500/20 text-amber-300",
  "bg-emerald-500/20 text-emerald-300",
  "bg-sky-500/20 text-sky-300",
  "bg-rose-500/20 text-rose-300",
  "bg-violet-500/20 text-violet-300",
];

function tileToneForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return TILE_AVATAR_TONES[Math.abs(hash) % TILE_AVATAR_TONES.length];
}

function CallTile({
  member,
  isSelf,
  isSpeaking,
  stream,
  streamsVersion,
  health,
  compact,
  pinned,
  locallyMuted,
  onTogglePin,
  onToggleLocalMute,
}: VideoTileProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hasVideoFlag = member.videoEnabled || member.screenSharing;
  const liveVideoTrack = stream?.getVideoTracks().find((t) => t.readyState === "live") || null;
  const showVideo = hasVideoFlag && Boolean(liveVideoTrack);
  const mirrorSelfCam = isSelf && member.videoEnabled && !member.screenSharing;

  // Dedicated video-only MediaStream avoids Chrome/iOS Safari black-frame glitches when sharing a stream with <audio>
  const videoOnlyStream = useMemo(
    () => (liveVideoTrack ? new MediaStream([liveVideoTrack]) : null),
    [liveVideoTrack]
  );

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (showVideo && videoOnlyStream) {
      if (el.srcObject !== videoOnlyStream) {
        el.srcObject = videoOnlyStream;
      }
      if (el.paused) {
        void el.play().catch(() => {});
      }
    } else if (el.srcObject) {
      el.srcObject = null;
    }
  }, [showVideo, videoOnlyStream, streamsVersion, health]);

  const initial = (member.name.trim()[0] || "?").toUpperCase();

  return (
    <div
      className={`group relative overflow-hidden rounded-lg border bg-[#0e1015] transition-colors ${
        isSpeaking
          ? "border-[#22c55e] ring-1 ring-[#22c55e]/70"
          : "border-white/12 hover:border-white/25"
      } ${
        compact
          ? "h-16 w-28 shrink-0 sm:h-20 sm:w-36 lg:h-24 lg:w-40"
          : "h-full min-h-[120px] w-full"
      }`}
    >
      {showVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          onLoadedMetadata={(e) => {
            void e.currentTarget.play().catch(() => {});
          }}
          onCanPlay={(e) => {
            if (e.currentTarget.paused) {
              void e.currentTarget.play().catch(() => {});
            }
          }}
          className={`h-full w-full ${
            member.screenSharing ? "object-contain bg-black" : "object-cover"
          } ${mirrorSelfCam ? "-scale-x-100" : ""}`}
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-[#12151c]">
          <div
            className={`flex items-center justify-center rounded-full font-bold transition-transform ${
              compact ? "h-10 w-10 text-sm" : "h-14 w-14 text-lg"
            } ${
              member.role === "host"
                ? "bg-[#f0a528]/20 text-[#f0a528]"
                : tileToneForName(member.name)
            } ${isSpeaking ? "scale-105 ring-2 ring-[#22c55e]" : ""}`}
          >
            {initial}
          </div>
          {!compact && health && health !== "connected" && !isSelf && (
            <span className="font-mono-tabular text-[10px] text-[#a3acb9]">
              {health === "reconnecting"
                ? "Reconnecting…"
                : health === "failed"
                  ? "ICE failed"
                  : "Connecting…"}
            </span>
          )}
        </div>
      )}

      {/* Top-Left Live Screen / Connection Pill */}
      <div className="pointer-events-none absolute top-1.5 left-1.5 flex items-center gap-1">
        {member.screenSharing && (
          <span className="inline-flex items-center gap-1 rounded bg-[#ef4444] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
            <MonitorUp className="h-2.5 w-2.5" />
            Screen
          </span>
        )}
        {!isSelf && health && health !== "connected" && showVideo && (
          <span className="font-mono-tabular rounded bg-black/70 px-1.5 py-0.5 text-[9px] text-[#fde68a]">
            {health === "reconnecting" ? "Reconnecting" : "Connecting"}
          </span>
        )}
      </div>

      {/* Top-Right Hover / Touch Controls (Pin + Local Peer Mute) */}
      <div className="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-100 transition-opacity lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100">
        {!isSelf && onToggleLocalMute && (
          <button
            type="button"
            onClick={onToggleLocalMute}
            title={locallyMuted ? `Unmute ${member.name}` : `Mute ${member.name} locally`}
            aria-label={locallyMuted ? `Unmute ${member.name}` : `Mute ${member.name}`}
            className={`flex h-6 w-6 items-center justify-center rounded bg-black/75 text-white transition-colors hover:bg-black cursor-pointer ${
              locallyMuted ? "text-[#fca5a5]" : ""
            }`}
          >
            {locallyMuted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
          </button>
        )}
        <button
          type="button"
          onClick={onTogglePin}
          title={pinned ? "Unpin" : "Spotlight tile"}
          aria-label={pinned ? `Unpin ${member.name}` : `Spotlight ${member.name}`}
          className="flex h-6 w-6 items-center justify-center rounded bg-black/75 text-white transition-colors hover:bg-black cursor-pointer"
        >
          {pinned ? <PinOff className="h-3 w-3 text-[#f0a528]" /> : <Pin className="h-3 w-3" />}
        </button>
      </div>

      {/* Bottom Name & Mic State Bar */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-1.5 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-2 pt-4 pb-1.5">
        <span className="flex min-w-0 items-center gap-1 text-[11px] font-semibold text-[#f3f4f6]">
          {member.role === "host" && <Crown className="h-3 w-3 shrink-0 text-[#f0a528]" />}
          <span className="truncate">
            {member.name}
            {isSelf ? " (You)" : ""}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {member.deafened ? (
            <HeadphoneOff className="h-3 w-3 text-[#fca5a5]" />
          ) : member.muted || member.listenOnly ? (
            <MicOff className="h-3 w-3 text-[#fca5a5]" />
          ) : isSpeaking ? (
            <Mic className="h-3 w-3 text-[#22c55e]" />
          ) : null}
        </span>
      </div>
    </div>
  );
}

interface VoiceCallStageProps {
  activeChannel: VoiceChannelInfo;
  members: VoiceMemberState[];
  myParticipantId: string;
  speakingParticipantIds: Set<string>;
  localVideoStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  streamsVersion: number;
  peerHealthMap: Record<string, PeerConnectionHealth>;
  locallyMutedPeers: Record<string, boolean>;
  stageMode: CallStageMode;
  muted: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  onStageModeChange: (mode: CallStageMode) => void;
  onToggleLocalPeerMute: (peerId: string) => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onToggleScreenShare: () => void;
  onLeave: () => void;
}

/**
 * Watch-party-calibrated Call Stage supporting 3 modes:
 * - "strip": Compact top filmstrip of live cams & speaking avatars while watching the movie
 * - "focus": Full Discord-style video grid (with 1-click spotlight pinning & Back to Film)
 * - "minimized": Zero obstruction — rendered separately as a tiny floating speaker toast
 */
export function VoiceCallStage({
  activeChannel,
  members,
  myParticipantId,
  speakingParticipantIds,
  localVideoStream,
  remoteStreams,
  streamsVersion,
  peerHealthMap,
  locallyMutedPeers,
  stageMode,
  muted,
  videoEnabled,
  screenSharing,
  onStageModeChange,
  onToggleLocalPeerMute,
  onToggleMute,
  onToggleCamera,
  onToggleScreenShare,
  onLeave,
}: VoiceCallStageProps) {
  const [pinnedId, setPinnedId] = useState<string | null>(null);

  // Clear pin if pinned participant left the channel
  const effectivePinnedId =
    pinnedId && members.some((m) => m.participantId === pinnedId) ? pinnedId : null;

  if (stageMode === "minimized") {
    const activeSpeakers = members.filter(
      (m) => !m.muted && speakingParticipantIds.has(m.participantId)
    );
    if (activeSpeakers.length === 0) return null;

    const names = activeSpeakers
      .slice(0, 2)
      .map((s) => (s.participantId === myParticipantId ? "You" : s.name))
      .join(", ");
    const extra = activeSpeakers.length > 2 ? ` +${activeSpeakers.length - 2}` : "";

    return (
      <div className="pointer-events-auto absolute top-3 right-3 z-25 flex items-center gap-2 rounded-full border border-[#22c55e]/45 bg-[#090a0d]/88 py-1 pr-1.5 pl-2.5 text-xs text-[#f3f4f6] shadow-lg backdrop-blur-md">
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#22c55e]" />
        <span className="max-w-[160px] truncate font-medium">
          {names}
          {extra} speaking
        </span>
        <button
          type="button"
          onClick={() => onStageModeChange("strip")}
          className="rounded-full bg-white/12 px-2 py-0.5 text-[10px] font-semibold text-[#f3f4f6] hover:bg-white/20 cursor-pointer"
        >
          Show
        </button>
      </div>
    );
  }

  // Strip Mode: Sleek collapsible camera/avatar ribbon above the synced video
  if (stageMode === "strip") {
    return (
      <div className="shrink-0 border-b border-white/10 bg-[#0b0d12] px-3 py-2 text-[#f3f4f6]">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#22c55e]" />
            <span className="truncate font-semibold">{activeChannel.name}</span>
            <span className="font-mono-tabular text-[11px] text-[#a3acb9]">
              {members.length} {members.length === 1 ? "member" : "members"}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => onStageModeChange("focus")}
              title="Expand video call grid"
              className="inline-flex h-6 items-center gap-1 rounded border border-white/12 bg-white/6 px-2 text-[11px] font-medium text-[#d1d5db] hover:border-white/25 hover:text-white cursor-pointer"
            >
              <Maximize2 className="h-3 w-3" />
              <span className="hidden sm:inline">Expand Call</span>
            </button>
            <button
              type="button"
              onClick={() => onStageModeChange("minimized")}
              title="Hide call strip for theater focus (audio stays connected)"
              className="inline-flex h-6 items-center gap-1 rounded border border-white/12 bg-white/6 px-2 text-[11px] font-medium text-[#d1d5db] hover:border-white/25 hover:text-white cursor-pointer"
            >
              <Minimize2 className="h-3 w-3" />
              <span className="hidden sm:inline">Theater</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {members.map((member) => {
            const isSelf = member.participantId === myParticipantId;
            const stream = isSelf
              ? localVideoStream
              : remoteStreams[member.participantId] || null;
            return (
              <CallTile
                key={member.participantId}
                member={member}
                isSelf={isSelf}
                isSpeaking={!member.muted && speakingParticipantIds.has(member.participantId)}
                stream={stream}
                streamsVersion={streamsVersion}
                health={peerHealthMap[member.participantId]}
                compact
                pinned={effectivePinnedId === member.participantId}
                locallyMuted={Boolean(locallyMutedPeers[member.participantId])}
                onTogglePin={() => {
                  setPinnedId(member.participantId);
                  onStageModeChange("focus");
                }}
                onToggleLocalMute={
                  isSelf ? undefined : () => onToggleLocalPeerMute(member.participantId)
                }
              />
            );
          })}
        </div>
      </div>
    );
  }

  // Focus Mode: Full Discord-style Video Call Grid & Spotlight
  // On mobile (<lg), expands cleanly to full viewport like Discord mobile; on lg+ fills stage beside sidebar.
  const screenShareSupported =
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getDisplayMedia === "function";
  const pinnedMember = effectivePinnedId
    ? members.find((m) => m.participantId === effectivePinnedId) || null
    : null;
  const unpinnedMembers = pinnedMember
    ? members.filter((m) => m.participantId !== pinnedMember.participantId)
    : members;

  const gridColsClass =
    members.length <= 1
      ? "max-w-2xl grid-cols-1"
      : members.length === 2
        ? "max-w-5xl grid-cols-1 md:grid-cols-2"
        : members.length <= 4
          ? "max-w-5xl grid-cols-1 sm:grid-cols-2"
          : "max-w-6xl grid-cols-2 lg:grid-cols-3";

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#090a0d] text-[#f3f4f6] lg:absolute lg:z-30">
      {/* Call Stage Top Bar */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#0d0f14] px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
          <span className="h-2 w-2 shrink-0 rounded-full bg-[#22c55e]" />
          <h2 className="font-display-world truncate text-sm font-bold">
            {activeChannel.name}
          </h2>
          <span className="font-mono-tabular shrink-0 whitespace-nowrap rounded bg-white/8 px-2 py-0.5 text-[11px] text-[#a3acb9]">
            {members.length}
            <span className="hidden sm:inline"> in channel</span>
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => onStageModeChange("strip")}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#f0a528] px-2.5 text-xs font-bold text-[#090a0d] transition-colors hover:bg-[#f7b94b] cursor-pointer sm:px-3"
          >
            <Film className="h-3.5 w-3.5 shrink-0" />
            <span className="sm:hidden">Film</span>
            <span className="hidden sm:inline">Back to Film</span>
          </button>
          <button
            type="button"
            onClick={() => onStageModeChange("minimized")}
            title="Minimize call overlay"
            aria-label="Minimize call overlay"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/15 bg-white/6 text-[#d1d5db] hover:bg-white/12 hover:text-white cursor-pointer"
          >
            <Minimize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main Spotlight or Responsive Gallery */}
      <div className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto p-3 sm:p-4">
        {pinnedMember ? (
          <div className="my-auto flex h-full w-full max-w-5xl flex-col gap-2.5">
            <div className="min-h-0 flex-1">
              <CallTile
                member={pinnedMember}
                isSelf={pinnedMember.participantId === myParticipantId}
                isSpeaking={
                  !pinnedMember.muted &&
                  speakingParticipantIds.has(pinnedMember.participantId)
                }
                stream={
                  pinnedMember.participantId === myParticipantId
                    ? localVideoStream
                    : remoteStreams[pinnedMember.participantId] || null
                }
                streamsVersion={streamsVersion}
                health={peerHealthMap[pinnedMember.participantId]}
                compact={false}
                pinned
                locallyMuted={Boolean(locallyMutedPeers[pinnedMember.participantId])}
                onTogglePin={() => setPinnedId(null)}
                onToggleLocalMute={
                  pinnedMember.participantId === myParticipantId
                    ? undefined
                    : () => onToggleLocalPeerMute(pinnedMember.participantId)
                }
              />
            </div>
            {unpinnedMembers.length > 0 && (
              <div className="flex shrink-0 items-center justify-center gap-2 overflow-x-auto pb-0.5">
                {unpinnedMembers.map((member) => {
                  const isSelf = member.participantId === myParticipantId;
                  return (
                    <CallTile
                      key={member.participantId}
                      member={member}
                      isSelf={isSelf}
                      isSpeaking={
                        !member.muted && speakingParticipantIds.has(member.participantId)
                      }
                      stream={
                        isSelf
                          ? localVideoStream
                          : remoteStreams[member.participantId] || null
                      }
                      streamsVersion={streamsVersion}
                      health={peerHealthMap[member.participantId]}
                      compact
                      pinned={false}
                      locallyMuted={Boolean(locallyMutedPeers[member.participantId])}
                      onTogglePin={() => setPinnedId(member.participantId)}
                      onToggleLocalMute={
                        isSelf
                          ? undefined
                          : () => onToggleLocalPeerMute(member.participantId)
                      }
                    />
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div
            className={`my-auto grid w-full gap-2.5 ${
              members.length <= 2 ? "h-full max-h-[440px]" : "auto-rows-[minmax(140px,1fr)]"
            } ${gridColsClass}`}
          >
            {members.map((member) => {
              const isSelf = member.participantId === myParticipantId;
              return (
                <CallTile
                  key={member.participantId}
                  member={member}
                  isSelf={isSelf}
                  isSpeaking={
                    !member.muted && speakingParticipantIds.has(member.participantId)
                  }
                  stream={
                    isSelf
                      ? localVideoStream
                      : remoteStreams[member.participantId] || null
                  }
                  streamsVersion={streamsVersion}
                  health={peerHealthMap[member.participantId]}
                  compact={false}
                  pinned={false}
                  locallyMuted={Boolean(locallyMutedPeers[member.participantId])}
                  onTogglePin={() => setPinnedId(member.participantId)}
                  onToggleLocalMute={
                    isSelf ? undefined : () => onToggleLocalPeerMute(member.participantId)
                  }
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Floating Call Deck (safe-area aware on mobile) */}
      <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-white/10 bg-[#0d0f14] px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4">
        <button
          type="button"
          onClick={onToggleMute}
          className={`inline-flex h-11 items-center gap-2 rounded-full border px-4 text-xs font-semibold transition-colors cursor-pointer sm:h-10 ${
            muted
              ? "border-[#ef4444]/50 bg-[#ef4444]/20 text-[#fca5a5]"
              : "border-white/15 bg-white/10 text-white hover:bg-white/15"
          }`}
        >
          {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          <span>{muted ? "Unmute" : "Mute"}</span>
        </button>

        <button
          type="button"
          onClick={onToggleCamera}
          className={`inline-flex h-11 items-center gap-2 rounded-full border px-4 text-xs font-semibold transition-colors cursor-pointer sm:h-10 ${
            videoEnabled
              ? "border-[#22c55e]/50 bg-[#22c55e]/20 text-[#86efac]"
              : "border-white/15 bg-white/10 text-white hover:bg-white/15"
          }`}
        >
          {videoEnabled ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
          <span>{videoEnabled ? "Stop Video" : "Camera"}</span>
        </button>

        {screenShareSupported && (
          <button
            type="button"
            onClick={onToggleScreenShare}
            className={`inline-flex h-11 items-center gap-2 rounded-full border px-4 text-xs font-semibold transition-colors cursor-pointer sm:h-10 ${
              screenSharing
                ? "border-[#f0a528]/60 bg-[#f0a528]/20 text-[#f0a528]"
                : "border-white/15 bg-white/10 text-white hover:bg-white/15"
            }`}
          >
            {screenSharing ? (
              <MonitorOff className="h-4 w-4" />
            ) : (
              <MonitorUp className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">
              {screenSharing ? "Stop Share" : "Share Screen"}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onLeave}
          className="inline-flex h-11 items-center gap-2 rounded-full bg-[#ef4444] px-4 text-xs font-bold text-white transition-colors hover:bg-[#dc2626] cursor-pointer sm:h-10"
        >
          <PhoneOff className="h-4 w-4" />
          <span>Leave</span>
        </button>
      </div>
    </div>
  );
}
