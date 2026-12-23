import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WeaponPanel } from '../WeaponPanel';
import { DEFAULT_KEYS } from '../../engine/Keybindings';
import type { Keybindings } from '../../engine/Keybindings';

function renderPanel(
  ammo: number, reserve: number, reloadSeconds = 0, backupAvailable = true, keys?: Keybindings,
) {
  return renderToStaticMarkup(
    <WeaponPanel
      ref={null}
      active
      name="Assault Rifle"
      slot={1}
      keys={keys}
      icon="rifle.png"
      mode="auto"
      rounds={{ ammo, reserve, maxAmmo: 30 }}
      reloadSeconds={reloadSeconds}
      backupAvailable={backupAvailable}
    />
  );
}

describe('Weapon panel', () => {
  it('distinguishes loaded rounds from reserves', () => {
    const html = renderPanel(30, 120);
    expect(html).toContain('30 loaded, 120 in reserve');
    expect(html).toContain('<strong>30</strong>');
    expect(html).toContain('/ 120</span>');
  });

  it('previews a partial reload without adding rounds before it completes', () => {
    const html = renderPanel(3, 12, 2);
    expect(html).toContain('3 loaded, 12 in reserve, Reloading');
    expect(html).toContain('--ammo-percent:0.5');
    expect(html).not.toContain('R Reload');
  });

  it('uses assigned keys on the border and in low-ammo instructions', () => {
    const keys = { ...DEFAULT_KEYS, rifle: 'o', pistol: ' ', reload: 'f' };
    const low = renderPanel(3, 60, 0, true, keys);
    expect(low).toContain('F Reload');
    expect(low).toContain('class="keybind-number">O</div>');
    expect(renderPanel(0, 0, 0, true, keys)).toContain('Empty · Space Switch');
  });

  it('only recommends actions the player can take', () => {
    expect(renderPanel(4, 60)).toContain('R Reload');
    expect(renderPanel(4, 0)).toContain('Last mag');
    expect(renderPanel(0, 0)).toContain('Empty · 2 Switch');
    expect(renderPanel(0, 0, 0, false)).toContain('No ammo');
  });
});
