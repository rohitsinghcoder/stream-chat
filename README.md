# Stream Chat

Private, low-latency synchronized movie screening rooms with live room chat, built on Cloudflare Workers, SQLite Durable Objects, D1, React, Tailwind CSS, and Clerk.

**Live Demo:** https://stream-chat.rohitsinghten.workers.dev

## Features

- **Low-Latency Synchronized Playback:** Authoritative SQLite Durable Object per room (`src/worker/RoomDurableObject.ts`) with NTP-style clock sync, smooth ±6% micro-speed drift correction (`80–500ms`), and instant hard seek (`>500ms`).
- **Role-Enforced Host & Viewer Controls:** Server-verified Host transport (`Play/Pause`, `-10s/+10s`, layered timeline scrubber with buffered range & hover timecode, `0.5x–2x` speed menu, `Auto Catch-Up / Wait for All` buffering policy, `Switch Video`, `Pass Host Control`). Viewers stay synced with independent local volume and fullscreen.
- **Real-Time Room Chat & Audience Telemetry:** Live WebSocket chat with film timestamps and typing indicators alongside an Audience roster displaying live ping and sync lock per participant.
- **Flexible Video Sources:** Supports local `yt-dlp` uploads (`.webm`, `.mp4`, `.mkv` with automatic `ffmpeg` HD poster extraction & `.mkv` remuxing in dev), direct MP4/WebM/HLS `.m3u8` URLs, and zero-upload **Synced Local File** mode.
- **1-Click Sharing & Frictionless Guest Entry:** Copy invite link, 6-character room code, or share straight to WhatsApp—friends join with a display name and no signup wall.

## Local Development

```bash
npm install
cp .env.example .env.local
# Fill in your Clerk keys in .env.local and .dev.vars
npm run dev
```

## Deploy to Cloudflare Workers

```bash
npx wrangler d1 migrations apply stream-chat-db --remote
npm run build
npx wrangler deploy
npx wrangler secret bulk .dev.vars
```
