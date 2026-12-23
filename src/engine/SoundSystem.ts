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

  init() {
    if (this.ctx) return;
    this.ctx = new window.AudioContext();
    this.createNoiseBuffer();
  }

  resume() {
    void this.ctx?.resume();
  }

  suspend() {
    void this.ctx?.suspend();
  }

  dispose() {
    void this.ctx?.close();
    this.ctx = null;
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
    if (!this.ctx || !this.noiseBuffer) return;

    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const isPistol = profile === 'pistol';
    const volume = (isPistol ? 0.42 : 0.5) * distanceFactor;
    if (volume <= 0) return;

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
    noiseEnvelope.connect(this.ctx.destination);

    noiseSource.start();
    noiseSource.stop(this.ctx.currentTime + decay);

    if (emitIndicator) this.emitWorldSound(worldPos, 'gunshot');
  }

  playEmptyMag(worldPos: Vector2, listenerPos: Vector2, emitIndicator: boolean = true) {
    if (!this.ctx) return;
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const volume = 0.3 * distanceFactor;
    if (volume <= 0) return;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(800, this.ctx.currentTime);

    const gainNode = this.ctx.createGain();
    gainNode.gain.setValueAtTime(volume, this.ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.1);

    osc.connect(gainNode);
    gainNode.connect(this.ctx.destination);

    osc.start();
    osc.stop(this.ctx.currentTime + 0.1);

    if (emitIndicator) this.emitWorldSound(worldPos, 'emptyMag');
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
    noiseEnvelope.connect(this.ctx.destination);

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
      gain.connect(this.ctx!.destination);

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
    if (!this.ctx || !this.noiseBuffer) return;

    const isEnemy = profile === 'enemy';
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const baseVolume = isEnemy
      ? 0.035 + Math.random() * 0.01
      : 0.09 + Math.random() * 0.025;
    const volume = baseVolume * distanceFactor;
    if (volume <= 0) return;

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
    noiseEnvelope.connect(this.ctx.destination);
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
    oscEnvelope.connect(this.ctx.destination);
    osc.start(time);
    osc.stop(time + (isEnemy ? 0.055 : 0.07));

    if (emitIndicator) {
      this.emitWorldSound(worldPos, isEnemy ? 'enemyFootstep' : 'footstep');
    }
  }

  playMagDrop(
    worldPos: Vector2,
    listenerPos: Vector2,
    delay: number = 0,
    emitIndicator: boolean = true
  ) {
    if (!this.ctx || !this.noiseBuffer) return;
    const time = this.ctx.currentTime + delay;
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    if (distanceFactor <= 0) return;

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
      noiseEnv.connect(this.ctx!.destination);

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
      oscEnv.connect(this.ctx!.destination);

      osc.start(t);
      osc.stop(t + dur);
    };

    playThud(time, 300, 0.4, 0.15);
    playThud(time + 0.18, 400, 0.15, 0.08);
    playThud(time + 0.28, 450, 0.05, 0.05);

    if (emitIndicator) {
      this.emitWorldSound(worldPos, 'magDrop', delay);
      this.emitWorldSound(worldPos, 'magDropBounce', delay + 0.18);
      this.emitWorldSound(worldPos, 'magDropBounce', delay + 0.28);
    }
  }

  playCasingBounce(
    worldPos: Vector2,
    listenerPos: Vector2,
    volumeMultiplier: number = 1,
    emitIndicator: boolean = true
  ) {
    if (!this.ctx || !this.noiseBuffer) return;

    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const volume = 0.03 * distanceFactor * volumeMultiplier;
    if (volume <= 0) return;

    const time = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const baseFreq = 4000 + Math.random() * 1000;
    osc.frequency.setValueAtTime(baseFreq, time);

    const oscEnv = this.ctx.createGain();
    oscEnv.gain.setValueAtTime(volume, time);
    oscEnv.gain.exponentialRampToValueAtTime(0.001, time + 0.05);

    osc.connect(oscEnv);
    oscEnv.connect(this.ctx.destination);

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
    noiseEnv.connect(this.ctx.destination);

    noiseSource.start(time);
    noiseSource.stop(time + 0.02);

    if (emitIndicator) this.emitWorldSound(worldPos, 'casingBounce');
  }

  playDebrisBounce(
    worldPos: Vector2,
    listenerPos: Vector2,
    volumeMultiplier: number = 1,
    emitIndicator: boolean = true
  ) {
    if (!this.ctx || !this.noiseBuffer) return;

    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const volume = 0.05 * distanceFactor * volumeMultiplier;
    if (volume <= 0) return;

    const time = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const baseFreq = 300 + Math.random() * 200;
    osc.frequency.setValueAtTime(baseFreq, time);

    const oscEnv = this.ctx.createGain();
    oscEnv.gain.setValueAtTime(volume, time);
    oscEnv.gain.exponentialRampToValueAtTime(0.001, time + 0.03);

    osc.connect(oscEnv);
    oscEnv.connect(this.ctx.destination);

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
    noiseEnv.connect(this.ctx.destination);

    noiseSource.start(time);
    noiseSource.stop(time + 0.04);

    if (emitIndicator) this.emitWorldSound(worldPos, 'debrisBounce');
  }

  playDoorOpen(worldPos: Vector2, listenerPos: Vector2, emitIndicator: boolean = true) {
    if (!this.ctx) return;
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const volume = 0.2 * distanceFactor;
    if (volume <= 0) return;

    const time = this.ctx.currentTime;
    this.createClick(time, 1500, volume);
    this.createClick(time + 0.05, 1200, volume * 0.8);

    if (emitIndicator) this.emitWorldSound(worldPos, 'doorOpen');
  }

  playDoorSlam(worldPos: Vector2, listenerPos: Vector2, velocity: number = 1.0, emitIndicator: boolean = true) {
    if (!this.ctx || !this.noiseBuffer) return;
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const velocityFactor = Math.min(1.0, Math.max(0.2, Math.abs(velocity) / 4.0));
    const volume = 0.4 * distanceFactor * velocityFactor;
    if (volume <= 0) return;

    const time = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(100, time);
    osc.frequency.exponentialRampToValueAtTime(40, time + 0.1);

    const oscEnv = this.ctx.createGain();
    oscEnv.gain.setValueAtTime(volume, time);
    oscEnv.gain.exponentialRampToValueAtTime(0.01, time + 0.1);

    osc.connect(oscEnv);
    oscEnv.connect(this.ctx.destination);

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
    noiseEnv.connect(this.ctx.destination);

    noiseSource.start(time);
    noiseSource.stop(time + 0.05);

    if (emitIndicator) this.emitWorldSound(worldPos, 'doorSlam');
  }

  playGlassCrack(worldPos: Vector2, listenerPos: Vector2, emitIndicator: boolean = true) {
    if (!this.ctx || !this.noiseBuffer) return;
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const volume = 0.3 * distanceFactor;
    if (volume <= 0) return;

    const time = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(5000 + Math.random() * 2000, time);

    const oscEnv = this.ctx.createGain();
    oscEnv.gain.setValueAtTime(volume, time);
    oscEnv.gain.exponentialRampToValueAtTime(0.001, time + 0.05);

    osc.connect(oscEnv);
    oscEnv.connect(this.ctx.destination);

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
    noiseEnv.connect(this.ctx.destination);

    noiseSource.start(time);
    noiseSource.stop(time + 0.08);

    if (emitIndicator) this.emitWorldSound(worldPos, 'glassCrack');
  }

  playGlassShatter(worldPos: Vector2, listenerPos: Vector2, emitIndicator: boolean = true) {
    if (!this.ctx || !this.noiseBuffer) return;
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const volume = 0.5 * distanceFactor;
    if (volume <= 0) return;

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
    noiseEnv.connect(this.ctx.destination);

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
      oscEnv.connect(this.ctx.destination);

      osc.start(time + noteDelay);
      osc.stop(time + noteDelay + 0.1);
    }

    if (emitIndicator) this.emitWorldSound(worldPos, 'glassShatter');
  }

  playGlassBounce(
    worldPos: Vector2,
    listenerPos: Vector2,
    volumeMultiplier: number = 1,
    emitIndicator: boolean = true
  ) {
    if (!this.ctx || !this.noiseBuffer) return;
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const volume = 0.05 * distanceFactor * volumeMultiplier;
    if (volume <= 0) return;

    const time = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(6000 + Math.random() * 2000, time);

    const oscEnv = this.ctx.createGain();
    oscEnv.gain.setValueAtTime(volume, time);
    oscEnv.gain.exponentialRampToValueAtTime(0.001, time + 0.03);

    osc.connect(oscEnv);
    oscEnv.connect(this.ctx.destination);

    osc.start(time);
    osc.stop(time + 0.03);

    if (emitIndicator) this.emitWorldSound(worldPos, 'glassBounce');
  }

  playWallHit(worldPos: Vector2, listenerPos: Vector2, emitIndicator: boolean = true) {
    if (!this.ctx || !this.noiseBuffer) return;
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const volume = 0.25 * distanceFactor;
    if (volume <= 0) return;

    const time = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(150 + Math.random() * 100, time);

    const oscEnv = this.ctx.createGain();
    oscEnv.gain.setValueAtTime(volume, time);
    oscEnv.gain.exponentialRampToValueAtTime(0.01, time + 0.05);

    osc.connect(oscEnv);
    oscEnv.connect(this.ctx.destination);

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
    noiseEnv.connect(this.ctx.destination);

    noiseSource.start(time);
    noiseSource.stop(time + 0.08);

    if (emitIndicator) this.emitWorldSound(worldPos, 'wallHit');
  }

  playFleshImpact(worldPos: Vector2, listenerPos: Vector2, emitIndicator: boolean = true) {
    if (!this.ctx || !this.noiseBuffer) return;
    const distanceFactor = this.distanceFactor(worldPos, listenerPos);
    const volume = 0.35 * distanceFactor;
    if (volume <= 0) return;

    const time = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(90 + Math.random() * 30, time);
    osc.frequency.exponentialRampToValueAtTime(45, time + 0.09);

    const oscEnv = this.ctx.createGain();
    oscEnv.gain.setValueAtTime(volume, time);
    oscEnv.gain.exponentialRampToValueAtTime(0.01, time + 0.11);

    osc.connect(oscEnv);
    oscEnv.connect(this.ctx.destination);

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
    noiseEnv.connect(this.ctx.destination);

    noiseSource.start(time);
    noiseSource.stop(time + 0.09);

    if (emitIndicator) this.emitWorldSound(worldPos, 'fleshImpact');
  }

  playHitmarker(isKill: boolean = false) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const tick = this.ctx.createOscillator();
    const tickGain = this.ctx.createGain();
    tick.type = 'triangle';
    tick.frequency.setValueAtTime(isKill ? 1850 : 2400, now);
    tickGain.gain.setValueAtTime(isKill ? 0.11 : 0.08, now);
    tickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    tick.connect(tickGain);
    tickGain.connect(this.ctx.destination);
    tick.start(now);
    tick.stop(now + 0.035);

    if (isKill) {
      const thud = this.ctx.createOscillator();
      const thudGain = this.ctx.createGain();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(160, now);
      thud.frequency.exponentialRampToValueAtTime(52, now + 0.14);
      thudGain.gain.setValueAtTime(0.18, now);
      thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      thud.connect(thudGain);
      thudGain.connect(this.ctx.destination);
      thud.start(now);
      thud.stop(now + 0.15);
    }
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
    gain.connect(this.ctx.destination);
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
      gain.connect(this.ctx.destination);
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
      gain.connect(this.ctx.destination);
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
      gain.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + n.dur);
    }
  }
}

export const soundSystem = new SoundSystem();
