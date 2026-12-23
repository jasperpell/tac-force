import { Vector2 } from './Vector2';
import { eventBus } from './EventBus';

export type SoundType =
  | 'gunshot'
  | 'emptyMag'
  | 'footstep'
  | 'enemyFootstep'
  | 'magDrop'
  | 'magDropBounce'
  | 'casingBounce'
  | 'debrisBounce'
  | 'glassBounce'
  | 'decoy'
  | 'doorOpen'
  | 'doorSlam'
  | 'glassCrack'
  | 'glassShatter'
  | 'wallHit'
  | 'fleshImpact';

export const SOUND_LOUDNESS: Record<SoundType, number> = {
  gunshot: 1.0,
  glassShatter: 1.0,
  doorSlam: 0.75,
  fleshImpact: 0.65,
  glassCrack: 0.55,
  wallHit: 0.5,
  emptyMag: 0.4,
  doorOpen: 0.35,
  decoy: 0.4,
  magDrop: 0.18,
  footstep: 0.12,
  enemyFootstep: 0.06,
  debrisBounce: 0.08,
  glassBounce: 0.08,
  casingBounce: 0.05,
  magDropBounce: 0.06,
};

/** Visual overrides for fog flashes (radius/alpha decoupled from intrinsic loudness). */
export const SOUND_FLASH_STYLE: Partial<
  Record<SoundType, { radiusScale: number; alphaScale: number }>
> = {
  gunshot: { radiusScale: 0.4, alphaScale: 0.7 },
  footstep: { radiusScale: 2.8, alphaScale: 0.3 },
  enemyFootstep: { radiusScale: 3.2, alphaScale: 0.25 },
};

export class SoundSystem {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private master: GainNode | null = null;
  private volume = 1;

  setVolume(level: number) {
    this.volume = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0;
    if (this.master) this.master.gain.value = this.volume;
  }

  private connectOutput(source: AudioNode) {
    if (this.master) source.connect(this.master);
  }

  init() {
    if (this.ctx || typeof window === 'undefined' || !window.AudioContext) return;
    try {
      this.ctx = new window.AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      this.createNoiseBuffer();
    } catch {
      // Audio can be disabled by the browser. Keep world cues and gameplay active.
      this.dispose();
    }
  }

  resume() {
    void this.ctx?.resume().catch(() => {});
  }

  suspend() {
    void this.ctx?.suspend().catch(() => {});
  }

  dispose() {
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
  }

