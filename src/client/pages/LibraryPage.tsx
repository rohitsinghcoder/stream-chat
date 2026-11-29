import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Clock,
  FolderSync,
  Globe,
  Link2,
  Lock,
  Play,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { VideoItem } from "../../shared/types";
import {
  canClientDeleteVideo,
  createRoom,
  deleteVideoEntry,
  fetchActiveRooms,
  fetchVideos,
  getSavedDisplayName,
  saveDisplayName,
  type ActiveRoomSummary,
} from "../lib/api";
import { formatFileSize, formatRelativeTime, formatTimecode } from "../lib/format";
import { useTheme, type AppTheme } from "../context/ThemeContext";
import { TopBar } from "../components/TopBar";

const UploadDrawer = lazy(() =>
  import("../components/UploadDrawer").then((m) => ({ default: m.UploadDrawer }))
);
const SlipBoxSpotlight = lazy(() =>
  import("../components/themes/SlipBoxSpotlight").then((m) => ({ default: m.SlipBoxSpotlight }))
);
const DendriteRootsStage = lazy(() =>
  import("../components/themes/DendriteRootsStage").then((m) => ({
    default: m.DendriteRootsStage,
  }))
);
const TransitMapStage = lazy(() =>
  import("../components/themes/TransitMapStage").then((m) => ({ default: m.TransitMapStage }))
);

interface LibraryPageProps {
  hasClerk: boolean;
  userDisplayName: string;
  getClerkToken?: () => Promise<string | null>;
}

type FilterKey = "all" | "yours" | "samples";

const TRANSIT_STRIPE_COLORS = ["#f26b21", "#1d68d8", "#d61f84", "#1c8c4c"];

function sourceBadgeLabel(v: VideoItem): string {
  if (v.source_type === "local-upload") return "Uploaded Video";
  if (v.source_type === "local-sync") return "Local Sync";
  if (v.source_type === "url") {
    return v.media_url.startsWith("/hls/") ? "Cloud HLS" : "Direct URL";
  }
  return "Sample Reel";
}

function formatHostLabel(hostName: string): string {
  const clean = (hostName || "").trim();
  if (!clean || clean.toLowerCase() === "host") return "Room Host";
  return clean;
}

/**
 * Keyboard-operable cinema library card adapting cleanly to all 5 UI themes.
 */
