---
version: 1
slug: "src-client-app-tsx"
primary_target: "src/client/App.tsx"
related_targets: ["src/client/pages/LibraryPage.tsx","src/client/pages/RoomPage.tsx"]
---

# Stream Chat — Surface Brief

- **Scope & Visitor Mode:** Web application (`operate` mode) — home screening library (`/`) and private watch-party room (`/room/:code`).
- **Audience & Task:** A friend group in India hosting and joining private low-latency movie watch rooms from desktop laptops and mobile screens in dim ambient light.
- **Constraints:** Dark private screening room look, zero-card free Cloudflare + Clerk stack, honest role-based controls (Host controls timeline/speed/media; Viewers control local volume/fullscreen), live text chat beside the player, sample reels clearly labeled.

## Direction contract

- **THESIS:** Stream Chat turns browser watch parties into a calibrated private screening booth where one authoritative playback clock keeps every friend frame-synced while live room chat runs beside the screen—refusing generic bright purple SaaS dashboards and cluttered video-portal grids.
- **OWN-WORLD:** Deep obsidian cinema ground (`#090a0d`), matte graphite rails (`#111318`, `#191c24`), razor-thin `rgba(255,255,255,0.08)` hairlines, warm projector-amber (`#f0a528`) reserved strictly for primary actions and active scrubber state, tally-green (`#22c55e`) for live sync lock, Manrope UI sans, and JetBrains Mono strictly for timecodes, millisecond drift, and room codes.
- **STORY:** A host lands on their screening library, uploads an MP4 or picks a title, opens a private room, shares the code/link, and watches every viewer lock onto their timeline in real time while chatting together.
- **FIRST VIEWPORT:** Slim top bar (brand, inline Join-by-Code form, Upload Video action, account menu) above a full-width Cinema Spotlight for the active title (`Start Screening Room` primary CTA) and the library shelf of sample reels and uploaded MP4s immediately visible below the fold line.
- **FORM:** Post-production screening booth & timecode console (candidate 6 of 7), raised with split-flap concourse tabular live-status discipline (`signals-instruments-split-flap-concourse`). `seed:41edcc795a969548`.
- **FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
