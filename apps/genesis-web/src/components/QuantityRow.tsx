import { MODEL_KIND_DESCRIPTIONS, formatNumber, type ModelKind, type Quantity } from '@genesis/core';

export function KindBadge({ kind }: { kind: ModelKind }) {
  return (
    <span className={`kind kind-${kind}`} title={MODEL_KIND_DESCRIPTIONS[kind]}>
      {kind}
    </span>
  );
}

export function QuantityRow({ label, q, digits = 4 }: { label: string; q: Quantity; digits?: number }) {
  return (
    <div className="qrow" title={[q.note, `model: ${q.model}`].filter(Boolean).join('\n')}>
      <span className="qlabel">{label}</span>
      <span className="qvalue">
        {formatNumber(q.value, digits)}
        {q.unit && <span className="qunit"> {q.unit}</span>}
      </span>
      <KindBadge kind={q.kind} />
    </div>
  );
}
