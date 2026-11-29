import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import type { VideoItem } from "../../../shared/types";
import { formatTimecode } from "../../lib/format";

type LineId = "premiere" | "cinema" | "showcase" | "vault" | "express";

interface TransitLineDef {
  id: LineId;
  name: string;
  color: string;
  path: string;
  delayMs: number;
}

interface StationSlot {
  x: number;
  y: number;
  lines: LineId[];
  labelPos: "top" | "bottom" | "left" | "right" | "bottom-right";
  isInterchange?: boolean;
  fallbackLabel: string;
}

const TRANSIT_LINES: TransitLineDef[] = [
  {
    id: "premiere",
    name: "Premiere line",
    color: "#f26b21",
    path: "M 54 202 L 348 202 L 404 146 L 672 146",
    delayMs: 0,
  },
  {
    id: "cinema",
    name: "Cinema line",
    color: "#1d68d8",
    path: "M 234 38 L 234 268 L 296 330 L 672 330",
    delayMs: 130,
  },
  {
    id: "express",
    name: "Express line",
    color: "#e03131",
    path: "M 140 374 L 306 374 L 336 344 L 336 100 L 398 38",
    delayMs: 260,
  },
  {
    id: "showcase",
    name: "Showcase line",
    color: "#d61f84",
    path: "M 342 64 L 418 64 L 456 102 L 456 364 L 418 402 L 330 402",
    delayMs: 390,
  },
  {
    id: "vault",
    name: "Vault line",
    color: "#1c8c4c",
    path: "M 578 38 L 578 242 L 616 280 L 672 280",
    delayMs: 520,
  },
];

// Cleanly spaced Vignelli stations mapped directly to actual Stream Chat library videos
const STATION_SLOTS: StationSlot[] = [
  { x: 234, y: 202, lines: ["premiere", "cinema"], labelPos: "top", isInterchange: true, fallbackLabel: "Main Hub" },
  { x: 456, y: 146, lines: ["premiere", "showcase"], labelPos: "bottom-right", isInterchange: true, fallbackLabel: "Cloud HLS" },
  { x: 456, y: 330, lines: ["cinema", "showcase"], labelPos: "bottom", isInterchange: true, fallbackLabel: "Live Sync" },
  { x: 578, y: 146, lines: ["premiere", "vault"], labelPos: "top", isInterchange: true, fallbackLabel: "Vault Stop" },
  { x: 234, y: 112, lines: ["cinema"], labelPos: "left", fallbackLabel: "Screening" },
  { x: 336, y: 266, lines: ["express"], labelPos: "right", fallbackLabel: "Express Stop" },
  { x: 132, y: 202, lines: ["premiere"], labelPos: "top", fallbackLabel: "Queue Stop" },
  { x: 336, y: 330, lines: ["express", "cinema"], labelPos: "top", isInterchange: true, fallbackLabel: "South Cross" },
  { x: 578, y: 214, lines: ["vault"], labelPos: "right", fallbackLabel: "Archive" },
  { x: 456, y: 242, lines: ["showcase"], labelPos: "left", fallbackLabel: "Encore" },
];

const LINE_COLORS: Record<LineId, string> = {
  premiere: "#f26b21",
  cinema: "#1d68d8",
  express: "#e03131",
  showcase: "#d61f84",
  vault: "#1c8c4c",
};

const LINE_LABELS: Record<LineId, string> = {
  premiere: "Premiere",
  cinema: "Cinema",
  express: "Express",
  showcase: "Showcase",
  vault: "Vault",
};

function shortStationName(title: string): string {
  const cleaned = title.replace(/\s*[·|—-]\s*.*$/, "").trim();
  return cleaned.length > 22 ? `${cleaned.slice(0, 20)}…` : cleaned;
}

interface TransitMapStageProps {
  videos: VideoItem[];
  selectedVideo: VideoItem;
  startingId: string | null;
  onSelectVideo: (id: string) => void;
  onStartRoom: (video: VideoItem) => void;
  sourceBadgeLabel: (v: VideoItem) => string;
}

