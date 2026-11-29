import { Hono } from "hono";
import { verifyToken } from "@clerk/backend";
import { RoomDurableObject } from "./RoomDurableObject";
import {
  generateSecureHexToken,
  sha256Hex,
  timingSafeEqualStrings,
  type WorkerEnv,
} from "./security";
import {
  isProtectedVideoId,
  isSafeMediaUrl,
  isSafePosterUrl,
  sanitizeRoomCode,
} from "../shared/validation";
import type { VideoItem, VideoSourceType } from "../shared/types";

export { RoomDurableObject };
export type Env = WorkerEnv;

interface VideoDbRow extends VideoItem {
  owner_id?: string;
  delete_token_hash?: string;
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

let dbReadyPromise: Promise<void> | null = null;

async function ensureDbReady(db: D1Database): Promise<void> {
  if (!dbReadyPromise) {
    dbReadyPromise = bootstrapDbOnce(db).catch((err) => {
      dbReadyPromise = null;
      throw err;
    });
  }
  return dbReadyPromise;
}

async function bootstrapDbOnce(db: D1Database): Promise<void> {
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
        owner_id TEXT NOT NULL DEFAULT '',
        delete_token_hash TEXT NOT NULL DEFAULT '',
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
        is_public INTEGER NOT NULL DEFAULT 0,
        participant_count INTEGER NOT NULL DEFAULT 0,
        is_playing INTEGER NOT NULL DEFAULT 0,
        last_active_at INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      )
    `),
  ]);

  // Forward-migrate older local/remote D1 tables seamlessly if migration 0002 hasn't been applied yet
  const [videoColsRes, roomColsRes] = await db.batch([
    db.prepare("PRAGMA table_info(videos)"),
    db.prepare("PRAGMA table_info(rooms)"),
  ]);

  const videoCols = new Set(
    ((videoColsRes.results || []) as Array<{ name: string }>).map((c) => c.name)
  );
  const roomCols = new Set(
    ((roomColsRes.results || []) as Array<{ name: string }>).map((c) => c.name)
  );

  const alterStmts: D1PreparedStatement[] = [];
  if (!videoCols.has("owner_id")) {
    alterStmts.push(db.prepare("ALTER TABLE videos ADD COLUMN owner_id TEXT NOT NULL DEFAULT ''"));
  }
  if (!videoCols.has("delete_token_hash")) {
    alterStmts.push(
      db.prepare("ALTER TABLE videos ADD COLUMN delete_token_hash TEXT NOT NULL DEFAULT ''")
    );
  }
  if (!roomCols.has("is_public")) {
    alterStmts.push(db.prepare("ALTER TABLE rooms ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0"));
  }
  if (!roomCols.has("participant_count")) {
    alterStmts.push(
      db.prepare("ALTER TABLE rooms ADD COLUMN participant_count INTEGER NOT NULL DEFAULT 0")
    );
  }
  if (!roomCols.has("is_playing")) {
    alterStmts.push(
      db.prepare("ALTER TABLE rooms ADD COLUMN is_playing INTEGER NOT NULL DEFAULT 0")
    );
  }
  if (!roomCols.has("last_active_at")) {
    alterStmts.push(
      db.prepare("ALTER TABLE rooms ADD COLUMN last_active_at INTEGER NOT NULL DEFAULT 0")
    );
  }
  if (alterStmts.length > 0) {
    await db.batch(alterStmts);
  }

  // Only seed missing built-in reels (avoid unnecessary writes on every cold isolate start)
  const existingSeeds = await db
    .prepare("SELECT id FROM videos WHERE id LIKE 'vault-%' OR id LIKE 'sample-%'")
    .all<{ id: string }>();
  const existingIds = new Set((existingSeeds.results || []).map((r) => r.id));

  const allSeeds = [...FEATURED_VIDEOS, ...SAMPLE_VIDEOS];
  const missingSeeds = allSeeds.filter((v) => !existingIds.has(v.id));
  if (missingSeeds.length > 0) {
    const baseTs = Date.now() - 20_000;
    await db.batch(
      missingSeeds.map((v, idx) =>
        db
          .prepare(
            `INSERT OR IGNORE INTO videos (
              id, title, description, category, source_type, media_url,
              poster_url, duration_sec, file_size_bytes, is_sample, uploaded_by,
              owner_id, delete_token_hash, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?)`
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
            baseTs + (missingSeeds.length - idx) * 1000
          )
      )
    );
  }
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

function toPublicVideo(
  row: VideoDbRow,
  authUserId: string | null,
  hasClerkConfigured: boolean
): VideoItem {
  const isProtected = isProtectedVideoId(row.id, row.is_sample);
  const ownedByCaller = Boolean(authUserId && row.owner_id && row.owner_id === authUserId);
  const isLegacyUnowned = !row.owner_id && !row.delete_token_hash;
  const legacyAllowed = isLegacyUnowned && (!hasClerkConfigured || Boolean(authUserId));
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    source_type: row.source_type,
    media_url: row.media_url,
    poster_url: row.poster_url,
    duration_sec: row.duration_sec,
    file_size_bytes: row.file_size_bytes,
    is_sample: row.is_sample,
    uploaded_by: row.uploaded_by,
    created_at: row.created_at,
    is_protected: isProtected,
    can_delete: !isProtected && (ownedByCaller || legacyAllowed),
  };
}

const app = new Hono<{ Bindings: Env }>();

app.onError((err, c) => {
  console.error(
    JSON.stringify({
      message: "worker_unhandled_error",
      path: c.req.path,
      method: c.req.method,
      error: err instanceof Error ? err.message : String(err),
    })
  );
  return c.json({ error: "Internal server error" }, 500);
});

const DEFAULT_STUN_SERVERS: RTCIceServer[] = [
  { urls: ["stun:stun.cloudflare.com:3478"] },
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];

app.get("/api/health", async (c) => {
  await ensureDbReady(c.env.DB);
  return c.json({
    ok: true,
    service: "stream-chat",
    authConfigured: Boolean(c.env.CLERK_SECRET_KEY),
    turnConfigured: Boolean(c.env.CF_TURN_KEY_ID && c.env.CF_TURN_API_TOKEN),
    timestamp: Date.now(),
  });
});

// Mint short-lived Cloudflare Realtime TURN credentials if configured, else return public STUN servers
app.get("/api/rtc/ice-servers", async (c) => {
  c.header("Cache-Control", "no-store");

  const keyId = (c.env.CF_TURN_KEY_ID || "").trim();
  const apiToken = (c.env.CF_TURN_API_TOKEN || "").trim();

  if (keyId && apiToken) {
    try {
      const resp = await fetch(
        `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ ttl: 3600 }),
        }
      );

      if (resp.ok) {
        const data = (await resp.json()) as { iceServers?: RTCIceServer | RTCIceServer[] };
        const servers = Array.isArray(data.iceServers)
          ? data.iceServers
          : data.iceServers
            ? [data.iceServers]
            : [];
        if (servers.length > 0) {
          return c.json({ iceServers: servers, provider: "cloudflare-turn" });
        }
      } else {
        console.error(
          JSON.stringify({
            message: "cf_turn_credentials_http_error",
            status: resp.status,
          })
        );
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          message: "cf_turn_credentials_failed",
          error: err instanceof Error ? err.message : String(err),
        })
      );
    }
  }

  return c.json({ iceServers: DEFAULT_STUN_SERVERS, provider: "stun" });
});

