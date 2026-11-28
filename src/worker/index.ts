import { Hono } from "hono";
import { verifyToken } from "@clerk/backend";
import { RoomDurableObject } from "./RoomDurableObject";
import type { VideoItem, VideoSourceType } from "../shared/types";

export { RoomDurableObject };

export interface Env {
  DB: D1Database;
  ROOMS: DurableObjectNamespace<RoomDurableObject>;
  CLERK_SECRET_KEY?: string;
  CLERK_PUBLISHABLE_KEY?: string;
}

const FEATURED_VIDEOS: Array<Omit<VideoItem, "created_at">> = [
  {
    id: "vault-oppenheimer",
    title: "Oppenheimer · Official Trailer",
    description:
      "Theatrical trailer directed by Christopher Nolan following J. Robert Oppenheimer at Los Alamos.",
    category: "Trailer",
    source_type: "url",
    media_url: "/hls/oppenheimer/index.m3u8",
    poster_url: "/posters/oppenheimer.jpg",
    duration_sec: 186.64,
    file_size_bytes: 49_566_995,
    is_sample: 0,
    uploaded_by: "Rohit",
  },
  {
    id: "vault-abu-dhabi-2021",
    title: "2021 Abu Dhabi Grand Prix · Highlights",
    description:
      "Formula 1 championship decider at Yas Marina Circuit in crisp HD streaming.",
    category: "Sports",
    source_type: "url",
    media_url: "/hls/abu-dhabi-2021/index.m3u8",
    poster_url: "/posters/abu-dhabi-2021.jpg",
    duration_sec: 487.06,
    file_size_bytes: 162_218_521,
    is_sample: 0,
    uploaded_by: "Rohit",
  },
  {
    id: "vault-dilruba-dilnasheen",
    title: "Dilruba Dilnasheen · Rito Riba",
    description:
      "Music video by Rito Riba featuring Arjun & Zahabiya, composed by Siddhant Kaushal.",
    category: "Music Video",
    source_type: "url",
    media_url: "/hls/dilruba-dilnasheen/index.m3u8",
    poster_url: "/posters/dilruba-dilnasheen.jpg",
    duration_sec: 177.34,
    file_size_bytes: 37_279_104,
    is_sample: 0,
    uploaded_by: "Rohit",
  },
];

const SAMPLE_VIDEOS: Array<Omit<VideoItem, "created_at">> = [
  {
    id: "sample-tears-of-steel",
    title: "Tears of Steel",
    description:
      "Sci-fi short film by Blender Foundation set in futuristic Amsterdam. Streams in adaptive HLS.",
    category: "Sci-Fi Short",
    source_type: "sample",
    media_url:
      "https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8",
    poster_url: "/posters/tears-of-steel.jpg",
    duration_sec: 734,
    file_size_bytes: 0,
    is_sample: 1,
    uploaded_by: "Sample Reel",
  },
  {
    id: "sample-big-buck-bunny",
    title: "Big Buck Bunny",
    description:
      "Animated comedy short by Blender Studio following a giant rabbit standing up to forest bullies.",
    category: "Animation",
    source_type: "sample",
    media_url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
    poster_url: "/posters/big-buck-bunny.jpg",
    duration_sec: 596,
    file_size_bytes: 0,
    is_sample: 1,
    uploaded_by: "Sample Reel",
  },
  {
    id: "sample-elephants-dream",
    title: "Elephants Dream",
    description:
      "Surreal animated short by Blender Foundation exploring an infinite mechanical world.",
    category: "Short Film",
    source_type: "sample",
    media_url: "https://archive.org/download/ElephantsDream/ed_1024_512kb.mp4",
    poster_url: "/posters/elephants-dream.jpg",
    duration_sec: 653,
    file_size_bytes: 43_000_000,
    is_sample: 1,
    uploaded_by: "Sample Reel",
  },
];

let schemaBootstrapped = false;