  private createNoiseBuffer() {
    if (!this.ctx) return;
    const bufferSize = this.ctx.sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const output = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] = Math.random() * 2 - 1;
    }
  }

  private distanceFactor(worldPos: Vector2, listenerPos: Vector2): number {
    return Math.max(0, 1 - worldPos.dist(listenerPos) / 500);
  }

  private emitWorldSound(worldPos: Vector2, type: SoundType, delay: number = 0) {
    eventBus.emit('sound:played', {
      pos: worldPos.clone(),
      type,
      loudness: SOUND_LOUDNESS[type],
      delay,
    });
  }

  playGunshot(
    worldPos: Vector2,
    listenerPos: Vector2,
    emitIndicator: boolean = true,
    profile: 'pistol' | 'rifle' = 'rifle'
  ) {
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const isPistol = profile === 'pistol';
    const volume = (isPistol ? 0.42 : 0.5) * distanceFactor;
    if (volume <= 0) return;
    if (emitIndicator) this.emitWorldSound(worldPos, 'gunshot');
    if (!this.ctx || !this.noiseBuffer) return;

    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = this.noiseBuffer;

    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.value = isPistol ? 2200 : 1000;

    const decay = isPistol ? 0.12 : 0.2;
    const noiseEnvelope = this.ctx.createGain();
    noiseEnvelope.gain.setValueAtTime(volume, this.ctx.currentTime);
    noiseEnvelope.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + decay);

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseEnvelope);
    this.connectOutput(noiseEnvelope);

    noiseSource.start();
    noiseSource.stop(this.ctx.currentTime + decay);
  }

  playEmptyMag(worldPos: Vector2, listenerPos: Vector2, emitIndicator: boolean = true) {
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const volume = 0.3 * distanceFactor;
    if (volume <= 0) return;
    if (emitIndicator) this.emitWorldSound(worldPos, 'emptyMag');
    if (!this.ctx) return;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(800, this.ctx.currentTime);

    const gainNode = this.ctx.createGain();
    gainNode.gain.setValueAtTime(volume, this.ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.1);

    osc.connect(gainNode);
    this.connectOutput(gainNode);

    osc.start();
    osc.stop(this.ctx.currentTime + 0.1);
  }

  private createClick(time: number, freq: number, volume: number) {
    if (!this.ctx || !this.noiseBuffer) return;

    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = this.noiseBuffer;

    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.value = freq;

    const noiseEnvelope = this.ctx.createGain();
    noiseEnvelope.gain.setValueAtTime(volume, time);
    noiseEnvelope.gain.exponentialRampToValueAtTime(0.01, time + 0.015);

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseEnvelope);
    this.connectOutput(noiseEnvelope);

    noiseSource.start(time);
    noiseSource.stop(time + 0.015);
  }

  playAimDownSights(distance: number = 0) {
    if (!this.ctx) return;
    const time = this.ctx.currentTime;
    const distanceFactor = Math.max(0, 1 - distance / 500);
    if (distanceFactor <= 0) return;
    this.createClick(time, 800, 0.15 * distanceFactor);
    this.createClick(time + 0.1, 1200, 0.15 * distanceFactor);
  }

  playAimUpSights(distance: number = 0) {
    if (!this.ctx) return;
    const time = this.ctx.currentTime;
    const distanceFactor = Math.max(0, 1 - distance / 500);
    if (distanceFactor <= 0) return;
    this.createClick(time, 1000, 0.1 * distanceFactor);
    this.createClick(time + 0.1, 600, 0.1 * distanceFactor);
  }

  playCashPickup(volume: number = 0.5) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const notes = [
      { freq: 1046.50, delay: 0.0, dur: 0.15 },
      { freq: 1318.51, delay: 0.05, dur: 0.18 },
    ];

    notes.forEach((n) => {
      const startTime = now + n.delay;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, startTime);

      gain.gain.setValueAtTime(volume * 0.3, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + n.dur);

      osc.connect(gain);
      this.connectOutput(gain);

      osc.start(startTime);
      osc.stop(startTime + n.dur);
    });
  }

  playFootstep(
    worldPos: Vector2,
    listenerPos: Vector2,
    emitIndicator: boolean = true,
    profile: 'player' | 'enemy' = 'player'
  ) {
    const isEnemy = profile === 'enemy';
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const baseVolume = isEnemy
      ? 0.035 + Math.random() * 0.01
      : 0.09 + Math.random() * 0.025;
    const volume = baseVolume * distanceFactor;
    if (volume <= 0) return;
    if (emitIndicator) {
      this.emitWorldSound(worldPos, isEnemy ? 'enemyFootstep' : 'footstep');
    }
    if (!this.ctx || !this.noiseBuffer) return;

    const time = this.ctx.currentTime;

    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = this.noiseBuffer;

    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.setValueAtTime(
      (isEnemy ? 420 : 550) + Math.random() * (isEnemy ? 120 : 180),
      time
    );

    const noiseEnvelope = this.ctx.createGain();
    noiseEnvelope.gain.setValueAtTime(volume, time);
    noiseEnvelope.gain.exponentialRampToValueAtTime(0.001, time + (isEnemy ? 0.06 : 0.075));

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseEnvelope);
    this.connectOutput(noiseEnvelope);
    noiseSource.start(time);
    noiseSource.stop(time + (isEnemy ? 0.06 : 0.075));

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime((isEnemy ? 95 : 115) + Math.random() * 15, time);
    osc.frequency.exponentialRampToValueAtTime(isEnemy ? 48 : 55, time + 0.07);

    const oscEnvelope = this.ctx.createGain();
    oscEnvelope.gain.setValueAtTime(volume * (isEnemy ? 0.45 : 0.6), time);
    oscEnvelope.gain.exponentialRampToValueAtTime(0.001, time + (isEnemy ? 0.055 : 0.07));

    osc.connect(oscEnvelope);
    this.connectOutput(oscEnvelope);
    osc.start(time);
    osc.stop(time + (isEnemy ? 0.055 : 0.07));
  }

  playMagDrop(
    worldPos: Vector2,
    listenerPos: Vector2,
    delay: number = 0,
    emitIndicator: boolean = true
  ) {
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    if (distanceFactor <= 0) return;
    if (emitIndicator) {
      this.emitWorldSound(worldPos, 'magDrop', delay);
      this.emitWorldSound(worldPos, 'magDropBounce', delay + 0.18);
      this.emitWorldSound(worldPos, 'magDropBounce', delay + 0.28);
    }
    if (!this.ctx || !this.noiseBuffer) return;
    const time = this.ctx.currentTime + delay;

    const playThud = (t: number, freq: number, vol: number, dur: number) => {
      const finalVol = vol * distanceFactor;
      if (finalVol <= 0) return;
      const noiseSource = this.ctx!.createBufferSource();
      noiseSource.buffer = this.noiseBuffer;
      const noiseFilter = this.ctx!.createBiquadFilter();
      noiseFilter.type = 'lowpass';
      noiseFilter.frequency.value = freq;

      const noiseEnv = this.ctx!.createGain();
      noiseEnv.gain.setValueAtTime(finalVol, t);
      noiseEnv.gain.exponentialRampToValueAtTime(0.01, t + dur);

      noiseSource.connect(noiseFilter);
      noiseFilter.connect(noiseEnv);
      this.connectOutput(noiseEnv);

      noiseSource.start(t);
      noiseSource.stop(t + dur);

      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq / 2, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, freq / 4), t + dur);

      const oscEnv = this.ctx!.createGain();
      oscEnv.gain.setValueAtTime(finalVol * 1.5, t);
      oscEnv.gain.exponentialRampToValueAtTime(0.01, t + dur);

      osc.connect(oscEnv);
      this.connectOutput(oscEnv);

      osc.start(t);
      osc.stop(t + dur);
    };

    playThud(time, 300, 0.4, 0.15);
    playThud(time + 0.18, 400, 0.15, 0.08);
    playThud(time + 0.28, 450, 0.05, 0.05);
  }

  playCasingBounce(
    worldPos: Vector2,
    listenerPos: Vector2,
    volumeMultiplier: number = 1,
    emitIndicator: boolean = true
  ) {
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const volume = 0.03 * distanceFactor * volumeMultiplier;
    if (volume <= 0) return;
    if (emitIndicator) this.emitWorldSound(worldPos, 'casingBounce');
    if (!this.ctx || !this.noiseBuffer) return;

    const time = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const baseFreq = 4000 + Math.random() * 1000;
    osc.frequency.setValueAtTime(baseFreq, time);

    const oscEnv = this.ctx.createGain();
    oscEnv.gain.setValueAtTime(volume, time);
    oscEnv.gain.exponentialRampToValueAtTime(0.001, time + 0.05);

    osc.connect(oscEnv);
    this.connectOutput(oscEnv);

    osc.start(time);
    osc.stop(time + 0.05);

    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = this.noiseBuffer;

    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'highpass';
    noiseFilter.frequency.value = 3000;

    const noiseEnv = this.ctx.createGain();
    noiseEnv.gain.setValueAtTime(volume * 0.8, time);
    noiseEnv.gain.exponentialRampToValueAtTime(0.001, time + 0.02);

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseEnv);
    this.connectOutput(noiseEnv);

    noiseSource.start(time);
    noiseSource.stop(time + 0.02);
  }

  playDebrisBounce(
    worldPos: Vector2,
    listenerPos: Vector2,
    volumeMultiplier: number = 1,
    emitIndicator: boolean = true
  ) {
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const volume = 0.05 * distanceFactor * volumeMultiplier;
    if (volume <= 0) return;
    if (emitIndicator) this.emitWorldSound(worldPos, 'debrisBounce');
    if (!this.ctx || !this.noiseBuffer) return;

    const time = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const baseFreq = 300 + Math.random() * 200;
    osc.frequency.setValueAtTime(baseFreq, time);

    const oscEnv = this.ctx.createGain();
    oscEnv.gain.setValueAtTime(volume, time);
    oscEnv.gain.exponentialRampToValueAtTime(0.001, time + 0.03);

    osc.connect(oscEnv);
    this.connectOutput(oscEnv);

    osc.start(time);
    osc.stop(time + 0.03);

    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = this.noiseBuffer;

    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 1000;

    const noiseEnv = this.ctx.createGain();
    noiseEnv.gain.setValueAtTime(volume * 0.8, time);
    noiseEnv.gain.exponentialRampToValueAtTime(0.001, time + 0.04);

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseEnv);
    this.connectOutput(noiseEnv);

    noiseSource.start(time);
    noiseSource.stop(time + 0.04);
  }

  playDoorOpen(worldPos: Vector2, listenerPos: Vector2, emitIndicator: boolean = true) {
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const volume = 0.2 * distanceFactor;
    if (volume <= 0) return;
    if (emitIndicator) this.emitWorldSound(worldPos, 'doorOpen');
    if (!this.ctx) return;

    const time = this.ctx.currentTime;
    this.createClick(time, 1500, volume);
    this.createClick(time + 0.05, 1200, volume * 0.8);
  }

  playDoorSlam(worldPos: Vector2, listenerPos: Vector2, velocity: number = 1.0, emitIndicator: boolean = true) {
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const velocityFactor = Math.min(1.0, Math.max(0.2, Math.abs(velocity) / 4.0));
    const volume = 0.4 * distanceFactor * velocityFactor;
    if (volume <= 0) return;
    if (emitIndicator) this.emitWorldSound(worldPos, 'doorSlam');
    if (!this.ctx || !this.noiseBuffer) return;

    const time = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(100, time);
    osc.frequency.exponentialRampToValueAtTime(40, time + 0.1);

    const oscEnv = this.ctx.createGain();
    oscEnv.gain.setValueAtTime(volume, time);
    oscEnv.gain.exponentialRampToValueAtTime(0.01, time + 0.1);

    osc.connect(oscEnv);
    this.connectOutput(oscEnv);

    osc.start(time);
    osc.stop(time + 0.1);

    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = this.noiseBuffer;

    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'highpass';
    noiseFilter.frequency.value = 800;

    const noiseEnv = this.ctx.createGain();
    noiseEnv.gain.setValueAtTime(volume * 0.5, time);
    noiseEnv.gain.exponentialRampToValueAtTime(0.01, time + 0.05);

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseEnv);
    this.connectOutput(noiseEnv);

    noiseSource.start(time);
    noiseSource.stop(time + 0.05);
  }

  playGlassCrack(worldPos: Vector2, listenerPos: Vector2, emitIndicator: boolean = true) {
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const volume = 0.3 * distanceFactor;
    if (volume <= 0) return;
    if (emitIndicator) this.emitWorldSound(worldPos, 'glassCrack');
    if (!this.ctx || !this.noiseBuffer) return;

    const time = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(5000 + Math.random() * 2000, time);

    const oscEnv = this.ctx.createGain();
    oscEnv.gain.setValueAtTime(volume, time);
    oscEnv.gain.exponentialRampToValueAtTime(0.001, time + 0.05);

    osc.connect(oscEnv);
    this.connectOutput(oscEnv);

    osc.start(time);
    osc.stop(time + 0.05);

    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = this.noiseBuffer;

    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'highpass';
    noiseFilter.frequency.value = 4000;

    const noiseEnv = this.ctx.createGain();
    noiseEnv.gain.setValueAtTime(volume, time);
    noiseEnv.gain.exponentialRampToValueAtTime(0.001, time + 0.08);

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseEnv);
    this.connectOutput(noiseEnv);

    noiseSource.start(time);
    noiseSource.stop(time + 0.08);
  }

  playGlassShatter(worldPos: Vector2, listenerPos: Vector2, emitIndicator: boolean = true) {
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const volume = 0.5 * distanceFactor;
    if (volume <= 0) return;
    if (emitIndicator) this.emitWorldSound(worldPos, 'glassShatter');
    if (!this.ctx || !this.noiseBuffer) return;

    const time = this.ctx.currentTime;

    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = this.noiseBuffer;

    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'highpass';
    noiseFilter.frequency.value = 2000;

    const noiseEnv = this.ctx.createGain();
    noiseEnv.gain.setValueAtTime(volume, time);
    noiseEnv.gain.exponentialRampToValueAtTime(0.001, time + 0.3);

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseEnv);
    this.connectOutput(noiseEnv);

    noiseSource.start(time);
    noiseSource.stop(time + 0.3);

    for (let i = 0; i < 5; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(4000 + Math.random() * 3000, time);

      const noteDelay = Math.random() * 0.1;
      const oscEnv = this.ctx.createGain();
      oscEnv.gain.setValueAtTime(0, time);
      oscEnv.gain.setValueAtTime(volume * 0.4, time + noteDelay);
      oscEnv.gain.exponentialRampToValueAtTime(0.001, time + noteDelay + 0.1);

      osc.connect(oscEnv);
      this.connectOutput(oscEnv);

      osc.start(time + noteDelay);
      osc.stop(time + noteDelay + 0.1);
    }
  }

  playGlassBounce(
    worldPos: Vector2,
    listenerPos: Vector2,
    volumeMultiplier: number = 1,
    emitIndicator: boolean = true
  ) {
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const volume = 0.05 * distanceFactor * volumeMultiplier;
    if (volume <= 0) return;
    if (emitIndicator) this.emitWorldSound(worldPos, 'glassBounce');
    if (!this.ctx || !this.noiseBuffer) return;

    const time = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(6000 + Math.random() * 2000, time);

    const oscEnv = this.ctx.createGain();
    oscEnv.gain.setValueAtTime(volume, time);
    oscEnv.gain.exponentialRampToValueAtTime(0.001, time + 0.03);

    osc.connect(oscEnv);
    this.connectOutput(oscEnv);

    osc.start(time);
    osc.stop(time + 0.03);
  }

  playWallHit(worldPos: Vector2, listenerPos: Vector2, emitIndicator: boolean = true) {
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const volume = 0.25 * distanceFactor;
    if (volume <= 0) return;
    if (emitIndicator) this.emitWorldSound(worldPos, 'wallHit');
    if (!this.ctx || !this.noiseBuffer) return;

    const time = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(150 + Math.random() * 100, time);

    const oscEnv = this.ctx.createGain();
    oscEnv.gain.setValueAtTime(volume, time);
    oscEnv.gain.exponentialRampToValueAtTime(0.01, time + 0.05);

    osc.connect(oscEnv);
    this.connectOutput(oscEnv);

    osc.start(time);
    osc.stop(time + 0.05);

    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = this.noiseBuffer;

    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'highpass';
    noiseFilter.frequency.value = 1500;

    const noiseEnv = this.ctx.createGain();
    noiseEnv.gain.setValueAtTime(volume * 0.8, time);
    noiseEnv.gain.exponentialRampToValueAtTime(0.01, time + 0.08);

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseEnv);
    this.connectOutput(noiseEnv);

    noiseSource.start(time);
    noiseSource.stop(time + 0.08);
  }

  playFleshImpact(worldPos: Vector2, listenerPos: Vector2, emitIndicator: boolean = true) {
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const volume = 0.35 * distanceFactor;
    if (volume <= 0) return;
    if (emitIndicator) this.emitWorldSound(worldPos, 'fleshImpact');
    if (!this.ctx || !this.noiseBuffer) return;

    const time = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(90 + Math.random() * 30, time);
    osc.frequency.exponentialRampToValueAtTime(45, time + 0.09);

    const oscEnv = this.ctx.createGain();
    oscEnv.gain.setValueAtTime(volume, time);
    oscEnv.gain.exponentialRampToValueAtTime(0.01, time + 0.11);

    osc.connect(oscEnv);
    this.connectOutput(oscEnv);

    osc.start(time);
    osc.stop(time + 0.11);

    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = this.noiseBuffer;

    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.setValueAtTime(400 + Math.random() * 150, time);

    const noiseEnv = this.ctx.createGain();
    noiseEnv.gain.setValueAtTime(volume * 0.7, time);
    noiseEnv.gain.exponentialRampToValueAtTime(0.01, time + 0.09);

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseEnv);
    this.connectOutput(noiseEnv);

    noiseSource.start(time);
    noiseSource.stop(time + 0.09);
  }

  private playNoiseBurst(
    startTime: number,
    duration: number,
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    gainPeak: number
  ) {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, startTime);
    filter.Q.setValueAtTime(q, startTime);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.0015);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    src.connect(filter);
    filter.connect(gain);
    this.connectOutput(gain);
    const offset = Math.random() * Math.max(0, this.noiseBuffer.duration - duration - 0.05);
    src.start(startTime, offset, duration + 0.01);
    src.stop(startTime + duration + 0.01);
  }

  private playToneDrop(
    startTime: number,
    duration: number,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    gainPeak: number
  ) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + duration);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.0015);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    this.connectOutput(gain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  playDecoy(pos: Vector2, listener: Vector2) {
    const gain = this.distanceFactor(pos, listener) * 0.1;
    if (gain <= 0) return;
    this.emitWorldSound(pos, 'decoy');
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.playToneDrop(now, 0.085, 'sine', 1150, 1520, gain);
    this.playToneDrop(now + 0.115, 0.13, 'sine', 1520, 1190, gain * 0.8);
  }

  playRestraint() {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    this.playNoiseBurst(now, 0.045, 'bandpass', 1600, 1.4, 0.09);
    this.playNoiseBurst(now + 0.08, 0.04, 'bandpass', 2600, 1.8, 0.12);
    this.playToneDrop(now + 0.08, 0.06, 'triangle', 700, 420, 0.035);
  }

  playHitmarker(isKill: boolean = false) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    if (!isKill) {
      // MW2019-style crisp, dry "tk" snap with subtle per-shot variation for spray fire
      const j = 0.94 + Math.random() * 0.12;
      this.playNoiseBurst(now, 0.022, 'bandpass', 2600 * j, 2.4, 0.24);
      this.playNoiseBurst(now, 0.012, 'highpass', 4800 * j, 0.8, 0.11);
      this.playToneDrop(now, 0.022, 'triangle', 1350 * j, 420 * j, 0.1);
      return;
    }

    // MW2019-style two-part kill confirm ("tk-CHK" + tight low-end punch)
    const j = 0.96 + Math.random() * 0.08;
    this.playNoiseBurst(now, 0.032, 'bandpass', 2100 * j, 1.8, 0.28);
    this.playToneDrop(now, 0.028, 'triangle', 1550 * j, 360 * j, 0.14);
    this.playToneDrop(now, 0.11, 'sine', 185 * j, 48, 0.26);

    const confirmAt = now + 0.028;
    this.playNoiseBurst(confirmAt, 0.055, 'bandpass', 1550 * j, 1.4, 0.3);
    this.playNoiseBurst(confirmAt, 0.028, 'bandpass', 3600 * j, 2.6, 0.22);
    this.playToneDrop(confirmAt, 0.032, 'sine', 2200 * j, 1480 * j, 0.07);
  }

  playPlayerHurt() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.12);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(filter);
    filter.connect(gain);
    this.connectOutput(gain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playMedkitPickup() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [
      { freq: 523.25, delay: 0.0, dur: 0.12 },
      { freq: 659.25, delay: 0.06, dur: 0.16 },
      { freq: 783.99, delay: 0.12, dur: 0.22 },
    ];
    for (const n of notes) {
      const start = now + n.delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, start);
      gain.gain.setValueAtTime(0.11, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + n.dur);
      osc.connect(gain);
      this.connectOutput(gain);
      osc.start(start);
      osc.stop(start + n.dur);
    }
  }

  playExtract() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [
      { freq: 587.33, delay: 0.0, dur: 0.18 },
      { freq: 880.0, delay: 0.11, dur: 0.28 },
    ];
    for (const n of notes) {
      const start = now + n.delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.freq, start);
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + n.dur);
      osc.connect(gain);
      this.connectOutput(gain);
      osc.start(start);
      osc.stop(start + n.dur);
    }
  }

  playGameOver() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [
      { freq: 220, delay: 0.0, dur: 0.25 },
      { freq: 164.81, delay: 0.18, dur: 0.45 },
    ];
    for (const n of notes) {
      const start = now + n.delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 480;
      osc.frequency.setValueAtTime(n.freq, start);
      gain.gain.setValueAtTime(0.12, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + n.dur);
      osc.connect(filter);
      filter.connect(gain);
      this.connectOutput(gain);
      osc.start(start);
      osc.stop(start + n.dur);
    }
  }
}

export const soundSystem = new SoundSystem();
