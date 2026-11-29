import type {
  IceServersResponse,
  RoomPlaybackState,
  VideoItem,
  VideoSourceType,
} from "../../shared/types";

export interface ActiveRoomSummary {
  code: string;
  title: string;
  host_name: string;
  video_id: string;
  video_title: string;
  poster_url: string;
  source_type: VideoSourceType;
  created_at: number;
  participant_count?: number;
  is_playing?: boolean;
  is_public?: boolean;
}

const HOST_TOKEN_PREFIX = "streamchat_host_token_";
const DELETE_TOKEN_PREFIX = "streamchat_del_token_";
const RECENT_ROOMS_KEY = "streamchat_recent_rooms";
const GUEST_NAME_KEY = "streamchat_display_name";

export function saveHostToken(code: string, token: string) {
  try {
    const key = `${HOST_TOKEN_PREFIX}${code.toUpperCase()}`;
    sessionStorage.setItem(key, token);
    localStorage.setItem(key, token);
  } catch {
    // ignore storage limits
  }
}

export function clearHostToken(code: string) {
  try {
    const key = `${HOST_TOKEN_PREFIX}${code.toUpperCase()}`;
    sessionStorage.removeItem(key);
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function getHostToken(code: string): string {
  try {
    const key = `${HOST_TOKEN_PREFIX}${code.toUpperCase()}`;
    return sessionStorage.getItem(key) || localStorage.getItem(key) || "";
  } catch {
    return "";
  }
}

export function saveVideoDeleteToken(videoId: string, token: string) {
  try {
    localStorage.setItem(`${DELETE_TOKEN_PREFIX}${videoId}`, token);
  } catch {
    // ignore
  }
}

export function getVideoDeleteToken(videoId: string): string {
  try {
    return localStorage.getItem(`${DELETE_TOKEN_PREFIX}${videoId}`) || "";
  } catch {
    return "";
  }
}

export function removeVideoDeleteToken(videoId: string) {
  try {
    localStorage.removeItem(`${DELETE_TOKEN_PREFIX}${videoId}`);
  } catch {
    // ignore
  }
}

export function canClientDeleteVideo(video: VideoItem): boolean {
  if (video.is_protected || video.is_sample === 1 || video.id.startsWith("vault-")) {
    return false;
  }
  return Boolean(video.can_delete || getVideoDeleteToken(video.id));
}

export function rememberRecentRoom(code: string) {
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!clean) return;
  try {
    const prev = getRecentRoomCodes().filter((c) => c !== clean);
    localStorage.setItem(RECENT_ROOMS_KEY, JSON.stringify([clean, ...prev].slice(0, 12)));
  } catch {
    // ignore
  }
}

export function getRecentRoomCodes(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_ROOMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((c): c is string => typeof c === "string" && c.length >= 4)
      : [];
  } catch {
    return [];
  }
}

export function saveDisplayName(name: string) {
  try {
    localStorage.setItem(GUEST_NAME_KEY, name.trim());
  } catch {
    // ignore
  }
}

export function getSavedDisplayName(): string {
  try {
    return localStorage.getItem(GUEST_NAME_KEY) || "";
  } catch {
    return "";
  }
}

export async function fetchVideos(clerkToken?: string | null): Promise<VideoItem[]> {
  const headers: Record<string, string> = {};
  if (clerkToken) headers.Authorization = `Bearer ${clerkToken}`;

  const res = await fetch("/api/videos", { headers });
  if (!res.ok) throw new Error("Failed to load screening library");
  const data = (await res.json()) as { videos: VideoItem[] };
  return data.videos;
}

export async function createVideoEntry(
  payload: {
    title: string;
    description?: string;
    category?: string;
    source_type: VideoSourceType;
    media_url: string;
    poster_url?: string;
    duration_sec?: number;
    file_size_bytes?: number;
    uploaded_by?: string;
  },
  clerkToken?: string | null
): Promise<VideoItem> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (clerkToken) headers.Authorization = `Bearer ${clerkToken}`;

  const res = await fetch("/api/videos", {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    video?: VideoItem;
    deleteToken?: string;
    error?: string;
  };
  if (!res.ok || !data.video) {
    throw new Error(data.error || "Could not add video to library");
  }
  if (data.deleteToken) {
    saveVideoDeleteToken(data.video.id, data.deleteToken);
  }
  return data.video;
}

