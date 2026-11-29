import type { RoomPlaybackState, SyncStatus } from "./types";

interface ClockSample {
  rttMs: number;
  /** serverUnixMs - perfNowMs */
  monoOffsetMs: number;
}

const MAX_CLOCK_SAMPLES = 8;

/**
 * Monotonic NTP-style clock estimator that uses performance.now() instead of Date.now()
 * so OS clock jumps never disrupt playback sync, and tracks a sliding window of recent
 * samples picking the minimum-RTT reading (Cristian's algorithm / min-delay filter).
 */
export class MonotonicClockEstimator {
  private samples: ClockSample[] = [];
  private fallbackOffsetMs = 0;
  private initialized = false;

  seedFromServerTs(serverTs: number, perfNowMs: number): void {
    const offset = serverTs - perfNowMs;
    this.fallbackOffsetMs = offset;
    if (!this.initialized) {
      this.initialized = true;
    }
  }

  recordPong(clientSentPerfMs: number, serverTs: number, receivedPerfMs: number): {
    rttMs: number;
    offsetMs: number;
  } {
    const rttMs = Math.max(1, receivedPerfMs - clientSentPerfMs);
    const monoOffsetMs = serverTs + rttMs / 2 - receivedPerfMs;

    this.samples.push({ rttMs, monoOffsetMs });
    if (this.samples.length > MAX_CLOCK_SAMPLES) {
      this.samples.shift();
    }
    this.initialized = true;

    return {
      rttMs: Math.round(rttMs),
      offsetMs: this.getBestOffset(),
    };
  }

  reset(): void {
    this.samples = [];
    this.initialized = false;
  }

  getBestOffset(): number {
    if (this.samples.length === 0) return this.fallbackOffsetMs;
    let best = this.samples[0];
    for (let i = 1; i < this.samples.length; i++) {
      if (this.samples[i].rttMs < best.rttMs) {
        best = this.samples[i];
      }
    }
    return best.monoOffsetMs;
  }

  getServerNow(perfNowMs: number): number {
    if (!this.initialized) return Date.now();
    return perfNowMs + this.getBestOffset();
  }
}

export function computeExpectedMediaTime(
  state: RoomPlaybackState | null,
  serverNowMs: number
): number {
  if (!state) return 0;
  if (!state.isPlaying || state.pausedForBuffer) {
    return Math.max(0, state.anchorTime);
  }
  const elapsedSec = Math.max(0, (serverNowMs - state.anchorServerTs) / 1000);
  return Math.max(0, state.anchorTime + elapsedSec * state.playbackRate);
}

export interface DriftDecision {
  action: "none" | "nudge" | "seek";
  targetRate: number;
  driftMs: number;
  syncStatus: SyncStatus;
}

/**
 * Smooth proportional drift controller with hysteresis:
 * - Hard seek beyond 550ms (or >250ms while paused)
 * - Enter gentle proportional rate nudge at >= 100ms, release below 35ms (prevents oscillation)
 * - Clamps rate nudge to ±5% so pitch/tempo stays natural even on music videos
 */
export function evaluateDriftCorrection(input: {
  expectedSec: number;
  actualSec: number;
  shouldPlay: boolean;
  playbackRate: number;
  wasNudging: boolean;
  isBuffering: boolean;
}): DriftDecision {
  const { expectedSec, actualSec, shouldPlay, playbackRate, wasNudging, isBuffering } = input;
  const driftSec = expectedSec - actualSec;
  const absDrift = Math.abs(driftSec);
  const driftMs = Math.round(driftSec * 1000);

  if (isBuffering) {
    return { action: "none", targetRate: playbackRate, driftMs, syncStatus: "buffering" };
  }

  if (!shouldPlay) {
    if (absDrift > 0.25) {
      return { action: "seek", targetRate: playbackRate, driftMs, syncStatus: "seeking" };
    }
    return { action: "none", targetRate: playbackRate, driftMs, syncStatus: "synced" };
  }

  if (absDrift > 0.55) {
    return { action: "seek", targetRate: playbackRate, driftMs, syncStatus: "seeking" };
  }

  const shouldNudge = wasNudging ? absDrift >= 0.035 : absDrift >= 0.1;
  if (shouldNudge) {
    const proportionalDelta = Math.max(-0.05, Math.min(0.05, driftSec * 0.25));
    // Ensure a minimum gentle push of 1.5% so convergence doesn't crawl forever
    const minSigned = Math.sign(driftSec) * Math.max(0.015, Math.abs(proportionalDelta));
    const targetRate = Number((playbackRate * (1 + minSigned)).toFixed(3));
    return { action: "nudge", targetRate, driftMs, syncStatus: "nudging" };
  }

  return { action: "none", targetRate: playbackRate, driftMs, syncStatus: "synced" };
}
