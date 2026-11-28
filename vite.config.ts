import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";

const execFileAsync = promisify(execFile);

/**
 * Local media upload & HTTP 206 Range-Request streaming middleware for `vite dev`.
 * Handles yt-dlp outputs (.webm, .mp4, .mkv, .mov) with automatic ffmpeg HD poster
 * generation, exact duration probing, and optional custom cover image uploads.
 */
function localMediaUploadPlugin(): Plugin {
  const uploadDir = path.resolve(process.cwd(), ".streamchat-uploads");

  const ensureDir = () => {
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
  };

  const mimeFor = (filename: string): string => {
    const ext = path.extname(filename).toLowerCase();
    if (ext === ".webm") return "video/webm";
    if (ext === ".ogg" || ext === ".ogv") return "video/ogg";
    if (ext === ".m4v") return "video/mp4";
    if (ext === ".mov") return "video/quicktime";
    if (ext === ".mkv") return "video/x-matroska";
    if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
    if (ext === ".png") return "image/png";
    if (ext === ".webp") return "image/webp";
    return "video/mp4";
  };

  const probeDuration = async (filePath: string): Promise<number> => {
    try {
      const { stdout } = await execFileAsync("ffprobe", [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        filePath,
      ]);
      const val = parseFloat(stdout.trim());
      return Number.isFinite(val) && val > 0 ? val : 0;
    } catch {
      return 0;
    }
  };

  const generatePoster = async (
    videoPath: string,
    posterPath: string,
    durationSec: number
  ): Promise<boolean> => {
    const seekSec = durationSec > 6 ? Math.min(durationSec * 0.18, 25) : 0.5;
    try {
      await execFileAsync("ffmpeg", [
        "-y",
        "-ss",
        seekSec.toFixed(2),
        "-i",
        videoPath,
        "-frames:v",
        "1",
        "-vf",
        "scale=1280:-2",
        "-q:v",
        "3",
        posterPath,
      ]);
      return fs.existsSync(posterPath);
    } catch {
      return false;
    }
  };

  return {
    name: "streamchat-local-media",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const urlObj = new URL(req.url || "/", "http://localhost");

        // 1. Upload raw media or poster image: POST /local-upload?filename=movie.webm&kind=video|image
        if (req.method === "POST" && urlObj.pathname === "/local-upload") {
          ensureDir();
          const rawName = urlObj.searchParams.get("filename") || "video.mp4";
          const kind = urlObj.searchParams.get("kind") || "video";
          const safeExt = path.extname(rawName).replace(/[^a-zA-Z0-9.]/g, "").toLowerCase() || ".mp4";
          const baseId = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;
          const id = `${baseId}${safeExt}`;
          const destPath = path.join(uploadDir, id);
          const ws = fs.createWriteStream(destPath);
          let bytes = 0;

          req.on("data", (chunk: Buffer) => {
            bytes += chunk.length;
          });
          req.pipe(ws);

          ws.on("finish", async () => {
            let finalId = id;
            let finalPath = destPath;
            let durationSec = 0;
            let posterUrl = "";

            if (kind === "video") {
              durationSec = await probeDuration(finalPath);

              // If yt-dlp produced an .mkv file, remux fast to browser-playable .mp4 if possible
              if (safeExt === ".mkv") {
                const mp4Id = `${baseId}.mp4`;
                const mp4Path = path.join(uploadDir, mp4Id);
                try {
                  await execFileAsync("ffmpeg", [
                    "-y",
                    "-i",
                    finalPath,
                    "-c:v",
                    "copy",
                    "-c:a",
                    "aac",
                    "-b:a",
                    "192k",
                    "-movflags",
                    "+faststart",
                    mp4Path,
                  ]);
                  if (fs.existsSync(mp4Path) && fs.statSync(mp4Path).size > 0) {
                    fs.unlinkSync(finalPath);
                    finalId = mp4Id;
                    finalPath = mp4Path;
                    bytes = fs.statSync(mp4Path).size;
                  }
                } catch {
                  // Keep original file if remux isn't supported for codec
                }
              }

              const posterId = `${baseId}-poster.jpg`;
              const posterPath = path.join(uploadDir, posterId);
              const okPoster = await generatePoster(finalPath, posterPath, durationSec);
              if (okPoster) {
                posterUrl = `/local-media/${posterId}`;
              }
            }

            res.statusCode = 200;
            res.setHeader("Content-Type", "application/json");
            res.end(
              JSON.stringify({
                ok: true,
                filename: finalId,
                url: `/local-media/${finalId}`,
                posterUrl,
                durationSec,
                size: bytes,
              })
            );
          });

          ws.on("error", (err) => {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ ok: false, error: err.message }));
          });
          return;
        }

        // 2. Serve with HTTP 206 Partial Content Range Requests: GET/HEAD /local-media/<file>
        if (
          (req.method === "GET" || req.method === "HEAD") &&
          urlObj.pathname.startsWith("/local-media/")
        ) {
          ensureDir();
          const filename = path.basename(
            decodeURIComponent(urlObj.pathname.slice("/local-media/".length))
          );
          const filePath = path.join(uploadDir, filename);
          if (!fs.existsSync(filePath)) {
            res.statusCode = 404;
            res.end("Media file not found");
            return;
          }

          const stat = fs.statSync(filePath);
          const total = stat.size;
          const contentType = mimeFor(filename);
          const range = req.headers.range;

          res.setHeader("Accept-Ranges", "bytes");
          res.setHeader("Cache-Control", "public, max-age=3600");
          res.setHeader("Content-Type", contentType);

          if (range) {
            const match = /^bytes=(\d*)-(\d*)$/.exec(range);
            if (!match) {
              res.statusCode = 416;
              res.setHeader("Content-Range", `bytes */${total}`);
              res.end();
              return;
            }
            const start = match[1] ? parseInt(match[1], 10) : 0;
            const end = match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
            if (start >= total || start > end) {
              res.statusCode = 416;
              res.setHeader("Content-Range", `bytes */${total}`);
              res.end();
              return;
            }
            const chunkSize = end - start + 1;
            res.statusCode = 206;
            res.setHeader("Content-Range", `bytes ${start}-${end}/${total}`);
            res.setHeader("Content-Length", String(chunkSize));
            if (req.method === "HEAD") {
              res.end();
              return;
            }
            fs.createReadStream(filePath, { start, end }).pipe(res);
          } else {
            res.statusCode = 200;
            res.setHeader("Content-Length", String(total));
            if (req.method === "HEAD") {
              res.end();
              return;
            }
            fs.createReadStream(filePath).pipe(res);
          }
          return;
        }

        // 3. Delete uploaded file (and matching auto-poster if any)
        if (req.method === "DELETE" && urlObj.pathname.startsWith("/local-media/")) {
          ensureDir();
          const filename = path.basename(
            decodeURIComponent(urlObj.pathname.slice("/local-media/".length))
          );
          const filePath = path.join(uploadDir, filename);
          if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
          const stem = filename.replace(/\.[^.]+$/, "");
          const posterPath = path.join(uploadDir, `${stem}-poster.jpg`);
          if (fs.existsSync(posterPath)) fs.unlinkSync(posterPath);
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ ok: true }));
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [localMediaUploadPlugin(), react(), tailwindcss(), cloudflare()],
  server: {
    port: 5173,
    strictPort: false,
  },
});
