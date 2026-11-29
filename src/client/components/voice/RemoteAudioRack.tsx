import { useEffect, useMemo, useRef } from "react";
import type { VoiceMemberState } from "../../../shared/types";

interface RemoteAudioElementProps {
  audioTrack: MediaStreamTrack;
  volume: number;
  muted: boolean;
}

function RemoteAudioElement({ audioTrack, volume, muted }: RemoteAudioElementProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioOnlyStream = useMemo(() => new MediaStream([audioTrack]), [audioTrack]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (el.srcObject !== audioOnlyStream) {
      el.srcObject = audioOnlyStream;
    }

    const tryPlay = () => {
      if (!muted && el.paused) {
        void el.play().catch(() => {});
      }
    };

    tryPlay();
    // If mobile autoplay policy paused initial remote audio, resume on next touch/click
    const onGesture = () => tryPlay();
    window.addEventListener("pointerdown", onGesture, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", onGesture);
    };
  }, [audioOnlyStream, muted]);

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
 * Uses dedicated audio-only MediaStream wrappers to avoid Safari/Chrome mobile stream glitches.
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
  // Touch streamsVersion so track additions re-evaluate cleanly
  void streamsVersion;

  const remoteTracks = activeChannelMembers
    .filter((m) => m.participantId !== myParticipantId)
    .map((member) => {
      const stream = remoteStreams[member.participantId];
      const audioTrack =
        stream?.getAudioTracks().find((t) => t.readyState === "live") || null;
      return { member, audioTrack };
    })
    .filter(
      (item): item is { member: VoiceMemberState; audioTrack: MediaStreamTrack } =>
        item.audioTrack !== null
    );

  if (remoteTracks.length === 0) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none hidden">
      {remoteTracks.map(({ member, audioTrack }) => {
        const vol = peerVolumes[member.participantId] ?? 1;
        const isMuted = deafened || Boolean(locallyMutedPeers[member.participantId]);
        return (
          <RemoteAudioElement
            key={`${member.participantId}-${audioTrack.id}`}
            audioTrack={audioTrack}
            volume={vol}
            muted={isMuted}
          />
        );
      })}
    </div>
  );
}
