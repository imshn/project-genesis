import { useEffect, useRef } from 'react';
import { dismissTip, TIPS, useTips } from '../state/tips.ts';
import { useGenesis } from '../state/store.ts';

/** The current tutorial hint, bottom centre. */
export function TipToast() {
  const current = useTips((s) => s.current);
  const screen = useGenesis((s) => s.screen);
  const first = useRef(true);
  useEffect(() => {
    // A hint belongs to the screen it was shown on.
    if (first.current) first.current = false;
    else if (useTips.getState().current) dismissTip();
  }, [screen]);
  if (!current) return null;
  return (
    <div className="tip" role="status" data-testid="tip" key={current}>
      <span className="tip-mark" />
      <p>{TIPS[current]}</p>
      <button className="ghost small" onClick={dismissTip} data-testid="tip-dismiss" aria-label="Dismiss hint">
        ✕
      </button>
    </div>
  );
}