export function TransitMapStage({
  videos,
  selectedVideo,
  startingId,
  onSelectVideo,
  onStartRoom,
  sourceBadgeLabel,
}: TransitMapStageProps) {
  const [focusedLine, setFocusedLine] = useState<LineId | null>(null);
  const [replayTick, setReplayTick] = useState(0);
  const [isMobileView, setIsMobileView] = useState(
    () => typeof window !== "undefined" && window.innerWidth < 1024
  );

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const update = () => setIsMobileView(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Deduplicate by title (while always keeping selectedVideo visible) so stations stay distinct
  const seenTitles = new Set<string>();
  const uniqueVideos: VideoItem[] = [];
  const orderedSource = [
    selectedVideo,
    ...videos.filter((v) => v.id !== selectedVideo.id),
  ];
  for (const v of orderedSource) {
    const key = v.title.trim().toLowerCase();
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);
    uniqueVideos.push(v);
  }
  // Keep original catalog ordering among deduplicated items so stations don't jump when clicking
  const keptIds = new Set(uniqueVideos.map((v) => v.id));
  const stableVideos = videos.filter((v) => keptIds.has(v.id));

  // Pair real library videos with metro station slots
  const stations = stableVideos.slice(0, STATION_SLOTS.length).map((video, idx) => ({
    video,
    slot: STATION_SLOTS[idx],
  }));

  const activeStation =
    stations.find((s) => s.video.id === selectedVideo.id) || stations[0];

  const nextStops = stations
    .filter((s) => s.video.id !== selectedVideo.id)
    .slice(0, 4);

  const handleToggleLine = (lineId: LineId) => {
    setFocusedLine((prev) => (prev === lineId ? null : lineId));
    setReplayTick((t) => t + 1);
  };

  return (
    <section className="relative z-10 py-1 sm:py-5">
      {/* Compact mobile headline right above the live animated subway tracks */}
      <div className="mb-2 lg:hidden">
        <h1 className="font-display-world text-2xl font-extrabold leading-[1.02] tracking-[-0.04em] text-[#0b0b0d] sm:text-4xl">
          Follow a night of cinema.
        </h1>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12 lg:gap-8">
        {/* Left Swiss Grotesque Column + Stark Black Departure Board */}
        <div className="flex flex-col gap-4 sm:gap-5 lg:col-span-5">
          <div>
            <h1 className="font-display-world hidden text-4xl font-extrabold leading-[0.98] tracking-[-0.04em] text-[#0b0b0d] lg:block lg:text-[56px]">
              Follow a night
              <br />
              of cinema.
            </h1>

            <p className="max-w-[38ch] text-xs leading-relaxed text-[#45454d] sm:text-[15px] lg:mt-4">
              Stream Chat links your screen to your friends. Every title is a stop, every room is a
              line, and the host carries everyone frame by frame.
            </p>

            <div className="mt-3.5 flex flex-wrap items-center gap-3 sm:mt-5 sm:gap-3.5">
              <button
                type="button"
                data-primary-cta="true"
                disabled={startingId !== null}
                onClick={() => onStartRoom(selectedVideo)}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0b0b0d] px-5 text-xs font-bold text-white transition-transform hover:-translate-y-0.5 hover:bg-[#232328] cursor-pointer disabled:opacity-50 sm:text-sm"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>
                  {startingId === selectedVideo.id
                    ? "Opening Room…"
                    : "Start Screening Room"}
                </span>
              </button>
              <span className="text-xs font-medium text-[#64646e]">
                {sourceBadgeLabel(selectedVideo)}
                {selectedVideo.duration_sec > 0
                  ? ` · ${formatTimecode(selectedVideo.duration_sec)}`
                  : ""}
              </span>
            </div>
          </div>

          {/* Iconic Stark Black "You are at" Station Card */}
          <div className="overflow-hidden rounded-xl bg-[#0b0b0d] p-4 text-white shadow-[0_18px_40px_-16px_rgba(0,0,0,0.35)] sm:p-5">
            <div className="mb-3 h-[2px] w-full bg-white/90" />

            <p className="text-[11px] font-medium text-white/60">You are at</p>

            <div className="mt-1.5 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="flex shrink-0 items-center gap-1">
                    {(activeStation?.slot.lines || ["premiere"]).map((ln) => (
                      <span
                        key={ln}
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: LINE_COLORS[ln] }}
                      />
                    ))}
                  </span>
                  <h2 className="truncate text-lg font-extrabold tracking-[-0.02em] text-white sm:text-xl">
                    {selectedVideo.title}
                  </h2>
                </div>

                <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-white/80">
                  {selectedVideo.description ||
                    `${selectedVideo.category} ready for frame-locked playback with live room chat.`}
                </p>

                <p className="mt-2 text-[11px] text-white/50">
                  {sourceBadgeLabel(selectedVideo)} · On the{" "}
                  {(activeStation?.slot.lines || ["premiere"])
                    .map((ln) => LINE_LABELS[ln])
                    .join(" and ")}{" "}
                  {(activeStation?.slot.lines.length || 1) > 1 ? "lines" : "line"}.
                </p>
              </div>

              {selectedVideo.poster_url && (
                <img
                  src={selectedVideo.poster_url}
                  alt={selectedVideo.title}
                  className="hidden h-14 w-24 shrink-0 rounded-md border border-white/15 object-cover sm:block"
                />
              )}
            </div>

            {/* Next Stops Interactive Pills */}
            {nextStops.length > 0 && (
              <div className="mt-4 border-t border-white/15 pt-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-1 text-[11px] font-medium text-white/55">
                    Next stops
                  </span>
                  {nextStops.map(({ video, slot }) => (
                    <button
                      key={video.id}
                      type="button"
                      onClick={() => onSelectVideo(video.id)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:border-white hover:bg-white/15 cursor-pointer"
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: LINE_COLORS[slot.lines[0]] }}
                      />
                      <span className="max-w-[140px] truncate">
                        {shortStationName(video.title)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          {/* Compact 5-step Swiss rail shown cleanly below "You are at" on narrow phones */}
          <div className="grid grid-cols-2 gap-3 pt-1 sm:hidden">
            {[
              { lineId: "premiere" as LineId, label: "Select", color: "#f26b21", desc: "Pick a station or upload." },
              { lineId: "cinema" as LineId, label: "Invite", color: "#1d68d8", desc: "Share code or 1-tap link." },
              { lineId: "express" as LineId, label: "Express", color: "#e03131", desc: "No signup—jump right in." },
              { lineId: "showcase" as LineId, label: "Lockstep", color: "#d61f84", desc: "Host drives play & scrub." },
              { lineId: "vault" as LineId, label: "Chat live", color: "#1c8c4c", desc: "Timestamped room chat." },
            ].map((step) => {
              const dimmed = focusedLine !== null && focusedLine !== step.lineId;
              return (
                <button
                  key={`m-${step.label}`}
                  type="button"
                  onClick={() => handleToggleLine(step.lineId)}
                  className={`space-y-1 text-left transition-opacity cursor-pointer ${
                    dimmed ? "opacity-35" : "opacity-100"
                  }`}
                >
                  <p className="text-xs font-extrabold text-[#0b0b0d]">{step.label}</p>
                  <div className="h-[3px] w-full rounded-full" style={{ backgroundColor: step.color }} />
                  <p className="text-[11px] leading-snug text-[#52525e]">{step.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Interactive Animated Swiss Metro Map — First above the fold on mobile, Right on desktop */}
        <div className="order-first flex h-full flex-col justify-between gap-3 sm:gap-4 lg:order-last lg:col-span-7">
          <div className="relative mx-auto w-full overflow-hidden bg-white">
            <svg
              key={replayTick}
              viewBox={isMobileView ? "30 16 664 404" : "0 0 700 430"}
              role="img"
              aria-label="Interactive Stream Chat screening transit map"
              className="mx-auto block h-auto w-full select-none"
            >
              {/* Animated Drawing Subway Lines */}
              {TRANSIT_LINES.map((line) => {
                const dimmed = focusedLine !== null && focusedLine !== line.id;
                return (
                  <path
                    key={line.id}
                    d={line.path}
                    fill="none"
                    stroke={line.color}
                    strokeWidth={dimmed ? 4.5 : 6.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    pathLength={1}
                    className="transit-line-draw transition-opacity duration-200"
                    style={{
                      opacity: dimmed ? 0.2 : 1,
                      animationDelay: `${line.delayMs}ms`,
                    }}
                  />
                );
              })}

              {/* Decorative End-of-Line Terminal Dots */}
              {[
                { x: 54, y: 202, color: "#f26b21" },
                { x: 234, y: 38, color: "#1d68d8" },
                { x: 140, y: 374, color: "#e03131" },
                { x: 398, y: 38, color: "#e03131" },
                { x: 330, y: 402, color: "#d61f84" },
                { x: 578, y: 38, color: "#1c8c4c" },
              ].map((end, idx) => (
                <circle
                  key={`end-${idx}`}
                  cx={end.x}
                  cy={end.y}
                  r={4.5}
                  fill="#ffffff"
                  stroke="#0b0b0d"
                  strokeWidth={2}
                  className="transit-node-pop"
                  style={{ animationDelay: `${310 + idx * 65}ms` }}
                />
              ))}

              {/* Clickable Film Stations */}
              {stations.map(({ video, slot }, idx) => {
                const isSelected = video.id === selectedVideo.id;
                const matchesLine =
                  focusedLine === null || slot.lines.includes(focusedLine);
                const label = shortStationName(video.title);

                let textX = slot.x;
                let textY = slot.y - 16;
                let anchor: "start" | "middle" | "end" = "middle";
                if (slot.labelPos === "bottom") {
                  textY = slot.y + 22;
                } else if (slot.labelPos === "bottom-right") {
                  textX = slot.x + 12;
                  textY = slot.y + 22;
                  anchor = "start";
                } else if (slot.labelPos === "left") {
                  textX = slot.x - 14;
                  textY = slot.isInterchange ? slot.y - 12 : slot.y + 4;
                  anchor = "end";
                } else if (slot.labelPos === "right") {
                  textX = slot.x + 14;
                  textY = slot.y + 4;
                  anchor = "start";
                } else if (slot.isInterchange) {
                  textX = slot.x + 13;
                  textY = slot.y - 13;
                  anchor = "start";
                }

                return (
                  <g
                    key={video.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Select station ${video.title}`}
                    onClick={() => onSelectVideo(video.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectVideo(video.id);
                      }
                    }}
                    className="cursor-pointer transition-opacity duration-200 focus:outline-none"
                    style={{ opacity: matchesLine ? 1 : 0.25 }}
                  >
                    {/* Generous Invisible Hit Target */}
                    <circle cx={slot.x} cy={slot.y} r={20} fill="transparent" />

                    {/* Active Station Concentric Bullseye Ring + Pulse */}
                    {isSelected && (
                      <>
                        <circle
                          cx={slot.x}
                          cy={slot.y}
                          r={16}
                          fill="none"
                          stroke="#0b0b0d"
                          strokeWidth={1.5}
                          className="transit-active-pulse"
                        />
                        <circle
                          cx={slot.x}
                          cy={slot.y}
                          r={13}
                          fill="#ffffff"
                          stroke="#0b0b0d"
                          strokeWidth={2.2}
                        />
                      </>
                    )}

                    {/* Station Marker Circle */}
                    <circle
                      cx={slot.x}
                      cy={slot.y}
                      r={isSelected ? 7.5 : slot.isInterchange ? 7 : 5.5}
                      fill={isSelected ? "#0b0b0d" : "#ffffff"}
                      stroke="#0b0b0d"
                      strokeWidth={isSelected ? 2 : 2.5}
                      className="transit-node-pop"
                      style={{ animationDelay: `${220 + idx * 55}ms` }}
                    />

                    {/* Crisp Station Label with Subtle White Halo */}
                    <text
                      x={textX}
                      y={textY}
                      textAnchor={anchor}
                      className="transit-node-pop"
                      style={{
                        animationDelay: `${265 + idx * 55}ms`,
                        fontSize: isSelected ? "12px" : "11px",
                        fontWeight: isSelected ? 800 : 600,
                        fill: "#0b0b0d",
                        paintOrder: "stroke",
                        stroke: "#ffffff",
                        strokeWidth: "4px",
                        strokeLinejoin: "round",
                      }}
                    >
                      {label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Clickable Line Legend Pills + 5-Step Swiss Screening Rail */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-start">
              {TRANSIT_LINES.map((line) => {
                const active = focusedLine === line.id;
                return (
                  <button
                    key={line.id}
                    type="button"
                    onClick={() => handleToggleLine(line.id)}
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold transition-all cursor-pointer ${
                      active
                        ? "border-[#0b0b0d] bg-[#0b0b0d] text-white"
                        : "border-[#0b0b0d]/35 bg-white text-[#0b0b0d] hover:border-[#0b0b0d]"
                    }`}
                  >
                    <span
                      className="h-2 w-4 rounded-full"
                      style={{ backgroundColor: line.color }}
                    />
                    <span>{line.name}</span>
                  </button>
                );
              })}
            </div>

            {/* Swiss "How a screening travels" 5-column colored hairline strip matching all 5 lines */}
            <div className="hidden grid-cols-2 gap-3.5 pt-1 sm:grid sm:grid-cols-5">
              {[
                {
                  lineId: "premiere" as LineId,
                  label: "Select",
                  color: "#f26b21",
                  desc: "Pick any station or upload your own film.",
                },
                {
                  lineId: "cinema" as LineId,
                  label: "Invite",
                  color: "#1d68d8",
                  desc: "Share a 6-letter code or 1-tap link.",
                },
                {
                  lineId: "express" as LineId,
                  label: "Express",
                  color: "#e03131",
                  desc: "No signup wall—friends jump straight in.",
                },
                {
                  lineId: "showcase" as LineId,
                  label: "Lockstep",
                  color: "#d61f84",
                  desc: "Host drives play, pause, and timeline scrub.",
                },
                {
                  lineId: "vault" as LineId,
                  label: "Chat live",
                  color: "#1c8c4c",
                  desc: "React with timestamped messages beside the screen.",
                },
              ].map((step) => {
                const dimmed = focusedLine !== null && focusedLine !== step.lineId;
                return (
                  <button
                    key={step.label}
                    type="button"
                    onClick={() => handleToggleLine(step.lineId)}
                    className={`space-y-1.5 text-left transition-opacity cursor-pointer ${
                      dimmed ? "opacity-35 hover:opacity-80" : "opacity-100"
                    }`}
                  >
                    <p className="text-xs font-extrabold tracking-[-0.01em] text-[#0b0b0d]">
                      {step.label}
                    </p>
                    <div
                      className="h-[3px] w-full rounded-full"
                      style={{ backgroundColor: step.color }}
                    />
                    <p className="text-[11px] leading-snug text-[#52525e]">
                      {step.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
