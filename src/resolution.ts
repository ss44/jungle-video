// Measure wall time separately from capped physics time. Ignore isolated stalls,
// and undo a downscale that only made a refresh-limited display blurrier.
export class WalkingResolution {
  scale = 1
  private intervals: number[] = []
  private trial?: { scale: number; fps: number }
  private cooldown = 0

  sample(seconds: number) {
    if (!(seconds > 0) || !Number.isFinite(seconds)) return false
    if (this.cooldown > 0) {
      this.cooldown -= seconds
      return false
    }
    this.intervals.push(seconds)
    if (this.intervals.length < 16) return false
    this.intervals.sort((a, b) => a - b)
    const fps = 1 / this.intervals[8]!
    this.intervals.length = 0
    const previous = this.scale
    const trial = this.trial
    this.trial = undefined
    if (trial && fps < trial.fps * 1.06 && fps >= 25) {
      this.scale = trial.scale
      this.cooldown = 5
    } else if (fps < 32 && previous > 0.55) {
      this.trial = { scale: previous, fps }
      this.scale = Math.max(0.55, previous - (fps < 20 ? 0.25 : 0.1))
    } else if (fps > 52 && previous < 1 && !trial) {
      this.scale = Math.min(1, previous + 0.05)
      this.cooldown = 0.5
    }
    return previous !== this.scale
  }
}
