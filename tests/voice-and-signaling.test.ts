import { describe, expect, it } from "vitest";
import {
  computeDuckedVolume,
  isPolitePeer,
  sanitizeVoiceChannelName,
} from "../src/shared/voiceMath";
import {
  MAX_ICE_CANDIDATE_CHARS,
  MAX_SDP_CHARS,
  parseClientWsMessage,
} from "../src/shared/validation";

describe("voiceMath helpers", () => {
  it("assigns deterministic asymmetric polite/impolite roles for any peer pair", () => {
    const a = "peer_alpha_1";
    const b = "peer_bravo_2";
    expect(isPolitePeer(a, b)).toBe(true);
    expect(isPolitePeer(b, a)).toBe(false);
    expect(isPolitePeer(a, b)).not.toBe(isPolitePeer(b, a));
  });

  it("computes Smart Audio Ducking smoothly across all intensity presets", () => {
    // When nobody is speaking or ducking is off, personal volume is untouched
    expect(computeDuckedVolume(0.8, false, "standard")).toBe(0.8);
    expect(computeDuckedVolume(0.8, true, "off")).toBe(0.8);

    // Gentle, Standard, Strong ducking multipliers
    expect(computeDuckedVolume(0.8, true, "gentle")).toBeCloseTo(0.48, 3);
    expect(computeDuckedVolume(0.8, true, "standard")).toBeCloseTo(0.28, 3);
    expect(computeDuckedVolume(0.8, true, "strong")).toBeCloseTo(0.16, 3);

    // Zero stays zero; very low non-zero volume keeps subtle ambient floor
    expect(computeDuckedVolume(0, true, "strong")).toBe(0);
    expect(computeDuckedVolume(0.05, true, "strong")).toBe(0.02);
  });

  it("sanitizes voice channel names cleanly", () => {
    expect(sanitizeVoiceChannelName("  Spoiler\n\tRoom   2 ")).toBe("Spoiler Room 2");
    expect(sanitizeVoiceChannelName("A".repeat(50))).toHaveLength(32);
    expect(sanitizeVoiceChannelName("   ")).toBe("");
  });
});

describe("Voice channel & WebRTC signaling validation", () => {
  it("validates voice channel create/delete and rejects empty channel names", () => {
    expect(
      parseClientWsMessage(
        JSON.stringify({ type: "voice:channel:create", name: "  Back Row  ", kind: "video" })
      )
    ).toEqual({
      type: "voice:channel:create",
      name: "Back Row",
      kind: "video",
    });

    expect(
      parseClientWsMessage(JSON.stringify({ type: "voice:channel:create", name: "   ", kind: "voice" }))
    ).toBeNull();

    expect(
      parseClientWsMessage(JSON.stringify({ type: "voice:channel:delete", channelId: "ch_1234abcd" }))
    ).toEqual({
      type: "voice:channel:delete",
      channelId: "ch_1234abcd",
    });
  });

  it("validates voice join, leave, and media flag updates", () => {
    expect(
      parseClientWsMessage(
        JSON.stringify({
          type: "voice:join",
          channelId: "lounge",
          muted: false,
          deafened: false,
          videoEnabled: true,
          screenSharing: false,
          listenOnly: false,
        })
      )
    ).toEqual({
      type: "voice:join",
      channelId: "lounge",
      muted: false,
      deafened: false,
      videoEnabled: true,
      screenSharing: false,
      listenOnly: false,
    });

    expect(parseClientWsMessage(JSON.stringify({ type: "voice:leave" }))).toEqual({
      type: "voice:leave",
    });

    expect(
      parseClientWsMessage(
        JSON.stringify({
          type: "voice:media",
          muted: false,
          deafened: false,
          videoEnabled: false,
          screenSharing: true,
          speaking: true,
          listenOnly: false,
        })
      )
    ).toEqual({
      type: "voice:media",
      muted: false,
      deafened: false,
      videoEnabled: false,
      screenSharing: true,
      speaking: true,
      listenOnly: false,
    });
  });

  it("accepts realistic large WebRTC SDP offers and rejects malformed or oversized signals", () => {
    const realisticSdp = `v=0\r\no=- 123456 2 IN IP4 127.0.0.1\r\n${"a=rtpmap:96 VP8/90000\r\n".repeat(600)}`;
    expect(realisticSdp.length).toBeGreaterThan(12_000);
    expect(realisticSdp.length).toBeLessThan(MAX_SDP_CHARS);

    const parsedOffer = parseClientWsMessage(
      JSON.stringify({
        type: "rtc:signal",
        targetParticipantId: "peer_987654",
        channelId: "lounge",
        signal: {
          kind: "description",
          description: { type: "offer", sdp: realisticSdp },
        },
      })
    );
    expect(parsedOffer).toEqual({
      type: "rtc:signal",
      targetParticipantId: "peer_987654",
      channelId: "lounge",
      signal: {
        kind: "description",
        description: { type: "offer", sdp: realisticSdp },
      },
    });

    // Reject unknown SDP type
    expect(
      parseClientWsMessage(
        JSON.stringify({
          type: "rtc:signal",
          targetParticipantId: "peer_1",
          channelId: "lounge",
          signal: { kind: "description", description: { type: "evil", sdp: "v=0" } },
        })
      )
    ).toBeNull();

    // Valid ICE candidate
    expect(
      parseClientWsMessage(
        JSON.stringify({
          type: "rtc:signal",
          targetParticipantId: "peer_1",
          channelId: "lounge",
          signal: {
            kind: "candidate",
            candidate: {
              candidate: "candidate:1 1 udp 2122260223 192.168.1.5 54321 typ host",
              sdpMid: "0",
              sdpMLineIndex: 0,
            },
          },
        })
      )
    ).toEqual({
      type: "rtc:signal",
      targetParticipantId: "peer_1",
      channelId: "lounge",
      signal: {
        kind: "candidate",
        candidate: {
          candidate: "candidate:1 1 udp 2122260223 192.168.1.5 54321 typ host",
          sdpMid: "0",
          sdpMLineIndex: 0,
          usernameFragment: null,
        },
      },
    });

    // Reject oversized ICE candidate
    expect(
      parseClientWsMessage(
        JSON.stringify({
          type: "rtc:signal",
          targetParticipantId: "peer_1",
          channelId: "lounge",
          signal: {
            kind: "candidate",
            candidate: { candidate: "c".repeat(MAX_ICE_CANDIDATE_CHARS + 10) },
          },
        })
      )
    ).toBeNull();
  });
});