// List all videos in the screening library (never leaks owner secrets or delete token hashes)
app.get("/api/videos", async (c) => {
  await ensureDbReady(c.env.DB);
  const auth = await resolveAuth(c.req.raw, c.env);
  const { results } = await c.env.DB.prepare(
    `SELECT id, title, description, category, source_type, media_url, poster_url,
            duration_sec, file_size_bytes, is_sample, uploaded_by, owner_id,
            CASE WHEN delete_token_hash != '' THEN '1' ELSE '' END as delete_token_hash,
            created_at
     FROM videos
     ORDER BY is_sample ASC, created_at DESC`
  ).all<VideoDbRow>();

  return c.json({
    videos: (results || []).map((row) =>
      toPublicVideo(row, auth.userId, Boolean(c.env.CLERK_SECRET_KEY))
    ),
  });
});

// Register a newly uploaded video, direct video URL, or synced local file title
app.post("/api/videos", async (c) => {
  await ensureDbReady(c.env.DB);
  const auth = await resolveAuth(c.req.raw, c.env);

  let body: {
    title?: string;
    description?: string;
    category?: string;
    source_type?: VideoSourceType;
    media_url?: string;
    poster_url?: string;
    duration_sec?: number;
    file_size_bytes?: number;
    uploaded_by?: string;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON payload." }, 400);
  }

  const title = (body.title || "").trim().slice(0, 120);
  const sourceType: VideoSourceType =
    body.source_type === "local-upload" ||
    body.source_type === "local-sync" ||
    body.source_type === "url"
      ? body.source_type
      : "url";
  const rawMediaUrl = (body.media_url || "").trim();
  const posterUrl = (body.poster_url || "").trim();

  if (!title) {
    return c.json({ error: "Please enter a title for the video." }, 400);
  }
  if (sourceType !== "local-sync" && !rawMediaUrl) {
    return c.json({ error: "A valid video URL or uploaded video file is required." }, 400);
  }
  if (!isSafeMediaUrl(rawMediaUrl, sourceType)) {
    return c.json(
      { error: "Video URL must be a valid http(s) link or local upload path." },
      400
    );
  }
  if (!isSafePosterUrl(posterUrl)) {
    return c.json(
      { error: "Cover image URL is invalid or exceeds the 100 KB inline thumbnail limit." },
      400
    );
  }

  const id = `vid_${crypto.randomUUID().slice(0, 12)}`;
  const now = Date.now();
  const deleteToken = generateSecureHexToken(20);
  const deleteTokenHash = await sha256Hex(deleteToken);
  const ownerId = auth.userId || "";

  const item: VideoDbRow = {
    id,
    title,
    description: (body.description || "").trim().slice(0, 400),
    category: (body.category || "Upload").trim().slice(0, 40),
    source_type: sourceType,
    media_url: sourceType === "local-sync" ? "local-file://sync" : rawMediaUrl,
    poster_url: posterUrl,
    duration_sec: Math.max(0, Number(body.duration_sec) || 0),
    file_size_bytes: Math.max(0, Math.round(Number(body.file_size_bytes) || 0)),
    is_sample: 0,
    uploaded_by: (body.uploaded_by || (auth.verified ? "Host" : "Library")).slice(0, 40),
    owner_id: ownerId,
    delete_token_hash: deleteTokenHash,
    created_at: now,
  };

  await c.env.DB.prepare(
    `INSERT INTO videos (
      id, title, description, category, source_type, media_url,
      poster_url, duration_sec, file_size_bytes, is_sample, uploaded_by,
      owner_id, delete_token_hash, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
      ownerId,
      deleteTokenHash,
      item.created_at
    )
    .run();

  return c.json(
    {
      video: toPublicVideo(item, auth.userId, Boolean(c.env.CLERK_SECRET_KEY)),
      deleteToken,
    },
    201
  );
});

// Delete a user-added video from library (protected reels locked; owner or delete-token verified)
app.delete("/api/videos/:id", async (c) => {
  await ensureDbReady(c.env.DB);
  const id = c.req.param("id");
  const existing = await c.env.DB.prepare("SELECT * FROM videos WHERE id = ?")
    .bind(id)
    .first<VideoDbRow>();

  if (!existing) {
    return c.json({ error: "Video not found" }, 404);
  }
  if (isProtectedVideoId(existing.id, existing.is_sample)) {
    return c.json({ error: "Built-in library reels cannot be deleted." }, 403);
  }

  const auth = await resolveAuth(c.req.raw, c.env);
  const providedDeleteToken = (c.req.header("X-Delete-Token") || "").trim();

  const matchesClerkOwner = Boolean(
    auth.verified && auth.userId && existing.owner_id && existing.owner_id === auth.userId
  );
  let matchesDeleteToken = false;
  if (providedDeleteToken && existing.delete_token_hash) {
    const providedHash = await sha256Hex(providedDeleteToken);
    matchesDeleteToken = await timingSafeEqualStrings(providedHash, existing.delete_token_hash);
  }

  // Legacy user rows created before v2 (both owner_id & delete_token_hash empty) require signed-in user if Clerk is configured
  const isLegacyUnowned = !existing.owner_id && !existing.delete_token_hash;
  const legacyAllowed = isLegacyUnowned && (!c.env.CLERK_SECRET_KEY || auth.verified);

  if (!matchesClerkOwner && !matchesDeleteToken && !legacyAllowed) {
    return c.json(
      { error: "Only the uploader who added this video can remove it." },
      403
    );
  }

  await c.env.DB.prepare("DELETE FROM videos WHERE id = ?").bind(id).run();
  return c.json({ ok: true, deletedMediaUrl: existing.media_url });
});

// List active screening rooms (fast single D1 read—zero cold DO wakeups! Only public rooms + caller's own codes)
app.get("/api/rooms", async (c) => {
  await ensureDbReady(c.env.DB);
  const auth = await resolveAuth(c.req.raw, c.env);

  const rawCodes = (c.req.query("codes") || "")
    .split(",")
    .map((code) => sanitizeRoomCode(code))
    .filter((code) => code.length >= 4 && code.length <= 12)
    .slice(0, 12);

  const conditions: string[] = ["r.is_public = 1"];
  const binds: unknown[] = [];

  if (auth.verified && auth.userId) {
    conditions.push("r.host_id = ?");
    binds.push(auth.userId);
  }
  if (rawCodes.length > 0) {
    conditions.push(`r.code IN (${rawCodes.map(() => "?").join(", ")})`);
    binds.push(...rawCodes);
  }

  const sql = `
    SELECT r.code, r.title, r.host_name, r.video_id, r.created_at,
           r.is_public, r.participant_count, r.is_playing, r.last_active_at,
           v.title as video_title, v.poster_url, v.source_type
    FROM rooms r
    LEFT JOIN videos v ON r.video_id = v.id
    WHERE r.is_active = 1 AND (${conditions.join(" OR ")})
    ORDER BY r.participant_count DESC, COALESCE(NULLIF(r.last_active_at, 0), r.created_at) DESC
    LIMIT 16
  `;

  const { results } = await c.env.DB.prepare(sql)
    .bind(...binds)
    .all<{
      code: string;
      title: string;
      host_name: string;
      video_id: string;
      created_at: number;
      is_public: number;
      participant_count: number;
      is_playing: number;
      last_active_at: number;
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
    deduped.push({
      code: row.code,
      title: row.title,
      host_name: row.host_name,
      video_id: row.video_id,
      video_title: row.video_title,
      poster_url: row.poster_url,
      source_type: row.source_type,
      created_at: row.last_active_at || row.created_at,
      participant_count: row.participant_count || 0,
      is_playing: Boolean(row.is_playing),
      is_public: Boolean(row.is_public),
    });
    if (deduped.length >= 4) break;
  }

  return c.json({ rooms: deduped });
});

// Create a new screening room and initialize its SQLite Durable Object (private by default)
app.post("/api/rooms", async (c) => {
  await ensureDbReady(c.env.DB);
  const auth = await resolveAuth(c.req.raw, c.env);

  let body: {
    videoId?: string;
    roomTitle?: string;
    hostName?: string;
    isPublic?: boolean;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON payload." }, 400);
  }

  const videoId = (body.videoId || "").trim();
  const video = await c.env.DB.prepare("SELECT * FROM videos WHERE id = ?")
    .bind(videoId)
    .first<VideoItem>();

  if (!video) {
    return c.json({ error: "Selected video was not found in the library." }, 404);
  }

  const hostId = auth.userId || `host_${crypto.randomUUID().slice(0, 10)}`;
  const hostName = (body.hostName || "Host").trim().slice(0, 32) || "Host";
  const hostToken = generateSecureHexToken(24);
  const title = (body.roomTitle || `${video.title} Screening`).trim().slice(0, 80);
  const isPublic = Boolean(body.isPublic);
  const now = Date.now();

  let code = "";
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateRoomCode();
    try {
      await c.env.DB.prepare(
        `INSERT INTO rooms (
          code, title, host_id, host_name, host_token, video_id,
          is_active, is_public, participant_count, is_playing, last_active_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, 0, 0, ?, ?)`
      )
        .bind(candidate, title, hostId, hostName, hostToken, video.id, isPublic ? 1 : 0, now, now)
        .run();
      code = candidate;
      break;
    } catch {
      // retry on primary key collision
    }
  }

  if (!code) {
    return c.json({ error: "Could not allocate a unique room code. Please try again." }, 503);
  }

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
    isPublic,
  });

  return c.json({ code, hostToken, state }, 201);
});

// Get room metadata & live viewer count before joining (verifies existence in D1 first!)
app.get("/api/rooms/:code", async (c) => {
  await ensureDbReady(c.env.DB);
  const code = sanitizeRoomCode(c.req.param("code"));
  if (code.length < 4) return c.json({ error: "Invalid room code" }, 400);

  const row = await c.env.DB.prepare("SELECT code FROM rooms WHERE code = ?")
    .bind(code)
    .first<{ code: string }>();
  if (!row) {
    return c.json({ error: "Screening room not found. Check the 6-character code." }, 404);
  }

  const stub = c.env.ROOMS.getByName(code);
  const snap = await stub.getSnapshot();
  if (!snap.exists) {
    return c.json({ error: "Screening room not found. Check the 6-character code." }, 404);
  }
  return c.json(snap);
});

// WebSocket endpoint routed straight to the room's Durable Object (auth happens in first WS frame)
app.get("/ws/room/:code", async (c) => {
  await ensureDbReady(c.env.DB);
  const code = sanitizeRoomCode(c.req.param("code"));
  if (code.length < 4) return c.text("Invalid room code", 400);

  const row = await c.env.DB.prepare("SELECT code FROM rooms WHERE code = ?")
    .bind(code)
    .first<{ code: string }>();
  if (!row) {
    return c.text("Screening room not found", 404);
  }

  const stub = c.env.ROOMS.getByName(code);
  return stub.fetch(c.req.raw);
});

export default app;
