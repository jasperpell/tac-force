import { useEffect, useState } from 'react';
import { Eye, EyeOff, TriangleAlert } from 'lucide-react';
import { eventBus } from '../engine/EventBus';
import './StealthStatus.css';

export function StealthStatus({ sightings }: { sightings: number }) {
  const [exposure, setExposure] = useState(0);
  useEffect(() => eventBus.on('game:exposureChanged', setExposure), []);

  const confirmed = exposure === 100;
  const observed = exposure > 0;
  const state = confirmed ? 'spotted' : observed ? 'exposed' : sightings ? 'seen' : 'unseen';
  const Icon = confirmed ? TriangleAlert : observed ? Eye : EyeOff;
  const label = confirmed ? 'Spotted' : observed ? 'In sight' : sightings ? `Seen ×${sightings}` : 'Unseen';

  return (
    <div className={`stealth-status ${state}`}>
      <Icon size={14} aria-hidden="true" />
      <span role="status">{label}</span>
      {observed && (
        <span
          className="exposure-track"
          role="meter"
          aria-label="Guard detection"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={exposure}
        >
          <span style={{ transform: `scaleX(${exposure / 100})` }} />
        </span>
      )}
    </div>
  );
}
