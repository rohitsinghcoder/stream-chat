import { useEffect, useRef } from "react";
import type { VoiceMemberState } from "../../../shared/types";

interface RemoteAudioElementProps {
  stream: MediaStream;
  volume: number;
  muted: boolean;
  streamsVersion: number;
}

function RemoteAudioElement({
  stream,
  volume,
  muted,
  streamsVersion,
}: RemoteAudioElementProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    if (!muted && el.paused) {
      void el.play().catch(() => {
        // Browser autoplay policy may wait for next user click
      });
    }
  }, [stream, muted, streamsVersion]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.muted = muted;
    el.volume = muted ? 0 : Math.min(1, Math.max(0, volume));
  }, [volume, muted]);

  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
}

interface RemoteAudioRackProps {
  activeChannelMembers: VoiceMemberState[];
  myParticipantId: string;
  remoteStreams: Record<string, MediaStream>;
  deafened: boolean;
  peerVolumes: Record<string, number>;
  locallyMutedPeers: Record<string, boolean>;
  streamsVersion: number;
}

/**
 * Persistent audio playback rack kept mounted at RoomPage level so friend voice audio
 * never drops when switching sidebar tabs, minimizing video tiles, or entering fullscreen.
 */
export function RemoteAudioRack({
  activeChannelMembers,
  myParticipantId,
  remoteStreams,
  deafened,
  peerVolumes,
  locallyMutedPeers,
  streamsVersion,
}: RemoteAudioRackProps) {
  const remoteMembers = activeChannelMembers.filter(
    (m) => m.participantId !== myParticipantId && Boolean(remoteStreams[m.participantId])
  );

  if (remoteMembers.length === 0) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none hidden">
      {remoteMembers.map((member) => {
        const stream = remoteStreams[member.participantId];
        if (!stream) return null;
        const vol = peerVolumes[member.participantId] ?? 1;
        const isMuted = deafened || Boolean(locallyMutedPeers[member.participantId]);
        return (
          <RemoteAudioElement
            key={member.participantId}
            stream={stream}
            volume={vol}
            muted={isMuted}
            streamsVersion={streamsVersion}
          />
        );
      })}
    </div>
  );
}
