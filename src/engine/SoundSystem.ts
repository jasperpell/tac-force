export class SoundSystem {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  init() {
    if (this.ctx) return;
    this.ctx = new window.AudioContext();
    this.createNoiseBuffer();
  }

  resume() {
    if (this.ctx?.state === 'suspended') {
      this.ctx.resume();
    }
  }

  private createNoiseBuffer() {
    if (!this.ctx) return;
    const bufferSize = this.ctx.sampleRate * 2; // 2 seconds of noise
    this.noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const output = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] = Math.random() * 2 - 1;
    }
  }

  playGunshot(distance: number = 0) {
    if (!this.ctx || !this.noiseBuffer) return;
    
    // Attenuate volume based on distance
    const distanceFactor = Math.max(0, 1 - distance / 1000);
    const volume = 0.5 * distanceFactor;

    if (volume <= 0) return;

    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = this.noiseBuffer;

    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.value = 1000;

    const noiseEnvelope = this.ctx.createGain();
    noiseEnvelope.gain.setValueAtTime(volume, this.ctx.currentTime);
    noiseEnvelope.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.2);

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseEnvelope);
    noiseEnvelope.connect(this.ctx.destination);

    noiseSource.start();
    noiseSource.stop(this.ctx.currentTime + 0.2);
  }

  playFootstep(distance: number = 0) {
    if (!this.ctx || !this.noiseBuffer) return;

    const distanceFactor = Math.max(0, 1 - distance / 500);
    const volume = 0.1 * distanceFactor;

    if (volume <= 0) return;

    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = this.noiseBuffer;

    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.value = 400; // Muffled tap

    const noiseEnvelope = this.ctx.createGain();
    noiseEnvelope.gain.setValueAtTime(volume, this.ctx.currentTime);
    noiseEnvelope.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.05);

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseEnvelope);
    noiseEnvelope.connect(this.ctx.destination);

    noiseSource.start();
    noiseSource.stop(this.ctx.currentTime + 0.05);
  }

  playEmptyMag() {
    if (!this.ctx) return;
    
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(800, this.ctx.currentTime);
    
    const gainNode = this.ctx.createGain();
    gainNode.gain.setValueAtTime(0.3, this.ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.1);
    
    osc.connect(gainNode);
    gainNode.connect(this.ctx.destination);
    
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
    noiseEnvelope.connect(this.ctx.destination);

    noiseSource.start(time);
    noiseSource.stop(time + 0.015);
  }

  playAimDownSights() {
    if (!this.ctx) return;
    const time = this.ctx.currentTime;
    // "Click-clack" going in (deeper and slower)
    this.createClick(time, 800, 0.15);
    this.createClick(time + 0.1, 1200, 0.15);
  }

  playAimUpSights() {
    if (!this.ctx) return;
    const time = this.ctx.currentTime;
    // "Click-clack" going out
    this.createClick(time, 1000, 0.1);
    this.createClick(time + 0.1, 600, 0.1);
  }
}

export const soundSystem = new SoundSystem();
