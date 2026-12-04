<div align="center">

<img src="public/favicon.svg" alt="Stream Chat emblem" width="56" height="56" />

<h1>Stream Chat</h1>

<p>
  <strong>Private, sub-50ms synchronized screening rooms with live room chat and Discord-style WebRTC voice &amp; video channels — wrapped in five handcrafted interface worlds.</strong>
</p>

<p>
  <a href="https://stream-chat.rohitsinghten.workers.dev">
    <img src="https://img.shields.io/badge/Live_App-Open_Screening_Room-f0a528?style=for-the-badge&logo=cloudflareworkers&logoColor=090a0d&labelColor=181b23" alt="Open Live App" />
  </a>
  <img src="https://img.shields.io/badge/Interface_Styles-5_Handcrafted_Worlds-22c55e?style=for-the-badge&labelColor=181b23" alt="5 Interface Styles" />
  <img src="https://img.shields.io/badge/Sync-Cloudflare_Durable_Objects-f38020?style=for-the-badge&logo=cloudflare&logoColor=white&labelColor=181b23" alt="Cloudflare Durable Objects" />
  <img src="https://img.shields.io/badge/Voice_%26_Video-WebRTC_%2B_Cloudflare_TURN-38bdf8?style=for-the-badge&logo=webrtc&logoColor=white&labelColor=181b23" alt="WebRTC and Cloudflare TURN" />
  <img src="https://img.shields.io/badge/Stack-React_19_%C2%B7_Tailwind_v4_%C2%B7_Hono-61dafb?style=for-the-badge&logo=react&logoColor=61dafb&labelColor=181b23" alt="React 19 Tailwind v4 Hono" />
</p>

<p>
  <a href="https://stream-chat.rohitsinghten.workers.dev"><strong>Live Demo ↗</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#five-handcrafted-interface-styles">5 Interface Styles</a>
  &nbsp;&middot;&nbsp;
  <a href="#private-synchronized-screening-room">Screening Room</a>
  &nbsp;&middot;&nbsp;
  <a href="#discord-style-voice--video-channels">Voice &amp; Video</a>
  &nbsp;&middot;&nbsp;
  <a href="#built-for-phones--late-night-viewing">Mobile</a>
  &nbsp;&middot;&nbsp;
  <a href="#how-sync-works--edge-architecture">Architecture</a>
  &nbsp;&middot;&nbsp;
  <a href="#local-development">Quick Start</a>
</p>

<br />

<img src="docs/images/hero-banner.jpg" alt="Stream Chat editorial hero illustration featuring a cinema projector beam, concentric sync ripples, and motifs from all five interface styles" width="100%" />

</div>

<br />

> **One Host clock. Zero signup walls. Five distinct visual worlds.**  
> Pick a film from your library, share a 6-character booth code or WhatsApp link, and watch together in tight millisecond sync while chatting, reacting, and hopping into Discord-style voice &amp; video channels beside the screen.

---

## Five Handcrafted Interface Styles

Switch themes on the fly from the **Interface Style** menu in the top bar. Each theme isn't just a color swap—it reshapes typography, card geometry, surface texture, and live motion choreography across desktop and mobile.

<p align="center">
  <img src="docs/images/five-worlds-strip.svg" alt="Palette and typography overview of Stream Chat's five interface styles: Dark Cinema, Botanical Beige, Slip Box, Ochre Roots, and Transit Map" width="100%" />
</p>

<br />

### 1. Slip Box — *Felt Desk & Flying Index Cards*

A tactile Zettelkasten screening desk built on deep green baize felt, complete with manila folder filter tabs, ruled cream index cards, crimson divider rules, taped film stills, and angled cross-referenced cards that deal smoothly into place whenever you browse titles.

<p align="center">
  <img src="docs/screenshots/theme-slip-box.png" alt="Stream Chat Slip Box theme with green felt desk, manila folder tabs, ruled cream index card, and flying angled cards" width="100%" />
</p>

<br />

### 2. Ochre Roots — *Golden Ink & Growing Dendrite Branches*

Inspired by Santiago Ramón y Cajal's botanical ink specimen plates. Every title seeds a bespoke pyramidal root canopy with hundreds of fine dendritic spines that grow organically across warm golden ochre paper—complete with a `FIG. 1` specimen frame and one-click **Regrow roots**.

