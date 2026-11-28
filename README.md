# Stream Chat

Private, low-latency synchronized movie screening rooms with live room chat—built on Cloudflare Workers, SQLite Durable Objects, D1, React, Tailwind CSS, and Clerk.

**[Open Live App → stream-chat.rohitsinghten.workers.dev](https://stream-chat.rohitsinghten.workers.dev)**

---

## Preview

### Screening Library — Dark Booth & Botanical Light Mode
Switch seamlessly between the calibrated dark private-cinema booth and a warm sunlit beige botanical salon featuring Spectral serif typography, soft organic cards, and vintage botanical foliage plates.

![Stream Chat Screening Library (Dark Mode)](docs/screenshots/home-desktop.png)

![Stream Chat Screening Library (Botanical Light Mode)](docs/screenshots/home-light.png)

### Private Synchronized Screening Room & Live Chat
One authoritative Host clock keeps every viewer locked to the same frame while friends chat live beside the screen—with independent personal volume, millisecond sync telemetry, auto-hiding fullscreen controls, and 1-click WhatsApp/link invites.

![Stream Chat Screening Room](docs/screenshots/screening-room.png)

### Mobile Screening View
Responsive dark private-cinema layout built for evening viewing on phones, with auto-hiding controls in horizontal fullscreen.

<p align="center">
  <img src="docs/screenshots/home-mobile.png" alt="Stream Chat Mobile View" width="340" />
</p>

---

## Core Features

- **Low-Latency Synchronized Playback:** Authoritative SQLite Durable Object per room (`src/worker/RoomDurableObject.ts`) with NTP-style clock sync, smooth ±6% micro-speed drift correction (`80–500ms`), and instant hard seek (`>500ms`).
- **Role-Enforced Host & Viewer Controls:** Server-verified Host transport (`Play/Pause`, `-10s/+10s`, layered timeline scrubber with buffered range & hover timecode, `0.5x–2x` speed menu, `Auto Catch-Up / Wait for All` buffering policy, `Switch Video`, `Pass Host Control`). Viewers stay locked in sync with independent local volume, resync, and fullscreen.
- **Immersive Fullscreen Controls:** Controls and cursor fade away automatically after 2.8 seconds of playback in desktop fullscreen and horizontal mobile view, reappearing immediately on tap or mouse move.
- **Real-Time Room Chat & Audience Telemetry:** Live WebSocket chat with film timestamps and typing indicators alongside an Audience roster showing each friend's live ping and sync lock.
- **Flexible Video Sources:** Supports local `yt-dlp` uploads (`.webm`, `.mp4`, `.mkv` with automatic `ffmpeg` HD poster extraction & `.mkv` remuxing in dev), direct MP4/WebM/HLS `.m3u8` URLs, and zero-upload **Synced Local File** mode.
- **1-Click Sharing & Frictionless Guest Entry:** Copy invite link, 6-character room code, or share straight to WhatsApp—friends join with just a display name and zero signup wall.

## Architecture

| Plane | Technology | Role |
| --- | --- | --- |
| **Control & Chat** | Cloudflare Workers + SQLite Durable Objects | One edge room per screening code; `<50ms` WebSocket playback sync, clock pings, role enforcement, and live text chat |
| **Media Delivery** | HLS (`.m3u8` + `.ts`) / Direct MP4 / Local Sync | Edge-cached video streaming via `hls.js` + native Safari HLS so playback never bottlenecks through the host |
| **Catalog & Rooms** | Cloudflare D1 (APAC) | Video library metadata and screening booth directory |
| **Auth** | Clerk (`@clerk/react` Core 3) + Guest Links | Optional host sign-in paired with frictionless 1-click guest room entry |

## Local Development

```bash
npm install
cp .env.example .env.local
# Add your Clerk keys to .env.local and .dev.vars
npm run dev
```

## Deploy to Cloudflare Workers

```bash
npx wrangler d1 migrations apply stream-chat-db --remote
npm run build
npx wrangler deploy
npx wrangler secret bulk .dev.vars
```
