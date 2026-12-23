import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { RunStats } from '../../engine/EventBus';
import { ExtractionBonuses } from '../ExtractionBonuses';
import { RunOverlay } from '../RunOverlay';

const stats: RunStats = {
  floor: 1, cashCollected: 400, cashTotal: 400, bankedCash: 600, timesSpotted: 0,
  shotsFired: 0, shotsHit: 0, enemiesKilled: 0, enemiesTotal: 12, runTime: 90,
};

function results(outcome: 'extracted' | 'dead', changes: Partial<RunStats> = {}) {
  return renderToStaticMarkup(
    <RunOverlay outcome={outcome} seed={0} stats={{ ...stats, ...changes }} onNextFloor={() => {}} onNewRun={() => {}} />
  );
}

describe('Floor report', () => {
  it('previews eligibility and makes lost bonuses clear on pause', () => {
    const view = renderToStaticMarkup(<ExtractionBonuses stats={{ ...stats, cashCollected: 200, timesSpotted: 1 }} />);
    expect(view).toContain('Spotted');
    expect(view).toContain('+25%');
    expect(view).not.toContain('+$');
  });

  it('shows both awards and distinguishes no shots from all misses', () => {
    const view = results('extracted');
    expect(view).toContain('Deposited $600');
    expect(view.match(/\+\$100/g)).toHaveLength(2);
    expect(view).toContain('No shots');
    expect(results('extracted', { shotsFired: 4 })).toContain('>0%<');
  });

  it('never presents prospective awards as paid on death or an empty exit', () => {
    const lost = results('dead', { bankedCash: 0 });
    expect(lost).toContain('Dropped $400');
    expect(lost).not.toContain('extraction-bonuses');
    const empty = results('extracted', { cashCollected: 0, bankedCash: 0 });
    expect(empty).toContain('Left without cash');
    expect(empty).not.toContain('extraction-bonuses');
  });
});