<p align="center">
  <img src="docs/screenshots/theme-ochre-roots.png" alt="Stream Chat Ochre Roots theme featuring golden ochre paper, serif specimen typography, and a procedurally grown Cajal dendrite tree" width="100%" />
</p>

<br />

### 3. Transit Map — *Swiss Metro & Five Live Lines*

A Massimo Vignelli–inspired modernist transit diagram where every title in your library becomes an interactive station across five animated routes (**Premiere**, **Cinema**, **Express**, **Showcase**, and **Vault**)—paired with filterable line pills, a live station card, and an **Active Screening Departures** board.

<p align="center">
  <img src="docs/screenshots/theme-transit-map.png" alt="Stream Chat Transit Map theme featuring five animated Swiss metro lines, interactive film stations, and a live black station card" width="100%" />
</p>

<br />

### 4 & 5. Classic Salons — *Dark Cinema & Botanical Beige*

Prefer a distraction-free screening booth or a warm daytime reading room? Switch instantly between calibrated obsidian dark mode and sunlit editorial linen.

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/theme-dark-cinema.png">
        <img src="docs/screenshots/theme-dark-cinema.png" alt="Stream Chat Dark Cinema theme" width="100%" />
      </a>
      <br /><br />
      <strong>Dark Cinema</strong> — Calibrated obsidian ground (<code>#090a0d</code>) with warm Projector Amber (<code>#f0a528</code>) accents and tabular JetBrains Mono timecodes for zero-glare evening watch parties.
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/theme-botanical-beige.png">
        <img src="docs/screenshots/theme-botanical-beige.png" alt="Stream Chat Botanical Beige theme" width="100%" />
      </a>
      <br /><br />
      <strong>Botanical Beige</strong> — Sunlit linen salon (<code>#f4efe6</code>) pairing Spectral editorial serif headings with forest-sage pills, soft organic cards, and vintage botanical foliage plates.
    </td>
  </tr>
</table>

---

## Private Synchronized Screening Room

Inside a booth, the film and the conversation beside it own the viewport. One server-verified **Host** drives playback while every friend stays frame-locked with live millisecond telemetry, independent personal audio, and real-time chat.

<p align="center">
  <img src="docs/screenshots/screening-room.png" alt="Stream Chat Private Synchronized Screening Room showing Oppenheimer playback, Host controls, live 6ms ping, 3 active audience members, and timestamped room chat" width="100%" />
</p>

<table>
  <tr>
    <td width="33.3%" valign="top">
      <strong>Host Transport</strong><br />
      <sub>Server-verified controls that keep everyone moving together:</sub>
      <ul>
        <li><code>Play / Pause</code> &amp; <code>-10s / +10s</code> jumps</li>
        <li>Layered scrubber with hover timecode</li>
        <li><code>0.5x–2x</code> speed menu</li>
        <li><code>Auto Catch-Up</code> / <code>Wait for All</code> policy</li>
        <li>Up-Next Queue &amp; <strong>Pass Host Control</strong></li>
      </ul>
    </td>
    <td width="33.3%" valign="top">
      <strong>Viewer Lock &amp; Comfort</strong><br />
      <sub>Viewers never fight over the timeline, yet own their local setup:</sub>
      <ul>
        <li>Locked playback indicator + 1-tap <code>Resync</code></li>
        <li>Independent personal volume &amp; mute</li>
        <li>Picture-in-Picture &amp; captions toggle</li>
        <li>Controls &amp; cursor auto-hide after <code>2.8s</code></li>
        <li>Keyboard shortcuts overlay (<code>?</code>)</li>
      </ul>
    </td>
    <td width="33.3%" valign="top">
      <strong>Live Chat &amp; Telemetry</strong><br />
      <sub>Built for real-time reactions without leaving fullscreen:</sub>
      <ul>
        <li>WebSocket chat stamped with film timecodes</li>
        <li>Live typing indicators &amp; presence notices</li>
        <li>Floating reactions (🔥 😂 😱 ❤️ 👏 🍿)</li>
        <li>Audience roster with per-friend ping &amp; lock</li>
        <li>1-click WhatsApp, link &amp; 6-char code invite</li>
      </ul>
    </td>
  </tr>
</table>

---

## Discord-Style Voice & Video Channels

Every screening room ships with built-in **Voice &amp; Video Channels** powered by custom zero-SDK WebRTC (**W3C Perfect Negotiation**) signaled over the room's Durable Object WebSocket and backed by **Cloudflare Realtime TURN** so friends connect cleanly across desktop Wi-Fi and mobile 4G/5G networks.

<p align="center">
  <img src="docs/screenshots/voice-channels-desktop.png" alt="Stream Chat Discord-style Voice and Video Channels showing Oppenheimer playback, collapsible Call Strip above the film, Main Lounge, Video Lounge, custom Afterparty channel, live green header pill, and persistent Voice Connected dock" width="100%" />
</p>

<table>
  <tr>
    <td width="33.3%" valign="top">
      <strong>Channels &amp; Live Presence</strong><br />
      <sub>Instant drop-in audio/video rooms right in the sidebar:</sub>
      <ul>
        <li>Default <strong>Main Lounge</strong> (voice) &amp; <strong>Video Lounge</strong> (video)</li>
        <li>Create up to <code>6</code> custom voice or video channels per room</li>
        <li>Nested live member trees with green speaking rings</li>
        <li>Live muted, deafened, camera &amp; <code>LIVE</code> screen badges</li>
        <li>1-click channel switching &amp; per-friend volume sliders</li>
      </ul>
    </td>
    <td width="33.3%" valign="top">
      <strong>Watch-Party Audio &amp; Controls</strong><br />
      <sub>Engineered so commentary never fights the movie:</sub>
      <ul>
        <li><strong>Smart Film Ducking</strong> (<code>Off / Gentle / Smart / Deep</code>) smoothly dips movie volume when friends talk</li>
        <li>Persistent Discord-style <strong>Voice Connected</strong> dock across <code>Chat</code>, <code>Channels</code>, <code>Room</code> &amp; Fullscreen</li>
        <li>Browser AEC3 echo cancellation &amp; noise suppression</li>
        <li>Optional <strong>Push-to-Talk</strong> (hold <code>V</code>) &amp; hot-swap mic/cam pickers</li>
        <li>Automatic <strong>Listen-Only</strong> fallback if no mic is available</li>
      </ul>
    </td>
    <td width="33.3%" valign="top">
      <strong>3-Mode Call Stage &amp; Mobile</strong><br />
      <sub>Switch seamlessly between movie focus and face-to-face calls:</sub>
      <ul>
        <li><strong>Call Strip</strong>: compact camera/avatar ribbon above the film</li>
        <li><strong>Expand Call</strong>: responsive video grid with spotlight pinning (full-screen overlay on mobile)</li>
        <li><strong>Theater Mode</strong>: zero clutter + floating active-speaker pill</li>
        <li>Screen sharing (desktop) &amp; adaptive P2P video bitrates</li>
        <li>Cloudflare Realtime TURN relay (UDP/TCP/TLS-443) for CGNAT</li>
      </ul>
    </td>
  </tr>
</table>

<br />

<table>
  <tr>
    <td width="75%" align="center" valign="top">
      <a href="docs/screenshots/voice-focus-grid.png">
        <img src="docs/screenshots/voice-focus-grid.png" alt="Stream Chat Expanded Video Call Focus Grid alongside Discord-style channel tree and persistent Voice Connected dock" width="100%" />
      </a>
      <br /><sub><strong>Expanded Call Focus Grid</strong> — Full spotlight gallery with 1-click <code>Back to Film</code> &amp; floating Mute / Camera / Share / Leave deck</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <a href="docs/screenshots/mobile-voice-channels.png">
        <img src="docs/screenshots/mobile-voice-channels.png" alt="Stream Chat Mobile Portrait Voice and Video Channels showing Call Strip, stacked Channels tab, and pinned bottom Voice Connected dock" width="100%" />
      </a>
      <br /><sub><strong>Mobile Voice &amp; Video</strong> — Safe-area Voice Dock &amp; full-screen mobile calls</sub>
    </td>
  </tr>
</table>

<br />

<p align="center">
  <img src="docs/images/voice-webrtc-architecture.svg" alt="Stream Chat WebRTC Voice and Video Channels Data Flow showing Durable Object channel signaling, Cloudflare Realtime TURN relay, and Smart Film Ducking" width="100%" />
</p>

---

## Built for Phones & Late-Night Viewing

Every interface world adapts symmetrically for small screens—bringing flying Slip Box cards, centered growing Ochre Roots canopies, and centered Swiss Transit Maps cleanly above the fold, alongside a viewport-clamped theme switcher and auto-hiding horizontal fullscreen controls.

<table>
  <tr>
    <td width="25%" align="center" valign="top">
      <a href="docs/screenshots/mobile-dark-cinema.png">
        <img src="docs/screenshots/mobile-dark-cinema.png" alt="Dark Cinema mobile view" width="100%" />
      </a>
      <br /><sub><strong>Dark Cinema</strong></sub>
    </td>
    <td width="25%" align="center" valign="top">
      <a href="docs/screenshots/mobile-slip-box.png">
        <img src="docs/screenshots/mobile-slip-box.png" alt="Slip Box mobile view" width="100%" />
      </a>
      <br /><sub><strong>Slip Box</strong></sub>
    </td>
    <td width="25%" align="center" valign="top">
      <a href="docs/screenshots/mobile-ochre-roots.png">
        <img src="docs/screenshots/mobile-ochre-roots.png" alt="Ochre Roots mobile view" width="100%" />
      </a>
      <br /><sub><strong>Ochre Roots</strong></sub>
    </td>
    <td width="25%" align="center" valign="top">
      <a href="docs/screenshots/mobile-transit-map.png">
        <img src="docs/screenshots/mobile-transit-map.png" alt="Transit Map mobile view" width="100%" />
      </a>
      <br /><sub><strong>Transit Map</strong></sub>
    </td>
  </tr>
</table>

---

## Watch Together, Anywhere

<p align="center">
  <img src="docs/images/watch-party-illustration.jpg" alt="Editorial illustration of three friends in cozy rooms watching the same sunset film frame in sync with a golden sync wave and chat bubbles overhead" width="100%" />
</p>

<br />

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>Frictionless Guest Entry</h4>
      Share a 6-character booth code, copy the direct room URL, or send a 1-click WhatsApp invite. Friends pick a display name, tap <strong>Join &amp; Sync</strong> (cleanly unlocking browser audio), and drop straight into the film with zero signup wall.
    </td>
    <td width="50%" valign="top">
      <h4>Flexible Video Sources</h4>
      Stream edge-cached adaptive <strong>HLS</strong> (<code>.m3u8</code>), direct <strong>MP4/WebM</strong> URLs, local <code>yt-dlp</code> uploads (with automatic <code>ffmpeg</code> HD poster extraction &amp; <code>.mkv</code> remuxing in dev), or zero-upload <strong>Synced Local File</strong> mode with fingerprint verification.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>Hover Previews &amp; Shared Queue</h4>
      Hover any library card for a smooth muted reel preview after <code>380ms</code>, then line up trailers, sports highlights, or episodes inside the shared <strong>Up-Next Queue</strong> so movie night flows seamlessly.
    </td>
    <td width="50%" valign="top">
      <h4>Honest Role Enforcement</h4>
      Host tokens and optional Clerk sessions are verified server-side inside the room's Durable Object—viewers can never accidentally pause or scrub the film, and the Host can hand off control to any friend in one click.
    </td>
  </tr>
</table>

---

## How Sync Works & Edge Architecture

Each screening room runs inside its own isolated **SQLite Durable Object** (`src/worker/RoomDurableObject.ts`) on Cloudflare's global edge—keeping WebSocket control, monotonic NTP clock calibration, and chat under `50ms` while edge-cached HLS/MP4 media streams directly to every viewer without bottlenecking through the host.

<p align="center">
  <img src="docs/images/architecture-diagram.svg" alt="Stream Chat Edge Synchronization Architecture showing Host Booth, Cloudflare SQLite Durable Object, D1, Media Plane, Synced Viewers, and the 3-tier Adaptive Drift Correction Engine" width="100%" />
</p>

<br />

| Plane | Technology | Responsibility |
| --- | --- | --- |
| **Control, Chat &amp; Signaling** | Cloudflare Workers + SQLite Durable Objects | One authoritative clock per room code; `<50ms` WebSocket playback sync, monotonic NTP burst pings, role enforcement, chat, voice channel state &amp; serialized WebRTC signaling relay |
| **Voice &amp; Video Calls** | Custom WebRTC (Perfect Negotiation) + Cloudflare Realtime TURN | Zero-SDK P2P voice, camera &amp; screen share with adaptive bitrate caps, Web Audio VAD, Smart Film Ducking, and short-lived TURN relay credentials (`GET /api/rtc/ice-servers`) |
| **Media Delivery** | HLS (`.m3u8` + `.ts`) · Direct MP4/WebM · Local Sync | Edge-cached playback via `hls.js` + native Safari HLS, plus SHA-fingerprinted zero-upload local file sync |
| **Catalog & Booths** | Cloudflare D1 (APAC) | Video library metadata, sample reels, and live screening booth directory |
| **Authentication** | Clerk (`@clerk/react` Core 3) + Guest Links | Optional Host sign-in paired with zero-token-in-URL WebSocket handshakes and 1-click guest entry |
| **Frontend & Themes** | React 19 · Vite · Tailwind CSS v4 · Hono | Five bespoke visual themes (`ThemeContext`), procedural SVG stages, and full keyboard/mobile support |

---

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env.local
# Add your Clerk keys (and optional CF_TURN_KEY_ID / CF_TURN_API_TOKEN for Cloudflare Realtime TURN) to .env.local and .dev.vars

# 3. Apply local D1 schema migrations (first run)
npm run db:migrate:local

# 4. Start the local Workers + Vite dev server
npm run dev
```

### Deploy to Cloudflare Workers

```bash
npm run db:migrate:remote
npm run build
npx wrangler deploy
npx wrangler secret bulk .dev.vars
```

<details>
<summary><strong>Project Structure</strong></summary>

```text
stream-chat/
├── docs/
│   ├── images/               # Editorial hero, watch-party art, edge sync & WebRTC voice/video SVGs
│   └── screenshots/          # Desktop (all 5 themes), Screening Room, Voice/Video Channels & Mobile captures
├── migrations/               # Cloudflare D1 SQLite schema migrations
├── public/                   # Favicon suite, HLS media segments & HD posters
└── src/
    ├── client/
    │   ├── components/
    │   │   ├── themes/       # SlipBoxSpotlight, DendriteRootsStage, TransitMapStage
    │   │   ├── voice/        # VoiceChannelsPanel, VoiceDock, VoiceCallStage, VoiceSettingsPopover, RemoteAudioRack
    │   │   ├── SyncedPlayer.tsx
    │   │   ├── RoomSidebar.tsx
    │   │   ├── ThemeDropdown.tsx
    │   │   ├── TopBar.tsx
    │   │   └── UploadDrawer.tsx
    │   ├── context/          # 5-theme state & persistence (ThemeContext.tsx)
    │   ├── hooks/            # WebSocket room sync (useRoomSync) & WebRTC engine (useVoiceChannels)
    │   └── pages/            # LibraryPage & RoomPage
    ├── shared/               # Shared protocol types, sync drift math, validation & voice/ducking helpers
    └── worker/               # Hono API router (incl. /api/rtc/ice-servers) & RoomDurableObject (SQLite DO)
```

</details>

## License

MIT — see [LICENSE](LICENSE) for details.

---

<div align="center">
  <sub>
    Built with Cloudflare Workers · SQLite Durable Objects · D1 · React 19 · Tailwind CSS v4 · Hono · Clerk
  </sub>
  <br />
  <sub>
    <a href="https://stream-chat.rohitsinghten.workers.dev">Launch Stream Chat ↗</a>
    &nbsp;&middot;&nbsp;
    <a href="DESIGN.md">Design System</a>
    &nbsp;&middot;&nbsp;
    <a href="PRODUCT.md">Product Spec</a>
    &nbsp;&middot;&nbsp;
    <a href="LICENSE">MIT License</a>
  </sub>
</div>
