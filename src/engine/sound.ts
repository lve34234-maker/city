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

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private channelGains: Partial<Record<SoundChannelId, GainNode>> = {};
  private muted = false;
  private volume = 0.85;
  private channelVolumes: SoundChannelSettings = { ...DEFAULT_CHANNELS };
  private noiseBuffer: AudioBuffer | null = null;
  private lastDebrisTime = 0;
  private lastLaunchSoundTime = 0;
  private lastImpactSoundTime = 0;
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
  } | null = null;
  private backroomsNodes: {
    masterGain: GainNode;
    osc1: OscillatorNode;
    osc2: OscillatorNode;
  } | null = null;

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
      this.masterGain.connect(this.ctx.destination);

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
        g.connect(this.masterGain);
        this.channelGains[ch] = g;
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
      this.playExplosion(0.32, 0.55, 110, 'explosion');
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
      osc.connect(gain).connect(this.getOutput(ctx, 'laser'));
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

  /** Eerie 60Hz fluorescent buzz & sub-drone for The Backrooms */
  public startBackroomsHum() {
    if (!this.isChannelAudible('creature')) return;
    const ctx = this.ensureContext();
    if (!ctx || this.backroomsNodes) return;
    const now = ctx.currentTime;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.exponentialRampToValueAtTime(0.055, now + 0.5);
    masterGain.connect(this.getOutput(ctx, 'creature'));

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(60, now);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    osc1.connect(filter).connect(masterGain);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(121, now);
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.25;
    osc2.connect(osc2Gain).connect(masterGain);

    osc1.start(now);
    osc2.start(now);
    this.backroomsNodes = { masterGain, osc1, osc2 };
  }

  public stopBackroomsHum() {
    if (!this.backroomsNodes || !this.ctx) {
      this.backroomsNodes = null;
      return;
    }
    const { masterGain, osc1, osc2 } = this.backroomsNodes;
    this.backroomsNodes = null;
    const now = this.ctx.currentTime;
    try {
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now);
      masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
      osc1.stop(now + 0.28);
      osc2.stop(now + 0.28);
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

    // Raspy zombie vocal cord snarl + guttural drop
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(76, now + 0.34);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(28, now);
    lfoGain.gain.value = 18;
    lfo.connect(lfoGain).connect(osc.frequency);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, now);
    filter.Q.value = 2.4;

    gain.gain.setValueAtTime(0.095, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    osc.connect(filter).connect(gain).connect(this.getOutput(ctx, 'creature'));
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.38);
    lfo.stop(now + 0.38);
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
    const dur = 0.55 + Math.random() * 0.35;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(basePitch, now);
    osc.frequency.linearRampToValueAtTime(basePitch * 1.12, now + dur * 0.28);
    osc.frequency.exponentialRampToValueAtTime(basePitch * 0.65, now + dur);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(basePitch * 1.48, now);
    osc2.frequency.exponentialRampToValueAtTime(basePitch * 0.72, now + dur);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(260, now + dur);
    filter.Q.value = 2.8;

    const peak = isFpsClose ? 0.085 : 0.045;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.09);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain).connect(this.getOutput(ctx, 'creature'));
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
      // High electric chirp + zap crackle
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(740, now);
      osc.frequency.exponentialRampToValueAtTime(1480, now + 0.14);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.34);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(gain).connect(this.getOutput(ctx, 'creature'));
      osc.start(now);
      osc.stop(now + 0.38);
      this.playNoiseSweep(2400, 700, 0.24, 0.08, 'creature');
      return;
    }

    if (creatureId === 'eternatus') {
      const deep = eternatusForm === 'eternamax' ? 68 : 115;
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(deep * 3.1, now);
      osc.frequency.exponentialRampToValueAtTime(deep, now + 0.78);
      osc2.type = 'square';
      osc2.frequency.setValueAtTime(deep * 1.5, now);
      osc2.frequency.exponentialRampToValueAtTime(deep * 0.75, now + 0.78);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.82);
      osc.connect(gain).connect(this.getOutput(ctx, 'creature'));
      osc2.connect(gain);
      osc.start(now);
      osc2.start(now);
      osc.stop(now + 0.85);
      osc2.stop(now + 0.85);
      return;
    }

    // Godzilla / Dialga deep kaiju metallic roar
    const startHz = creatureId === 'godzilla' ? 210 : 320;
    const endHz = creatureId === 'godzilla' ? 46 : 72;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(endHz, now + 0.88);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(980, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.88);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    osc.connect(filter).connect(gain).connect(this.getOutput(ctx, 'creature'));
    osc.start(now);
    osc.stop(now + 0.92);
    this.playNoiseSweep(650, 140, 0.75, 0.12, 'creature');
  }

  public playVehicleHorn(force = false) {
    if (!this.isChannelAudible('vehicle')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (!force && now - this.lastVehicleHornTime < 1.8) return;
    this.lastVehicleHornTime = now;

    // Classic Korean city dual-tone car horn (F4 + A4 minor/major interval)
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
        osc.connect(filter).connect(gain).connect(this.getOutput(ctx, 'vehicle'));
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

    // Subtle Doppler engine rumble + tire whoosh
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const baseHz = 72 + Math.min(1.5, Math.max(0.5, speedRatio)) * 34;

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(baseHz * 1.18, now);
    osc.frequency.exponentialRampToValueAtTime(baseHz * 0.78, now + 0.48);

    filter.type = 'lowpass';
    filter.frequency.value = 260;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.048, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

    osc.connect(filter).connect(gain).connect(this.getOutput(ctx, 'vehicle'));
    osc.start(now);
    osc.stop(now + 0.52);
    this.playNoiseSweep(420, 140, 0.42, 0.04, 'vehicle');
  }

  public playVehicleCrashImpact() {
    if (!this.isChannelAudible('vehicle')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playNoiseSweep(1650, 220, 0.24, 0.14, 'vehicle');
    this.playExplosion(0.18, 0.22, 190, 'vehicle');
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
    osc.frequency.exponentialRampToValueAtTime(1320, now + 0.045);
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

  public playGtaGunshot(weapon: FpsWeaponId = 'pistol') {
    const channel: SoundChannelId =
      weapon === 'railgun_fps' || weapon === 'plasma_pistol' ? 'laser' : 'gunfire';
    if (!this.isChannelAudible(channel)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (weapon === 'shotgun') {
      this.playExplosion(0.32, 0.24, 240, 'gunfire');
      this.playNoiseSweep(1600, 180, 0.16, 0.18, 'gunfire');
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain).connect(this.getOutput(ctx, 'gunfire'));
      osc.start(now);
      osc.stop(now + 0.18);
      return;
    }

    if (weapon === 'rpg') {
      this.playExplosion(0.24, 0.22, 160, 'gunfire');
      this.playNoiseSweep(320, 1550, 0.38, 0.2, 'gunfire');
      return;
    }

    if (weapon === 'grenade_launcher') {
      this.playExplosion(0.22, 0.18, 190, 'gunfire');
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(62, now + 0.14);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain).connect(this.getOutput(ctx, 'gunfire'));
      osc.start(now);
      osc.stop(now + 0.18);
      return;
    }

    if (weapon === 'sniper') {
      this.playExplosion(0.34, 0.34, 340, 'gunfire');
      this.playNoiseSweep(2400, 140, 0.26, 0.2, 'gunfire');
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1180, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.22);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain).connect(this.getOutput(ctx, 'gunfire'));
      osc.start(now);
      osc.stop(now + 0.26);
      return;
    }

    if (weapon === 'smg') {
      this.playExplosion(0.11, 0.065, 860, 'gunfire');
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.045);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.052);
      osc.connect(gain).connect(this.getOutput(ctx, 'gunfire'));
      osc.start(now);
      osc.stop(now + 0.06);
      return;
    }

    if (weapon === 'flamethrower') {
      this.playNoiseSweep(680, 210, 0.12, 0.095, 'gunfire');
      return;
    }

    if (weapon === 'railgun_fps') {
      this.playExplosion(0.28, 0.26, 480, 'laser');
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1680, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.28);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(gain).connect(this.getOutput(ctx, 'laser'));
      osc.start(now);
      osc.stop(now + 0.32);
      return;
    }

    if (weapon === 'plasma_pistol') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1320, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.13);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain).connect(this.getOutput(ctx, 'laser'));
      osc.start(now);
      osc.stop(now + 0.15);
      return;
    }

    if (weapon === 'shockwave_cannon') {
      this.playExplosion(0.26, 0.28, 120, 'gunfire');
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.32);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(gain).connect(this.getOutput(ctx, 'gunfire'));
      osc.start(now);
      osc.stop(now + 0.36);
      return;
    }

    if (weapon === 'rifle') {
      this.playExplosion(0.16, 0.11, 560, 'gunfire');
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(820, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.065);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.connect(gain).connect(this.getOutput(ctx, 'gunfire'));
      osc.start(now);
      osc.stop(now + 0.08);
      return;
    }

    if (weapon === 'minigun') {
      this.playExplosion(0.12, 0.075, 640, 'gunfire');
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(540, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.045);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(gain).connect(this.getOutput(ctx, 'gunfire'));
      osc.start(now);
      osc.stop(now + 0.06);
      return;
    }

    // Pistol
    this.playExplosion(0.18, 0.14, 420, 'gunfire');
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.08);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain).connect(this.getOutput(ctx, 'gunfire'));
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playGtaRpgExplosion() {
    if (!this.isChannelAudible('explosion')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playExplosion(0.36, 0.72, 75, 'explosion');
  }

  public playGtaPunch(hit: boolean) {
    if (!this.isChannelAudible('gunfire')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playNoiseSweep(480, 140, 0.11, 0.1, 'gunfire');
    if (hit) {
      this.playExplosion(0.16, 0.14, 150, 'gunfire');
    }
  }

  public playCarCrashToBackrooms() {
    if (!this.isChannelAudible('vehicle')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playExplosion(0.38, 0.7, 180, 'vehicle');
    this.playNoiseSweep(2200, 180, 0.75, 0.24, 'vehicle');
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.85);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    osc.connect(gain).connect(this.getOutput(ctx, 'vehicle'));
    osc.start(now);
    osc.stop(now + 0.92);
  }

  public playMonsterFootstep(proximity01: number) {
    if (!this.isChannelAudible('creature')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const vol = 0.03 + Math.min(1, Math.max(0, proximity01)) * 0.22;
    this.playExplosion(vol, 0.16, 72, 'creature');
  }

  public playMonsterJumpscare() {
    if (!this.isChannelAudible('creature')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.stopBackroomsHum();
    this.playExplosion(0.45, 1.1, 140, 'creature');
    this.playNoiseSweep(3200, 260, 0.95, 0.34, 'creature');
    const now = ctx.currentTime;
    [310, 465, 620].forEach((f) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.linearRampToValueAtTime(f * 1.45, now + 0.25);
      osc.frequency.exponentialRampToValueAtTime(f * 0.6, now + 0.95);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
      osc.connect(gain).connect(this.getOutput(ctx, 'creature'));
      osc.start(now);
      osc.stop(now + 1.02);
    });
  }

  /** Continuous high-energy orbital laser hum: "위이이이이이이이이이이잉" */
  public startLaserBeamSound() {
    if (!this.isChannelAudible('laser')) return;
    const ctx = this.ensureContext();
    if (!ctx || this.laserNodes) return;
    const now = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1150, now);
    filter.frequency.exponentialRampToValueAtTime(2200, now + 0.35);
    filter.Q.value = 3.6;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.exponentialRampToValueAtTime(0.095, now + 0.09);

    filter.connect(masterGain).connect(this.getOutput(ctx, 'laser'));

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(230, now);
    osc1.frequency.exponentialRampToValueAtTime(340, now + 0.32);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(235, now);
    osc2.frequency.exponentialRampToValueAtTime(347, now + 0.32);

    const osc3 = ctx.createOscillator();
    osc3.type = 'sine';
    osc3.frequency.setValueAtTime(460, now);
    osc3.frequency.exponentialRampToValueAtTime(685, now + 0.32);

    const osc3Gain = ctx.createGain();
    osc3Gain.gain.value = 0.28;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(22, now);

    const lfoPitchGain = ctx.createGain();
    lfoPitchGain.gain.value = 8.5;
    const lfoFilterGain = ctx.createGain();
    lfoFilterGain.gain.value = 220;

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
    lfo.start(now);

    this.laserNodes = { masterGain, osc1, osc2, osc3, lfo };
  }

  public stopLaserBeamSound() {
    if (!this.laserNodes || !this.ctx) {
      this.laserNodes = null;
      return;
    }
    const { masterGain, osc1, osc2, osc3, lfo } = this.laserNodes;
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
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.25);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(gain).connect(this.getOutput(ctx, 'explosion'));
      osc.start(now);
      osc.stop(now + 0.27);
    } else if (weapon === 'meteor') {
      this.playNoiseSweep(900, 120, 0.55, 0.14, 'explosion');
    } else if (weapon === 'nuke') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.75);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.76);
      osc.connect(gain).connect(this.getOutput(ctx, 'explosion'));
      osc.start(now);
      osc.stop(now + 0.78);
    } else if (weapon === 'earthquake') {
      this.playNoiseSweep(160, 45, 1.4, 0.28, 'vehicle');
    } else if (weapon === 'tornado') {
      this.playNoiseSweep(240, 520, 1.1, 0.16, 'vehicle');
    } else if (weapon === 'virus') {
      this.playNoiseSweep(640, 220, 0.58, 0.11, 'creature');
      [520, 390, 310].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.06);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.62, now + idx * 0.06 + 0.16);
        gain.gain.setValueAtTime(0.055, now + idx * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.17);
        osc.connect(gain).connect(this.getOutput(ctx, 'creature'));
        osc.start(now + idx * 0.06);
        osc.stop(now + idx * 0.06 + 0.18);
      });
    } else if (weapon === 'blackhole') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(36, now + 1.35);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
      osc.connect(gain).connect(this.getOutput(ctx, 'explosion'));
      osc.start(now);
      osc.stop(now + 1.45);
      this.playNoiseSweep(320, 75, 1.2, 0.14, 'explosion');
    } else if (weapon === 'blizzard') {
      this.playNoiseSweep(2200, 950, 1.1, 0.14, 'vehicle');
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1320, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.45);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.connect(gain).connect(this.getOutput(ctx, 'vehicle'));
      osc.start(now);
      osc.stop(now + 0.5);
    } else if (weapon === 'railgun') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1450, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.24);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(gain).connect(this.getOutput(ctx, 'laser'));
      osc.start(now);
      osc.stop(now + 0.28);
      this.playExplosion(0.24, 0.42, 160, 'laser');
    } else if (weapon === 'carpet_bomb') {
      this.playNoiseSweep(340, 140, 0.9, 0.14, 'explosion');
    } else if (weapon === 'lightning_storm') {
      this.playNoiseSweep(2600, 180, 0.48, 0.2, 'vehicle');
      this.playExplosion(0.22, 0.9, 70, 'vehicle');
    } else if (weapon === 'antigravity') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(130, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.68);
      osc.frequency.exponentialRampToValueAtTime(90, now + 1.05);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.08);
      osc.connect(gain).connect(this.getOutput(ctx, 'laser'));
      osc.start(now);
      osc.stop(now + 1.1);
    } else if (weapon === 'volcano') {
      this.playExplosion(0.3, 1.15, 55, 'explosion');
      this.playNoiseSweep(210, 85, 1.1, 0.18, 'explosion');
    } else if (weapon === 'cluster_bomb') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(480, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.28);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(gain).connect(this.getOutput(ctx, 'explosion'));
      osc.start(now);
      osc.stop(now + 0.32);
    } else if (weapon === 'sonic_boom') {
      this.playExplosion(0.32, 0.55, 130, 'explosion');
      this.playNoiseSweep(1600, 90, 0.32, 0.18, 'explosion');
    } else if (weapon === 'solar_flare') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(360, now);
      osc.frequency.exponentialRampToValueAtTime(720, now + 0.35);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
      osc.connect(gain).connect(this.getOutput(ctx, 'laser'));
      osc.start(now);
      osc.stop(now + 0.88);
      this.playExplosion(0.28, 0.95, 85, 'laser');
    } else if (weapon === 'emp_storm') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.52);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      osc.connect(gain).connect(this.getOutput(ctx, 'laser'));
      osc.start(now);
      osc.stop(now + 0.58);
      this.playNoiseSweep(1800, 120, 0.5, 0.14, 'laser');
    } else if (weapon === 'orbital_cannon') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1120, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.72);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
      osc.connect(gain).connect(this.getOutput(ctx, 'laser'));
      osc.start(now);
      osc.stop(now + 0.78);
      this.playExplosion(0.32, 0.9, 95, 'laser');
    } else if (weapon === 'tsunami') {
      this.playNoiseSweep(140, 620, 1.35, 0.22, 'vehicle');
      this.playExplosion(0.22, 1.1, 70, 'vehicle');
    } else if (weapon === 'acid_rain') {
      this.playNoiseSweep(2600, 900, 0.9, 0.12, 'vehicle');
    } else if (weapon === 'hyper_drill') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(75, now);
      osc.frequency.linearRampToValueAtTime(210, now + 0.55);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.85);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.88);
      osc.connect(gain).connect(this.getOutput(ctx, 'explosion'));
      osc.start(now);
      osc.stop(now + 0.9);
      this.playExplosion(0.24, 0.75, 110, 'explosion');
    } else if (weapon === 'plasma_nova') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(1240, now + 0.35);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.95);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.98);
      osc.connect(gain).connect(this.getOutput(ctx, 'laser'));
      osc.start(now);
      osc.stop(now + 1.0);
      this.playExplosion(0.3, 0.95, 78, 'laser');
    } else if (weapon === 'napalm_strike') {
      this.playNoiseSweep(950, 220, 0.45, 0.16, 'explosion');
      this.playExplosion(0.22, 0.65, 105, 'explosion');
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
      this.playExplosion(0.16, 0.42, 95, 'explosion');
    } else if (weapon === 'meteor' || weapon === 'volcano' || weapon === 'hyper_drill') {
      this.playExplosion(0.28, 0.85, 65, 'explosion');
    } else if (weapon === 'blackhole' || weapon === 'plasma_nova' || weapon === 'orbital_cannon') {
      this.playExplosion(0.36, 1.15, 48, channel);
    } else if (weapon === 'nuke') {
      this.playExplosion(0.4, 1.65, 42, 'explosion');
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(75, now);
      osc.frequency.exponentialRampToValueAtTime(24, now + 1.5);
      gain.gain.setValueAtTime(0.32, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.55);
      osc.connect(gain).connect(this.getOutput(ctx, 'explosion'));
      osc.start(now);
      osc.stop(now + 1.6);
    }
  }

  public playBuildingCollapse() {
    if (!this.isChannelAudible('explosion')) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastDebrisTime < 0.08) return;
    this.lastDebrisTime = now;

    this.playNoiseSweep(320, 85, 0.28, 0.09, 'explosion');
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
    channel: SoundChannelId = 'explosion'
  ) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dest = this.getOutput(this.ctx, channel);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz * 6, now);
    filter.frequency.exponentialRampToValueAtTime(cutoffHz, now + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter).connect(gain).connect(dest);
    src.start(now);
    src.stop(now + duration + 0.05);

    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + Math.min(0.45, duration));
    oscGain.gain.setValueAtTime(volume * 0.9, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + Math.min(0.45, duration));
    osc.connect(oscGain).connect(dest);
    osc.start(now);
    osc.stop(now + Math.min(0.5, duration));
  }

  private playNoiseSweep(
    startHz: number,
    endHz: number,
    duration: number,
    volume: number,
    channel: SoundChannelId = 'explosion'
  ) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dest = this.getOutput(this.ctx, channel);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(startHz, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, endHz), now + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + duration * 0.18);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter).connect(gain).connect(dest);
    src.start(now);
    src.stop(now + duration + 0.05);
  }
}

export const soundEngine = new SoundEngine();