function LibraryCard({
  video,
  index,
  isSelected,
  theme,
  starting,
  onSelect,
  onHost,
  onDelete,
}: {
  video: VideoItem;
  index: number;
  isSelected: boolean;
  theme: AppTheme;
  starting: boolean;
  onSelect: () => void;
  onHost: () => void;
  onDelete: () => void;
}) {
  const [previewActive, setPreviewActive] = useState(false);
  const hoverTimerRef = useRef<number | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);

  const isLight = theme === "light";
  const isSlipBox = theme === "slipbox";
  const isDendrite = theme === "dendrite";
  const isTransit = theme === "transit";
  const stripeColor = TRANSIT_STRIPE_COLORS[index % TRANSIT_STRIPE_COLORS.length];

  const canHoverPreview =
    video.source_type !== "local-sync" &&
    Boolean(video.media_url) &&
    !/\.m3u8(\?|$)/i.test(video.media_url);

  const handleMouseEnter = () => {
    if (!canHoverPreview) return;
    hoverTimerRef.current = window.setTimeout(() => {
      setPreviewActive(true);
    }, 380);
  };

  const handleMouseLeave = () => {
    if (hoverTimerRef.current) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setPreviewActive(false);
    if (previewVideoRef.current) {
      previewVideoRef.current.pause();
    }
  };

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    };
  }, []);

  return (
    <article
      role="button"
      tabIndex={0}
      aria-pressed={isSelected}
      aria-label={`Select ${video.title}`}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`world-card world-card-interactive group flex flex-col overflow-hidden border cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--accent-amber)] ${
        isSlipBox
          ? `slipbox-ruled-card ${
              isSelected
                ? "ring-2 ring-[#e6be60] -translate-y-0.5"
                : "hover:ring-1 hover:ring-[#e6be60]/60"
            }`
          : isDendrite
            ? `bg-[#e6aa34] ${
                isSelected
                  ? "border-[#120e07] ring-1 ring-[#120e07]"
                  : "border-[#120e07]/28 hover:border-[#120e07]"
              }`
            : `bg-[var(--bg-surface)] ${
                isSelected
                  ? "border-[var(--accent-amber)]"
                  : "border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
              }`
      }`}
    >
      {/* Transit Map colored subway line top bar */}
      {isTransit && (
        <div
          className="h-1.5 w-full"
          style={{ backgroundColor: stripeColor }}
        />
      )}

      {/* Slip Box catalog header above crimson margin line */}
      {isSlipBox && (
        <div className="flex items-center justify-between border-b border-[#c83c3c]/85 px-3.5 py-1.5 text-[11px]">
          <span className="font-bold text-[#b93434]">
            {String(index + 1).padStart(2, "0")} · {video.category}
          </span>
          <span className="text-[10px] text-[#6c655a]">
            {sourceBadgeLabel(video)}
          </span>
        </div>
      )}

      <div className={isLight ? "p-2.5 pb-0" : isSlipBox ? "p-3 pb-0" : ""}>
        <div
          className={`relative aspect-video w-full overflow-hidden bg-[#0c0d10] ${
            isLight
              ? "rounded-[15px]"
              : isSlipBox
                ? "border border-[#171715]/15"
                : isDendrite
                  ? "border-b border-[#120e07]/20"
                  : ""
          }`}
        >
          {video.poster_url ? (
            <img
              src={video.poster_url}
              alt={video.title}
              className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[var(--text-muted)]">
              {video.source_type === "local-sync" ? (
                <FolderSync className="h-8 w-8" strokeWidth={1.5} />
              ) : (
                <Link2 className="h-8 w-8" strokeWidth={1.5} />
              )}
            </div>
          )}

          {/* Silent Muted Video Preview on Hover */}
          {previewActive && canHoverPreview && (
            <video
              ref={previewVideoRef}
              src={video.media_url}
              muted
              autoPlay
              playsInline
              loop
              onLoadedMetadata={(e) => {
                const vid = e.currentTarget;
                if (Number.isFinite(vid.duration) && vid.duration > 15) {
                  vid.currentTime = Math.min(vid.duration * 0.15, 20);
                }
              }}
              className="absolute inset-0 h-full w-full object-cover"
            />
          )}

          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090a0d]/70 via-transparent to-transparent" />

          {!isSlipBox && (
            <span
              className={`absolute top-2.5 left-2.5 px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-sm ${
                isLight
                  ? "rounded-full bg-[#fbf8f1]/92 text-[#221e19] border border-[#221e19]/10"
                  : isTransit
                    ? "rounded-full bg-white/95 text-[#0b0b0d] border border-[#0b0b0d]/15"
                    : isDendrite
                      ? "bg-[#120e07]/90 text-[#e7aa34]"
                      : "rounded border border-white/10 bg-[#090a0d]/85 text-[#f3f4f6]"
              }`}
            >
              {previewActive ? "Previewing" : sourceBadgeLabel(video)}
            </span>
          )}

          {video.duration_sec > 0 && (
            <span
              className={`font-mono-tabular absolute right-2.5 bottom-2 px-2 py-0.5 text-[11px] text-[#f3f4f6] ${
                isLight || isTransit
                  ? "rounded-full bg-[#111113]/85"
                  : "rounded bg-[#090a0d]/85"
              }`}
            >
              {formatTimecode(video.duration_sec)}
            </span>
          )}
        </div>
      </div>

      <div className={`flex flex-1 flex-col justify-between ${isLight ? "p-4 pt-3.5" : "p-3.5"}`}>
        <div>
          <h3
            className={`font-display-world truncate font-bold text-[var(--text-primary)] ${
              isLight
                ? "text-[16px] leading-snug"
                : isDendrite
                  ? "text-[18px] font-semibold leading-snug"
                  : "text-sm"
            }`}
          >
            {video.title}
          </h3>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
            {video.description || video.category}
          </p>
        </div>

        <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
          <button
            type="button"
            disabled={starting}
            onClick={(e) => {
              e.stopPropagation();
              onHost();
            }}
            className={`world-cta inline-flex h-7 items-center gap-1.5 px-3 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
              isSlipBox || isDendrite
                ? "bg-[#120e07] text-[var(--accent-ink)] hover:opacity-85"
                : "bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--accent-amber)] hover:text-[var(--accent-ink)]"
            }`}
          >
            <Play className="h-3 w-3 fill-current" />
            <span>{starting ? "Opening…" : "Host Room"}</span>
          </button>

          {canClientDeleteVideo(video) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              aria-label={`Remove ${video.title}`}
              className="world-control flex h-7 w-7 items-center justify-center text-[var(--text-muted)] transition-colors hover:bg-[var(--sync-error)]/15 hover:text-[var(--sync-error-text)] cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export function LibraryPage({ hasClerk, userDisplayName, getClerkToken }: LibraryPageProps) {
  const navigate = useNavigate();
  const { theme, isLight } = useTheme();
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [rooms, setRooms] = useState<ActiveRoomSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<VideoItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  const isSlipBox = theme === "slipbox";
  const isDendrite = theme === "dendrite";
  const isTransit = theme === "transit";

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const token = getClerkToken ? await getClerkToken().catch(() => null) : null;
        const [vids, activeRooms] = await Promise.all([
          fetchVideos(token),
          fetchActiveRooms(token),
        ]);
        if (!active) return;
        setVideos(vids);
        setRooms(activeRooms);
        if (vids.length > 0) setSelectedId((prev) => prev || vids[0].id);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Failed to load library.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [getClerkToken, userDisplayName]);

  useEffect(() => {
    if (!pendingDelete) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !deleting) setPendingDelete(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [pendingDelete, deleting]);

  const resolvedHostName = userDisplayName || getSavedDisplayName() || "Host";

  const handleStartRoom = async (video: VideoItem) => {
    setError("");
    setStartingId(video.id);
    try {
      saveDisplayName(resolvedHostName);
      const token = getClerkToken ? await getClerkToken().catch(() => null) : null;
      const created = await createRoom(
        {
          videoId: video.id,
          roomTitle: video.title,
          hostName: resolvedHostName,
        },
        token
      );
      navigate(`/room/${created.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start screening room.");
      setStartingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setError("");
    try {
      const token = getClerkToken ? await getClerkToken().catch(() => null) : null;
      await deleteVideoEntry(pendingDelete.id, token);
      const removedId = pendingDelete.id;
      setVideos((prev) => {
        const next = prev.filter((v) => v.id !== removedId);
        if (selectedId === removedId) {
          setSelectedId(next[0]?.id || "");
        }
        return next;
      });
      setPendingDelete(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove video.");
    } finally {
      setDeleting(false);
    }
  };

  const selectedVideo = videos.find((v) => v.id === selectedId) || videos[0] || null;
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredVideos = videos.filter((v) => {
    if (filter === "yours" && v.is_sample !== 0) return false;
    if (filter === "samples" && v.is_sample !== 1) return false;
    if (!normalizedSearch) return true;
    return (
      v.title.toLowerCase().includes(normalizedSearch) ||
      v.category.toLowerCase().includes(normalizedSearch) ||
      v.description.toLowerCase().includes(normalizedSearch)
    );
  });

  return (
    <div
      className="relative min-h-screen overflow-x-hidden bg-[var(--bg-cinema)] text-[var(--text-primary)]"
      style={
        isLight
          ? {
              backgroundImage:
                "radial-gradient(ellipse 75% 45% at 88% 0%, rgba(181, 101, 52, 0.08), transparent 65%), radial-gradient(ellipse 65% 40% at 8% 12%, rgba(46, 83, 57, 0.07), transparent 60%)",
            }
          : isSlipBox
            ? {
                backgroundImage:
                  "radial-gradient(ellipse 90% 60% at 50% 0%, rgba(255, 255, 255, 0.05), transparent 70%)",
              }
            : undefined
      }
    >
      <TopBar onOpenUpload={() => setUploadOpen(true)} hasClerk={hasClerk} />

      <main className="relative mx-auto max-w-[1400px] px-3 pb-16 pt-4 sm:px-6 sm:pt-7">
        {/* Sunlit botanical foliage accent framing the top-right margin in Botanical Beige Light Mode only */}
        {isLight && (
          <img
            src="/art/botanical-olive.jpg"
            alt=""
            aria-hidden="true"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
            className="botanical-canopy-mask pointer-events-none fixed right-0 top-14 z-0 hidden h-[420px] w-[360px] object-cover opacity-35 select-none xl:block"
          />
        )}

        {error && (
          <div
            role="alert"
            className="world-card relative z-10 mb-4 border border-[var(--sync-error)]/40 bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--sync-error-text)]"
          >
            {error}
          </div>
        )}

        {/* Featured Spotlight — Adapts completely to the active UI world */}
        {loading ? (
          <div className="world-card h-[280px] w-full animate-pulse border border-[var(--border-subtle)] bg-[var(--bg-surface)]" />
        ) : selectedVideo ? (
          isSlipBox ? (
            <Suspense
              fallback={
                <div className="world-card h-[320px] w-full animate-pulse border border-[var(--border-subtle)] bg-[var(--bg-surface)]" />
              }
            >
              <SlipBoxSpotlight
                videos={videos}
                selectedVideo={selectedVideo}
                filter={filter}
                startingId={startingId}
                onSelectVideo={setSelectedId}
                onFilterChange={setFilter}
                onStartRoom={(v) => void handleStartRoom(v)}
                sourceBadgeLabel={sourceBadgeLabel}
              />
            </Suspense>
          ) : isDendrite ? (
            <Suspense
              fallback={
                <div className="world-card h-[320px] w-full animate-pulse border border-[var(--border-subtle)] bg-[var(--bg-surface)]" />
              }
            >
              <DendriteRootsStage
                videos={videos}
                selectedVideo={selectedVideo}
                filter={filter}
                startingId={startingId}
                onSelectVideo={setSelectedId}
                onFilterChange={setFilter}
                onStartRoom={(v) => void handleStartRoom(v)}
                sourceBadgeLabel={sourceBadgeLabel}
              />
            </Suspense>
          ) : isTransit ? (
            <Suspense
              fallback={
                <div className="world-card h-[320px] w-full animate-pulse border border-[var(--border-subtle)] bg-[var(--bg-surface)]" />
              }
            >
              <TransitMapStage
                videos={videos}
                selectedVideo={selectedVideo}
                startingId={startingId}
                onSelectVideo={setSelectedId}
                onStartRoom={(v) => void handleStartRoom(v)}
                sourceBadgeLabel={sourceBadgeLabel}
              />
            </Suspense>
          ) : (
            /* Untouched Dark Cinema & Botanical Beige Hero */
            <section className="world-card relative z-10 overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              {isLight && (
                <img
                  src="/art/botanical-ivy.jpg"
                  alt=""
                  aria-hidden="true"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                  className="botanical-sprig-mask pointer-events-none absolute -bottom-6 -left-6 z-0 h-56 w-56 object-cover opacity-22 select-none"
                />
              )}

              <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12">
                <div
                  className={`flex flex-col justify-between gap-4 lg:col-span-6 ${
                    isLight ? "p-5 sm:p-7 lg:p-9" : "p-4 sm:p-6 lg:p-7"
                  }`}
                >
                  <div className="space-y-3">
                    <h1
                      className={`font-display-world tracking-[-0.025em] text-[var(--text-primary)] ${
                        isLight
                          ? "text-2xl font-semibold leading-[1.12] sm:text-4xl"
                          : "text-xl font-extrabold sm:text-3xl"
                      }`}
                    >
                      {selectedVideo.title}
                    </h1>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--text-secondary)]">
                      <span
                        className={`border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-0.5 font-semibold text-[var(--text-primary)] ${
                          isLight ? "rounded-full" : "rounded"
                        }`}
                      >
                        {sourceBadgeLabel(selectedVideo)}
                      </span>
                      <span>{selectedVideo.category}</span>
                      {selectedVideo.duration_sec > 0 && (
                        <span className="font-mono-tabular inline-flex items-center gap-1 text-[var(--text-primary)]">
                          <Clock className="h-3 w-3 text-[var(--text-secondary)]" />
                          {formatTimecode(selectedVideo.duration_sec)}
                        </span>
                      )}
                      {selectedVideo.file_size_bytes > 0 && (
                        <span className="font-mono-tabular">
                          {formatFileSize(selectedVideo.file_size_bytes)}
                        </span>
                      )}
                    </div>

                    {selectedVideo.description && (
                      <p className="max-w-[58ch] text-sm leading-relaxed text-[var(--text-secondary)]">
                        {selectedVideo.description}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="button"
                      data-primary-cta="true"
                      disabled={startingId !== null}
                      onClick={() => void handleStartRoom(selectedVideo)}
                      className="world-cta inline-flex h-10 items-center gap-2 bg-[var(--accent-amber)] px-6 text-sm font-bold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-amber-hover)] cursor-pointer disabled:opacity-50"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span>
                        {startingId === selectedVideo.id
                          ? "Opening Screening Room…"
                          : "Start Screening Room"}
                      </span>
                    </button>
                  </div>
                </div>

                <div
                  className={
                    isLight
                      ? "order-first p-3 pb-0 sm:p-4 sm:pb-0 lg:order-last lg:col-span-6 lg:p-4"
                      : "relative order-first aspect-[21/9] w-full overflow-hidden bg-black sm:aspect-video lg:order-last lg:col-span-6 lg:aspect-auto lg:min-h-[268px] lg:border-l lg:border-[var(--border-subtle)]"
                  }
                >
                  <div
                    className={
                      isLight
                        ? "relative aspect-[21/9] w-full overflow-hidden rounded-[16px] bg-black sm:aspect-video lg:h-full lg:min-h-[264px] lg:aspect-auto"
                        : "h-full w-full"
                    }
                  >
                    {selectedVideo.poster_url ? (
                      <img
                        key={selectedVideo.id}
                        src={selectedVideo.poster_url}
                        alt={selectedVideo.title}
                        className="animate-spotlight-swap h-full w-full object-cover object-center"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[var(--text-muted)]">
                        <FolderSync className="h-10 w-10" strokeWidth={1.4} />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>
          )
        ) : null}

        {/* Screening Booths Rail — styled to echo each theme's editorial rail / departure board */}
        {rooms.length > 0 && (
          <section className="relative z-10 mt-6 sm:mt-8">
            <div
              className={`world-card overflow-hidden border ${
                isDendrite
                  ? "border-[#120e07] bg-[#0e0b07] text-[#e5a62b]"
                  : isTransit
                    ? "border-[#0b0b0d] bg-[#0b0b0d] text-white"
                    : isSlipBox
                      ? "slipbox-ruled-card"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
              }`}
            >
              <div
                className={`flex items-center justify-between border-b px-4 py-2.5 ${
                  isDendrite
                    ? "border-[#e5a62b]/20 bg-[#0e0b07]"
                    : isTransit
                      ? "border-white/15 bg-[#0b0b0d]"
                      : isSlipBox
                        ? "border-[#c83c3c]/85 bg-transparent"
                        : "border-[var(--border-subtle)] bg-[var(--bg-bar)]"
                }`}
              >
                <h2
                  className={`font-display-world text-xs font-bold tracking-[-0.01em] sm:text-sm ${
                    isDendrite
                      ? "text-base font-normal text-[#e5a62b]"
                      : isTransit
                        ? "text-white"
                        : isSlipBox
                          ? "text-[#b93434]"
                          : "text-[var(--text-primary)]"
                  }`}
                >
                  {isTransit
                    ? "Active Screening Departures"
                    : isDendrite
                      ? "Active Screening Booths"
                      : "Screening Booths"}
                </h2>
                <span
                  className={`text-[11px] ${
                    isDendrite
                      ? "italic text-[#e5a62b]/70"
                      : isTransit
                        ? "text-white/60"
                        : "text-[var(--text-muted)]"
                  }`}
                >
                  Click any room to rejoin
                </span>
              </div>

              <div
                className={`divide-y ${
                  isDendrite
                    ? "divide-[#e5a62b]/15 bg-[#0e0b07]"
                    : isTransit
                      ? "divide-white/12 bg-[#0b0b0d]"
                      : "divide-[var(--border-subtle)]"
                }`}
              >
                {rooms.slice(0, 2).map((rm, idx) => {
                  const activeViewers = rm.participant_count || 0;
                  const isLive = activeViewers > 0;
                  return (
                    <button
                      key={rm.code}
                      type="button"
                      onClick={() => navigate(`/room/${rm.code}`)}
                      className={`grid w-full grid-cols-[auto_1fr_auto] items-center gap-3 px-4 py-2.5 text-left transition-colors cursor-pointer sm:grid-cols-[auto_1fr_auto_auto_auto] ${
                        isDendrite
                          ? "hover:bg-[#1a140b]"
                          : isTransit
                            ? "hover:bg-white/8"
                            : "hover:bg-[var(--bg-elevated)]"
                      }`}
                    >
                      <span
                        className={`font-mono-tabular inline-flex items-center gap-1.5 border px-2.5 py-0.5 text-xs font-semibold tracking-[0.12em] ${
                          isLight
                            ? "rounded-full border-[#b56534]/30 bg-[#f4e6d8] text-[#924a20]"
                            : isDendrite
                              ? "border-[#e5a62b]/40 bg-[#e5a62b]/10 text-[#e5a62b]"
                              : isTransit
                                ? "rounded-full border-white/25 bg-white/10 text-white"
                                : isSlipBox
                                  ? "border-[#b93434]/40 bg-[#b93434]/10 text-[#b93434]"
                                  : "rounded border-[var(--border-strong)] bg-[var(--bg-cinema)] text-[var(--accent-amber)]"
                        }`}
                      >
                        {isTransit && (
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{
                              backgroundColor:
                                TRANSIT_STRIPE_COLORS[idx % TRANSIT_STRIPE_COLORS.length],
                            }}
                          />
                        )}
                        {rm.code}
                      </span>

                      <div className="flex min-w-0 items-center gap-2">
                        <p
                          className={`truncate text-xs font-semibold ${
                            isDendrite
                              ? "text-sm font-normal text-[#f5d58b]"
                              : isTransit
                                ? "text-white"
                                : "text-[var(--text-primary)]"
                          }`}
                        >
                          {rm.video_title || rm.title}
                        </p>
                        <span
                          title={rm.is_public ? "Public lobby room" : "Private invite-only room"}
                          className="hidden shrink-0 items-center gap-0.5 text-[10px] opacity-70 md:inline-flex"
                        >
                          {rm.is_public ? (
                            <Globe className="h-3 w-3" />
                          ) : (
                            <Lock className="h-3 w-3" />
                          )}
                        </span>
                      </div>

                      <span
                        className={`hidden text-xs sm:inline ${
                          isDendrite
                            ? "italic text-[#e5a62b]/75"
                            : isTransit
                              ? "text-white/65"
                              : "text-[var(--text-secondary)]"
                        }`}
                      >
                        {formatHostLabel(rm.host_name)}
                      </span>

                      <span className="hidden items-center gap-1.5 text-xs sm:inline-flex">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            isLive
                              ? "bg-[#22c55e]"
                              : isDendrite
                                ? "bg-[#e5a62b]/45"
                                : isTransit
                                  ? "bg-white/40"
                                  : "bg-[var(--text-muted)]"
                          }`}
                        />
                        <span
                          className={`font-mono-tabular ${
                            isLive
                              ? isDendrite || isTransit
                                ? "text-[#86efac]"
                                : "text-[var(--sync-green-text)]"
                              : isDendrite
                                ? "text-[#e5a62b]/65"
                                : isTransit
                                  ? "text-white/60"
                                  : "text-[var(--text-muted)]"
                          }`}
                        >
                          {isLive ? `${activeViewers} live` : formatRelativeTime(rm.created_at)}
                        </span>
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold ${
                          isDendrite
                            ? "text-[#e5a62b]"
                            : isTransit
                              ? "text-white"
                              : "text-[var(--accent-amber)] sm:text-[var(--text-secondary)]"
                        }`}
                      >
                        <span className="hidden sm:inline">Enter</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* Screening Library Shelf */}
        <section className="relative z-10 mt-8 sm:mt-10">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5">
              <h2
                className={`font-display-world font-bold tracking-[-0.015em] text-[var(--text-on-canvas)] ${
                  isLight
                    ? "text-xl sm:text-2xl"
                    : isDendrite
                      ? "text-2xl font-normal sm:text-3xl"
                      : "text-lg"
                }`}
              >
                Screening Library
              </h2>
              <span className="text-xs text-[var(--text-on-canvas-muted)]">
                <span className="font-mono-tabular">{filteredVideos.length}</span>{" "}
                {filteredVideos.length === 1 ? "title" : "titles"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="world-control relative flex items-center border border-[var(--border-subtle)] bg-[var(--bg-surface)] focus-within:border-[var(--accent-amber)]">
                <Search className="pointer-events-none ml-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search library…"
                  aria-label="Search library titles"
                  className="h-7 w-36 bg-transparent px-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none sm:w-44"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    className="mr-1.5 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              <div className="world-control inline-flex items-center border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
                {(
                  [
                    { id: "all", label: "All Titles" },
                    { id: "yours", label: "Your Uploads" },
                    { id: "samples", label: "Sample Reels" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFilter(item.id)}
                    className={`world-control px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                      filter === item.id
                        ? "bg-[var(--accent-amber)] text-[var(--accent-ink)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredVideos.length === 0 ? (
            <div className="world-card flex flex-col items-center justify-center border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-12 text-center">
              <Upload className="mb-3 h-7 w-7 text-[var(--text-secondary)]" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {normalizedSearch
                  ? `No titles match "${searchQuery.trim()}"`
                  : "No uploaded movies here yet"}
              </p>
              <p className="mt-1 max-w-sm text-xs text-[var(--text-secondary)]">
                {normalizedSearch
                  ? "Try another title, genre, or clear your search filter."
                  : "Drop in any WebM, MP4, or MKV file, paste a direct video link, or start a zero-upload Synced Local File screening."}
              </p>
              {normalizedSearch ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="world-cta mt-4 inline-flex h-9 items-center gap-1.5 bg-[var(--accent-amber)] px-5 text-xs font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-amber-hover)] cursor-pointer"
                >
                  Clear Search
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setUploadOpen(true)}
                  className="world-cta mt-4 inline-flex h-9 items-center gap-1.5 bg-[var(--accent-amber)] px-5 text-xs font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-amber-hover)] cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Add Your First Video</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 sm:gap-5">
              {filteredVideos.map((v, idx) => (
                <LibraryCard
                  key={v.id}
                  video={v}
                  index={idx}
                  isSelected={selectedVideo?.id === v.id}
                  theme={theme}
                  starting={startingId === v.id}
                  onSelect={() => setSelectedId(v.id)}
                  onHost={() => void handleStartRoom(v)}
                  onDelete={() => setPendingDelete(v)}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      {uploadOpen && (
        <Suspense fallback={null}>
          <UploadDrawer
            open={uploadOpen}
            onClose={() => setUploadOpen(false)}
            uploaderName={resolvedHostName}
            getClerkToken={getClerkToken}
            onAdded={(video) => {
              setVideos((prev) => [video, ...prev]);
              setSelectedId(video.id);
              setFilter("all");
              setSearchQuery("");
            }}
          />
        </Suspense>
      )}

      {/* Explicit Delete Confirmation Modal */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-xs"
          onClick={() => {
            if (!deleting) setPendingDelete(null);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-video-title"
            onClick={(e) => e.stopPropagation()}
            className="world-card w-full max-w-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 shadow-2xl"
          >
            <h2
              id="delete-video-title"
              className="font-display-world text-base font-bold text-[var(--text-primary)]"
            >
              Remove video from library?
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
              &ldquo;{pendingDelete.title}&rdquo; will be removed from your screening library.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setPendingDelete(null)}
                className="world-control h-8 border border-[var(--border-strong)] px-3.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                className="world-cta h-8 bg-[var(--sync-error)] px-4 text-xs font-bold text-white hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                {deleting ? "Removing…" : "Remove"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
