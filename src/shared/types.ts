export type VideoSourceType = "sample" | "local-upload" | "url" | "local-sync";

export interface VideoItem {
  id: string;
  title: string;
  description: string;
  category: string;
  source_type: VideoSourceType;
  media_url: string;
  poster_url: string;
  duration_sec: number;
  file_size_bytes: number;
  is_sample: number;
  uploaded_by: string;
  created_at: number;
  is_protected?: boolean;
  can_delete?: boolean;
}

export interface RoomRecord {
  code: string;
  title: string;
  host_id: string;
  host_name: string;
  video_id: string;
  is_active: number;
  is_public: number;
  participant_count: number;
  is_playing: number;
  last_active_at: number;
  created_at: number;
}

export type BufferingPolicy = "catchup" | "strict";
export type ParticipantRole = "host" | "viewer";
export type SyncStatus = "synced" | "nudging" | "seeking" | "buffering" | "local-missing";
export type ReactionEmoji = "🔥" | "😂" | "😱" | "❤️" | "👏" | "🍿";

export interface QueueVideoItem {
  id: string;
  videoId: string;
  videoTitle: string;
  videoUrl: string;
  posterUrl: string;
  sourceType: VideoSourceType;
  durationSec?: number;
  addedBy: string;
}

export interface LocalFileFingerprint {
  fileName: string;
  sizeBytes: number;
  durationSec: number;
  hash: string;
}

export interface RoomReaction {
  id: string;
  emoji: ReactionEmoji;
  userName: string;
  participantId: string;
  createdAt: number;
}

export interface RoomPlaybackState {
  code: string;
  title: string;
  hostId: string;
  hostName: string;
  videoId: string;
  videoTitle: string;
  videoUrl: string;
  posterUrl: string;
  sourceType: VideoSourceType;
  isPlaying: boolean;
  anchorTime: number;
  anchorServerTs: number;
  playbackRate: number;
  bufferingPolicy: BufferingPolicy;
  pausedForBuffer: boolean;
  bufferingUser: string;
  isPublic: boolean;
  queue: QueueVideoItem[];
  localFileMeta: LocalFileFingerprint | null;
}

export interface ParticipantInfo {
  participantId: string;
  userId: string;
  name: string;
  role: ParticipantRole;
  rttMs: number;
  driftMs: number;
  syncStatus: SyncStatus;
  buffering: boolean;
  joinedAt: number;
}

export interface ChatMessage {
  id: string;
  userId: string;
  userName: string;
  role: ParticipantRole | "system";
  text: string;
  mediaTime: number;
  createdAt: number;
}

export type VoiceChannelKind = "voice" | "video";

export interface VoiceChannelInfo {
  id: string;
  name: string;
  kind: VoiceChannelKind;
  isDefault: boolean;
  createdBy: string;
  createdAt: number;
}

export interface VoiceMemberState {
  participantId: string;
  userId: string;
  name: string;
  role: ParticipantRole;
  channelId: string;
  muted: boolean;
  deafened: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  speaking: boolean;
  listenOnly: boolean;
  joinedAt: number;
}

export type RtcSignalPayload =
  | {
      kind: "description";
      description: {
        type: "offer" | "answer" | "pranswer" | "rollback";
        sdp?: string;
      };
    }
  | {
      kind: "candidate";
      candidate: {
        candidate: string;
        sdpMid?: string | null;
        sdpMLineIndex?: number | null;
        usernameFragment?: string | null;
      };
    };

export interface IceServersResponse {
  iceServers: RTCIceServer[];
  provider: "cloudflare-turn" | "stun";
}

// Client -> Server WebSocket Messages
export type ClientWsMessage =
  | { type: "join"; name: string; hostToken?: string; clerkToken?: string }
  | { type: "ping"; clientTs: number }
  | { type: "host:play"; mediaTime: number }
  | { type: "host:pause"; mediaTime: number }
  | { type: "host:seek"; mediaTime: number }
  | { type: "host:heartbeat"; mediaTime: number }
  | { type: "host:rate"; playbackRate: number; mediaTime: number }
  | {
      type: "host:media";
      videoId: string;
      videoTitle: string;
      videoUrl: string;
      posterUrl: string;
      sourceType: VideoSourceType;
    }
  | { type: "host:policy"; bufferingPolicy: BufferingPolicy }
  | { type: "host:visibility"; isPublic: boolean }
  | { type: "host:handoff"; targetParticipantId: string }
  | {
      type: "host:queue:add";
      videoId: string;
      videoTitle: string;
      videoUrl: string;
      posterUrl: string;
      sourceType: VideoSourceType;
      durationSec?: number;
    }
  | { type: "host:queue:remove"; queueItemId: string }
  | { type: "host:queue:next" }
  | { type: "host:file-meta"; meta: LocalFileFingerprint }
  | {
      type: "viewer:telemetry";
      rttMs: number;
      driftMs: number;
      syncStatus: SyncStatus;
      buffering: boolean;
    }
  | { type: "chat:send"; text: string; mediaTime: number }
  | { type: "chat:typing"; isTyping: boolean }
  | { type: "reaction:send"; emoji: ReactionEmoji }
  | { type: "voice:channel:create"; name: string; kind: VoiceChannelKind }
  | { type: "voice:channel:delete"; channelId: string }
  | {
      type: "voice:join";
      channelId: string;
      muted: boolean;
      deafened: boolean;
      videoEnabled: boolean;
      screenSharing: boolean;
      listenOnly: boolean;
    }
  | { type: "voice:leave" }
  | {
      type: "voice:media";
      muted: boolean;
      deafened: boolean;
      videoEnabled: boolean;
      screenSharing: boolean;
      speaking: boolean;
      listenOnly: boolean;
    }
  | {
      type: "rtc:signal";
      targetParticipantId: string;
      channelId: string;
      signal: RtcSignalPayload;
    };

// Server -> Client WebSocket Messages
export type ServerWsMessage =
  | { type: "pong"; clientTs: number; serverTs: number }
  | {
      type: "welcome";
      participantId: string;
      role: ParticipantRole;
      state: RoomPlaybackState;
      participants: ParticipantInfo[];
      messages: ChatMessage[];
      voiceChannels: VoiceChannelInfo[];
      voiceMembers: VoiceMemberState[];
      serverTs: number;
    }
  | {
      type: "sync";
      state: RoomPlaybackState;
      serverTs: number;
      actorName?: string;
      action?: string;
    }
  | { type: "participants"; participants: ParticipantInfo[] }
  | { type: "role"; role: ParticipantRole; hostToken?: string }
  | { type: "chat"; message: ChatMessage }
  | { type: "typing"; participantId: string; name: string; isTyping: boolean }
  | { type: "presence"; event: "join" | "leave"; name: string; role: ParticipantRole }
  | { type: "reaction"; reaction: RoomReaction }
  | {
      type: "voice:state";
      channels: VoiceChannelInfo[];
      members: VoiceMemberState[];
    }
  | {
      type: "rtc:signal";
      fromParticipantId: string;
      channelId: string;
      signal: RtcSignalPayload;
    }
  | { type: "error"; message: string };
