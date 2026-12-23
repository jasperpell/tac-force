import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { RunStats } from '../../engine/EventBus';
import { ExtractionBonuses } from '../ExtractionBonuses';
import { RunOverlay } from '../RunOverlay';
import { RunSummary } from '../RunSummary';

const stats: RunStats = {
  floor: 1, cashCollected: 400, cashTotal: 400, bankedCash: 600, timesSpotted: 0,
  shotsFired: 0, shotsHit: 0, enemiesKilled: 0, enemiesTotal: 12, runTime: 90,
};

function results(outcome: 'extracted' | 'dead', changes: Partial<RunStats> = {}) {
  return renderToStaticMarkup(
    <RunOverlay
      outcome={outcome} seed={0} stats={{ ...stats, ...changes }} onNextFloor={() => {}} onNewRun={() => {}}
      savedRun={null} onSave={() => null} onResumeSaved={() => null}
    />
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

  it('keeps an extraction safe from an immediate restart and offers the report on either outcome', () => {
    const extracted = results('extracted');
    expect(extracted).toContain('Next Floor');
    expect(extracted).toContain('Run report');
    expect(extracted).not.toContain('New Run');
    const lost = results('dead');
    expect(lost).toContain('Run report');
    expect(lost).toContain('Retry from Floor 1');
  });

  it('shows the bank, active time and lost cash separately in the full report', () => {
    const current = { ...stats, floor: 2, runTime: 30 };
    const view = renderToStaticMarkup(
      <RunSummary previous={[stats]} current={current} outcome="dead" finished={false} />
    );
    expect(view).toContain('$600 banked');
    expect(view).toContain('Lost $400 on Floor 2.');
    expect(view).toContain('2:00.00');
    expect(view).toContain('No shots');
    expect(view.indexOf('KIA')).toBeLessThan(view.indexOf('>Sweep<'));
  });

  it('reports subdued guards separately from kills in both views', () => {
    const current = { ...stats, floor: 2, enemiesSubdued: 3 };
    const floor = results('extracted', current);
    expect(floor).toContain('>Subdued<');
    expect(floor).toContain('>3<');
    expect(floor).toContain('>Kills</div><div class="run-stat-value">0<');
    const report = renderToStaticMarkup(
      <RunSummary previous={[{ ...stats, enemiesSubdued: 2 }]} current={current} outcome="extracted" finished />
    );
    expect(report).toContain('<dt>Guards subdued</dt><dd>5</dd>');
    expect(report).toContain('<dt>Kills</dt><dd>0</dd>');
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
