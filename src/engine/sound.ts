import {
  CreatureId,
  EternatusForm,
  FpsWeaponId,
  SoundChannelId,
  SoundChannelSettings,
  WeaponId,
} from '../types/city';

const DEFAULT_CHANNELS: SoundChannelSettings = {
  explosion: 1,
  laser: 1,
  gunfire: 1,
  creature: 1,
  vehicle: 1,
};

function makeSoftClipCurve(amount = 2.6): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  return curve;
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private saturator: WaveShaperNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbReturnGain: GainNode | null = null;
  private reverbSends: Partial<Record<SoundChannelId, GainNode>> = {};
  private channelGains: Partial<Record<SoundChannelId, GainNode>> = {};
  private muted = false;
  private volume = 0.85;
  private channelVolumes: SoundChannelSettings = { ...DEFAULT_CHANNELS };
  private noiseBuffer: AudioBuffer | null = null;
  private lastDebrisTime = 0;
  private lastLaunchSoundTime = 0;
  private lastImpactSoundTime = 0;
  private lastBulletImpactTime = 0;
  private lastShellCasingTime = 0;
  private lastCreatureAttackTime = 0;
  private lastZombieAmbientTime = 0;
  private lastVehicleHornTime = 0;
  private lastVehiclePassTime = 0;
  private lastCreatureRoarTime = 0;

  private laserNodes: {
    masterGain: GainNode;
    osc1: OscillatorNode;
    osc2: OscillatorNode;
    osc3: OscillatorNode;
    lfo: OscillatorNode;
    noiseSrc: AudioBufferSourceNode;
  } | null = null;
  private backroomsNodes: {
    masterGain: GainNode;
    osc1: OscillatorNode;
    osc2: OscillatorNode;
    osc3: OscillatorNode;
    lfo: OscillatorNode;
  } | null = null;

  private createUrbanImpulseResponse(ctx: AudioContext): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * 1.85);
    const impulse = ctx.createBuffer(2, length, sampleRate);

    // Distinct concrete canyon early slap-back reflections before smooth diffusive tail
    const taps = [0.028, 0.056, 0.092, 0.138, 0.195];
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const t = i / sampleRate;
        const decay = Math.exp(-t * 3.1) * (1 - t / 1.9);
        const white = Math.random() * 2 - 1;
        // Darker warm tail so high transients don't hiss excessively
        const prev = i > 0 ? data[i - 1] : 0;
        data[i] = prev * 0.42 + white * decay * 0.45;
      }
      for (let ti = 0; ti < taps.length; ti++) {
        const idx = Math.min(length - 1, Math.floor((taps[ti] + ch * 0.009) * sampleRate));
        data[idx] += (0.34 / (ti + 1)) * (ch === 0 ? 1 : -0.92);
      }
    }
    return impulse;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || this.volume <= 0.001) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && !this.masterGain) {
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.18, this.ctx.currentTime);

      this.saturator = this.ctx.createWaveShaper();
      this.saturator.curve = makeSoftClipCurve(2.2);
      this.saturator.oversample = '2x';

      this.compressor.connect(this.saturator);
      this.saturator.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Urban canyon stereo reverb bus
      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = this.createUrbanImpulseResponse(this.ctx);
      const revToneFilter = this.ctx.createBiquadFilter();
      revToneFilter.type = 'lowpass';
      revToneFilter.frequency.value = 3400;
      this.reverbReturnGain = this.ctx.createGain();
      this.reverbReturnGain.gain.value = 0.34;
      this.reverbNode.connect(revToneFilter);
      revToneFilter.connect(this.reverbReturnGain);
      this.reverbReturnGain.connect(this.compressor);

      const channels: SoundChannelId[] = [
        'explosion',
        'laser',
        'gunfire',
        'creature',
        'vehicle',
      ];
      for (const ch of channels) {
        const g = this.ctx.createGain();
        g.gain.value = this.channelVolumes[ch];
        g.connect(this.compressor);
        this.channelGains[ch] = g;

        // Per-channel reverb send scaled by the same channel volume fader
        const revSend = this.ctx.createGain();
        revSend.gain.value = this.channelVolumes[ch];
        revSend.connect(this.reverbNode);
        this.reverbSends[ch] = revSend;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx && !this.noiseBuffer) {
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 2;
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  private getOutput(ctx: AudioContext, channel: SoundChannelId = 'explosion'): AudioNode {
    return this.channelGains[channel] ?? this.masterGain ?? ctx.destination;
  }

  private connectWithReverb(
    ctx: AudioContext,
    node: AudioNode,
    channel: SoundChannelId,
    reverbSend = 0.25
  ) {
    node.connect(this.getOutput(ctx, channel));
    const revTarget = this.reverbSends[channel];
    if (revTarget && reverbSend > 0.01) {
      const sendGain = ctx.createGain();
      sendGain.gain.value = reverbSend;
      node.connect(sendGain);
      sendGain.connect(revTarget);
    }
  }

  private isChannelAudible(channel: SoundChannelId): boolean {
    return !this.muted && this.volume > 0.001 && this.channelVolumes[channel] > 0.001;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(muted ? 0 : this.volume, this.ctx.currentTime);
    }
    if (muted) {
      this.stopLaserBeamSound();
      this.stopBackroomsHum();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime);
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public setChannelVolumes(channels: SoundChannelSettings) {
    this.channelVolumes = {
      explosion: Math.max(0, Math.min(1, channels.explosion)),
      laser: Math.max(0, Math.min(1, channels.laser)),
      gunfire: Math.max(0, Math.min(1, channels.gunfire)),
      creature: Math.max(0, Math.min(1, channels.creature)),
      vehicle: Math.max(0, Math.min(1, channels.vehicle)),
    };
    if (this.ctx) {
      const now = this.ctx.currentTime;
      (Object.keys(this.channelVolumes) as SoundChannelId[]).forEach((ch) => {
        const node = this.channelGains[ch];
        if (node) {
          node.gain.setValueAtTime(this.channelVolumes[ch], now);
        }
        const rev = this.reverbSends[ch];
        if (rev) {
          rev.gain.setValueAtTime(this.channelVolumes[ch], now);
        }
      });
    }
    if (this.channelVolumes.laser <= 0.001) {
      this.stopLaserBeamSound();
    }
    if (this.channelVolumes.creature <= 0.001) {
      this.stopBackroomsHum();
    }
  }

  public playChannelPreview(channel: SoundChannelId) {
    const ctx = this.ensureContext();
    if (!ctx || !this.isChannelAudible(channel)) return;
    if (channel === 'explosion') {
      this.playExplosion(0.36, 0.65, 110, 'explosion', 0.42);
    } else if (channel === 'laser') {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.16);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.34);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      this.connectWithReverb(ctx, gain, 'laser', 0.25);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 0.38);
    } else if (channel === 'gunfire') {
      this.playGtaGunshot('rifle');
    } else if (channel === 'creature') {
      this.playZombieInfect();
    } else if (channel === 'vehicle') {
      this.playVehicleHorn(true);
    }
  }

  /** Eerie 60Hz fluorescent ballast buzz, flicker LFO & sub-drone for The Backrooms */
  public startBackroomsHum() {
    if (!this.isChannelAudible('creature')) return;
    const ctx = this.ensureContext();
    if (!ctx || this.backroomsNodes) return;
    const now = ctx.currentTime;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.exponentialRampToValueAtTime(0.068, now + 0.55);
    this.connectWithReverb(ctx, masterGain, 'creature', 0.32);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(60, now);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 390;
    osc1.connect(filter).connect(masterGain);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(120.8, now);
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.28;
    osc2.connect(osc2Gain).connect(masterGain);

    // Subterranean ominous 38Hz room tone
    const osc3 = ctx.createOscillator();
    osc3.type = 'sine';
    osc3.frequency.setValueAtTime(38, now);
    const osc3Gain = ctx.createGain();
    osc3Gain.gain.value = 0.42;
    osc3.connect(osc3Gain).connect(masterGain);

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(3.6, now);
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 65;
    lfo.connect(lfoGain).connect(filter.frequency);

    osc1.start(now);
    osc2.start(now);
    osc3.start(now);
    lfo.start(now);
    this.backroomsNodes = { masterGain, osc1, osc2, osc3, lfo };
  }

  public stopBackroomsHum() {
    if (!this.backroomsNodes || !this.ctx) {
      this.backroomsNodes = null;
      return;
    }
    const { masterGain, osc1, osc2, osc3, lfo } = this.backroomsNodes;
    this.backroomsNodes = null;
    const now = this.ctx.currentTime;
    try {
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now);
      masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
      osc1.stop(now + 0.28);
      osc2.stop(now + 0.28);
      osc3.stop(now + 0.28);
      lfo.stop(now + 0.28);
    } catch {
      // ignore
    }
  }

  public playZombieInfect() {
    if (!this.isChannelAudible('creature')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastDebrisTime < 0.08) return;
    this.lastDebrisTime = now;

    // Wet biological hiss + raspy vocal snarl
    this.playNoiseSweep(1900, 480, 0.22, 0.065, 'creature', 0.25);
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(178, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.36);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(32, now);
    lfoGain.gain.value = 22;
    lfo.connect(lfoGain).connect(osc.frequency);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(460, now);
    filter.Q.value = 2.6;

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    osc.connect(filter).connect(gain);
    this.connectWithReverb(ctx, gain, 'creature', 0.3);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.4);
    lfo.stop(now + 0.4);
  }

  public playZombieAmbient(isFpsClose = false) {
    if (!this.isChannelAudible('creature')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const cooldown = isFpsClose ? 2.4 : 4.2;
    if (now - this.lastZombieAmbientTime < cooldown) return;
    this.lastZombieAmbientTime = now;

    const basePitch = 92 + Math.random() * 44;
    const dur = 0.62 + Math.random() * 0.35;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(basePitch, now);
    osc.frequency.linearRampToValueAtTime(basePitch * 1.14, now + dur * 0.28);
    osc.frequency.exponentialRampToValueAtTime(basePitch * 0.62, now + dur);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(basePitch * 1.49, now);
    osc2.frequency.exponentialRampToValueAtTime(basePitch * 0.72, now + dur);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(540, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + dur);
    filter.Q.value = 3.0;

    const peak = isFpsClose ? 0.095 : 0.05;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.09);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    this.connectWithReverb(ctx, gain, 'creature', 0.35);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + dur + 0.04);
    osc2.stop(now + dur + 0.04);
  }

  public playCreatureRoar(creatureId: CreatureId, eternatusForm?: EternatusForm) {
    if (!this.isChannelAudible('creature')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastCreatureRoarTime < 0.25) return;
    this.lastCreatureRoarTime = now;

    if (creatureId === 'pikachu') {
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(380, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.12);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.36);

      osc2.type = 'square';
      osc2.frequency.setValueAtTime(570, now);
      osc2.frequency.exponentialRampToValueAtTime(290, now + 0.36);

      filter.type = 'bandpass';
      filter.frequency.value = 1150;
      filter.Q.value = 1.4;

      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      this.connectWithReverb(ctx, gain, 'creature', 0.32);
      osc.start(now);
      osc2.start(now);
      osc.stop(now + 0.4);
      osc2.stop(now + 0.4);
      this.playNoiseSweep(1600, 380, 0.24, 0.11, 'creature', 0.32);
      return;
    }

    if (creatureId === 'eternatus') {
      const deep = eternatusForm === 'eternamax' ? 58 : 108;
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const osc3 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(deep * 3.4, now);
      osc.frequency.exponentialRampToValueAtTime(deep, now + 0.95);
      osc2.type = 'square';
      osc2.frequency.setValueAtTime(deep * 1.52, now);
      osc2.frequency.exponentialRampToValueAtTime(deep * 0.72, now + 0.95);
      osc3.type = 'sine';
      osc3.frequency.setValueAtTime(deep * 5.2, now);
      osc3.frequency.exponentialRampToValueAtTime(deep * 2.1, now + 0.85);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1250, now);
      filter.frequency.exponentialRampToValueAtTime(280, now + 0.95);
      filter.Q.value = 2.0;

      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
      osc.connect(filter);
      osc2.connect(filter);
      osc3.connect(filter);
      filter.connect(gain);
      this.connectWithReverb(ctx, gain, 'creature', 0.48);
      osc.start(now);
      osc2.start(now);
      osc3.start(now);
      osc.stop(now + 1.05);
      osc2.stop(now + 1.05);
      osc3.stop(now + 1.05);
      this.playExplosion(0.24, 0.85, 85, 'creature', 0.45);
      return;
    }

    if (creatureId === 'dialga') {
      // Temporal crystalline dragon bellow + harmonic shimmer
      const osc = ctx.createOscillator();
      const chime = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(64, now + 0.95);
      chime.type = 'sine';
      chime.frequency.setValueAtTime(1380, now);
      chime.frequency.exponentialRampToValueAtTime(690, now + 0.7);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now);
      filter.frequency.exponentialRampToValueAtTime(260, now + 0.95);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
      osc.connect(filter);
      chime.connect(filter);
      filter.connect(gain);
      this.connectWithReverb(ctx, gain, 'creature', 0.5);
      osc.start(now);
      chime.start(now);
      osc.stop(now + 1.05);
      chime.stop(now + 1.05);
      this.playNoiseSweep(850, 160, 0.8, 0.12, 'creature', 0.4);
      return;
    }

    // Godzilla: iconic metallic brassy shriek descending into earth-shaking sub-bellow
    const osc = ctx.createOscillator();
    const oscSub = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(195, now + 0.25);
    osc.frequency.exponentialRampToValueAtTime(44, now + 1.15);

    oscSub.type = 'triangle';
    oscSub.frequency.setValueAtTime(110, now + 0.12);
    oscSub.frequency.exponentialRampToValueAtTime(34, now + 1.15);

    filter.type = 'bandpass';
    filter.Q.value = 2.4;
    filter.frequency.setValueAtTime(1480, now);
    filter.frequency.exponentialRampToValueAtTime(185, now + 1.15);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
    osc.connect(filter);
    oscSub.connect(filter);
    filter.connect(gain);
    this.connectWithReverb(ctx, gain, 'creature', 0.52);
    osc.start(now);
    oscSub.start(now);
    osc.stop(now + 1.24);
    oscSub.stop(now + 1.24);
    this.playNoiseSweep(950, 120, 0.95, 0.15, 'creature', 0.45);
  }

  public playCreatureAttack(colorHex?: string) {
    if (!this.isChannelAudible('creature')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastCreatureAttackTime < 0.14) return;
    this.lastCreatureAttackTime = now;

    // Determine acoustic flavor from creature energy color
    const isElectric = colorHex === '#facc15' || colorHex === '#fef08a';
    const isTemporal = colorHex === '#60a5fa' || colorHex === '#38bdf8';
    if (isElectric) {
      this.playNoiseSweep(3400, 600, 0.22, 0.12, 'creature', 0.35);
      this.playExplosion(0.2, 0.32, 220, 'creature', 0.3);
    } else if (isTemporal) {
      this.playExplosion(0.28, 0.55, 110, 'creature', 0.42);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.38);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      this.connectWithReverb(ctx, gain, 'creature', 0.4);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 0.42);
    } else {
      this.playExplosion(0.32, 0.62, 95, 'creature', 0.45);
    }
  }

  public playVehicleHorn(force = false) {
    if (!this.isChannelAudible('vehicle')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (!force && now - this.lastVehicleHornTime < 1.8) return;
    this.lastVehicleHornTime = now;

    const tones = [370, 466];
    const isDoubleHonk = Math.random() > 0.45;
    const bursts = isDoubleHonk ? [0, 0.17] : [0];
    bursts.forEach((offset) => {
      const dur = isDoubleHonk ? 0.12 : 0.24;
      tones.forEach((freq) => {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now + offset);
        filter.type = 'bandpass';
        filter.frequency.value = 1150;
        filter.Q.value = 1.4;
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.linearRampToValueAtTime(0.055, now + offset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
        osc.connect(filter).connect(gain);
        this.connectWithReverb(ctx, gain, 'vehicle', 0.28);
        osc.start(now + offset);
        osc.stop(now + offset + dur + 0.02);
      });
    });
  }

  public playVehiclePassBy(speedRatio = 1) {
    if (!this.isChannelAudible('vehicle')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastVehiclePassTime < 0.95) return;
    this.lastVehiclePassTime = now;

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const baseHz = 72 + Math.min(1.5, Math.max(0.5, speedRatio)) * 34;

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(baseHz * 1.22, now);
    osc.frequency.exponentialRampToValueAtTime(baseHz * 0.74, now + 0.48);

    filter.type = 'lowpass';
    filter.frequency.value = 280;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.052, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

    osc.connect(filter).connect(gain).connect(this.getOutput(ctx, 'vehicle'));
    osc.start(now);
    osc.stop(now + 0.52);
    this.playNoiseSweep(440, 140, 0.42, 0.045, 'vehicle', 0.15);
  }

  public playVehicleCrashImpact() {
    if (!this.isChannelAudible('vehicle')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playNoiseSweep(1950, 220, 0.28, 0.16, 'vehicle', 0.32);
    this.playExplosion(0.22, 0.28, 210, 'vehicle', 0.3);
    this.playGlassShatter(0.06, 'vehicle');
  }

  public playGtaWeaponSwap() {
    if (!this.isChannelAudible('gunfire')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(860, now);
    osc.frequency.exponentialRampToValueAtTime(1420, now + 0.042);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain).connect(this.getOutput(ctx, 'gunfire'));
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playGtaScopeToggle(zoomingIn: boolean) {
    if (!this.isChannelAudible('laser')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(zoomingIn ? 540 : 980, now);
    osc.frequency.exponentialRampToValueAtTime(zoomingIn ? 1120 : 480, now + 0.05);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain).connect(this.getOutput(ctx, 'laser'));
    osc.start(now);
    osc.stop(now + 0.06);
  }

  private playMechanicalClick(freq = 2400, delay = 0, vol = 0.06, channel: SoundChannelId = 'gunfire') {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(freq, now);
    bp.Q.value = 3.2;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    src.connect(bp).connect(gain).connect(this.getOutput(this.ctx, channel));
    src.start(now);
    src.stop(now + 0.032);
  }

  public playShellCasing(isShotgun = false) {
    if (!this.isChannelAudible('gunfire')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastShellCasingTime < 0.065) return;
    this.lastShellCasingTime = now;

    // Two-bounce crisp metallic brass clink delayed ~260ms after ejection (no high sine whistle)
    const bounces = [0.24 + Math.random() * 0.06, 0.35 + Math.random() * 0.05];
    bounces.forEach((delay, idx) => {
      if (isShotgun) {
        this.playMechanicalClick(950 - idx * 140, delay, 0.038 * (1 - idx * 0.35), 'gunfire');
        return;
      }
      this.playMechanicalClick(2150 - idx * 240, delay, 0.026 * (1 - idx * 0.4), 'gunfire');
    });
  }

  public playBulletImpact(surface: 'concrete' | 'metal' | 'glass' | 'flesh') {
    const channel: SoundChannelId = surface === 'metal' ? 'vehicle' : 'gunfire';
    if (!this.isChannelAudible(channel)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastBulletImpactTime < 0.035) return;
    this.lastBulletImpactTime = now;

    if (surface === 'metal') {
      // Short dry steel clank without whistling chirp
      this.playMechanicalClick(1450 + Math.random() * 320, 0, 0.065, 'vehicle');
      this.playNoiseSweep(1650, 480, 0.055, 0.075, 'vehicle', 0.18);
    } else if (surface === 'glass') {
      this.playGlassShatter(0, 'gunfire', 0.055);
    } else if (surface === 'flesh') {
      this.playNoiseSweep(640, 180, 0.075, 0.085, 'gunfire', 0.12);
    } else {
      // Concrete stone chip
      this.playNoiseSweep(2100, 520, 0.065, 0.06, 'gunfire', 0.16);
    }
  }

  public playGtaGunshot(weapon: FpsWeaponId = 'pistol') {
    const channel: SoundChannelId =
      weapon === 'railgun_fps' || weapon === 'plasma_pistol' ? 'laser' : 'gunfire';
    if (!this.isChannelAudible(channel)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (weapon === 'shotgun') {
      this.playMechanicalClick(2600, 0, 0.08, 'gunfire');
      this.playExplosion(0.36, 0.28, 260, 'gunfire', 0.42);
      this.playNoiseSweep(1900, 190, 0.18, 0.2, 'gunfire', 0.35);
      // Signature pump-action rack "chk-chk" after shot
      this.playMechanicalClick(1450, 0.22, 0.065, 'gunfire');
      this.playMechanicalClick(1980, 0.31, 0.075, 'gunfire');
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(44, now + 0.15);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.connect(gain);
      this.connectWithReverb(ctx, gain, 'gunfire', 0.28);
      osc.start(now);
      osc.stop(now + 0.19);
      return;
    }

    if (weapon === 'rpg') {
      this.playMechanicalClick(1600, 0, 0.07, 'gunfire');
      this.playExplosion(0.28, 0.26, 170, 'gunfire', 0.38);
      this.playNoiseSweep(320, 1650, 0.42, 0.22, 'gunfire', 0.35);
      return;
    }

    if (weapon === 'grenade_launcher') {
      this.playMechanicalClick(1200, 0, 0.07, 'gunfire');
      this.playExplosion(0.24, 0.2, 195, 'gunfire', 0.32);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(195, now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.15);
      gain.gain.setValueAtTime(0.17, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      this.connectWithReverb(ctx, gain, 'gunfire', 0.28);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 0.19);
      return;
    }

    if (weapon === 'sniper') {
      this.playMechanicalClick(3400, 0, 0.09, 'gunfire');
      this.playExplosion(0.4, 0.38, 360, 'gunfire', 0.52);
      this.playNoiseSweep(2900, 140, 0.3, 0.22, 'gunfire', 0.46);
      // Delayed crisp bolt-action cycle
      this.playMechanicalClick(2200, 0.36, 0.055, 'gunfire');
      this.playMechanicalClick(2750, 0.48, 0.06, 'gunfire');
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1280, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.24);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(gain);
      this.connectWithReverb(ctx, gain, 'gunfire', 0.35);
      osc.start(now);
      osc.stop(now + 0.28);
      return;
    }

    if (weapon === 'smg') {
      this.playMechanicalClick(2900, 0, 0.04, 'gunfire');
      this.playExplosion(0.13, 0.075, 920, 'gunfire', 0.24);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(790, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.045);
      gain.gain.setValueAtTime(0.065, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(gain).connect(this.getOutput(ctx, 'gunfire'));
      osc.start(now);
      osc.stop(now + 0.06);
      return;
    }

    if (weapon === 'flamethrower') {
      this.playNoiseSweep(760, 210, 0.14, 0.105, 'gunfire', 0.18);
      return;
    }

    if (weapon === 'railgun_fps') {
      this.playExplosion(0.32, 0.3, 520, 'laser', 0.44);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1820, now);
      osc.frequency.exponentialRampToValueAtTime(68, now + 0.32);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(gain);
      this.connectWithReverb(ctx, gain, 'laser', 0.4);
      osc.start(now);
      osc.stop(now + 0.36);
      return;
    }

    if (weapon === 'plasma_pistol') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1420, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.14);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(gain);
      this.connectWithReverb(ctx, gain, 'laser', 0.25);
      osc.start(now);
      osc.stop(now + 0.16);
      return;
    }

    if (weapon === 'shockwave_cannon') {
      this.playExplosion(0.3, 0.32, 130, 'gunfire', 0.4);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(290, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.34);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(gain);
      this.connectWithReverb(ctx, gain, 'gunfire', 0.36);
      osc.start(now);
      osc.stop(now + 0.38);
      return;
    }

    if (weapon === 'rifle') {
      this.playMechanicalClick(3100, 0, 0.055, 'gunfire');
      this.playExplosion(0.19, 0.125, 620, 'gunfire', 0.3);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(860, now);
      osc.frequency.exponentialRampToValueAtTime(135, now + 0.07);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain);
      this.connectWithReverb(ctx, gain, 'gunfire', 0.22);
      osc.start(now);
      osc.stop(now + 0.085);
      return;
    }

    if (weapon === 'minigun') {
      this.playMechanicalClick(2600, 0, 0.04, 'gunfire');
      this.playExplosion(0.14, 0.085, 680, 'gunfire', 0.25);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(560, now);
      osc.frequency.exponentialRampToValueAtTime(155, now + 0.045);
      gain.gain.setValueAtTime(0.065, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(gain).connect(this.getOutput(ctx, 'gunfire'));
      osc.start(now);
      osc.stop(now + 0.06);
      return;
    }

    // Pistol
    this.playMechanicalClick(2800, 0, 0.055, 'gunfire');
    this.playExplosion(0.21, 0.15, 460, 'gunfire', 0.32);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.085);
    gain.gain.setValueAtTime(0.095, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(gain);
    this.connectWithReverb(ctx, gain, 'gunfire', 0.24);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playGtaRpgExplosion() {
    if (!this.isChannelAudible('explosion')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playExplosion(0.4, 0.85, 78, 'explosion', 0.48);
    this.playGlassShatter(0.08, 'explosion', 0.055);
  }

  public playGtaPunch(hit: boolean) {
    if (!this.isChannelAudible('gunfire')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playNoiseSweep(520, 140, 0.11, 0.11, 'gunfire', 0.1);
    if (hit) {
      this.playExplosion(0.18, 0.16, 155, 'gunfire', 0.18);
    }
  }

  public playCarCrashToBackrooms() {
    if (!this.isChannelAudible('vehicle')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playExplosion(0.42, 0.78, 180, 'vehicle', 0.45);
    this.playNoiseSweep(2400, 180, 0.8, 0.26, 'vehicle', 0.45);
    this.playGlassShatter(0.05, 'vehicle', 0.085);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.9);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    this.connectWithReverb(ctx, gain, 'vehicle', 0.42);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.98);
  }

  public playMonsterFootstep(proximity01: number) {
    if (!this.isChannelAudible('creature')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const clamped = Math.min(1, Math.max(0, proximity01));
    const vol = 0.035 + clamped * 0.26;
    this.playExplosion(vol, 0.22, 68, 'creature', 0.45);
  }

  public playMonsterJumpscare() {
    if (!this.isChannelAudible('creature')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.stopBackroomsHum();
    this.playExplosion(0.48, 1.25, 150, 'creature', 0.55);
    this.playNoiseSweep(3400, 260, 1.05, 0.36, 'creature', 0.5);
    const now = ctx.currentTime;
    // Dissonant horror cluster chord screech
    [295, 415, 588, 830].forEach((f) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.linearRampToValueAtTime(f * 1.48, now + 0.22);
      osc.frequency.exponentialRampToValueAtTime(f * 0.58, now + 1.0);
      gain.gain.setValueAtTime(0.13, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
      this.connectWithReverb(ctx, gain, 'creature', 0.5);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 1.08);
    });
  }

  /** Continuous high-energy orbital laser hum + crackling plasma arc */
  public startLaserBeamSound() {
    if (!this.isChannelAudible('laser')) return;
    const ctx = this.ensureContext();
    if (!ctx || this.laserNodes || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1150, now);
    filter.frequency.exponentialRampToValueAtTime(2400, now + 0.35);
    filter.Q.value = 3.8;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.exponentialRampToValueAtTime(0.105, now + 0.09);

    filter.connect(masterGain);
    this.connectWithReverb(ctx, masterGain, 'laser', 0.22);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(220, now);
    osc1.frequency.exponentialRampToValueAtTime(340, now + 0.32);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(226, now);
    osc2.frequency.exponentialRampToValueAtTime(348, now + 0.32);

    const osc3 = ctx.createOscillator();
    osc3.type = 'sine';
    osc3.frequency.setValueAtTime(440, now);
    osc3.frequency.exponentialRampToValueAtTime(685, now + 0.32);

    const osc3Gain = ctx.createGain();
    osc3Gain.gain.value = 0.28;

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this.noiseBuffer;
    noiseSrc.loop = true;
    const noiseBp = ctx.createBiquadFilter();
    noiseBp.type = 'bandpass';
    noiseBp.frequency.value = 2600;
    noiseBp.Q.value = 2.0;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.24;
    noiseSrc.connect(noiseBp).connect(noiseGain).connect(masterGain);

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(24, now);

    const lfoPitchGain = ctx.createGain();
    lfoPitchGain.gain.value = 9.5;
    const lfoFilterGain = ctx.createGain();
    lfoFilterGain.gain.value = 260;

    lfo.connect(lfoPitchGain);
    lfoPitchGain.connect(osc1.frequency);
    lfoPitchGain.connect(osc2.frequency);
    lfo.connect(lfoFilterGain).connect(filter.frequency);

    osc1.connect(filter);
    osc2.connect(filter);
    osc3.connect(osc3Gain).connect(filter);

    osc1.start(now);
    osc2.start(now);
    osc3.start(now);
    noiseSrc.start(now);
    lfo.start(now);

    this.laserNodes = { masterGain, osc1, osc2, osc3, lfo, noiseSrc };
  }

  public stopLaserBeamSound() {
    if (!this.laserNodes || !this.ctx) {
      this.laserNodes = null;
      return;
    }
    const { masterGain, osc1, osc2, osc3, lfo, noiseSrc } = this.laserNodes;
    this.laserNodes = null;

    const now = this.ctx.currentTime;
    try {
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now);
      masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
      const stopAt = now + 0.12;
      osc1.stop(stopAt);
      osc2.stop(stopAt);
      osc3.stop(stopAt);
      noiseSrc.stop(stopAt);
      lfo.stop(stopAt);
    } catch {
      // ignore if already stopped
    }
  }

  private getWeaponChannel(weapon: WeaponId): SoundChannelId {
    if (
      weapon === 'laser' ||
      weapon === 'railgun' ||
      weapon === 'orbital_cannon' ||
      weapon === 'emp_storm' ||
      weapon === 'antigravity' ||
      weapon === 'solar_flare' ||
      weapon === 'plasma_nova'
    ) {
      return 'laser';
    }
    if (weapon === 'virus') {
      return 'creature';
    }
    if (
      weapon === 'tornado' ||
      weapon === 'earthquake' ||
      weapon === 'blizzard' ||
      weapon === 'tsunami' ||
      weapon === 'acid_rain' ||
      weapon === 'lightning_storm'
    ) {
      return 'vehicle';
    }
    return 'explosion';
  }

  public playWeaponLaunch(weapon: WeaponId) {
    if (weapon === 'laser') {
      this.startLaserBeamSound();
      return;
    }
    const channel = this.getWeaponChannel(weapon);
    if (!this.isChannelAudible(channel)) return;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastLaunchSoundTime < 0.038) return;
    this.lastLaunchSoundTime = now;

    if (weapon === 'missile') {
      this.playNoiseSweep(1600, 420, 0.28, 0.11, 'explosion', 0.25);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(540, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.26);
      gain.gain.setValueAtTime(0.085, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      this.connectWithReverb(ctx, gain, 'explosion', 0.25);
      osc.start(now);
      osc.stop(now + 0.29);
    } else if (weapon === 'meteor') {
      this.playNoiseSweep(1100, 110, 0.65, 0.16, 'explosion', 0.35);
    } else if (weapon === 'nuke') {
      // Falling whistling bomb + airy Doppler hiss
      this.playNoiseSweep(1400, 320, 0.85, 0.08, 'explosion', 0.3);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(185, now + 0.88);
      gain.gain.setValueAtTime(0.095, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
      osc.connect(gain);
      this.connectWithReverb(ctx, gain, 'explosion', 0.4);
      osc.start(now);
      osc.stop(now + 0.92);
    } else if (weapon === 'earthquake') {
      this.playExplosion(0.32, 1.5, 58, 'vehicle', 0.45);
      this.playNoiseSweep(180, 40, 1.55, 0.3, 'vehicle', 0.4);
    } else if (weapon === 'tornado') {
      this.playNoiseSweep(240, 580, 1.2, 0.18, 'vehicle', 0.38);
    } else if (weapon === 'virus') {
      this.playNoiseSweep(720, 220, 0.62, 0.12, 'creature', 0.3);
      [520, 390, 310].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.06);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.62, now + idx * 0.06 + 0.16);
        gain.gain.setValueAtTime(0.06, now + idx * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.18);
        osc.connect(gain);
        this.connectWithReverb(ctx, gain, 'creature', 0.3);
        osc.start(now + idx * 0.06);
        osc.stop(now + idx * 0.06 + 0.19);
      });
    } else if (weapon === 'blackhole') {
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(32, now + 1.45);
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(440, now);
      osc2.frequency.exponentialRampToValueAtTime(64, now + 1.45);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
      osc.connect(gain);
      osc2.connect(gain);
      this.connectWithReverb(ctx, gain, 'explosion', 0.55);
      osc.start(now);
      osc2.start(now);
      osc.stop(now + 1.55);
      osc2.stop(now + 1.55);
      this.playNoiseSweep(340, 68, 1.3, 0.15, 'explosion', 0.45);
    } else if (weapon === 'blizzard') {
      // Polar wind howl + crisp ice-crack noise (no high sine chirps)
      this.playNoiseSweep(1650, 420, 1.35, 0.18, 'vehicle', 0.45);
      this.playNoiseSweep(480, 190, 1.15, 0.14, 'vehicle', 0.4);
      [0.05, 0.14, 0.24].forEach((offset, idx) => {
        this.playMechanicalClick(1550 - idx * 240, offset, 0.045, 'vehicle');
      });
    } else if (weapon === 'railgun') {
      // Magnetic capacitor snap + hypersonic crack
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1650, now);
      osc.frequency.exponentialRampToValueAtTime(88, now + 0.26);
      gain.gain.setValueAtTime(0.17, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      this.connectWithReverb(ctx, gain, 'laser', 0.45);
      osc.start(now);
      osc.stop(now + 0.3);
      this.playExplosion(0.28, 0.48, 180, 'laser', 0.48);
    } else if (weapon === 'carpet_bomb') {
      this.playNoiseSweep(360, 140, 0.95, 0.15, 'explosion', 0.35);
    } else if (weapon === 'lightning_storm') {
      // Sharp electrical crack + staggered rolling thunder claps
      this.playNoiseSweep(3200, 240, 0.38, 0.22, 'vehicle', 0.48);
      this.playExplosion(0.26, 0.95, 76, 'vehicle', 0.58);
      [0.22, 0.48].forEach((d, idx) => {
        setTimeout(() => {
          if (!this.isChannelAudible('vehicle')) return;
          this.playExplosion(0.18 - idx * 0.04, 0.72, 65 - idx * 12, 'vehicle', 0.62);
        }, d * 1000);
      });
    } else if (weapon === 'antigravity') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(125, now);
      osc.frequency.exponentialRampToValueAtTime(680, now + 0.68);
      osc.frequency.exponentialRampToValueAtTime(84, now + 1.1);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.14);
      osc.connect(gain);
      this.connectWithReverb(ctx, gain, 'laser', 0.42);
      osc.start(now);
      osc.stop(now + 1.16);
    } else if (weapon === 'volcano') {
      this.playExplosion(0.34, 1.25, 58, 'explosion', 0.5);
      this.playNoiseSweep(220, 82, 1.2, 0.2, 'explosion', 0.4);
    } else if (weapon === 'cluster_bomb') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.28);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(gain);
      this.connectWithReverb(ctx, gain, 'explosion', 0.25);
      osc.start(now);
      osc.stop(now + 0.32);
    } else if (weapon === 'sonic_boom') {
      this.playExplosion(0.36, 0.6, 145, 'explosion', 0.5);
      this.playNoiseSweep(1900, 90, 0.34, 0.2, 'explosion', 0.4);
    } else if (weapon === 'solar_flare') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.35);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.9);
      gain.gain.setValueAtTime(0.13, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
      osc.connect(gain);
      this.connectWithReverb(ctx, gain, 'laser', 0.5);
      osc.start(now);
      osc.stop(now + 0.95);
      this.playExplosion(0.32, 1.0, 90, 'laser', 0.48);
    } else if (weapon === 'emp_storm') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(1080, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.55);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
      osc.connect(gain);
      this.connectWithReverb(ctx, gain, 'laser', 0.45);
      osc.start(now);
      osc.stop(now + 0.6);
      this.playNoiseSweep(2100, 110, 0.52, 0.16, 'laser', 0.42);
    } else if (weapon === 'orbital_cannon') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1240, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.78);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
      osc.connect(gain);
      this.connectWithReverb(ctx, gain, 'laser', 0.55);
      osc.start(now);
      osc.stop(now + 0.84);
      this.playExplosion(0.36, 1.0, 95, 'laser', 0.52);
    } else if (weapon === 'tsunami') {
      this.playNoiseSweep(130, 680, 1.45, 0.24, 'vehicle', 0.45);
      this.playExplosion(0.24, 1.15, 72, 'vehicle', 0.42);
    } else if (weapon === 'acid_rain') {
      this.playNoiseSweep(2800, 950, 0.95, 0.13, 'vehicle', 0.35);
    } else if (weapon === 'hyper_drill') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(72, now);
      osc.frequency.linearRampToValueAtTime(220, now + 0.55);
      osc.frequency.exponentialRampToValueAtTime(46, now + 0.88);
      gain.gain.setValueAtTime(0.17, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
      osc.connect(gain);
      this.connectWithReverb(ctx, gain, 'explosion', 0.35);
      osc.start(now);
      osc.stop(now + 0.92);
      this.playExplosion(0.26, 0.8, 115, 'explosion', 0.35);
    } else if (weapon === 'plasma_nova') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(1320, now + 0.35);
      osc.frequency.exponentialRampToValueAtTime(34, now + 1.0);
      gain.gain.setValueAtTime(0.17, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
      osc.connect(gain);
      this.connectWithReverb(ctx, gain, 'laser', 0.5);
      osc.start(now);
      osc.stop(now + 1.08);
      this.playExplosion(0.34, 1.05, 82, 'laser', 0.48);
    } else if (weapon === 'napalm_strike') {
      this.playNoiseSweep(1050, 220, 0.48, 0.18, 'explosion', 0.35);
      this.playExplosion(0.24, 0.72, 110, 'explosion', 0.35);
    }
  }

  public playImpact(weapon: WeaponId) {
    const channel: SoundChannelId =
      weapon === 'plasma_nova' || weapon === 'orbital_cannon' ? 'laser' : 'explosion';
    if (!this.isChannelAudible(channel)) return;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastImpactSoundTime < 0.038) return;
    this.lastImpactSoundTime = now;

    if (
      weapon === 'missile' ||
      weapon === 'cluster_bomb' ||
      weapon === 'carpet_bomb' ||
      weapon === 'napalm_strike'
    ) {
      this.playExplosion(0.2, 0.5, 100, 'explosion', 0.42);
    } else if (weapon === 'meteor' || weapon === 'volcano' || weapon === 'hyper_drill') {
      this.playExplosion(0.34, 0.95, 72, 'explosion', 0.5);
      this.playGlassShatter(0.09, 'explosion', 0.045);
    } else if (weapon === 'blackhole' || weapon === 'plasma_nova' || weapon === 'orbital_cannon') {
      this.playExplosion(0.4, 1.25, 52, channel, 0.55);
    } else if (weapon === 'nuke') {
      // Double-stage nuclear blast: initial blinding flash crack + Mach-stem shockwave clap + 2.4s rumble
      this.playExplosion(0.46, 2.1, 46, 'explosion', 0.65);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(84, now);
      osc.frequency.exponentialRampToValueAtTime(22, now + 1.8);
      gain.gain.setValueAtTime(0.36, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.85);
      osc.connect(gain);
      this.connectWithReverb(ctx, gain, 'explosion', 0.55);
      osc.start(now);
      osc.stop(now + 1.9);

      setTimeout(() => {
        if (!this.isChannelAudible('explosion')) return;
        this.playExplosion(0.3, 1.2, 135, 'explosion', 0.6);
        this.playGlassShatter(0.04, 'explosion', 0.07);
      }, 170);
    }
  }

  public playBuildingCollapse() {
    if (!this.isChannelAudible('explosion')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastDebrisTime < 0.08) return;
    this.lastDebrisTime = now;

    // Deep concrete fracture rumble + high glass shatter tinkles
    this.playNoiseSweep(360, 82, 0.36, 0.11, 'explosion', 0.42);
    this.playExplosion(0.12, 0.28, 120, 'explosion', 0.32);
    this.playGlassShatter(0.05, 'explosion', 0.042);
  }

  private playGlassShatter(
    delay = 0,
    channel: SoundChannelId = 'explosion',
    vol = 0.055
  ) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime + delay;
    // Crisp percussive crystalline crackle bursts using wide highpass-filtered noise (never sine chirp sweeps)
    for (let i = 0; i < 4; i++) {
      const start = now + i * (0.018 + Math.random() * 0.022);
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2100 + Math.random() * 1400, start);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol * (1.1 - i * 0.18), start);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.032 + Math.random() * 0.015);
      src.connect(hp).connect(gain);
      this.connectWithReverb(this.ctx, gain, channel, 0.22);
      src.start(start);
      src.stop(start + 0.055);
    }
  }

  public playResetChime() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [440, 554.37, 659.25];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.055);
      gain.gain.setValueAtTime(0.06, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.28);
      osc.connect(gain).connect(this.masterGain ?? ctx.destination);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.3);
    });
  }

  private playExplosion(
    volume: number,
    duration: number,
    cutoffHz: number,
    channel: SoundChannelId = 'explosion',
    reverbSend = 0.34
  ) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // 1. Crisp supersonic crack transient (18-32ms)
    const snapSrc = this.ctx.createBufferSource();
    snapSrc.buffer = this.noiseBuffer;
    const snapHp = this.ctx.createBiquadFilter();
    snapHp.type = 'bandpass';
    snapHp.frequency.setValueAtTime(Math.max(1100, cutoffHz * 7), now);
    snapHp.Q.value = 1.1;
    const snapGain = this.ctx.createGain();
    snapGain.gain.setValueAtTime(volume * 0.65, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + Math.min(0.06, duration * 0.25));
    snapSrc.connect(snapHp).connect(snapGain);
    this.connectWithReverb(this.ctx, snapGain, channel, reverbSend * 0.6);
    snapSrc.start(now);
    snapSrc.stop(now + 0.08);

    // 2. Main roaring lowpass blast body + urban canyon reverb
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz * 6.5, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(28, cutoffHz * 0.85), now + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter).connect(gain);
    this.connectWithReverb(this.ctx, gain, channel, reverbSend);
    src.start(now);
    src.stop(now + duration + 0.06);

    // 3. Chest-thumping sub-bass shockwave thump
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + Math.min(0.48, duration));
    oscGain.gain.setValueAtTime(volume * 0.95, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + Math.min(0.48, duration));
    osc.connect(oscGain).connect(this.getOutput(this.ctx, channel));
    osc.start(now);
    osc.stop(now + Math.min(0.52, duration));

    // 4. Staggered concrete/stone debris crumble pops (wide low-Q filter so never tonal/birdlike)
    if (duration >= 0.48 && volume >= 0.24) {
      const taps = [0.13, 0.25, 0.39];
      for (const tap of taps) {
        const start = now + tap + Math.random() * 0.05;
        const debSrc = this.ctx.createBufferSource();
        debSrc.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 420 + Math.random() * 520;
        bp.Q.value = 0.75;
        const dg = this.ctx.createGain();
        dg.gain.setValueAtTime(volume * 0.16, start);
        dg.gain.exponentialRampToValueAtTime(0.001, start + 0.065);
        debSrc.connect(bp).connect(dg);
        this.connectWithReverb(this.ctx, dg, channel, reverbSend * 0.75);
        debSrc.start(start);
        debSrc.stop(start + 0.08);
      }
    }
  }

  private playNoiseSweep(
    startHz: number,
    endHz: number,
    duration: number,
    volume: number,
    channel: SoundChannelId = 'explosion',
    reverbSend = 0.22
  ) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(startHz, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, endHz), now + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + duration * 0.16);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter).connect(gain);
    this.connectWithReverb(this.ctx, gain, channel, reverbSend);
    src.start(now);
    src.stop(now + duration + 0.05);
  }

  public playWeatherThunder(intensity = 0.75) {
    if (this.muted || !this.ensureContext() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const scale = Math.max(0.25, Math.min(1, intensity));

    // Distant deep atmospheric thunder crack + rolling sub-bass rumble (strictly <= 320Hz)
    const crack = this.ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const crackLp = this.ctx.createBiquadFilter();
    crackLp.type = 'lowpass';
    crackLp.frequency.setValueAtTime(320, now);
    crackLp.frequency.exponentialRampToValueAtTime(85, now + 0.42);
    const crackGain = this.ctx.createGain();
    crackGain.gain.setValueAtTime(0.001, now);
    crackGain.gain.linearRampToValueAtTime(0.16 * scale, now + 0.03);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    crack.connect(crackLp).connect(crackGain);
    this.connectWithReverb(this.ctx, crackGain, 'explosion', 0.55);
    crack.start(now);
    crack.stop(now + 0.52);

    const rumble = this.ctx.createBufferSource();
    rumble.buffer = this.noiseBuffer;
    const rumbleLp = this.ctx.createBiquadFilter();
    rumbleLp.type = 'lowpass';
    rumbleLp.frequency.setValueAtTime(145, now + 0.08);
    rumbleLp.frequency.exponentialRampToValueAtTime(42, now + 1.55);
    const rumbleGain = this.ctx.createGain();
    rumbleGain.gain.setValueAtTime(0.001, now + 0.08);
    rumbleGain.gain.linearRampToValueAtTime(0.22 * scale, now + 0.24);
    rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + 1.65);
    rumble.connect(rumbleLp).connect(rumbleGain);
    this.connectWithReverb(this.ctx, rumbleGain, 'explosion', 0.65);
    rumble.start(now + 0.08);
    rumble.stop(now + 1.72);
  }

  public playVehicleSummon() {
    if (!this.isChannelAudible('vehicle')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playExplosion(0.28, 0.34, 150, 'vehicle', 0.25);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(68, now);
    osc.frequency.exponentialRampToValueAtTime(165, now + 0.22);
    osc.frequency.exponentialRampToValueAtTime(84, now + 0.45);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 460;
    osc.connect(lp).connect(gain);
    this.connectWithReverb(ctx, gain, 'vehicle', 0.22);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  public playVehicleRocket() {
    if (!this.isChannelAudible('explosion')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playExplosion(0.3, 0.32, 190, 'explosion', 0.34);
    this.playNoiseSweep(360, 920, 0.44, 0.16, 'explosion', 0.32);
  }

  public playVehicleBoost() {
    if (!this.isChannelAudible('vehicle')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playNoiseSweep(190, 520, 0.25, 0.075, 'vehicle', 0.16);
  }

  public playPlayerHurt(cause: 'zombie' | 'fire' | 'creature' | 'explosion' | 'traffic') {
    const channel: SoundChannelId = cause === 'zombie' || cause === 'creature' ? 'creature' : 'gunfire';
    if (!this.isChannelAudible(channel)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastBulletImpactTime < 0.18) return;
    this.lastBulletImpactTime = now;

    if (cause === 'fire') {
      this.playNoiseSweep(950, 320, 0.22, 0.09, 'gunfire', 0.15);
      return;
    }
    this.playExplosion(0.22, 0.18, 120, channel, 0.2);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(cause === 'zombie' ? 145 : 190, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.16);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain).connect(this.getOutput(ctx, channel));
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playPlayerDeath() {
    if (!this.isChannelAudible('explosion')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playExplosion(0.36, 0.9, 90, 'explosion', 0.45);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.95);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
    osc.connect(lp).connect(gain);
    this.connectWithReverb(ctx, gain, 'explosion', 0.4);
    osc.start(now);
    osc.stop(now + 1.05);
  }

  public playNoclipGlitch() {
    if (!this.isChannelAudible('creature')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Low reality-warp static + sub phase tear (no shrill bird sweep)
    this.playNoiseSweep(860, 140, 0.22, 0.14, 'creature', 0.3);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.setValueAtTime(58, now + 0.06);
    osc.frequency.setValueAtTime(114, now + 0.12);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.24);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(lp).connect(gain);
    this.connectWithReverb(ctx, gain, 'creature', 0.32);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playBackroomsLevel2Transition() {
    if (!this.isChannelAudible('creature')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    // Heavy steel door clang + steam hiss
    this.playExplosion(0.38, 0.65, 110, 'creature', 0.5);
    this.playNoiseSweep(1100, 260, 0.72, 0.16, 'creature', 0.45);
  }
}

export const soundEngine = new SoundEngine();
