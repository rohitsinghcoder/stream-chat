---
name: Stream Chat
description: Calibrated dark private-cinema screening rooms with low-latency synchronized playback and live room chat.
colors:
  cinema-ground: "#090a0d"
  surface-rail: "#111318"
  surface-elevated: "#181b23"
  surface-hover: "#1f232e"
  border-subtle: "rgba(255, 255, 255, 0.08)"
  border-strong: "rgba(255, 255, 255, 0.16)"
  text-primary: "#f3f4f6"
  text-secondary: "#a3acb9"
  text-muted: "#8e97a6"
  projector-amber: "#f0a528"
  projector-amber-hover: "#f7b94b"
  amber-ink: "#090a0d"
  sync-green: "#22c55e"
  sync-warn: "#eab308"
  sync-error: "#ef4444"
  linen-ground: "#f4efe6"
  parchment-surface: "#fbf8f1"
  oat-elevated: "#efe8da"
  espresso-ink: "#221e19"
  umber-secondary: "#534a3d"
  forest-sage: "#2e5339"
  terracotta-warm: "#b56534"
typography:
  display:
    fontFamily: "Manrope, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 800
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  display-light:
    fontFamily: "Spectral, Georgia, Times New Roman, serif"
    fontSize: "2.25rem"
    fontWeight: 600
    lineHeight: 1.12
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Manrope, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Manrope, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "Manrope, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.4
  timecode:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.3
    fontFeature: "'tnum' 1"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "36px"
components:
  button-primary:
    backgroundColor: "{colors.projector-amber}"
    textColor: "{colors.amber-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "0 20px"
  button-primary-hover:
    backgroundColor: "{colors.projector-amber-hover}"
  button-secondary:
    backgroundColor: "{colors.surface-elevated}"
    textColor: "{colors.text-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 12px"
  card-screening:
    backgroundColor: "{colors.surface-rail}"
    rounded: "{rounded.xl}"
  input-field:
    backgroundColor: "{colors.cinema-ground}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
---

# Design System: Stream Chat

## Overview

**Creative North Star: "The Private Screening Booth"**

Stream Chat is designed for dimmed-room watch parties where the film and the conversation beside it own the space. Surfaces stay calibrated to deep obsidian and matte graphite so glare never competes with video playback, while a single warm projector-amber accent signals primary host actions and active scrubber position.

Rather than decorating chrome with neon glows or marketing hero templates, the interface operates like a modern post-production screening room: honest role-specific transport controls, tabular timecode and millisecond sync telemetry, and instant frictionless entry for friends.

**Key Characteristics:**
- Calibrated obsidian cinema ground (`#090a0d`) with hairline tonal boundaries instead of glowing drop shadows.
- Single projector-amber action voice (`#f0a528`) paired with dark obsidian ink (`#090a0d`) for crisp contrast.
- Tabular monospace strictly reserved for timecodes, room codes, file sizes, ping, and drift telemetry.
- Role-honest transport controls: Host gets play/pause, scrub, speed, and buffering policy; Viewers get locked timeline confirmation, resync, and independent personal volume.

## Colors

The palette stays strictly restrained: cool matte dark neutrals step between canvas, rail, and controls, punctuated by one warm amber action color and semantic sync tally indicators.

### Primary
- **Projector Amber** (`#f0a528`): Primary CTAs (`Start Screening Room`, `Play`, `Send`, active timeline fill, active focus ring, selected library card outline).
- **Projector Amber Hover** (`#f7b94b`): Hover elevation for primary amber actions.
- **Amber Ink** (`#090a0d`): High-contrast text and icons placed inside Projector Amber surfaces.

### Neutral
- **Cinema Ground** (`#090a0d`): Main page backdrop, video letterbox field, and recessed input interiors.
- **Surface Rail** (`#111318`): Library cards, chat/audience sidebar, and upload slide-over panel.
- **Surface Elevated** (`#181b23`): Secondary buttons, segmented controls, and active filter tabs.
- **Surface Hover** (`#1f232e`): Interactive hover state on dark controls.
- **Hairline Border** (`rgba(255, 255, 255, 0.08)`): Structural dividers separating panels without visual weight.
- **Strong Border** (`rgba(255, 255, 255, 0.16)`): Hover borders, secondary button strokes, and focused controls.
- **Primary Text** (`#f3f4f6`): Titles, chat message bodies, active nav labels.
- **Secondary Text** (`#9ca3af`): Metadata, descriptions, timestamps, secondary buttons.
- **Muted Text** (`#6b7280`): Placeholders, system notices, inactive labels.