async function ensureDbReady(db: D1Database) {
  if (schemaBootstrapped) return;
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS videos (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'Movie',
        source_type TEXT NOT NULL DEFAULT 'url',
        media_url TEXT NOT NULL,
        poster_url TEXT NOT NULL DEFAULT '',
        duration_sec REAL NOT NULL DEFAULT 0,
        file_size_bytes INTEGER NOT NULL DEFAULT 0,
        is_sample INTEGER NOT NULL DEFAULT 0,
        uploaded_by TEXT NOT NULL DEFAULT 'System',
        created_at INTEGER NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        host_id TEXT NOT NULL,
        host_name TEXT NOT NULL,
        host_token TEXT NOT NULL,
        video_id TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL
      )
    `),
  ]);

  // Remove any legacy broken sample URLs and upsert verified working sample + vault HLS reels
  await db
    .prepare("DELETE FROM videos WHERE is_sample = 1 AND (media_url LIKE '%commondatastorage%' OR id = 'sample-sintel')")
    .run();

  const allSeeds = [...FEATURED_VIDEOS, ...SAMPLE_VIDEOS];
  const baseTs = Date.now() - 20_000;
  const stmts = allSeeds.map((v, idx) =>
    db
      .prepare(
        `INSERT INTO videos (
          id, title, description, category, source_type, media_url,
          poster_url, duration_sec, file_size_bytes, is_sample, uploaded_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          media_url = excluded.media_url,
          poster_url = excluded.poster_url,
          description = excluded.description`
      )
      .bind(
        v.id,
        v.title,
        v.description,
        v.category,
        v.source_type,
        v.media_url,
        v.poster_url,
        v.duration_sec,
        v.file_size_bytes,
        v.is_sample,
        v.uploaded_by,
        baseTs + (allSeeds.length - idx) * 1000
      )
  );
  await db.batch(stmts);
  schemaBootstrapped = true;
}

async function resolveAuth(
  request: Request,
  env: Env,
  tokenOverride?: string
): Promise<{ userId: string | null; verified: boolean }> {
  const bearer =
    tokenOverride ||
    request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "").trim() ||
    "";
  if (!bearer || !env.CLERK_SECRET_KEY) {
    return { userId: null, verified: false };
  }
  try {
    const payload = await verifyToken(bearer, { secretKey: env.CLERK_SECRET_KEY });
    if (payload?.sub) {
      return { userId: payload.sub, verified: true };
    }
  } catch {
    // invalid/expired token falls back to guest
  }
  return { userId: null, verified: false };
}

function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[bytes[i] % chars.length];
  }
  return code;
}

const app = new Hono<{ Bindings: Env }>();

app.get("/api/health", async (c) => {
  await ensureDbReady(c.env.DB);
  return c.json({
    ok: true,
    service: "stream-chat",
    authConfigured: Boolean(c.env.CLERK_SECRET_KEY),
    timestamp: Date.now(),
  });
});

// List all videos in the screening library
app.get("/api/videos", async (c) => {
  await ensureDbReady(c.env.DB);
  const { results } = await c.env.DB.prepare(
    "SELECT * FROM videos ORDER BY is_sample ASC, created_at DESC"
  ).all<VideoItem>();
  return c.json({ videos: results || [] });
});

// Register a newly uploaded MP4, direct video URL, or synced local file title
app.post("/api/videos", async (c) => {
  await ensureDbReady(c.env.DB);
  const auth = await resolveAuth(c.req.raw, c.env);

  const body = await c.req.json<{
    title?: string;
    description?: string;
    category?: string;
    source_type?: VideoSourceType;
    media_url?: string;
    poster_url?: string;
    duration_sec?: number;
    file_size_bytes?: number;
    uploaded_by?: string;
  }>();

  const title = (body.title || "").trim().slice(0, 120);
  const sourceType: VideoSourceType =
    body.source_type === "local-upload" ||
    body.source_type === "local-sync" ||
    body.source_type === "url"
      ? body.source_type
      : "url";
  const mediaUrl = (body.media_url || "").trim();

  if (!title) {
    return c.json({ error: "Please enter a title for the video." }, 400);
  }
  if (sourceType !== "local-sync" && !mediaUrl) {
    return c.json({ error: "A valid video URL or uploaded MP4 file is required." }, 400);
  }

  const id = `vid_${crypto.randomUUID().slice(0, 12)}`;
  const now = Date.now();
  const item: VideoItem = {
    id,
    title,
    description: (body.description || "").trim().slice(0, 400),
    category: (body.category || "Upload").trim().slice(0, 40),
    source_type: sourceType,
    media_url: sourceType === "local-sync" ? "local-file://sync" : mediaUrl,
    poster_url: (body.poster_url || "").trim(),
    duration_sec: Math.max(0, Number(body.duration_sec) || 0),
    file_size_bytes: Math.max(0, Math.round(Number(body.file_size_bytes) || 0)),
    is_sample: 0,
    uploaded_by: (body.uploaded_by || (auth.verified ? "Host" : "Library")).slice(0, 40),
    created_at: now,
  };

  await c.env.DB.prepare(
    `INSERT INTO videos (
      id, title, description, category, source_type, media_url,
      poster_url, duration_sec, file_size_bytes, is_sample, uploaded_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      item.id,
      item.title,
      item.description,
      item.category,
      item.source_type,
      item.media_url,
      item.poster_url,
      item.duration_sec,
      item.file_size_bytes,
      item.is_sample,
      item.uploaded_by,
      item.created_at
    )
    .run();

  return c.json({ video: item }, 201);
});

// Delete a user-added video from library
app.delete("/api/videos/:id", async (c) => {
  await ensureDbReady(c.env.DB);
  const id = c.req.param("id");
  const existing = await c.env.DB.prepare("SELECT * FROM videos WHERE id = ?")
    .bind(id)
    .first<VideoItem>();
  if (!existing) {
    return c.json({ error: "Video not found" }, 404);
  }
  if (existing.is_sample === 1) {
    return c.json({ error: "Built-in sample reels cannot be deleted." }, 400);
  }
  await c.env.DB.prepare("DELETE FROM videos WHERE id = ?").bind(id).run();
  return c.json({ ok: true, deletedMediaUrl: existing.media_url });
});

