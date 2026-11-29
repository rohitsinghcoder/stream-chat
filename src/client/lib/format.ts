export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${Math.round(bytes / (1024 * 1024))} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function cleanYtDlpTitle(filename: string): string {
  return filename
    .replace(/\.[^.]+$/, "") // remove extension (.webm, .mp4, .mkv)
    .replace(/\.f\d{2,4}$/i, "") // remove yt-dlp format tags (.f399)
    .replace(/\s*\[[A-Za-z0-9_-]{6,15}\]\s*$/g, "") // remove trailing [YouTubeID]
    .replace(/\s*[|｜]\s*/g, " · ") // handle both ASCII | and Windows yt-dlp fullwidth ｜
    .replace(/[_]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

/**
 * Inspects a local MP4/WebM file right in the browser to extract its real
 * duration and capture a crisp 16:9 poster frame JPEG data URL.
 */
export function extractVideoMetadata(
  file: File
): Promise<{ durationSec: number; posterDataUrl: string }> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.src = objectUrl;

    let finished = false;
    const done = (durationSec: number, posterDataUrl: string) => {
      if (finished) return;
      finished = true;
      URL.revokeObjectURL(objectUrl);
      resolve({ durationSec, posterDataUrl });
    };

    const timeout = window.setTimeout(() => done(0, ""), 6000);

    video.onloadedmetadata = () => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      const captureAt = duration > 4 ? Math.min(duration * 0.15, 12) : 0.2;
      try {
        video.currentTime = captureAt;
      } catch {
        window.clearTimeout(timeout);
        done(duration, "");
      }
    };

    video.onseeked = () => {
      window.clearTimeout(timeout);
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      try {
        const canvas = document.createElement("canvas");
        const targetW = 640;
        const aspect =
          video.videoWidth > 0 && video.videoHeight > 0
            ? video.videoHeight / video.videoWidth
            : 9 / 16;
        canvas.width = targetW;
        canvas.height = Math.round(targetW * aspect);
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
          done(duration, dataUrl);
          return;
        }
      } catch {
        // ignore canvas errors
      }
      done(duration, "");
    };

    video.onerror = () => {
      window.clearTimeout(timeout);
      done(0, "");
    };
  });
}

/**
 * Computes a fast (<5ms even on 10GB files) head + tail SHA-256 fingerprint for Local Sync
 * so host & viewers can verify they loaded the exact same movie cut.
 */
export async function computeLocalFileFingerprint(
  file: File,
  durationSec: number
): Promise<{ fileName: string; sizeBytes: number; durationSec: number; hash: string }> {
  const CHUNK = 64 * 1024;
  const head = await file.slice(0, Math.min(CHUNK, file.size)).arrayBuffer();
  const tailStart = Math.max(0, file.size - CHUNK);
  const tail = await file.slice(tailStart, file.size).arrayBuffer();

  const sizeHeader = new TextEncoder().encode(`sc:${file.size}:`);
  const combined = new Uint8Array(sizeHeader.byteLength + head.byteLength + tail.byteLength);
  combined.set(sizeHeader, 0);
  combined.set(new Uint8Array(head), sizeHeader.byteLength);
  combined.set(new Uint8Array(tail), sizeHeader.byteLength + head.byteLength);

  let hash = "";
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const digest = await crypto.subtle.digest("SHA-256", combined);
    hash = Array.from(new Uint8Array(digest))
      .slice(0, 12)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } else {
    hash = `${file.size.toString(16)}-${Math.round(durationSec)}`;
  }

  return {
    fileName: file.name.slice(0, 200),
    sizeBytes: file.size,
    durationSec: Number.isFinite(durationSec) ? Number(durationSec.toFixed(2)) : 0,
    hash,
  };
}
