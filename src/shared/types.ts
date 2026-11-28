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
}

export interface RoomRecord {
  code: string;
  title: string;
  host_id: string;
  host_name: string;
  video_id: string;
  is_active: number;
  created_at: number;
}

export type BufferingPolicy = "catchup" | "strict";
export type ParticipantRole = "host" | "viewer";
export type SyncStatus = "synced" | "nudging" | "seeking" | "buffering" | "local-missing";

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

// Client -> Server WebSocket Messages
export type ClientWsMessage =
  | { type: "ping"; clientTs: number }
  | { type: "host:play"; mediaTime: number }
  | { type: "host:pause"; mediaTime: number }
  | { type: "host:seek"; mediaTime: number }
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
  | { type: "host:handoff"; targetParticipantId: string }
  | {
      type: "viewer:telemetry";
      rttMs: number;
      driftMs: number;
      syncStatus: SyncStatus;
      buffering: boolean;
    }
  | { type: "chat:send"; text: string; mediaTime: number }
  | { type: "chat:typing"; isTyping: boolean };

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
  | { type: "role"; role: ParticipantRole }
  | { type: "chat"; message: ChatMessage }
  | { type: "typing"; participantId: string; name: string; isTyping: boolean }
  | { type: "error"; message: string };