// List recently created active screening rooms (enriched with live DO viewer counts & deduplicated per video)
app.get("/api/rooms", async (c) => {
  await ensureDbReady(c.env.DB);
  const { results } = await c.env.DB.prepare(
    `SELECT r.code, r.title, r.host_name, r.video_id, r.created_at,
            v.title as video_title, v.poster_url, v.source_type
     FROM rooms r
     LEFT JOIN videos v ON r.video_id = v.id
     WHERE r.is_active = 1
     ORDER BY r.created_at DESC
     LIMIT 16`
  ).all<{
    code: string;
    title: string;
    host_name: string;
    video_id: string;
    created_at: number;
    video_title: string | null;
    poster_url: string | null;
    source_type: string | null;
  }>();

  const seenVideos = new Set<string>();
  const deduped = [];
  for (const row of results || []) {
    const key = row.video_id || row.code;
    if (seenVideos.has(key)) continue;
    seenVideos.add(key);
    deduped.push(row);
    if (deduped.length >= 3) break;
  }

  const enriched = await Promise.all(
    deduped.map(async (rm) => {
      try {
        const snap = await c.env.ROOMS.getByName(rm.code).getSnapshot();
        return {
          ...rm,
          participant_count: snap.participantCount || 0,
          is_playing: Boolean(snap.state?.isPlaying),
        };
      } catch {
        return { ...rm, participant_count: 0, is_playing: false };
      }
    })
  );

  // Live rooms with viewers float to top
  enriched.sort((a, b) => b.participant_count - a.participant_count || b.created_at - a.created_at);
  return c.json({ rooms: enriched });
});

// Create a new screening room and initialize its SQLite Durable Object
app.post("/api/rooms", async (c) => {
  await ensureDbReady(c.env.DB);
  const auth = await resolveAuth(c.req.raw, c.env);

  const body = await c.req.json<{
    videoId?: string;
    roomTitle?: string;
    hostName?: string;
  }>();

  const videoId = (body.videoId || "").trim();
  const video = await c.env.DB.prepare("SELECT * FROM videos WHERE id = ?")
    .bind(videoId)
    .first<VideoItem>();

  if (!video) {
    return c.json({ error: "Selected video was not found in the library." }, 404);
  }

  const code = generateRoomCode();
  const hostId = auth.userId || `host_${crypto.randomUUID().slice(0, 10)}`;
  const hostName = (body.hostName || "Host").trim().slice(0, 32) || "Host";
  const hostToken = crypto.randomUUID().replace(/-/g, "");
  const title = (body.roomTitle || `${video.title} Screening`).trim().slice(0, 80);
  const now = Date.now();

  await c.env.DB.prepare(
    `INSERT INTO rooms (code, title, host_id, host_name, host_token, video_id, is_active, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
  )
    .bind(code, title, hostId, hostName, hostToken, video.id, now)
    .run();

  const stub = c.env.ROOMS.getByName(code);
  const state = await stub.initRoom({
    code,
    title,
    hostId,
    hostName,
    hostToken,
    videoId: video.id,
    videoTitle: video.title,
    videoUrl: video.media_url,
    posterUrl: video.poster_url,
    sourceType: video.source_type,
  });

  return c.json({ code, hostToken, state }, 201);
});

// Get room metadata & live viewer count before joining
app.get("/api/rooms/:code", async (c) => {
  await ensureDbReady(c.env.DB);
  const code = c.req.param("code").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!code) return c.json({ error: "Invalid room code" }, 400);

  const stub = c.env.ROOMS.getByName(code);
  const snap = await stub.getSnapshot();
  if (!snap.exists) {
    return c.json({ error: "Screening room not found. Check the 6-character code." }, 404);
  }
  return c.json(snap);
});

// WebSocket endpoint routed straight to the room's Durable Object
app.get("/ws/room/:code", async (c) => {
  const code = c.req.param("code").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!code) return c.text("Invalid room code", 400);

  const url = new URL(c.req.url);
  const name = (url.searchParams.get("name") || "Guest").trim().slice(0, 32) || "Guest";
  const hostToken = url.searchParams.get("hostToken") || "";
  const clerkToken = url.searchParams.get("clerkToken") || "";

  const auth = await resolveAuth(c.req.raw, c.env, clerkToken);
  const userId = auth.userId || `guest_${crypto.randomUUID().slice(0, 8)}`;

  const stub = c.env.ROOMS.getByName(code);
  const forwarded = new Request(c.req.raw, {
    headers: new Headers(c.req.raw.headers),
  });
  forwarded.headers.set("x-sc-user-id", userId);
  forwarded.headers.set("x-sc-user-name", name);
  forwarded.headers.set("x-sc-host-token", hostToken);
  forwarded.headers.set("x-sc-verified", auth.verified ? "1" : "0");

  return stub.fetch(forwarded);
});

export default app;
