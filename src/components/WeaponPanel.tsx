import type { CSSProperties, Ref } from 'react';
import { DEFAULT_KEYS, keyLabel } from '../engine/Keybindings';
import type { Keybindings } from '../engine/Keybindings';

interface WeaponPanelProps {
  ref: Ref<HTMLDivElement>;
  slot: 1 | 2;
  keys?: Keybindings;
  active: boolean;
  icon: string;
  name: string;
  mode: string;
  rounds: { ammo: number; maxAmmo: number; reserve: number };
  reloadSeconds: number;
  backupAvailable: boolean;
}

export function WeaponPanel({
  ref, slot, keys = DEFAULT_KEYS, active, icon, name, mode, rounds, reloadSeconds, backupAvailable,
}: WeaponPanelProps) {
  const { ammo, maxAmmo, reserve } = rounds;
  const reloading = active && reloadSeconds > 0;
  const fill = Math.min(maxAmmo, reloading ? ammo + reserve : ammo) / maxAmmo;
  const low = ammo < maxAmmo / 4;
  const tone = reloading ? 'reloading' : ammo === 0 ? 'ammo-empty' : low ? 'ammo-low' : '';

  const slotKey = keyLabel(slot === 1 ? keys.rifle : keys.pistol);
  const switchKey = keyLabel(slot === 1 ? keys.pistol : keys.rifle);
  let status = mode;
  if (reloading) status = 'Reloading';
  else if (ammo === 0 && reserve === 0) {
    status = backupAvailable ? `Empty · ${switchKey} Switch` : 'No ammo';
  } else if (reserve === 0) status = 'Last mag';
  else if (low) status = `${keyLabel(keys.reload)} Reload`;

  return (
    <div className={active ? 'weapon-primary' : 'weapon-secondary'}>
      <div
        ref={ref}
        className={`weapon-box ${active ? '' : 'small'} ${tone}`.trim()}
        role="group"
        aria-label={`${name}, ${ammo} loaded, ${reserve} in reserve${active ? ', ' + status : ''}`}
        style={{
          '--ammo-percent': fill,
          '--reload-duration': reloading ? `${reloadSeconds}s` : '0.12s',
        } as CSSProperties}
      >
        <div className="weapon-box-border-top"><div className="edge-fill" /></div>
        <div className="weapon-box-border-left"><div className="edge-fill" /></div>
        <img src={icon} alt="" className="weapon-icon" />
        {active && <div className="weapon-status">{status}</div>}
        <div className="weapon-box-bottom-edge">
          <div className="edge-left"><div className="edge-fill" /></div>
          <div className="ammo-count">
            <strong>{ammo}</strong>
            <span className="ammo-reserve">/ {reserve}</span>
          </div>
          <div className="edge-mid"><div className="edge-fill" /></div>
          <div className="weapon-name">{name}</div>
          <div className="edge-right"><div className="edge-fill" /></div>
        </div>
        <div className="weapon-box-right-edge">
          <div className="edge-top"><div className="edge-fill" /></div>
          <div className={slotKey === 'Space' ? 'keybind-number wide-key' : 'keybind-number'}>{slotKey}</div>
          <div className="edge-bottom"><div className="edge-fill" /></div>
        </div>
      </div>
    </div>
  );
}
