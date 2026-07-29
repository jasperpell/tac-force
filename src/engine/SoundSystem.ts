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
    const distanceFactor = Math.max(0, 1 - distance / 500);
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



  playEmptyMag(distance: number = 0) {
    if (!this.ctx) return;
    const distanceFactor = Math.max(0, 1 - distance / 500);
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
    // "Click-clack" going in (deeper and slower)
    this.createClick(time, 800, 0.15 * distanceFactor);
    this.createClick(time + 0.1, 1200, 0.15 * distanceFactor);
  }

  playAimUpSights(distance: number = 0) {
    if (!this.ctx) return;
    const time = this.ctx.currentTime;
    const distanceFactor = Math.max(0, 1 - distance / 500);
    if (distanceFactor <= 0) return;
    // "Click-clack" going out
    this.createClick(time, 1000, 0.1 * distanceFactor);
    this.createClick(time + 0.1, 600, 0.1 * distanceFactor);
  }

  playCashPickup(volume: number = 0.5) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // C6 -> E6 'cha-ching' sound
    const notes = [
      { freq: 1046.50, delay: 0.0, dur: 0.15 },  // C6
      { freq: 1318.51, delay: 0.05, dur: 0.18 }, // E6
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

  playFootstep() {
    if (!this.ctx || !this.noiseBuffer) return;

    const time = this.ctx.currentTime;
    const volume = 0.09 + Math.random() * 0.025;

    // A brief, filtered noise burst gives the boot a soft contact texture.
    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = this.noiseBuffer;

    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.setValueAtTime(550 + Math.random() * 180, time);

    const noiseEnvelope = this.ctx.createGain();
    noiseEnvelope.gain.setValueAtTime(volume, time);
    noiseEnvelope.gain.exponentialRampToValueAtTime(0.001, time + 0.075);

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseEnvelope);
    noiseEnvelope.connect(this.ctx.destination);
    noiseSource.start(time);
    noiseSource.stop(time + 0.075);

    // A low, short thump adds the weight of the footfall.
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115 + Math.random() * 20, time);
    osc.frequency.exponentialRampToValueAtTime(55, time + 0.07);

    const oscEnvelope = this.ctx.createGain();
    oscEnvelope.gain.setValueAtTime(volume * 0.6, time);
    oscEnvelope.gain.exponentialRampToValueAtTime(0.001, time + 0.07);

    osc.connect(oscEnvelope);
    oscEnvelope.connect(this.ctx.destination);
    osc.start(time);
    osc.stop(time + 0.07);
  }

  playMagDrop(distance: number = 0, delay: number = 0) {
    if (!this.ctx || !this.noiseBuffer) return;
    const time = this.ctx.currentTime + delay;
    const distanceFactor = Math.max(0, 1 - distance / 500);
    if (distanceFactor <= 0) return;
    
    const playThud = (t: number, freq: number, vol: number, dur: number) => {
      const finalVol = vol * distanceFactor;
      if (finalVol <= 0) return;
      // Noise component for texture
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

      // Oscillator component for body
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

    // First heavy thud
    playThud(time, 300, 0.4, 0.15);
    
    // Two smaller thuds (bouncing)
    playThud(time + 0.18, 400, 0.15, 0.08);
    playThud(time + 0.28, 450, 0.05, 0.05);
  }


  playCasingBounce(distance: number = 0, volumeMultiplier: number = 1) {
    if (!this.ctx || !this.noiseBuffer) return;
    
    // Attenuate volume based on distance
    const distanceFactor = Math.max(0, 1 - distance / 500);
    const volume = 0.03 * distanceFactor * volumeMultiplier;

    if (volume <= 0) return;

    const time = this.ctx.currentTime;
    
    // A quick metallic "tink"
    // Use a high-frequency oscillator for the metallic ring
    const osc = this.ctx.createOscillator();
    osc.type = 'sine'; // Sine or triangle for clear ring
    
    // Slight randomization in frequency so they don't all sound exactly identical
    const baseFreq = 4000 + Math.random() * 1000;
    osc.frequency.setValueAtTime(baseFreq, time);
    
    const oscEnv = this.ctx.createGain();
    oscEnv.gain.setValueAtTime(volume, time);
    // Very quick decay
    oscEnv.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
    
    osc.connect(oscEnv);
    oscEnv.connect(this.ctx.destination);
    
    osc.start(time);
    osc.stop(time + 0.05);

    // Adding a tiny bit of high-frequency noise for the "click" part of the impact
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
  }

  playDebrisBounce(distance: number = 0, volumeMultiplier: number = 1) {
    if (!this.ctx || !this.noiseBuffer) return;
    
    const distanceFactor = Math.max(0, 1 - distance / 500);
    const volume = 0.05 * distanceFactor * volumeMultiplier;

    if (volume <= 0) return;

    const time = this.ctx.currentTime;
    
    // A duller "clack" or "thud" for debris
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
  }

  playDoorOpen(distance: number = 0) {
    if (!this.ctx) return;
    const distanceFactor = Math.max(0, 1 - distance / 500);
    const volume = 0.2 * distanceFactor;
    if (volume <= 0) return;
    
    const time = this.ctx.currentTime;
    this.createClick(time, 1500, volume);
    this.createClick(time + 0.05, 1200, volume * 0.8);
  }

  playDoorSlam(distance: number = 0, velocity: number = 1.0) {
    if (!this.ctx || !this.noiseBuffer) return;
    const distanceFactor = Math.max(0, 1 - distance / 500);
    // Scale volume by velocity (cap at 6.0 rad/s)
    const velocityFactor = Math.min(1.0, Math.max(0.2, Math.abs(velocity) / 4.0));
    const volume = 0.4 * distanceFactor * velocityFactor;
    if (volume <= 0) return;
    
    const time = this.ctx.currentTime;
    
    // Heavy thud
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
    
    // Noise for latch click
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
  }

  playGlassCrack(distance: number = 0) {
    if (!this.ctx || !this.noiseBuffer) return;
    const distanceFactor = Math.max(0, 1 - distance / 500);
    const volume = 0.3 * distanceFactor;
    if (volume <= 0) return;

    const time = this.ctx.currentTime;
    
    // High pitched sharp tink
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
    
    // High-pass noise for the crackling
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
  }

  playGlassShatter(distance: number = 0) {
    if (!this.ctx || !this.noiseBuffer) return;
    const distanceFactor = Math.max(0, 1 - distance / 500);
    const volume = 0.5 * distanceFactor;
    if (volume <= 0) return;

    const time = this.ctx.currentTime;

    // A loud burst of high frequency noise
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

    // Multiple overlapping tinks
    for (let i = 0; i < 5; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(4000 + Math.random() * 3000, time);
      
      const delay = Math.random() * 0.1;
      const oscEnv = this.ctx.createGain();
      oscEnv.gain.setValueAtTime(0, time);
      oscEnv.gain.setValueAtTime(volume * 0.4, time + delay);
      oscEnv.gain.exponentialRampToValueAtTime(0.001, time + delay + 0.1);
      
      osc.connect(oscEnv);
      oscEnv.connect(this.ctx.destination);
      
      osc.start(time + delay);
      osc.stop(time + delay + 0.1);
    }
  }

  playGlassBounce(distance: number = 0, volumeMultiplier: number = 1) {
    if (!this.ctx || !this.noiseBuffer) return;
    const distanceFactor = Math.max(0, 1 - distance / 500);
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
  }

  playWallHit(distance: number = 0) {
    if (!this.ctx || !this.noiseBuffer) return;
    const distanceFactor = Math.max(0, 1 - distance / 500);
    const volume = 0.25 * distanceFactor;
    if (volume <= 0) return;

    const time = this.ctx.currentTime;
    
    // A sharp dull thud for wall impact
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

    // Some noise for the crack/impact crunch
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
  }

  playFleshImpact(distance: number = 0) {
    if (!this.ctx || !this.noiseBuffer) return;
    const distanceFactor = Math.max(0, 1 - distance / 500);
    const volume = 0.35 * distanceFactor;
    if (volume <= 0) return;

    const time = this.ctx.currentTime;

    // Low, soft thump for the meaty impact.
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

    // Muffled, wet noise burst - heavily low-passed so it sounds fleshy rather
    // than a hard/sharp wall crack.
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
  }
}

export const soundSystem = new SoundSystem();
