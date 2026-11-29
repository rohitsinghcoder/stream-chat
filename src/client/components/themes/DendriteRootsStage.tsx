import { useEffect, useRef, useState } from "react";
import { Play, RefreshCw } from "lucide-react";
import type { VideoItem } from "../../../shared/types";
import { formatFileSize, formatTimecode } from "../../lib/format";

type FilterKey = "all" | "yours" | "samples";

interface DendriteRootsStageProps {
  videos: VideoItem[];
  selectedVideo: VideoItem;
  filter: FilterKey;
  startingId: string | null;
  onSelectVideo: (id: string) => void;
  onFilterChange: (next: FilterKey) => void;
  onStartRoom: (video: VideoItem) => void;
  sourceBadgeLabel: (v: VideoItem) => string;
}

interface BranchSeg {
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
  widthStart: number;
  widthEnd: number;
  startDelay: number;
  duration: number;
  depth: number;
  spines: Array<{ t: number; side: number; len: number; angleOffset: number }>;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) || 42;
}

function makeRng(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function quadPoint(
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  t: number
) {
  const mt = 1 - t;
  return {
    x: mt * mt * x0 + 2 * mt * t * cx + t * t * x1,
    y: mt * mt * y0 + 2 * mt * t * cy + t * t * y1,
  };
}

function quadTangentAngle(
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  t: number
) {
  const dx = 2 * (1 - t) * (cx - x0) + 2 * t * (x1 - cx);
  const dy = 2 * (1 - t) * (cy - y0) + 2 * t * (y1 - cy);
  return Math.atan2(dy, dx);
}

/**
 * Generates an organic pyramidal dendrite / growing root network closely modeled
 * on biological Cajal ink illustrations: triangular soma bulb at base, tapering
 * apical trunk, basal lateral roots, recursive curved branches, and hundreds of
 * micro dendritic spines that sprout sequentially.
 */
function buildDendriteTree(
  width: number,
  height: number,
  seedVal: number,
  centeredMobile: boolean
): {
  somaX: number;
  somaY: number;
  segments: BranchSeg[];
} {
  const rand = makeRng(seedVal);
  const segments: BranchSeg[] = [];
  const somaX = centeredMobile ? width * 0.5 : width * 0.56;
  const somaY = height * 0.84;

  const makeSpines = (count: number, depth: number) => {
    const out: BranchSeg["spines"] = [];
    for (let i = 0; i < count; i++) {
      out.push({
        t: 0.14 + (i / Math.max(1, count)) * 0.8 + (rand() - 0.5) * 0.05,
        side: rand() > 0.5 ? 1 : -1,
        len: (depth === 0 ? 4.5 : depth === 1 ? 5.2 : 4.2) + rand() * 3.8,
        angleOffset: (rand() - 0.5) * 0.55,
      });
    }
    return out;
  };

  const addBranch = (
    x0: number,
    y0: number,
    angle: number,
    len: number,
    wStart: number,
    wEnd: number,
    delay: number,
    dur: number,
    depth: number,
    maxDepth: number
  ) => {
    const bend = (rand() - 0.5) * 0.52;
    const midAngle = angle + bend * 0.55;
    const x1 = x0 + Math.cos(angle + bend * 0.25) * len;
    const y1 = y0 + Math.sin(angle + bend * 0.25) * len;
    const cx = x0 + Math.cos(midAngle) * (len * 0.54);
    const cy = y0 + Math.sin(midAngle) * (len * 0.54);

    const spineCount =
      depth === 0
        ? Math.floor(len / 14)
        : depth === 1
          ? Math.floor(len / 11)
          : Math.floor(len / 13);

    segments.push({
      x0,
      y0,
      cx,
      cy,
      x1,
      y1,
      widthStart: wStart,
      widthEnd: wEnd,
      startDelay: delay,
      duration: dur,
      depth,
      spines: makeSpines(spineCount, depth),
    });

    if (depth >= maxDepth || len < 22) return;

    // Fork at endpoint + 1 or 2 lateral forks along the branch
    const forks = depth === 0 ? 2 : depth === 1 ? 2 : rand() > 0.35 ? 2 : 1;
    for (let i = 0; i < forks; i++) {
      const sign = i === 0 ? -1 : 1;
      const spread = (0.34 + rand() * 0.38) * sign;
      const nextLen = len * (0.6 + rand() * 0.2);
      const nextAngle = angle + spread;
      addBranch(
        x1,
        y1,
        nextAngle,
        nextLen,
        wEnd,
        Math.max(0.55, wEnd * 0.58),
        delay + dur * 0.72,
        dur * 0.85,
        depth + 1,
        maxDepth
      );
    }

    // Mid-branch lateral shoots
    if (depth <= 1) {
      const midCount = depth === 0 ? 3 : 2;
      for (let m = 0; m < midCount; m++) {
        const t = 0.28 + (m / midCount) * 0.52 + (rand() - 0.5) * 0.08;
        const pt = quadPoint(x0, y0, cx, cy, x1, y1, t);
        const side = m % 2 === 0 ? -1 : 1;
        const lateralAngle =
          quadTangentAngle(x0, y0, cx, cy, x1, y1, t) + side * (0.58 + rand() * 0.45);
        addBranch(
          pt.x,
          pt.y,
          lateralAngle,
          len * (0.48 + rand() * 0.22),
          Math.max(0.9, wStart * 0.52),
          0.55,
          delay + dur * t + 0.06,
          dur * 0.82,
          depth + 1,
          maxDepth
        );
      }
    }
  };

  // 1. Primary apical vertical trunk growing upward in 2 organic tiers
  const trunk1Len = height * 0.36;
  const trunk1X = somaX + (rand() - 0.5) * 14;
  const trunk1Y = somaY - trunk1Len;
  const trunk1Cx = somaX + (rand() - 0.5) * 18;
  const trunk1Cy = somaY - trunk1Len * 0.5;

  segments.push({
    x0: somaX,
    y0: somaY - 10,
    cx: trunk1Cx,
    cy: trunk1Cy,
    x1: trunk1X,
    y1: trunk1Y,
    widthStart: 4.8,
    widthEnd: 2.8,
    startDelay: 0.08,
    duration: 0.46,
    depth: 0,
    spines: makeSpines(14, 0),
  });

  // Upper crown forks from top of primary trunk
  addBranch(trunk1X, trunk1Y, -Math.PI / 2 - 0.46, height * 0.27, 2.4, 1.1, 0.44, 0.45, 1, 3);
  addBranch(trunk1X, trunk1Y, -Math.PI / 2 + 0.42, height * 0.25, 2.3, 1.0, 0.48, 0.45, 1, 3);
  addBranch(trunk1X, trunk1Y, -Math.PI / 2 + (rand() - 0.5) * 0.16, height * 0.22, 1.8, 0.85, 0.52, 0.4, 1, 2);

  // Mid-trunk horizontal-arching dendrites (centered on mobile, wide desktop reach on PC)
  for (let k = 0; k < 4; k++) {
    const t = 0.26 + k * 0.18;
    const pt = quadPoint(somaX, somaY - 10, trunk1Cx, trunk1Cy, trunk1X, trunk1Y, t);
    const side = k % 2 === 0 ? -1 : 1;
    const baseAngle =
      side < 0
        ? Math.PI + 0.22 + (rand() - 0.5) * (centeredMobile ? 0.42 : 0.45)
        : -0.22 + (rand() - 0.5) * (centeredMobile ? 0.42 : 0.45);
    addBranch(
      pt.x,
      pt.y,
      baseAngle,
      width * (centeredMobile ? 0.21 + rand() * 0.09 : 0.24 + rand() * 0.13),
      2.2,
      0.85,
      0.24 + k * 0.11,
      0.46,
      1,
      3
    );
  }

  // 2. Basal lateral roots (symmetrical on mobile, original asymmetric PC spread on desktop)
  if (centeredMobile) {
    addBranch(somaX - 6, somaY - 2, Math.PI + 0.44, width * 0.28, 2.6, 0.9, 0.14, 0.52, 1, 3);
    addBranch(somaX - 8, somaY + 4, Math.PI - 0.24, width * 0.27, 2.5, 0.85, 0.2, 0.52, 1, 3);
    addBranch(somaX + 6, somaY - 2, -0.44, width * 0.28, 2.6, 0.9, 0.16, 0.52, 1, 3);
    addBranch(somaX + 8, somaY + 4, 0.24, width * 0.27, 2.5, 0.85, 0.22, 0.52, 1, 3);
    addBranch(somaX - 2, somaY + 12, Math.PI / 2 + 0.2, height * 0.13, 1.8, 0.7, 0.24, 0.36, 1, 2);
  } else {
    addBranch(somaX - 6, somaY - 2, Math.PI + 0.48, width * 0.34, 2.6, 0.9, 0.14, 0.52, 1, 3);
    addBranch(somaX - 8, somaY + 4, Math.PI - 0.26, width * 0.36, 2.5, 0.85, 0.2, 0.52, 1, 3);
    addBranch(somaX + 8, somaY + 2, -0.18, width * 0.31, 2.4, 0.85, 0.18, 0.5, 1, 3);
    addBranch(somaX + 5, somaY + 10, 0.42, width * 0.24, 1.9, 0.75, 0.26, 0.44, 1, 2);
    addBranch(somaX - 2, somaY + 12, Math.PI / 2 + 0.18, height * 0.14, 1.8, 0.7, 0.22, 0.36, 1, 2);
  }

  // 3. Downward axon stem exiting bottom of canvas
  segments.push({
    x0: somaX,
    y0: somaY + 10,
    cx: somaX - 4,
    cy: somaY + (height - somaY) * 0.5,
    x1: somaX + 2,
    y1: height + 6,
    widthStart: 2.2,
    widthEnd: 1.2,
    startDelay: 0.12,
    duration: 0.35,
    depth: 0,
    spines: [],
  });

  return { somaX, somaY, segments };
}

export function DendriteRootsStage({
  videos,
  selectedVideo,
  filter,
  startingId,
  onSelectVideo,
  onFilterChange,
  onStartRoom,
  sourceBadgeLabel,
}: DendriteRootsStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [growthNonce, setGrowthNonce] = useState(0);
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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = 560;
    const height = 470;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const seed = hashSeed(`${selectedVideo.id}-${growthNonce}`);
    const tree = buildDendriteTree(width, height, seed, isMobileView);
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    const startTs = performance.now();

    const draw = (now: number) => {
      const elapsed = reduceMotion ? 6.0 : (now - startTs) / 1000;
      ctx.clearRect(0, 0, width, height);

      const ink = "#120e07";
      ctx.strokeStyle = ink;
      ctx.fillStyle = ink;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // Draw organic pyramidal soma / root-bulb smoothly scaling in
      const somaProgress = Math.min(1, elapsed / 0.26);
      const somaEase = 1 - Math.pow(1 - somaProgress, 3);
      if (somaEase > 0.01) {
        const s = somaEase;
        ctx.save();
        ctx.translate(tree.somaX, tree.somaY);
        ctx.scale(s, s);
        ctx.beginPath();
        ctx.moveTo(0, -18);
        ctx.bezierCurveTo(6, -6, 15, 4, 11, 13);
        ctx.bezierCurveTo(4, 17, -4, 17, -11, 13);
        ctx.bezierCurveTo(-15, 4, -6, -6, 0, -18);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      let allDone = elapsed > 2.6;

      // Subtle living micro-sway after branches unfurl
      const breeze = Math.sin(elapsed * 0.9) * 1.4;

      for (const seg of tree.segments) {
        const localT = (elapsed - seg.startDelay) / seg.duration;
        if (localT <= 0) {
          allDone = false;
          continue;
        }
        const progress = Math.min(1, localT);
        if (progress < 1) allDone = false;

        // Smooth cubic ease-out growth
        const eased = 1 - Math.pow(1 - progress, 2.4);
        const steps = Math.max(6, Math.round(eased * 18));

        const swayScale = seg.depth * 0.65;
        const x1s = seg.x1 + breeze * swayScale;
        const cxs = seg.cx + breeze * swayScale * 0.5;

        // Draw tapering segment piece by piece
        let prev = quadPoint(seg.x0, seg.y0, cxs, seg.cy, x1s, seg.y1, 0);
        for (let i = 1; i <= steps; i++) {
          const t = (i / 18) * (steps / 18 <= eased ? 1 : eased / (steps / 18));
          const clampedT = Math.min(eased, (i / steps) * eased);
          const cur = quadPoint(seg.x0, seg.y0, cxs, seg.cy, x1s, seg.y1, clampedT);
          const w = seg.widthStart + (seg.widthEnd - seg.widthStart) * clampedT;
          ctx.lineWidth = Math.max(0.55, w);
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(cur.x, cur.y);
          ctx.stroke();
          prev = cur;
          void t;
        }

        // Draw sprouting dendritic spines / fine rootlets right behind the growing tip!
        for (const sp of seg.spines) {
          if (eased < sp.t + 0.04) continue;
          const spGrow = Math.min(1, (eased - sp.t) / 0.25);
          const pt = quadPoint(seg.x0, seg.y0, cxs, seg.cy, x1s, seg.y1, sp.t);
          const tan = quadTangentAngle(seg.x0, seg.y0, cxs, seg.cy, x1s, seg.y1, sp.t);
          const spAngle = tan + sp.side * (Math.PI / 2) + sp.angleOffset;
          const spLen = sp.len * spGrow;
          ctx.lineWidth = 0.65;
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y);
          ctx.lineTo(pt.x + Math.cos(spAngle) * spLen, pt.y + Math.sin(spAngle) * spLen);
          ctx.stroke();
        }
      }

      if (!allDone || elapsed < 6.0) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [selectedVideo.id, growthNonce, isMobileView]);

  const selectedKey = selectedVideo.title.trim().toLowerCase();
  const seenRelated = new Set<string>([selectedKey]);
  const relatedVideos: VideoItem[] = [];
  for (const v of videos) {
    const k = v.title.trim().toLowerCase();
    if (v.id === selectedVideo.id || seenRelated.has(k)) continue;
    seenRelated.add(k);
    relatedVideos.push(v);
    if (relatedVideos.length >= 3) break;
  }

  return (
    <section className="relative z-10 py-1 sm:py-6">
      {/* Editorial Underlined Filter Bar (mirrors "How it works · Your files · Price") */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-[#120e07]/15 pb-2.5 sm:mb-6 sm:gap-4 sm:pb-3">
        <div className="flex flex-wrap items-center gap-6">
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
                onClick={() => onFilterChange(tab.id)}
                className={`text-sm transition-opacity cursor-pointer ${
                  active
                    ? "font-semibold text-[#120e07] underline decoration-[#120e07] decoration-[1.5px] underline-offset-[6px]"
                    : "text-[#120e07]/75 underline decoration-[#120e07]/35 underline-offset-[6px] hover:text-[#120e07]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setGrowthNonce((n) => n + 1)}
          className="inline-flex items-center gap-1.5 text-xs italic text-[#120e07]/80 transition-opacity hover:text-[#120e07] cursor-pointer"
          title="Grow a fresh root branch pattern"
        >
          <RefreshCw className="h-3 w-3" />
          <span>Regrow roots</span>
        </button>
      </div>

      {/* Main Ochre Editorial Grid — Growing Root Tree renders ABOVE the fold on mobile! */}
      <div className="grid grid-cols-1 items-center gap-4 sm:gap-7 lg:grid-cols-12 lg:gap-8">
        {/* Left Literary Serif Column */}
        <div className="space-y-4 sm:space-y-6 lg:col-span-6">
          <p className="text-xs italic tracking-wide text-[#2a1f0b]">
            {sourceBadgeLabel(selectedVideo)} · {selectedVideo.category}
            {selectedVideo.duration_sec > 0
              ? ` · ${formatTimecode(selectedVideo.duration_sec)}`
              : ""}
            {selectedVideo.file_size_bytes > 0
              ? ` · ${formatFileSize(selectedVideo.file_size_bytes)}`
              : ""}
          </p>

          <h1 className="font-display-world text-3xl font-normal leading-[1.03] tracking-[-0.02em] text-[#120e07] sm:text-5xl lg:text-[60px]">
            {selectedVideo.title}
          </h1>

          <p className="max-w-[46ch] text-sm leading-[1.6] text-[#1f180b] sm:text-[18px] sm:leading-[1.68]">
            {selectedVideo.description ||
              "Every scene plays in lockstep across every screen. Start a room once, invite your friends with a code, and let the conversation grow alongside the film."}
          </p>

          {/* Stark Obsidian CTA + Italic Caption */}
          <div className="flex flex-wrap items-center gap-4 pt-1 sm:gap-5 sm:pt-2">
            <button
              type="button"
              data-primary-cta="true"
              disabled={startingId !== null}
              onClick={() => onStartRoom(selectedVideo)}
              className="inline-flex h-11 items-center gap-2.5 bg-[#120e07] px-6 text-sm font-medium text-[#e0a22e] transition-colors hover:bg-[#241c0e] cursor-pointer disabled:opacity-50 sm:h-12 sm:px-7 sm:text-base"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>
                {startingId === selectedVideo.id
                  ? "Opening Screening Room…"
                  : "Start Screening Room"}
              </span>
            </button>

            <p className="max-w-[26ch] text-xs italic leading-relaxed text-[#2d210b]">
              Frame-accurate host sync. Free on every browser — desktop, tablet, and phone.
            </p>
          </div>

          {/* Active Reel Specimen + Connected Film Branches (kept off the roots!) */}
          <div className="space-y-4 border-t border-[#120e07]/18 pt-4">
            {selectedVideo.poster_url && (
              <div className="flex items-center gap-3.5 border border-[#120e07]/28 bg-[#e6aa34]/75 p-2.5">
                <img
                  src={selectedVideo.poster_url}
                  alt={selectedVideo.title}
                  className="h-14 w-24 shrink-0 border border-[#120e07]/25 object-cover"
                />
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-[0.14em] text-[#3a2b0e]">
                    Fig. 1 · Selected Screening
                  </p>
                  <p className="truncate text-sm font-semibold text-[#120e07]">
                    {selectedVideo.title}
                  </p>
                  <p className="truncate text-xs italic text-[#2e220c]">
                    {sourceBadgeLabel(selectedVideo)} · {selectedVideo.category}
                  </p>
                </div>
              </div>
            )}

            {relatedVideos.length > 0 && (
              <div>
                <p className="mb-2 text-[11px] uppercase tracking-[0.14em] text-[#3b2c0f]">
                  Branch toward another screening
                </p>
                <div className="flex flex-wrap gap-x-5 gap-y-1.5">
                  {relatedVideos.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => onSelectVideo(v.id)}
                      className="text-sm italic text-[#120e07] underline decoration-[#120e07]/45 underline-offset-4 transition-colors hover:decoration-[#120e07] cursor-pointer"
                    >
                      {v.title}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Procedural Growing Ink Root / Dendrite Tree — First above the fold on mobile, Right on desktop */}
        <div className="order-first relative flex w-full flex-col items-center justify-center lg:order-last lg:col-span-6">
          <div className="relative mx-auto w-full max-w-[340px] sm:max-w-[440px] lg:max-w-[580px]">
            <canvas
              ref={canvasRef}
              onClick={() => setGrowthNonce((n) => n + 1)}
              aria-label="Animated growing organic ink root illustration"
              title="Tap to sprout a new root growth pattern"
              className="block h-auto w-full cursor-pointer select-none"
              style={{ aspectRatio: "560 / 470" }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