export async function deleteVideoEntry(id: string, clerkToken?: string | null): Promise<void> {
  const headers: Record<string, string> = {};
  if (clerkToken) headers.Authorization = `Bearer ${clerkToken}`;
  const delToken = getVideoDeleteToken(id);
  if (delToken) headers["X-Delete-Token"] = delToken;

  const res = await fetch(`/api/videos/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers,
  });
  const data = (await res.json()) as { ok?: boolean; deletedMediaUrl?: string; error?: string };
  if (!res.ok) throw new Error(data.error || "Could not delete video");

  removeVideoDeleteToken(id);
  if (data.deletedMediaUrl && data.deletedMediaUrl.startsWith("/local-media/")) {
    await fetch(data.deletedMediaUrl, { method: "DELETE" }).catch(() => {});
  }
}

export function uploadLocalMediaFile(
  file: File,
  onProgress: (percent: number, loaded: number, total: number) => void,
  kind: "video" | "image" = "video"
): Promise<{ url: string; posterUrl: string; durationSec: number; size: number }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(
      "POST",
      `/local-upload?filename=${encodeURIComponent(file.name)}&kind=${encodeURIComponent(kind)}`
    );
    xhr.setRequestHeader(
      "Content-Type",
      file.type || (kind === "image" ? "image/jpeg" : "video/mp4")
    );

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress(Math.round((ev.loaded / ev.total) * 100), ev.loaded, ev.total);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as {
            ok: boolean;
            url: string;
            posterUrl?: string;
            durationSec?: number;
            size: number;
            error?: string;
          };
          if (parsed.ok && parsed.url) {
            resolve({
              url: parsed.url,
              posterUrl: parsed.posterUrl || "",
              durationSec: parsed.durationSec || 0,
              size: parsed.size,
            });
            return;
          }
          reject(new Error(parsed.error || "Upload failed"));
        } catch {
          reject(
            new Error(
              "Direct local disk upload is only active in local dev mode. In cloud deployment, paste a direct MP4/WebM/HLS link or use Synced Local File mode."
            )
          );
        }
      } else {
        reject(
          new Error(
            xhr.status === 404
              ? "Direct file upload needs local dev mode. Use Direct URL or Synced Local File mode in production."
              : `Upload failed with status ${xhr.status}`
          )
        );
      }
    };

    xhr.onerror = () => reject(new Error("Network error while uploading file"));
    xhr.send(file);
  });
}

export async function fetchActiveRooms(clerkToken?: string | null): Promise<ActiveRoomSummary[]> {
  const headers: Record<string, string> = {};
  if (clerkToken) headers.Authorization = `Bearer ${clerkToken}`;
  const recentCodes = getRecentRoomCodes();
  const qs = recentCodes.length > 0 ? `?codes=${encodeURIComponent(recentCodes.join(","))}` : "";

  const res = await fetch(`/api/rooms${qs}`, { headers });
  if (!res.ok) return [];
  const data = (await res.json()) as { rooms: ActiveRoomSummary[] };
  return data.rooms || [];
}

export async function createRoom(
  payload: { videoId: string; roomTitle?: string; hostName: string; isPublic?: boolean },
  clerkToken?: string | null
): Promise<{ code: string; hostToken: string; state: RoomPlaybackState }> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (clerkToken) headers.Authorization = `Bearer ${clerkToken}`;

  const res = await fetch("/api/rooms", {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    code?: string;
    hostToken?: string;
    state?: RoomPlaybackState;
    error?: string;
  };
  if (!res.ok || !data.code || !data.hostToken || !data.state) {
    throw new Error(data.error || "Failed to create screening room");
  }
  saveHostToken(data.code, data.hostToken);
  rememberRecentRoom(data.code);
  return { code: data.code, hostToken: data.hostToken, state: data.state };
}

export async function fetchRoomSnapshot(code: string): Promise<{
  exists: boolean;
  state?: RoomPlaybackState;
  participantCount: number;
}> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(code.toUpperCase())}`);
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || "Room not found");
  }
  return (await res.json()) as {
    exists: boolean;
    state?: RoomPlaybackState;
    participantCount: number;
  };
}

const FALLBACK_ICE_SERVERS: RTCIceServer[] = [
  { urls: ["stun:stun.cloudflare.com:3478"] },
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];

export async function fetchRtcIceServers(): Promise<IceServersResponse> {
  try {
    const res = await fetch("/api/rtc/ice-servers", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as Partial<IceServersResponse>;
      if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
        return {
          iceServers: data.iceServers,
          provider: data.provider === "cloudflare-turn" ? "cloudflare-turn" : "stun",
        };
      }
    }
  } catch {
    // fall back to built-in STUN servers
  }
  return { iceServers: FALLBACK_ICE_SERVERS, provider: "stun" };
}
