# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

delegated: React + Vite + Tailwind CSS + Hono + Cloudflare Workers (Static Assets + SQLite Durable Objects for real-time playback sync and chat + D1 in APAC for catalog/metadata) + Clerk for authentication. Chosen for zero-card free tier, single-account hosting, sub-50ms India edge latency, and clean local development with pluggable cloud MP4 storage (local uploads, direct MP4/HLS URLs, synced local file mode, and Backblaze B2 when ready).

## Users

A friend group (primarily in India) watching movies, series, and video clips together remotely. One friend acts as the **Host** controlling playback for the screening room; the rest join as **Viewers** in view-only mode (either signed in or via one-click guest invite link).

## Product Purpose

**Stream Chat** lets friends watch the same video file in tight real-time synchronization with minimal latency while chatting live beside the screen. Success means pressing play, pause, scrub, or speed change as the host updates every viewer within milliseconds (smooth speed-nudge drift correction under 500ms, instant seek beyond 500ms) while keeping local volume under each viewer's own control.

## Positioning

A private, distraction-free screening room built around a single authoritative playback clock: host controls timeline, speed, and media selection from a shared library or uploaded MP4s, while viewers stay locked in sync and message each other over the same low-latency room connection.

## Operating Context

- **Lighting & scene:** Evening/night watch parties on desktop laptops and mobile screens, often in dimmed rooms where glare ruins viewing.
- **Core workflows:**
  1. Home screening library with pre-loaded videos, direct MP4 uploads, direct video URLs, and synced local file selection.
  2. One-click "Start Screening Room" (Host mode) generating a shareable room code / invite link.
  3. Join Room flow with an explicit browser autoplay-unblock ("Join & Sync") entry so video plays cleanly with audio.
  4. In-room Host controls (play/pause, timeline scrub, playback speed 0.5x–2x, buffering policy toggle, switch video, copy invite link) vs. Viewer mode (locked timeline, personal volume/mute, fullscreen, live sync health indicator).
  5. Real-time room text chat (with voice/video calling planned for a later milestone using the same room ID).

## Capabilities and Constraints

- **100% free, zero credit card:** Cloudflare Workers Free tier (SQLite Durable Objects + D1), Clerk Free tier, local/direct-URL MP4s now, pluggable Backblaze B2 later.
- **Role enforcement:** Server verifies host privileges; viewers cannot hijack playback.
- **Browser audio reality:** Viewers control their own local volume/mute; host controls timeline, speed, media selection, and room buffering policy.
- **Future roadmap:** Voice chat and video calling will be added later using the same room architecture.

## Brand Commitments

- **Name:** Stream Chat
- **Visual direction (user-confirmed):** Dark private-cinema screening room atmosphere; home screen features a curated/uploadable movie library.

## Evidence on Hand

- Built-in open-source Creative Commons screening reels (Blender Open Movies: *Big Buck Bunny*, *Tears of Steel*, *Elephants Dream*) clearly marked as sample reels alongside the user's uploaded videos.
- Real local/API MP4 upload workflow so the user can drop in their own MP4 files immediately.

## Product Principles

1. **The screen leads; controls recede.** In a watch room, the video and live conversation come first—chrome stays quiet and legible in the dark.
2. **Sync trust is visible.** Host and viewers can always glance at connection state, drift in milliseconds, and who is in the room without clutter.
3. **Zero-friction joining.** Friends can jump into a room in seconds via invite link or room code without complex setup.
4. **Honest controls by role.** Host controls are crisp and immediate; viewers clearly see they are synced to the host and can adjust only local volume, captions, and fullscreen.