### Semantic Sync States
- **Sync Tally Green** (`#22c55e`): Live connection lock and in-sync viewer state (`<80ms` drift).
- **Nudge Warning Amber** (`#eab308`): Smooth speed-nudge catch-up (`80–500ms` drift) or strict buffering pause notice.
- **Alert Red** (`#ef4444`): Disconnected/seek error alerts and destructive remove hover states.

**The Single Lamp Rule.** Projector Amber appears strictly on primary calls to action, the active playback timeline, and the Host badge—never as background wash or decorative ornament.

## Typography

**Display & UI Font (Dark Mode):** Manrope (fallback `-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif`)
**Editorial Display Font (Botanical Light Mode):** Spectral (fallback `Georgia, Times New Roman, serif`)
**Telemetry & Code Font:** JetBrains Mono (fallback `ui-monospace, SFMono-Regular, Menlo, monospace`)

**Character:** Manrope provides tight geometric clarity at compact app sizes in dark lighting, while JetBrains Mono with `tabular-nums` guarantees timecodes (`03:06`), room codes (`P39T4U`), and millisecond drift (`18ms`) never jitter horizontally during live playback.

### Hierarchy
- **Display** (`800`, `2.25rem` desktop / `1.5rem` mobile, `1.15` line-height, `-0.025em` tracking): Spotlight film title.
- **Headline** (`700`, `1.125rem`, `1.3` line-height, `-0.015em` tracking): Section titles (`Screening Library`, drawer headings).
- **Body** (`400`, `0.875rem`, `1.6` line-height, `65ch` max measure): Film synopses and chat messages.
- **Label** (`600`, `0.75rem`, `1.4` line-height): Buttons, source badges, navigation controls, and form labels.
- **Timecode** (`500`, `0.75rem`, `tabular-nums`): Durations, hover scrub previews, live ping, drift ms, and room codes.

## Layout

- **Library Screen (`/`):** Centered max-width `1400px` container beneath a sticky `56px` top bar. Above the fold holds the Spotlight card (`min-h-[310px]`) and the top edge of the `Screening Library` 4-column grid (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`, `16px` gap).
- **Screening Room (`/room/:code`):** Full-viewport `100vh` flex shell (`52px` theater header + fluid video stage + `340px` collapsible right sidebar on `lg+`, stacking cleanly below the video on mobile).

## Elevation & Depth

Depth is expressed through matte tonal layering (`#090a0d` → `#111318` → `#181b23`) and `1px` hairline borders rather than drop shadows. Floating overlays over video (action toasts, scrubber hover timecode, autoplay gate) use semi-opaque dark scrims so controls stay legible across bright and dark film frames.

## Shapes

- Controls and inputs use a tight `6px` (`rounded-md`) radius; cards and spotlight panels use `12px` (`rounded-xl`); range sliders use full pill tracks (`9999px`) with `13px` circular amber thumbs.

## Components

### Buttons
- **Primary (`button-primary`):** Solid Projector Amber (`#f0a528`) with Obsidian Ink (`#090a0d`) bold text, `6px` radius, `40px` height (`32px` inside compact toolbars), smooth `150ms` hover brighten to `#f7b94b`.
- **Secondary (`button-secondary`):** Elevated surface (`#181b23`), `1px` strong border, crisp primary text, amber border shift on hover.

### Screening Cards
- `12px` radius, `#111318` surface, `16:9` aspect poster slot with smooth muted hover video preview after `380ms`, source badge top-left, tabular duration bottom-right, and direct `Host Room` footer action.

### Synced Cinema Player
- Custom role-aware control deck with hover timecode preview tooltip, Host transport (`Play/Pause`, `-10s/+10s`, `0.5x–2x` speed, `Auto Catch-Up / Wait for All` policy toggle) vs. Viewer lock badge + `Resync`, and independent local volume slider.

### Inputs & Room Code Field
- Recessed `#090a0d` interior, `1px` subtle border shifting cleanly to `#f0a528` on focus, custom amber caret and `2px` focus-visible ring.

## Do's and Don'ts

### Do:
- **Do** keep local audio volume independent for every viewer and label sample reels explicitly.
- **Do** apply `font-mono-tabular` (`JetBrains Mono` + `tabular-nums`) to every changing number, timecode, ping, and drift value.
- **Do** use consistent `lucide-react` stroke icons across every control and overlay.

### Don't:
- **Don't** add eyebrow/kicker labels above headings, gradient text, or purple/neon glow halos.
- **Don't** let viewers see editable playback scrubbers or speed controls when they are not the room host.
- **Don't** use `loading="lazy"` on primary above/near-fold library posters where immediate visual scanning matters.
