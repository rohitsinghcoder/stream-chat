import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { CheckCircle2, FileVideo, FolderSync, ImagePlus, Link2, Upload, X } from "lucide-react";
import type { VideoItem } from "../../shared/types";
import { createVideoEntry, uploadLocalMediaFile } from "../lib/api";
import {
  cleanYtDlpTitle,
  extractVideoMetadata,
  formatFileSize,
  formatTimecode,
} from "../lib/format";

type SourceTab = "upload" | "url" | "local-sync";

interface UploadDrawerProps {
  open: boolean;
  onClose: () => void;
  onAdded: (video: VideoItem) => void;
  uploaderName: string;
  getClerkToken?: () => Promise<string | null>;
}

export function UploadDrawer({
  open,
  onClose,
  onAdded,
  uploaderName,
  getClerkToken,
}: UploadDrawerProps) {
  const [tab, setTab] = useState<SourceTab>("upload");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Movie");
  const [directUrl, setDirectUrl] = useState("");
  const [posterUrlInput, setPosterUrlInput] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [customCoverFile, setCustomCoverFile] = useState<File | null>(null);
  const [previewPoster, setPreviewPoster] = useState("");
  const [previewDuration, setPreviewDuration] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) {
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const resetForm = () => {
    setTitle("");
    setDescription("");
    setCategory("Movie");
    setDirectUrl("");
    setPosterUrlInput("");
    setSelectedFile(null);
    setCustomCoverFile(null);
    setPreviewPoster("");
    setPreviewDuration(0);
    setUploadPct(0);
    setError("");
    setSubmitting(false);
  };

  const handleFileChosen = async (file: File | null) => {
    if (!file) return;
    setError("");
    setSelectedFile(file);
    if (!title.trim()) {
      setTitle(cleanYtDlpTitle(file.name));
    }
    const meta = await extractVideoMetadata(file);
    setPreviewDuration(meta.durationSec);
    if (!customCoverFile && meta.posterDataUrl) {
      setPreviewPoster(meta.posterDataUrl);
    }
  };

  const handleCoverChosen = (file: File | null) => {
    if (!file) return;
    setCustomCoverFile(file);
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxW = 640;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          setPreviewPoster(canvas.toDataURL("image/jpeg", 0.76));
        }
      } catch {
        // ignore canvas error
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => URL.revokeObjectURL(objectUrl);
    img.src = objectUrl;
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFileChosen(file);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError("Enter a title so friends know what is screening.");
      return;
    }

    setSubmitting(true);
    try {
      const token = getClerkToken ? await getClerkToken().catch(() => null) : null;

      // Upload custom cover image if provided
      let finalPosterUrl = posterUrlInput.trim() || previewPoster;
      if (customCoverFile) {
        try {
          const uploadedImg = await uploadLocalMediaFile(customCoverFile, () => {}, "image");
          finalPosterUrl = uploadedImg.url;
        } catch {
          // fallback to data URL preview if local-upload isn't active
          finalPosterUrl = previewPoster;
        }
      }

      if (tab === "upload") {
        if (!selectedFile) {
          setError("Choose an MP4, WebM, or MKV file (including yt-dlp downloads) to upload.");
          setSubmitting(false);
          return;
        }
        const uploaded = await uploadLocalMediaFile(
          selectedFile,
          (pct) => setUploadPct(pct),
          "video"
        );
        const video = await createVideoEntry(
          {
            title: cleanTitle,
            description: description.trim() || `Uploaded ${selectedFile.name}`,
            category,
            source_type: "local-upload",
            media_url: uploaded.url,
            poster_url: customCoverFile
              ? finalPosterUrl
              : uploaded.posterUrl || previewPoster,
            duration_sec: uploaded.durationSec || previewDuration,
            file_size_bytes: uploaded.size,
            uploaded_by: uploaderName,
          },
          token
        );
        onAdded(video);
        resetForm();
        onClose();
        return;
      }

      if (tab === "url") {
        const cleanUrl = directUrl.trim();
        if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
          setError("Paste a valid http:// or https:// link to an MP4, WebM, or .m3u8 stream.");
          setSubmitting(false);
          return;
        }
        const video = await createVideoEntry(
          {
            title: cleanTitle,
            description: description.trim() || "Direct online video stream.",
            category,
            source_type: "url",
            media_url: cleanUrl,
            poster_url: finalPosterUrl,
            uploaded_by: uploaderName,
          },
          token
        );
        onAdded(video);
        resetForm();
        onClose();
        return;
      }

      // tab === "local-sync"
      const video = await createVideoEntry(
        {
          title: cleanTitle,
          description:
            description.trim() ||
            "Synced local file screening—every friend selects their own copy of this file for zero-upload 4K sync.",
          category,
          source_type: "local-sync",
          media_url: "local-file://sync",
          poster_url: finalPosterUrl,
          duration_sec: previewDuration,
          file_size_bytes: selectedFile?.size || 0,
          uploaded_by: uploaderName,
        },
        token
      );
      onAdded(video);
      resetForm();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save video.");
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/75"
      onClick={() => {
        if (!submitting) {
          resetForm();
          onClose();
        }
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-drawer-in flex h-full w-full max-w-md flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-drawer-title"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <h2 id="upload-drawer-title" className="font-display-world text-base font-bold tracking-[-0.015em]">
            Add Video to Library
          </h2>
          <button
            type="button"
            onClick={() => {
              if (!submitting) {
                resetForm();
                onClose();
              }
            }}
            aria-label="Close panel"
            className="rounded-md p-1.5 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-[var(--border-subtle)] px-5 py-3">
          <div className="grid grid-cols-3 gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] p-1">
            {[
              { id: "upload" as const, label: "Upload File", icon: Upload },
              { id: "url" as const, label: "Direct URL", icon: Link2 },
              { id: "local-sync" as const, label: "Local Sync", icon: FolderSync },
            ].map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTab(id);
                    setError("");
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? "bg-[var(--accent-amber)] text-[var(--accent-ink)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col justify-between overflow-y-auto px-5 py-5">
          <div className="space-y-4">
            {tab === "upload" && (
              <div>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-6 text-center transition-colors ${
                    isDragging
                      ? "border-[var(--accent-amber)] bg-[var(--accent-amber)]/10"
                      : "border-[var(--border-strong)] bg-[var(--bg-input)] hover:border-[var(--text-secondary)]"
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="video/mp4,video/webm,video/x-matroska,video/quicktime,.mp4,.webm,.mkv,.m4v,.mov"
                    className="hidden"
                    onChange={(e) => void handleFileChosen(e.target.files?.[0] || null)}
                  />
                  {selectedFile ? (
                    <div className="w-full space-y-2.5">
                      {previewPoster && (
                        <img
                          src={previewPoster}
                          alt="Video cover preview"
                          className="mx-auto aspect-video w-full max-w-[260px] rounded-md object-cover border border-[var(--border-subtle)]"
                        />
                      )}
                      <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-emerald-400">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span className="truncate max-w-[260px]">{selectedFile.name}</span>
                      </div>
                      <p className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                        {formatFileSize(selectedFile.size)}
                        {previewDuration > 0 ? ` · ${formatTimecode(previewDuration)}` : ""}
                      </p>
                    </div>
                  ) : (
                    <>
                      <FileVideo className="mb-2.5 h-7 w-7 text-[var(--text-secondary)]" strokeWidth={1.6} />
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        Drop yt-dlp WebM, MP4, or MKV here
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        Auto-cleans filenames, extracts HD poster art via ffmpeg, and remuxes MKV for browsers
                      </p>
                    </>
                  )}
                </div>

                {submitting && uploadPct > 0 && (
                  <div className="mt-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--text-secondary)]">
                        {uploadPct < 100
                          ? "Uploading video file…"
                          : "Generating HD thumbnail & finalizing…"}
                      </span>
                      <span className="font-mono-tabular text-[var(--accent-amber)]">{uploadPct}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                      <div
                        className="h-full bg-[var(--accent-amber)] transition-all duration-150"
                        style={{ width: `${uploadPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === "url" && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label htmlFor="video-url-input" className="block text-xs font-semibold text-[var(--text-secondary)]">
                    Direct Video URL (.mp4, .webm, or .m3u8 HLS)
                  </label>
                  <input
                    id="video-url-input"
                    type="url"
                    value={directUrl}
                    onChange={(e) => setDirectUrl(e.target.value)}
                    placeholder="https://example.com/movie.mp4"
                    className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-amber)] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="poster-url-input" className="block text-xs font-semibold text-[var(--text-secondary)]">
                    Cover / Poster Image URL (optional)
                  </label>
                  <input
                    id="poster-url-input"
                    type="url"
                    value={posterUrlInput}
                    onChange={(e) => setPosterUrlInput(e.target.value)}
                    placeholder="https://example.com/poster.jpg"
                    className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-amber)] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {tab === "local-sync" && (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-3.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                <p className="font-semibold text-[var(--text-primary)]">Zero-upload 4K watch party</p>
                <p className="mt-1">
                  If you and your friends already have the same yt-dlp WebM or MP4 file locally,
                  create an entry here. Everyone picks their local file inside the room for instant
                  synced playback with zero upload wait.
                </p>
              </div>
            )}

            {/* Optional Custom Cover Art Picker */}
            <div className="flex items-center justify-between rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--text-primary)]">Cover Image</p>
                <p className="truncate text-[11px] text-[var(--text-muted)]">
                  {customCoverFile
                    ? customCoverFile.name
                    : previewPoster
                      ? "Auto-captured frame from video"
                      : "Auto-generated from video or pick custom art"}
                </p>
              </div>
              <input
                ref={coverInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => handleCoverChosen(e.target.files?.[0] || null)}
              />
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] cursor-pointer"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>{customCoverFile ? "Replace" : "Custom"}</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="video-title-input" className="block text-xs font-semibold text-[var(--text-secondary)]">
                Title
              </label>
              <input
                id="video-title-input"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Dilruba Dilnasheen · Official Video"
                maxLength={120}
                className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-amber)] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="video-cat-select" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Category
                </label>
                <select
                  id="video-cat-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-amber)] focus:outline-none"
                >
                  <option value="Movie">Movie</option>
                  <option value="Series">Series Episode</option>
                  <option value="Music Video">Music Video</option>
                  <option value="Anime">Anime</option>
                  <option value="Short Film">Short Film</option>
                  <option value="Clip">Clip</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Added By
                </label>
                <div className="flex h-[38px] items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-sm text-[var(--text-secondary)]">
                  <span className="truncate">{uploaderName}</span>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="video-desc-input" className="block text-xs font-semibold text-[var(--text-secondary)]">
                Notes (optional)
              </label>
              <textarea
                id="video-desc-input"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Audio track notes, episode info, or watch night details"
                maxLength={350}
                className="w-full resize-none rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-amber)] focus:outline-none"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-md border border-[var(--sync-error)]/40 bg-[var(--sync-error)]/10 px-3 py-2.5 text-xs text-[var(--sync-error-text)]"
              >
                {error}
              </div>
            )}
          </div>

          <div className="mt-6 flex items-center justify-end gap-2.5 border-t border-[var(--border-subtle)] pt-4">
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                resetForm();
                onClose();
              }}
              className="world-control h-9 border border-[var(--border-subtle)] px-4 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="world-cta h-9 bg-[var(--accent-amber)] px-5 text-xs font-bold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-amber-hover)] cursor-pointer disabled:opacity-50"
            >
              {submitting
                ? tab === "upload"
                  ? uploadPct < 100
                    ? `Uploading ${uploadPct}%`
                    : "Processing…"
                  : "Saving…"
                : "Add to Library"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
