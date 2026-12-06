import { dismissTip, TIPS, useTips } from '../state/tips.ts';

/** The current tutorial hint, bottom centre. */
export function TipToast() {
  const current = useTips((s) => s.current);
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
