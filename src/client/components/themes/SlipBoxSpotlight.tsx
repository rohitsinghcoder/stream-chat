import { useState } from "react";
import { Play } from "lucide-react";
import type { VideoItem } from "../../../shared/types";
import { formatFileSize, formatTimecode } from "../../lib/format";

type FilterKey = "all" | "yours" | "samples";

interface SlipBoxSpotlightProps {
  videos: VideoItem[];
  selectedVideo: VideoItem;
  filter: FilterKey;
  startingId: string | null;
  onSelectVideo: (id: string) => void;
  onFilterChange: (next: FilterKey) => void;
  onStartRoom: (video: VideoItem) => void;
  sourceBadgeLabel: (v: VideoItem) => string;
}

const CARD_ANGLES = ["rotate-[2deg]", "-rotate-[1.7deg]", "rotate-[1.4deg]"];
const CARD_CODES = ["14", "14a", "9c"];

export function SlipBoxSpotlight({
  videos,
  selectedVideo,
  filter,
  startingId,
  onSelectVideo,
  onFilterChange,
  onStartRoom,
  sourceBadgeLabel,
}: SlipBoxSpotlightProps) {
  const [dealTick, setDealTick] = useState(0);

  const selectedIndex = Math.max(
    0,
    videos.findIndex((v) => v.id === selectedVideo.id)
  );
  const seenOthers = new Set<string>([selectedVideo.title.trim().toLowerCase()]);
  const otherVideos: VideoItem[] = [];
  for (const v of videos) {
    const k = v.title.trim().toLowerCase();
    if (v.id === selectedVideo.id || seenOthers.has(k)) continue;
    seenOthers.add(k);
    otherVideos.push(v);
  }
  const flyingCards = otherVideos.slice(0, 3);
  const seeAlsoLinks = otherVideos.slice(0, 2);

  const handlePick = (id: string) => {
    onSelectVideo(id);
    setDealTick((t) => t + 1);
  };

  const handleTab = (next: FilterKey) => {
    onFilterChange(next);
    setDealTick((t) => t + 1);
  };

  return (
    <section className="relative z-10 pb-4 pt-3 sm:pt-5">
      {/* Manila Folder Tabs tucked behind top edge of the main index card */}
      <div className="relative z-0 ml-4 flex items-end gap-1.5 sm:ml-10">
        {(
          [
            { id: "all", label: "All Titles" },
            { id: "yours", label: "Your Uploads" },
            { id: "samples", label: "Sample Reels" },
          ] as const
        ).map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTab(tab.id)}
              className={`slipbox-manila-tab px-3.5 py-2 text-xs font-semibold transition-transform cursor-pointer sm:px-5 sm:text-[13px] ${
                active
                  ? "translate-y-0.5 bg-[#ecc667] text-[#1a1813] shadow-sm"
                  : "translate-y-1.5 bg-[#d6af52] text-[#3a3019] hover:translate-y-0.5 hover:bg-[#e5be5e]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Desk Composition: Main Ruled Card + Flying Angled Stack */}
      <div className="relative grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-0">
        {/* Back Folder Sheet Edge peeking cleanly behind top-right of main card */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-1 left-2 bottom-3 hidden rounded-[2px] bg-[#dfb758] shadow-md lg:block lg:right-[32.5%] lg:rotate-[0.25deg]"
        />

        {/* Main Ruled Cream Index Card */}
        <div
          key={`${selectedVideo.id}-${dealTick}`}
          className="slipbox-ruled-card slipbox-main-enter relative z-10 flex flex-col justify-between px-5 pb-11 pt-5 sm:px-9 sm:pb-12 sm:pt-7 lg:col-span-8 lg:-rotate-[0.65deg] lg:pr-14"
        >
          {/* Above crimson rule: catalog number + format */}
          <div className="flex items-center justify-between gap-3 border-b-[1.5px] border-[#c83c3c] pb-2 text-xs">
            <div className="flex items-center gap-2.5">
              <span className="font-bold text-[#c13535]">
                {selectedIndex + 1}
              </span>
              <span className="font-bold text-[#171715]">
                Stream Chat · {sourceBadgeLabel(selectedVideo)}
              </span>
            </div>
            <span className="text-[11px] text-[#6b655a]">
              {selectedVideo.duration_sec > 0
                ? formatTimecode(selectedVideo.duration_sec)
                : selectedVideo.category}
              {selectedVideo.file_size_bytes > 0
                ? ` · ${formatFileSize(selectedVideo.file_size_bytes)}`
                : ""}
            </span>
          </div>

          {/* Body: Typewriter Headline + Synopsis + Pinned Film Still */}
          <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-[1fr_185px] sm:items-start">
            <div className="min-w-0">
              <h1 className="font-display-world text-3xl font-bold leading-[1.08] tracking-[-0.03em] text-[#121210] sm:text-4xl lg:text-[44px]">
                {selectedVideo.title}
              </h1>

              <p className="mt-4 max-w-[52ch] text-sm leading-[1.85] text-[#282520] sm:text-[15px]">
                {selectedVideo.description ||
                  "Host controls play, pause, and timeline scrub while friends watch frame-synced with live room chat."}
              </p>
            </div>

            {/* Film Still Taped onto the Index Card */}
            {selectedVideo.poster_url && (
              <div className="relative mx-auto w-full max-w-[240px] rotate-[1.6deg] border border-[#1a1813]/20 bg-[#fffdf8] p-1.5 shadow-md sm:mx-0">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-2 left-1/2 h-3.5 w-12 -translate-x-1/2 -rotate-2 bg-[#e8cf86]/80 shadow-xs"
                />
                <div className="aspect-video w-full overflow-hidden bg-[#121210]">
                  <img
                    src={selectedVideo.poster_url}
                    alt={selectedVideo.title}
                    className="h-full w-full object-cover"
                  />
                </div>
                <p className="mt-1 truncate text-center text-[10px] text-[#5c564b]">
                  Reel #{selectedIndex + 1} · {selectedVideo.category}
                </p>
              </div>
            )}
          </div>

          {/* CTA + Typewriter Note */}
          <div className="mt-7 flex flex-wrap items-center gap-4">
            <button
              type="button"
              data-primary-cta="true"
              disabled={startingId !== null}
              onClick={() => onStartRoom(selectedVideo)}
              className="inline-flex h-11 items-center gap-2 rounded-[2px] bg-[#111110] px-6 text-sm font-bold text-[#faf6ee] shadow-sm transition-transform hover:-translate-y-0.5 hover:bg-[#232320] cursor-pointer disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>
                {startingId === selectedVideo.id
                  ? "Opening Room…"
                  : "Start Screening Room"}
              </span>
            </button>
            <span className="text-xs text-[#544f46]">
              Synced to the millisecond. Zero signup for guests.
            </span>
          </div>

          {/* Crimson Cross-Reference Links */}
          {seeAlsoLinks.length > 0 && (
            <div className="mt-7 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#2b2823]">
              <span className="italic text-[#5e584e]">see also</span>
              {seeAlsoLinks.map((v, idx) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => handlePick(v.id)}
                  className="font-semibold text-[#b93434] underline decoration-[#b93434]/60 underline-offset-4 transition-colors hover:text-[#8f2121] cursor-pointer"
                >
                  {idx + 2} {v.title}
                  {idx < seeAlsoLinks.length - 1 ? "," : ""}
                </button>
              ))}
            </div>
          )}

          {/* Iconic Punched Binder Hole at Bottom Center */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-3 left-1/2 h-5 w-5 -translate-x-1/2 rounded-full bg-[#174a3a] shadow-[inset_0_2px_4px_rgba(0,0,0,0.45)]"
          />
        </div>

        {/* Right Stack: 3 Flying / Dealing Angled Movie Index Cards */}
        <div
          key={`stack-${filter}-${dealTick}`}
          className="relative z-20 flex flex-col gap-3.5 lg:col-span-4 lg:-ml-10 lg:mt-14"
        >
          {flyingCards.map((card, i) => {
            const flyClass =
              i === 0
                ? "slipbox-fly-1"
                : i === 1
                  ? "slipbox-fly-2"
                  : "slipbox-fly-3";
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => handlePick(card.id)}
                className={`slipbox-ruled-card ${flyClass} ${CARD_ANGLES[i] || ""} group w-full px-4 py-3 text-left transition-all duration-200 hover:z-30 hover:-translate-y-1.5 hover:rotate-0 hover:shadow-2xl cursor-pointer`}
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#c83c3c]/85 pb-1.5 text-[11px]">
                  <span className="truncate font-bold text-[#b93434]">
                    {CARD_CODES[i] || `${i + 2}`}{" "}
                    <span className="text-[#171715]">{card.title}</span>
                  </span>
                  <span className="shrink-0 text-[10px] text-[#787166]">
                    {card.duration_sec > 0
                      ? formatTimecode(card.duration_sec)
                      : card.category}
                  </span>
                </div>

                <div className="mt-2 flex items-start gap-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-xs leading-[1.6] text-[#282520]">
                      {card.description || `${card.category} ready to watch together.`}
                    </p>
                    <p className="mt-1.5 text-[11px] italic text-[#b93434] group-hover:underline">
                      {i === 0
                        ? `see also ${CARD_CODES[1]}, ${CARD_CODES[2]}`
                        : `from ${CARD_CODES[0]} · click to load`}
                    </p>
                  </div>
                  {card.poster_url && (
                    <img
                      src={card.poster_url}
                      alt=""
                      className="h-11 w-16 shrink-0 rounded-[1px] border border-[#171715]/15 object-cover shadow-xs"
                    />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
