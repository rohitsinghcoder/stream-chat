import { describe, expect, it } from "vitest";
import {
  computeExpectedMediaTime,
  evaluateDriftCorrection,
  MonotonicClockEstimator,
} from "../src/shared/syncMath";
import {
  convertSubtitlesToVtt,
  isProtectedVideoId,
  isSafeMediaUrl,
  isSafePosterUrl,
  MAX_WS_PAYLOAD_BYTES,
  parseClientWsMessage,
  sanitizeRoomCode,
} from "../src/shared/validation";
import type { RoomPlaybackState } from "../src/shared/types";

const baseRoomState: RoomPlaybackState = {
  code: "ABC123",
  title: "Test Room",
  hostId: "host_1",
  hostName: "Rohit",
  videoId: "vault-oppenheimer",
  videoTitle: "Oppenheimer",
  videoUrl: "/hls/oppenheimer/index.m3u8",
  posterUrl: "/posters/oppenheimer.jpg",
  sourceType: "url",
  isPlaying: true,
  anchorTime: 100,
  anchorServerTs: 1_000_000,
  playbackRate: 1,
  bufferingPolicy: "catchup",
  pausedForBuffer: false,
  bufferingUser: "",
  isPublic: false,
  queue: [],
  localFileMeta: null,
};

describe("MonotonicClockEstimator", () => {
  it("picks the lowest-RTT sample from the sliding window to reject bufferbloat spikes", () => {
    const est = new MonotonicClockEstimator();
    // True server offset relative to performance.now() is +500_000ms
    est.recordPong(100, 500_250, 300); // 200ms RTT (noisy spike, skewed)
    est.recordPong(400, 500_410, 420); // 20ms RTT -> offset = 500_410 + 10 - 420 = 500_000
    est.recordPong(500, 500_900, 800); // 300ms RTT (spike)

    expect(est.getBestOffset()).toBe(500_000);
    expect(est.getServerNow(1000)).toBe(501_000);
  });

  it("slides out stale samples after 8 pings so routing changes adapt over long movies", () => {
    const est = new MonotonicClockEstimator();
    est.recordPong(0, 10_005, 10); // 10ms RTT, offset 10_000
    // Push 8 newer samples with offset 10_500 and 30ms RTT
    for (let i = 1; i <= 8; i++) {
      const sent = i * 1000;
      est.recordPong(sent, sent + 10_515, sent + 30);
    }
    expect(est.getBestOffset()).toBe(10_500);
  });
});

describe("computeExpectedMediaTime & evaluateDriftCorrection", () => {
  it("advances media time proportionally to playbackRate when playing", () => {
    const state: RoomPlaybackState = { ...baseRoomState, playbackRate: 1.5 };
    // 10 seconds elapsed at 1.5x -> +15s from anchorTime 100
    expect(computeExpectedMediaTime(state, 1_010_000)).toBeCloseTo(115, 5);
  });

  it("freezes at anchorTime when paused or pausedForBuffer", () => {
    const paused: RoomPlaybackState = { ...baseRoomState, isPlaying: false };
    const buffering: RoomPlaybackState = { ...baseRoomState, pausedForBuffer: true };
    expect(computeExpectedMediaTime(paused, 1_050_000)).toBe(100);
    expect(computeExpectedMediaTime(buffering, 1_050_000)).toBe(100);
  });

  it("uses hysteresis and proportional nudging between 100ms and 550ms", () => {
    // 60ms drift when not nudging -> stays synced (no oscillation)
    const quiet = evaluateDriftCorrection({
      expectedSec: 100.06,
      actualSec: 100.0,
      shouldPlay: true,
      playbackRate: 1,
      wasNudging: false,
      isBuffering: false,
    });
    expect(quiet.action).toBe("none");
    expect(quiet.syncStatus).toBe("synced");

    // 140ms behind -> gentle proportional speed-up (~1.035x, not jarring 1.06x)
    const behind = evaluateDriftCorrection({
      expectedSec: 100.14,
      actualSec: 100.0,
      shouldPlay: true,
      playbackRate: 1,
      wasNudging: false,
      isBuffering: false,
    });
    expect(behind.action).toBe("nudge");
    expect(behind.targetRate).toBeCloseTo(1.035, 3);

    // 60ms drift while ALREADY nudging -> keeps nudging smoothly until < 35ms
    const settling = evaluateDriftCorrection({
      expectedSec: 100.06,
      actualSec: 100.0,
      shouldPlay: true,
      playbackRate: 1,
      wasNudging: true,
      isBuffering: false,
    });
    expect(settling.action).toBe("nudge");

    // 25ms drift while nudging -> releases cleanly back to 1.0x
    const locked = evaluateDriftCorrection({
      expectedSec: 100.025,
      actualSec: 100.0,
      shouldPlay: true,
      playbackRate: 1,
      wasNudging: true,
      isBuffering: false,
    });
    expect(locked.action).toBe("none");
    expect(locked.targetRate).toBe(1);

    // 700ms drift -> hard seek
    const hardSeek = evaluateDriftCorrection({
      expectedSec: 100.7,
      actualSec: 100.0,
      shouldPlay: true,
      playbackRate: 1,
      wasNudging: false,
      isBuffering: false,
    });
    expect(hardSeek.action).toBe("seek");
    expect(hardSeek.syncStatus).toBe("seeking");
  });
});

