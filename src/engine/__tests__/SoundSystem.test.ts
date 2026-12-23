import { afterEach, describe, expect, it, vi } from 'vitest';
import { eventBus } from '../EventBus';
import { SOUND_LOUDNESS, SoundSystem } from '../SoundSystem';
import { SoundIndicator } from '../SoundIndicator';
import { Vector2 } from '../Vector2';

const listener = new Vector2(0, 0);
const source = new Vector2(180, 40);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('World sound cues', () => {
  it('preserves gameplay feedback when Web Audio is unavailable or blocked', () => {
    const sound = new SoundSystem();
    vi.stubGlobal('window', {});
    expect(() => sound.init()).not.toThrow();
    vi.stubGlobal('window', {
      AudioContext: class {
        constructor() { throw new DOMException('Audio blocked'); }
      },
    });
    expect(() => sound.init()).not.toThrow();
    const events = vi.fn();
    const unbind = eventBus.on('sound:played', events);
    sound.playGunshot(source, listener);
    sound.playFootstep(source, listener, true, 'enemy');
    sound.playDoorOpen(source, listener);
    sound.playDoorSlam(source, listener);
    sound.playEmptyMag(source, listener);
    sound.playGlassCrack(source, listener);
    sound.playGlassShatter(source, listener);
    sound.playGlassBounce(source, listener);
    sound.playCasingBounce(source, listener);
    sound.playDebrisBounce(source, listener);
    sound.playFleshImpact(source, listener);
    sound.playWallHit(source, listener);
    sound.playDecoy(source, listener);
    unbind();
    expect(events.mock.calls.map(([data]) => data.type)).toEqual([
      'gunshot', 'enemyFootstep', 'doorOpen', 'doorSlam', 'emptyMag',
      'glassCrack', 'glassShatter', 'glassBounce', 'casingBounce',
      'debrisBounce', 'fleshImpact', 'wallHit', 'decoy',
    ]);
    expect(events).toHaveBeenCalledWith({
      type: 'enemyFootstep', pos: source, loudness: SOUND_LOUDNESS.enemyFootstep, delay: 0,
    });
  });

  it('keeps out-of-range sounds, zero-energy impacts and self noise out of the fog', () => {
    const sound = new SoundSystem();
    const events = vi.fn();
    const unbind = eventBus.on('sound:played', events);
    sound.playDoorOpen(new Vector2(500, 0), listener);
    sound.playGunshot(source, listener, false);
    sound.playCasingBounce(source, listener, 0);
    sound.playFootstep(source, listener, false);
    sound.playMagDrop(source, listener, 0.35, false);
    sound.playMagDrop(new Vector2(600, 0), listener);
    unbind();
    expect(events).not.toHaveBeenCalled();
  });

  it('keeps the original drop position and three delay offsets without audio', () => {
    const sound = new SoundSystem();
    const events = vi.fn();
    const unbind = eventBus.on('sound:played', events);
    const pos = source.clone();
    sound.playMagDrop(pos, listener, 0.4);
    pos.x += 100;
    unbind();
    expect(events).toHaveBeenCalledTimes(3);
    for (const [index, [event]] of events.mock.calls.entries()) {
      expect(event.pos).toEqual(source);
      expect(event.type).toBe(index === 0 ? 'magDrop' : 'magDropBounce');
      expect(event.delay).toBeCloseTo([0.4, 0.58, 0.68][index]);
    }
  });

  it('does not erase a newly due flash during the same update that creates it', () => {
    const indicator = new SoundIndicator();
    indicator.spawn(source, 0.18, 'magDrop', 0.4);
    indicator.update(0.4);
    expect(indicator.flashes).toHaveLength(1);
    expect(indicator.flashes[0].timer).toBeCloseTo(indicator.flashes[0].duration);
    indicator.spawn(source, 0.18, 'magDrop', 0.02);
    indicator.update(0.04);
    expect(indicator.flashes[1].timer).toBeCloseTo(indicator.flashes[1].duration - 0.02);
    indicator.update(1);
    expect(indicator.flashes).toHaveLength(0);
  });
});
