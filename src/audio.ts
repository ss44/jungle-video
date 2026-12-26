// Original procedural Web Audio synthesizer for Jungle Video.
// Starts muted by default; motion and audio settings remain independently controllable.

export type AudioSettings = {
  ambient: boolean
  effects: boolean
  volume: number // 0..1
}

export class StoreAudio {
  private ctx: AudioContext | undefined
  private master: GainNode | undefined
  private ambientGain: GainNode | undefined
  private ambientNodes: OscillatorNode[] = []
  private chordTimer: number | undefined
  private chordStep = 0
  private settings: AudioSettings = { ambient: false, effects: false, volume: 0.4 }

  get state(): AudioSettings {
    return { ...this.settings }
  }

  configure(next: Partial<AudioSettings>) {
    if (typeof next.ambient === 'boolean') this.settings.ambient = next.ambient
    if (typeof next.effects === 'boolean') this.settings.effects = next.effects
    if (typeof next.volume === 'number' && Number.isFinite(next.volume)) {
      this.settings.volume = Math.max(0, Math.min(1, next.volume))
    }
    if (this.settings.ambient || this.settings.effects) {
      this.ensureContext()
    }
    this.syncGains()
    if (this.settings.ambient) this.startAmbient()
    else this.stopAmbient()
  }

  private ensureContext() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {})
      return
    }
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    try {
      this.ctx = new Ctor()
      this.master = this.ctx.createGain()
      this.master.gain.value = this.settings.volume
      this.master.connect(this.ctx.destination)
    } catch {
      this.ctx = undefined
    }
  }

  private syncGains() {
    if (!this.ctx || !this.master) return
    const now = this.ctx.currentTime
    this.master.gain.setTargetAtTime(this.settings.volume, now, 0.05)
    if (this.ambientGain) {
      this.ambientGain.gain.setTargetAtTime(this.settings.ambient ? 0.14 : 0, now, 0.15)
    }
  }

  private startAmbient() {
    if (!this.ctx || !this.master || this.ambientNodes.length) return
    const filter = this.ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 620
    const gain = this.ctx.createGain()
    gain.gain.value = 0.0001
    filter.connect(gain)
    gain.connect(this.master)
    this.ambientGain = gain

    // Gentle warm retro store pad (original synth triad, Cmaj7 -> Am7 -> Fmaj7 -> G6).
    const chords = [
      [130.81, 196.0, 246.94],
      [110.0, 164.81, 220.0],
      [87.31, 130.81, 220.0],
      [98.0, 146.83, 196.0],
    ]
    const initial = chords[0]!
    this.ambientNodes = initial.map((freq, idx) => {
      const osc = this.ctx!.createOscillator()
      osc.type = idx === 0 ? 'sine' : 'triangle'
      osc.frequency.value = freq
      osc.detune.value = idx === 1 ? -4 : idx === 2 ? 4 : 0
      osc.connect(filter)
      osc.start()
      return osc
    })
    this.syncGains()
    this.chordTimer = window.setInterval(() => {
      if (!this.ctx || !this.ambientNodes.length || !this.settings.ambient) return
      this.chordStep = (this.chordStep + 1) % chords.length
      const nextChord = chords[this.chordStep]!
      const now = this.ctx.currentTime
      this.ambientNodes.forEach((osc, i) => {
        const freq = nextChord[i]
        if (freq) osc.frequency.setTargetAtTime(freq, now, 0.6)
      })
    }, 6500)
  }

  private stopAmbient() {
    if (this.chordTimer !== undefined) {
      clearInterval(this.chordTimer)
      this.chordTimer = undefined
    }
    for (const osc of this.ambientNodes) {
      try {
        osc.stop()
        osc.disconnect()
      } catch {}
    }
    this.ambientNodes = []
    if (this.ambientGain) {
      try {
        this.ambientGain.disconnect()
      } catch {}
      this.ambientGain = undefined
    }
  }

  playEffect(kind: 'pickup' | 'flip' | 'teleport' | 'clerk') {
    if (!this.settings.effects || this.settings.volume <= 0) return
    this.ensureContext()
    if (!this.ctx || !this.master) return
    try {
      const now = this.ctx.currentTime
      const osc = this.ctx.createOscillator()
      const gain = this.ctx.createGain()
      osc.connect(gain)
      gain.connect(this.master)
      if (kind === 'pickup') {
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(260, now)
        osc.frequency.exponentialRampToValueAtTime(420, now + 0.08)
        gain.gain.setValueAtTime(0.18, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11)
        osc.start(now)
        osc.stop(now + 0.12)
      } else if (kind === 'flip') {
        osc.type = 'sine'
        osc.frequency.setValueAtTime(340, now)
        osc.frequency.exponentialRampToValueAtTime(190, now + 0.09)
        gain.gain.setValueAtTime(0.14, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1)
        osc.start(now)
        osc.stop(now + 0.11)
      } else if (kind === 'teleport') {
        osc.type = 'sine'
        osc.frequency.setValueAtTime(330, now)
        osc.frequency.exponentialRampToValueAtTime(660, now + 0.14)
        gain.gain.setValueAtTime(0.16, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18)
        osc.start(now)
        osc.stop(now + 0.19)
      } else {
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(523.25, now)
        osc.frequency.setValueAtTime(659.25, now + 0.07)
        gain.gain.setValueAtTime(0.15, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22)
        osc.start(now)
        osc.stop(now + 0.23)
      }
    } catch {
      // Ignore audio errors if autoplay policy blocks playback.
    }
  }

  setHidden(hidden: boolean) {
    if (!this.ctx) return
    if (hidden) void this.ctx.suspend().catch(() => {})
    else if (this.settings.ambient || this.settings.effects) void this.ctx.resume().catch(() => {})
  }

  dispose() {
    this.stopAmbient()
    if (this.ctx) {
      void this.ctx.close().catch(() => {})
      this.ctx = undefined
      this.master = undefined
    }
  }
}