describe("URL, Protection, and WebSocket Message Validation", () => {
  it("protects built-in sample and vault reels from deletion", () => {
    expect(isProtectedVideoId("vault-oppenheimer", 0)).toBe(true);
    expect(isProtectedVideoId("sample-big-buck-bunny", 1)).toBe(true);
    expect(isProtectedVideoId("vid_abc123", 0)).toBe(false);
  });

  it("rejects dangerous media & poster URLs while allowing valid streams", () => {
    expect(isSafeMediaUrl("https://cdn.example.com/movie.m3u8", "url")).toBe(true);
    expect(isSafeMediaUrl("/hls/oppenheimer/index.m3u8", "url")).toBe(true);
    expect(isSafeMediaUrl("/local-media/test.mp4", "local-upload")).toBe(true);
    expect(isSafeMediaUrl("local-file://sync", "local-sync")).toBe(true);

    expect(isSafeMediaUrl("javascript:alert(1)", "url")).toBe(false);
    expect(isSafeMediaUrl("data:text/html,<script>", "url")).toBe(false);
    expect(isSafeMediaUrl("//evil.com/x.mp4", "url")).toBe(false);
    expect(isSafeMediaUrl("/hls/../secrets.txt", "url")).toBe(false);

    expect(isSafePosterUrl("/posters/oppenheimer.jpg")).toBe(true);
    expect(isSafePosterUrl("data:image/jpeg;base64,AAAA")).toBe(true);
    expect(isSafePosterUrl("data:image/svg+xml;base64,PHN2Zz4=")).toBe(false);
    expect(isSafePosterUrl("javascript:alert(1)")).toBe(false);
  });

  it("validates incoming WebSocket frames and rejects oversized or malformed payloads", () => {
    expect(parseClientWsMessage("not json")).toBeNull();
    expect(parseClientWsMessage("x".repeat(MAX_WS_PAYLOAD_BYTES + 1))).toBeNull();
    expect(parseClientWsMessage(JSON.stringify({ type: "reaction:send", emoji: "💩" }))).toBeNull();
    expect(parseClientWsMessage(JSON.stringify({ type: "reaction:send", emoji: "🔥" }))).toEqual({
      type: "reaction:send",
      emoji: "🔥",
    });

    const mediaBad = parseClientWsMessage(
      JSON.stringify({
        type: "host:media",
        videoId: "v1",
        videoTitle: "XSS",
        videoUrl: "javascript:alert(1)",
        posterUrl: "",
        sourceType: "url",
      })
    );
    expect(mediaBad).toBeNull();

    const rateClamped = parseClientWsMessage(
      JSON.stringify({ type: "host:rate", playbackRate: 99, mediaTime: -5 })
    );
    expect(rateClamped).toEqual({ type: "host:rate", playbackRate: 2, mediaTime: 0 });
  });

  it("sanitizes room codes cleanly", () => {
    expect(sanitizeRoomCode("  ab-c1 23! ")).toBe("ABC123");
  });
});

describe("convertSubtitlesToVtt", () => {
  it("converts SRT timestamps to WebVTT and applies positive/negative sync offsets", () => {
    const srt = `1
00:00:01,500 --> 00:00:04,000
Hello world!

2
00:00:05,000 --> 00:00:07,250
Second line
`;
    const vtt = convertSubtitlesToVtt(srt, 0.5);
    expect(vtt.startsWith("WEBVTT")).toBe(true);
    expect(vtt).toContain("00:00:02.000 --> 00:00:04.500");
    expect(vtt).toContain("00:00:05.500 --> 00:00:07.750");
    expect(vtt).toContain("Hello world!");
    expect(vtt).not.toContain("\n1\n");
  });
});
