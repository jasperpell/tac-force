import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WeaponPanel } from '../WeaponPanel';

function renderPanel(ammo: number, reserve: number, reloadSeconds = 0, backupAvailable = true) {
  return renderToStaticMarkup(
    <WeaponPanel
      ref={null}
      active
      name="Assault Rifle"
      slot={1}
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

  it('only recommends actions the player can take', () => {
    expect(renderPanel(4, 60)).toContain('R Reload');
    expect(renderPanel(4, 0)).toContain('Last mag');
    expect(renderPanel(0, 0)).toContain('Empty · 2 Switch');
    expect(renderPanel(0, 0, 0, false)).toContain('No ammo');
  });
});
