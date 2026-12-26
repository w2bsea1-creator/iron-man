// Procedural audio: every sound is synthesised at runtime, so the build stays
// a single file with no sample downloads. The roof gets a short metallic tail
// from a generated impulse response.

export class AudioKit {
  constructor() {
    this.ctx = null
    this.master = null
    this.dry = null
    this.reverb = null
    this.voices = 0
    this.muted = false
    this.hum = null
  }

  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume()
      return
    }
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    this.ctx = ctx
    this.master = ctx.createGain()
    this.master.gain.value = 0.5
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -14
    comp.knee.value = 24
    comp.ratio.value = 6
    comp.attack.value = 0.004
    comp.release.value = 0.22
    this.master.connect(comp).connect(ctx.destination)

    this.dry = ctx.createGain()
    this.dry.gain.value = 0.85
    this.dry.connect(this.master)

    this.reverb = ctx.createConvolver()
    this.reverb.buffer = this.impulse(1.6, 2.6)
    const wet = ctx.createGain()
    wet.gain.value = 0.32
    this.reverb.connect(wet).connect(this.master)

    this.noise = this.noiseBuffer(2)
    this.startAmbience()
  }

  impulse(seconds, decay) {
    const { ctx } = this
    const length = Math.floor(ctx.sampleRate * seconds)
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel)
      for (let i = 0; i < length; i++) {
        const t = i / length
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (i < 240 ? i / 240 : 1)
      }
    }
    return buffer
  }

  noiseBuffer(seconds) {
    const { ctx } = this
    const length = Math.floor(ctx.sampleRate * seconds)
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
    return buffer
  }

  // A short, cheap tail for the city below.
  startAmbience() {
    const { ctx } = this
    const bus = ctx.createGain()
    bus.gain.value = 0.14
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 240
    filter.Q.value = 0.7
    bus.connect(filter).connect(this.master)
    const oscillators = [55, 82.4, 110]
    for (const frequency of oscillators) {
      const osc = ctx.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.value = frequency * (1 + (Math.random() - 0.5) * 0.004)
      const gain = ctx.createGain()
      gain.gain.value = frequency === 55 ? 0.22 : 0.09
      osc.connect(gain).connect(bus)
      osc.start()
    }
    // Slow wind over the parapet.
    const wind = ctx.createBufferSource()
    wind.buffer = this.noise
    wind.loop = true
    const windFilter = ctx.createBiquadFilter()
    windFilter.type = 'bandpass'
    windFilter.frequency.value = 620
    windFilter.Q.value = 0.5
    const windGain = ctx.createGain()
    windGain.gain.value = 0.05
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 0.07
    const lfoGain = ctx.createGain()
    lfoGain.gain.value = 0.03
    lfo.connect(lfoGain).connect(windGain.gain)
    lfo.start()
    wind.connect(windFilter).connect(windGain).connect(this.master)
    wind.start()
    this.hum = bus
  }

  setMuted(muted) {
    this.muted = muted
    if (this.master) this.master.gain.value = muted ? 0 : 0.5
  }

  now() {
    return this.ctx.currentTime
  }

  tone({ type = 'sine', from = 440, to = from, time = 0.12, gain = 0.2, curve = 'exp', filter, pan = 0 }) {
    const { ctx } = this
    if (!ctx || this.voices > 26) return
    this.voices++
    const osc = ctx.createOscillator()
    const amp = ctx.createGain()
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null
    osc.type = type
    const start = this.now()
    osc.frequency.setValueAtTime(from, start)
    if (curve === 'exp' && to > 0) osc.frequency.exponentialRampToValueAtTime(to, start + time)
    else osc.frequency.linearRampToValueAtTime(to, start + time)
    amp.gain.setValueAtTime(0.0001, start)
    amp.gain.exponentialRampToValueAtTime(gain, start + Math.min(0.02, time * 0.2))
    amp.gain.exponentialRampToValueAtTime(0.0001, start + time)
    osc.connect(amp)
    let tail = amp
    if (filter) {
      const biquad = ctx.createBiquadFilter()
      biquad.type = filter.type
      biquad.frequency.value = filter.frequency
      biquad.Q.value = filter.Q ?? 1
      tail.connect(biquad)
      tail = biquad
    }
    if (panner) {
      panner.pan.value = Math.max(-1, Math.min(1, pan))
      tail.connect(panner)
      tail = panner
    }
    tail.connect(this.dry)
    tail.connect(this.reverb)
    osc.start(start)
    osc.stop(start + time + 0.05)
    osc.onended = () => { this.voices-- }
  }

  burst({ time = 0.16, gain = 0.3, type = 'bandpass', frequency = 1400, Q = 1.1, sweep = null, rate = 1 }) {
    const { ctx } = this
    if (!ctx || this.voices > 26) return
    this.voices++
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.playbackRate.value = rate
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.setValueAtTime(frequency, this.now())
    if (sweep) filter.frequency.exponentialRampToValueAtTime(Math.max(40, sweep), this.now() + time)
    filter.Q.value = Q
    const amp = ctx.createGain()
    amp.gain.setValueAtTime(gain, this.now())
    amp.gain.exponentialRampToValueAtTime(0.0001, this.now() + time)
    src.connect(filter).connect(amp)
    amp.connect(this.dry)
    amp.connect(this.reverb)
    src.start(this.now(), Math.random() * 1.2, time + 0.03)
    src.onended = () => { this.voices-- }
  }

  play(name, options = {}) {
    if (!this.ctx || this.muted) return
    const pan = options.pan ?? 0
    switch (name) {
      case 'shot':
        this.burst({ time: 0.1, gain: 0.22, frequency: 2600 + Math.random() * 900, Q: 0.9, sweep: 420 })
        this.tone({ type: 'sawtooth', from: 780, to: 140, time: 0.1, gain: 0.13, filter: { type: 'lowpass', frequency: 2200 }, pan })
        break
      case 'charge':
        this.tone({ type: 'triangle', from: 220, to: 900, time: 0.9, gain: 0.08, curve: 'linear', pan })
        break
      case 'chargeFull':
        this.tone({ type: 'square', from: 880, to: 1180, time: 0.14, gain: 0.07, pan })
        break
      case 'blast':
        this.burst({ time: 0.55, gain: 0.36, frequency: 900, Q: 0.6, sweep: 90, rate: 0.7 })
        this.tone({ type: 'sawtooth', from: 320, to: 42, time: 0.5, gain: 0.24, filter: { type: 'lowpass', frequency: 1400 }, pan })
        break
      case 'hit':
        this.tone({ type: 'square', from: 1500 + Math.random() * 380, to: 1100, time: 0.045, gain: 0.08, pan })
        break
      case 'kill':
        this.tone({ type: 'sawtooth', from: 420, to: 62, time: 0.32, gain: 0.16, filter: { type: 'lowpass', frequency: 1600 }, pan })
        this.burst({ time: 0.42, gain: 0.24, frequency: 700, Q: 0.5, sweep: 70, rate: 0.8 })
        break
      case 'bossDown':
        this.tone({ type: 'sawtooth', from: 180, to: 28, time: 1.5, gain: 0.3, filter: { type: 'lowpass', frequency: 900 } })
        this.burst({ time: 1.6, gain: 0.4, frequency: 420, Q: 0.4, sweep: 40, rate: 0.5 })
        break
      case 'enemyFire':
        this.tone({ type: 'square', from: 620, to: 300, time: 0.1, gain: 0.055, filter: { type: 'lowpass', frequency: 2400 }, pan })
        break
      case 'hurt':
        this.tone({ type: 'sine', from: 130, to: 62, time: 0.26, gain: 0.26 })
        this.burst({ time: 0.2, gain: 0.16, type: 'lowpass', frequency: 500, Q: 0.6, sweep: 120 })
        break
      case 'overheat':
        this.burst({ time: 0.7, gain: 0.18, frequency: 3400, Q: 0.8, sweep: 700 })
        this.tone({ type: 'square', from: 240, to: 180, time: 0.3, gain: 0.09 })
        break
      case 'ready':
        this.tone({ type: 'sine', from: 660, to: 990, time: 0.12, gain: 0.09 })
        break
      case 'wave':
        this.tone({ type: 'sawtooth', from: 110, to: 110, time: 1.1, gain: 0.15, filter: { type: 'lowpass', frequency: 700 } })
        this.tone({ type: 'sawtooth', from: 165, to: 165, time: 1.1, gain: 0.09, filter: { type: 'lowpass', frequency: 900 } })
        break
      case 'waveClear':
        ;[523.25, 659.25, 783.99].forEach((f, i) => {
          setTimeout(() => this.tone({ type: 'triangle', from: f, to: f, time: 0.5, gain: 0.11 }), i * 110)
        })
        break
      case 'jump':
        this.burst({ time: 0.18, gain: 0.09, type: 'lowpass', frequency: 340, Q: 0.7, sweep: 180 })
        break
      case 'step':
        this.burst({ time: 0.08, gain: 0.035, type: 'lowpass', frequency: 260, Q: 0.8, sweep: 120 })
        break
      case 'death':
        this.tone({ type: 'sawtooth', from: 220, to: 32, time: 1.6, gain: 0.3, filter: { type: 'lowpass', frequency: 800 } })
        break
      case 'ui':
        this.tone({ type: 'square', from: 740, to: 980, time: 0.06, gain: 0.05 })
        break
      case 'bossIncoming':
        this.tone({ type: 'sawtooth', from: 70, to: 54, time: 1.8, gain: 0.22, filter: { type: 'lowpass', frequency: 500 } })
        break
    }
  }
}
