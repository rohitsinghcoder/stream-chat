import { useEffect, useRef, type RefObject } from "react";
import type HlsType from "hls.js";

/**
 * Dynamically loads hls.js ONLY when playing an .m3u8 stream (~400 KB saved from initial bundle),
 * tunes it for VOD synchronized playback (rather than live LL-HLS), and automatically attempts
 * network/media recovery before surfacing a fatal stream error.
 */
export function useHlsSource(
  videoRef: RefObject<HTMLVideoElement | null>,
  effectiveSrc: string,
  onMediaError: (message: string) => void
) {
  const hlsRef = useRef<HlsType | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;

    const cleanupHls = () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };

    cleanupHls();

    if (!effectiveSrc) {
      video.removeAttribute("src");
      video.load();
      return;
    }

    onMediaError("");
    const isHls = /\.m3u8(\?|$)/i.test(effectiveSrc);

    if (!isHls) {
      video.src = effectiveSrc;
      video.load();
      return cleanupHls;
    }

    void (async () => {
      try {
        const { default: Hls } = await import("hls.js");
        if (cancelled || !videoRef.current) return;

        if (Hls.isSupported()) {
          let networkRetries = 0;
          let mediaRetries = 0;

          const hls = new Hls({
            lowLatencyMode: false,
            enableWorker: true,
            startFragPrefetch: true,
            maxBufferLength: 30,
            backBufferLength: 30,
          });
          hls.loadSource(effectiveSrc);
          hls.attachMedia(video);
          hls.on(Hls.Events.ERROR, (_ev, data) => {
            if (!data.fatal) return;
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 3) {
              networkRetries += 1;
              hls.startLoad();
              return;
            }
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 2) {
              mediaRetries += 1;
              hls.recoverMediaError();
              return;
            }
            onMediaError("Stream source failed to load. Check the video link or codec.");
          });
          hlsRef.current = hls;
        } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
          video.src = effectiveSrc;
          video.load();
        } else {
          onMediaError("Your browser does not support HLS (.m3u8) video playback.");
        }
      } catch {
        if (!cancelled) {
          onMediaError("Failed to initialize the HLS video player.");
        }
      }
    })();

    return () => {
      cancelled = true;
      cleanupHls();
    };
  }, [videoRef, effectiveSrc, onMediaError]);
}
