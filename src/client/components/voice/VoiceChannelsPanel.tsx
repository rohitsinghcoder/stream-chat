import { useState, type FormEvent } from "react";
import {
  Crown,
  HeadphoneOff,
  Mic,
  MicOff,
  MonitorUp,
  Plus,
  Trash2,
  Video,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type {
  ParticipantRole,
  VoiceChannelInfo,
  VoiceChannelKind,
  VoiceMemberState,
} from "../../../shared/types";
import { MAX_CUSTOM_VOICE_CHANNELS } from "../../../shared/voiceMath";

interface VoiceChannelsPanelProps {
  channels: VoiceChannelInfo[];
  members: VoiceMemberState[];
  activeChannelId: string | null;
  joiningChannelId: string | null;
  myParticipantId: string;
  myRole: ParticipantRole;
  speakingParticipantIds: Set<string>;
  listenOnly: boolean;
  voiceNotice: string;
  peerVolumes: Record<string, number>;
  locallyMutedPeers: Record<string, boolean>;
  onJoinChannel: (channelId: string, options?: { withVideo?: boolean }) => void;
  onCreateChannel: (name: string, kind: VoiceChannelKind) => void;
  onDeleteChannel: (channelId: string) => void;
  onSetPeerVolume: (peerId: string, vol: number) => void;
  onToggleLocalPeerMute: (peerId: string) => void;
  onRetryMic: () => void;
  onDismissNotice: () => void;
}

const AVATAR_TONES = [
  "bg-amber-500/20 text-amber-300",
  "bg-emerald-500/20 text-emerald-300",
  "bg-sky-500/20 text-sky-300",
  "bg-rose-500/20 text-rose-300",
  "bg-violet-500/20 text-violet-300",
];

function toneForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

export function VoiceChannelsPanel({
  channels,
  members,
  activeChannelId,
  joiningChannelId,
  myParticipantId,
  myRole,
  speakingParticipantIds,
  listenOnly,
  voiceNotice,
  peerVolumes,
  locallyMutedPeers,
  onJoinChannel,
  onCreateChannel,
  onDeleteChannel,
  onSetPeerVolume,
  onToggleLocalPeerMute,
  onRetryMic,
  onDismissNotice,
}: VoiceChannelsPanelProps) {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newKind, setNewKind] = useState<VoiceChannelKind>("voice");
  const [expandedVolumePeerId, setExpandedVolumePeerId] = useState<string | null>(null);

  const customCount = channels.filter((c) => !c.isDefault).length;
  const canAddMore = customCount < MAX_CUSTOM_VOICE_CHANNELS;

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean) return;
    onCreateChannel(clean, newKind);
    setNewName("");
    setNewKind("voice");
    setCreating(false);
  };

  return (
    <div className="flex flex-1 flex-col overflow-y-auto px-3 py-3">
      {/* Header Row (Discord-style VOICE & VIDEO CHANNELS + Create button) */}
      <div className="mb-2 flex items-center justify-between px-1">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
          Voice &amp; Video Channels
        </span>
        {canAddMore && (
          <button
            type="button"
            onClick={() => setCreating((o) => !o)}
            title="Create a new voice or video channel"
            aria-label="Create voice or video channel"
            className="world-control flex h-6 w-6 items-center justify-center border border-transparent text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {creating ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>

      {/* Inline Create Channel Form */}
      {creating && (
        <form
          onSubmit={handleCreateSubmit}
          className="world-card mb-3 space-y-2 border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-2.5"
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Channel name (e.g. Spoilers)"
            maxLength={32}
            autoFocus
            aria-label="New channel name"
            className="world-control h-8 w-full border border-[var(--border-strong)] bg-[var(--bg-input)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-amber)] focus:outline-none"
          />
          <div className="flex items-center justify-between gap-2">
            <div className="grid flex-1 grid-cols-2 gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] p-0.5">
              <button
                type="button"
                onClick={() => setNewKind("voice")}
                className={`inline-flex items-center justify-center gap-1 rounded py-1 text-[11px] font-semibold cursor-pointer ${
                  newKind === "voice"
                    ? "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Volume2 className="h-3 w-3" />
                <span>Voice</span>
              </button>
              <button
                type="button"
                onClick={() => setNewKind("video")}
                className={`inline-flex items-center justify-center gap-1 rounded py-1 text-[11px] font-semibold cursor-pointer ${
                  newKind === "video"
                    ? "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Video className="h-3 w-3" />
                <span>Video</span>
              </button>
            </div>
            <button
              type="submit"
              disabled={!newName.trim()}
              className="world-cta h-7 bg-[var(--accent-amber)] px-3 text-[11px] font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-amber-hover)] cursor-pointer disabled:opacity-40"
            >
              Create
            </button>
          </div>
        </form>
      )}

      {/* Non-blocking Notice / Listen-Only Banner */}
      {voiceNotice && (
        <div className="mb-3 flex items-start justify-between gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-2 text-[11px] text-[var(--text-secondary)]">
          <div className="space-y-1">
            <p className="leading-relaxed">{voiceNotice}</p>
            {listenOnly && activeChannelId && (
              <button
                type="button"
                onClick={onRetryMic}
                className="inline-flex items-center gap-1 rounded bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-amber)] hover:bg-[var(--accent-amber)] hover:text-[var(--accent-ink)] cursor-pointer"
              >
                <Mic className="h-3 w-3" />
                <span>Enable Microphone</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onDismissNotice}
            aria-label="Dismiss voice notice"
            className="shrink-0 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Discord-style Channel Tree */}
      <div className="space-y-1.5">
        {channels.map((channel) => {
          const channelMembers = members.filter((m) => m.channelId === channel.id);
          const isJoined = activeChannelId === channel.id;
          const isJoining = joiningChannelId === channel.id;
          const isVideoChannel = channel.kind === "video";
          const canDelete = !channel.isDefault && myRole === "host";

          return (
            <div key={channel.id} className="space-y-0.5">
              {/* Channel Header Row */}
              <div
                className={`group flex items-center gap-1 rounded-lg border px-2 py-2 transition-colors sm:py-1.5 ${
                  isJoined
                    ? "border-[var(--sync-green)]/40 bg-[var(--sync-green)]/10"
                    : "border-transparent hover:border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]"
                }`}
              >
                <button
                  type="button"
                  disabled={Boolean(joiningChannelId)}
                  onClick={() =>
                    onJoinChannel(channel.id, { withVideo: isVideoChannel })
                  }
                  className="flex min-h-[28px] min-w-0 flex-1 items-center gap-2 text-left cursor-pointer disabled:opacity-60"
                >
                  {isVideoChannel ? (
                    <Video
                      className={`h-4 w-4 shrink-0 ${
                        isJoined ? "text-[var(--sync-green)]" : "text-[var(--text-muted)]"
                      }`}
                    />
                  ) : (
                    <Volume2
                      className={`h-4 w-4 shrink-0 ${
                        isJoined ? "text-[var(--sync-green)]" : "text-[var(--text-muted)]"
                      }`}
                    />
                  )}
                  <span
                    className={`truncate text-xs font-semibold ${
                      isJoined
                        ? "text-[var(--text-primary)]"
                        : "text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {channel.name}
                  </span>
                  {isJoining && (
                    <span className="text-[10px] text-[var(--accent-amber)]">Joining…</span>
                  )}
                </button>

                <div className="flex shrink-0 items-center gap-1">
                  {channelMembers.length > 0 && (
                    <span className="font-mono-tabular rounded-full bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                      {channelMembers.length}
                    </span>
                  )}

                  {/* Quick Join With Camera button on voice channels (always visible on touch devices) */}
                  {!isJoined && !isVideoChannel && (
                    <button
                      type="button"
                      disabled={Boolean(joiningChannelId)}
                      onClick={() => onJoinChannel(channel.id, { withVideo: true })}
                      title={`Join ${channel.name} with camera`}
                      aria-label={`Join ${channel.name} with video`}
                      className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-muted)] opacity-100 transition-opacity hover:bg-[var(--bg-hover)] hover:text-[var(--accent-amber)] sm:h-6 sm:w-6 lg:opacity-0 lg:group-hover:opacity-100 lg:focus:opacity-100 cursor-pointer"
                    >
                      <Video className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => onDeleteChannel(channel.id)}
                      title={`Delete ${channel.name}`}
                      aria-label={`Delete channel ${channel.name}`}
                      className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-muted)] opacity-100 transition-opacity hover:bg-[var(--sync-error)]/15 hover:text-[var(--sync-error-text)] sm:h-6 sm:w-6 lg:opacity-0 lg:group-hover:opacity-100 lg:focus:opacity-100 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                    </button>
                  )}
                </div>
              </div>

              {/* Nested Connected Members under this Channel */}
              {channelMembers.length > 0 && (
                <div className="ml-4 space-y-0.5 border-l border-[var(--border-subtle)] pl-2.5 pt-0.5 pb-1">
                  {channelMembers.map((member) => {
                    const isSelf = member.participantId === myParticipantId;
                    const isSpeaking =
                      !member.muted && speakingParticipantIds.has(member.participantId);
                    const initial = (member.name.trim()[0] || "?").toUpperCase();
                    const canAdjustPeer = isJoined && !isSelf;
                    const volumeExpanded =
                      canAdjustPeer && expandedVolumePeerId === member.participantId;
                    const peerVol = peerVolumes[member.participantId] ?? 1;
                    const locallyMuted = Boolean(locallyMutedPeers[member.participantId]);

                    return (
                      <div key={member.participantId} className="space-y-1">
                        <div
                          onClick={() => {
                            if (!canAdjustPeer) return;
                            setExpandedVolumePeerId((cur) =>
                              cur === member.participantId ? null : member.participantId
                            );
                          }}
                          role={canAdjustPeer ? "button" : undefined}
                          tabIndex={canAdjustPeer ? 0 : undefined}
                          onKeyDown={(e) => {
                            if (!canAdjustPeer) return;
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setExpandedVolumePeerId((cur) =>
                                cur === member.participantId ? null : member.participantId
                              );
                            }
                          }}
                          title={
                            canAdjustPeer
                              ? `Click to adjust ${member.name}'s volume`
                              : undefined
                          }
                          className={`flex items-center justify-between gap-2 rounded-md px-2 py-1 text-xs ${
                            canAdjustPeer
                              ? "transition-colors hover:bg-[var(--bg-elevated)] cursor-pointer"
                              : ""
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold transition-shadow ${
                                member.role === "host"
                                  ? "bg-[var(--accent-soft)] text-[var(--accent-amber)]"
                                  : toneForName(member.name)
                              } ${
                                isSpeaking
                                  ? "ring-2 ring-[var(--sync-green)] ring-offset-1 ring-offset-[var(--bg-surface)]"
                                  : ""
                              }`}
                            >
                              {initial}
                            </span>
                            <div className="flex min-w-0 items-center gap-1">
                              {member.role === "host" && (
                                <Crown className="h-3 w-3 shrink-0 text-[var(--accent-amber)]" />
                              )}
                              <span
                                className={`truncate text-xs font-medium ${
                                  isSpeaking
                                    ? "text-[var(--text-primary)] font-semibold"
                                    : "text-[var(--text-secondary)]"
                                }`}
                              >
                                {member.name}
                                {isSelf ? " (You)" : ""}
                              </span>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            {member.screenSharing && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-[var(--sync-error)] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                                <MonitorUp className="h-2.5 w-2.5" />
                                Live
                              </span>
                            )}
                            {member.videoEnabled && (
                              <Video className="h-3 w-3 text-[var(--sync-green)]" />
                            )}
                            {member.deafened ? (
                              <HeadphoneOff className="h-3 w-3 text-[var(--sync-error-text)]" />
                            ) : member.muted || member.listenOnly ? (
                              <MicOff className="h-3 w-3 text-[var(--text-muted)]" />
                            ) : isSpeaking ? (
                              <Mic className="h-3 w-3 text-[var(--sync-green)]" />
                            ) : null}
                            {locallyMuted && !isSelf && (
                              <VolumeX className="h-3 w-3 text-[var(--sync-error-text)]" />
                            )}
                          </div>
                        </div>

                        {/* Inline Per-Friend Volume Slider (Discord User Volume) */}
                        {volumeExpanded && (
                          <div className="mx-1 flex items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5">
                            <button
                              type="button"
                              onClick={() => onToggleLocalPeerMute(member.participantId)}
                              aria-label={
                                locallyMuted
                                  ? `Unmute ${member.name} locally`
                                  : `Mute ${member.name} locally`
                              }
                              className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              {locallyMuted || peerVol === 0 ? (
                                <VolumeX className="h-3.5 w-3.5 text-[var(--sync-error-text)]" />
                              ) : (
                                <Volume2 className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={locallyMuted ? 0 : Math.round(peerVol * 100)}
                              onChange={(e) => {
                                const val = Number(e.target.value) / 100;
                                if (locallyMuted && val > 0) {
                                  onToggleLocalPeerMute(member.participantId);
                                }
                                onSetPeerVolume(member.participantId, val);
                              }}
                              aria-label={`Volume for ${member.name}`}
                              className="h-1 flex-1 accent-[var(--accent-amber)] cursor-pointer"
                            />
                            <span className="font-mono-tabular w-8 text-right text-[10px] text-[var(--text-secondary)]">
                              {locallyMuted ? "0%" : `${Math.round(peerVol * 100)}%`}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Helpful empty-state guidance when not yet in a channel */}
      {!activeChannelId && (
        <div className="mt-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
          <p className="font-semibold text-[var(--text-primary)]">
            Talk or video call while you watch
          </p>
          <p className="mt-1">
            Click any channel above to hop in instantly. Movie volume smartly ducks while friends
            talk, and you can switch to Room Chat anytime without leaving the call.
          </p>
        </div>
      )}
    </div>
  );
}
