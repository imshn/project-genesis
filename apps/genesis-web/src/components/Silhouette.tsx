import type { LineageSpecies } from '@genesis/biology';

/**
 * Code-drawn silhouettes for the lineage codex. They are diagrams, not reconstructions: the
 * hominin figure is driven by real data (height, brain volume) and by how upright the body was,
 * so walking through the human family shows the body changing step by step.
 */
export function Silhouette({ s, size = 96, color = 'currentColor' }: { s: LineageSpecies; size?: number; color?: string }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className="silhouette" aria-hidden="true">
      <g fill={color} stroke={color} strokeLinecap="round" strokeLinejoin="round">
        {s.plan === 'hominin' ? <Hominin s={s} /> : <Shape plan={s.plan} />}
      </g>
    </svg>
  );
}

function Hominin({ s }: { s: LineageSpecies }) {
  const u = s.upright ?? 1;
  // Scale height so a 1.8 m person fills the frame; unknown heights draw at 1.4 m.
  const h = Math.min(1.85, s.sizeM ?? 1.4) / 1.85;
  const brain = s.brainCc ? (s.brainCc[0] + s.brainCc[1]) / 2 : 450;
  const ground = 96;
  const legLen = 40 * h * (0.75 + 0.25 * u);
  const torso = 30 * h;
  const lean = ((1 - u) * 50 * Math.PI) / 180; // forward lean of the trunk
  const hipX = 46;
  const hipY = ground - legLen * (0.86 + 0.14 * u);
  // Bent knees for early walkers.
  const kneeX = hipX + 5 * (1 - u);
  const kneeY = hipY + legLen * 0.5;
  const shX = hipX + Math.sin(lean) * torso;
  const shY = hipY - Math.cos(lean) * torso;
  const armLen = torso * (1.15 - 0.3 * u);
  const handX = shX + 4 + 6 * (1 - u);
  const handY = shY + armLen;
  const headR = (4 + 3.2 * Math.cbrt(brain / 400)) * (0.8 + 0.2 * h);
  const headX = shX + 3 + 6 * (1 - u);
  const headY = shY - headR * 0.9 - 2;
  const jaw = 5 * (1 - u) + 1.5;
  const w = 7 * h + 2;
  return (
    <>
      <line x1={hipX} y1={hipY} x2={kneeX} y2={kneeY} strokeWidth={w * 0.8} />
      <line x1={kneeX} y1={kneeY} x2={hipX - 2} y2={ground} strokeWidth={w * 0.7} />
      <line x1={hipX - 2} y1={ground} x2={hipX + 6} y2={ground} strokeWidth={w * 0.5} />
      <line x1={hipX + 4} y1={hipY} x2={kneeX + 6} y2={kneeY + 2} strokeWidth={w * 0.75} opacity={0.75} />
      <line x1={kneeX + 6} y1={kneeY + 2} x2={hipX + 6} y2={ground} strokeWidth={w * 0.65} opacity={0.75} />
      <line x1={hipX} y1={hipY} x2={shX} y2={shY} strokeWidth={w * 1.35} />
      <line x1={shX} y1={shY + 2} x2={handX} y2={handY} strokeWidth={w * 0.55} />
      <circle cx={headX} cy={headY} r={headR} stroke="none" />
      <ellipse cx={headX + headR * 0.75} cy={headY + headR * 0.45} rx={jaw} ry={headR * 0.45} stroke="none" />
    </>
  );
}

function Shape({ plan }: { plan: LineageSpecies['plan'] }) {
  switch (plan) {
    case 'cell':
      return (
        <>
          <circle cx={50} cy={55} r={30} fillOpacity={0.35} strokeWidth={3} />
          <circle cx={56} cy={50} r={9} stroke="none" />
          <ellipse cx={36} cy={66} rx={7} ry={4} stroke="none" fillOpacity={0.7} />
        </>
      );
    case 'worm':
      return <path d="M12 70 C 30 40, 45 90, 62 60 S 88 52, 90 48" fill="none" strokeWidth={9} />;
    case 'fish':
      return (
        <>
          <ellipse cx={48} cy={60} rx={30} ry={11} stroke="none" />
          <path d="M76 60 L 94 46 L 94 74 Z" stroke="none" />
          <path d="M40 50 L 52 40 L 58 50 Z" stroke="none" />
        </>
      );
    case 'tetrapod':
    case 'reptile':
      return (
        <>
          <ellipse cx={48} cy={68} rx={26} ry={8} stroke="none" />
          <ellipse cx={20} cy={66} rx={9} ry={6} stroke="none" />
          <path d="M72 68 Q 88 70 97 76" fill="none" strokeWidth={5} />
          <line x1={34} y1={72} x2={28} y2={84} strokeWidth={4} />
          <line x1={62} y1={72} x2={68} y2={84} strokeWidth={4} />
          {plan === 'reptile' && <path d="M40 60 Q 50 36 62 60 Z" stroke="none" fillOpacity={0.8} />}
        </>
      );
    case 'small-mammal':
    case 'primate':
      return (
        <>
          <ellipse cx={48} cy={64} rx={18} ry={10} stroke="none" />
          <circle cx={28} cy={58} r={8} stroke="none" />
          <line x1={38} y1={70} x2={36} y2={84} strokeWidth={4} />
          <line x1={58} y1={70} x2={60} y2={84} strokeWidth={4} />
          <path d={plan === 'primate' ? 'M64 62 Q 90 60 84 36' : 'M64 64 Q 80 70 92 66'} fill="none" strokeWidth={3} />
          {plan === 'primate' && <line x1={10} y1={86} x2={92} y2={86} strokeWidth={3} opacity={0.4} />}
        </>
      );
    case 'ape':
      return (
        <>
          <ellipse cx={50} cy={56} rx={20} ry={13} stroke="none" transform="rotate(-20 50 56)" />
          <circle cx={30} cy={44} r={9} stroke="none" />
          <line x1={36} y1={56} x2={30} y2={88} strokeWidth={6} />
          <line x1={64} y1={62} x2={68} y2={88} strokeWidth={6} />
        </>
      );
    case 'whale':
      return (
        <>
          <path d="M8 58 Q 40 36 78 54 L 94 44 L 90 58 L 94 72 L 78 62 Q 40 76 8 62 Z" stroke="none" />
          <path d="M42 64 L 50 74 L 54 64 Z" stroke="none" />
        </>
      );
    case 'horse':
      return (
        <>
          <ellipse cx={52} cy={50} rx={22} ry={11} stroke="none" />
          <path d="M32 46 L 22 24 L 12 30 L 26 50 Z" stroke="none" />
          <line x1={38} y1={56} x2={36} y2={90} strokeWidth={4.5} />
          <line x1={66} y1={56} x2={70} y2={90} strokeWidth={4.5} />
          <path d="M74 46 Q 86 50 84 70" fill="none" strokeWidth={4} />
        </>
      );
    case 'dinosaur':
      return (
        <>
          <ellipse cx={46} cy={52} rx={18} ry={11} stroke="none" />
          <path d="M30 48 Q 22 30 30 22" fill="none" strokeWidth={6} />
          <ellipse cx={34} cy={20} rx={9} ry={5} stroke="none" />
          <path d="M62 50 Q 82 48 96 40" fill="none" strokeWidth={5} />
          <line x1={46} y1={60} x2={42} y2={90} strokeWidth={5} />
          <line x1={52} y1={60} x2={56} y2={90} strokeWidth={5} />
          <line x1={34} y1={54} x2={26} y2={64} strokeWidth={3} />
        </>
      );
    case 'bird':
      return (
        <>
          <ellipse cx={50} cy={58} rx={14} ry={9} stroke="none" />
          <circle cx={36} cy={48} r={6} stroke="none" />
          <path d="M30 48 L 22 50 L 30 51 Z" stroke="none" />
          <path d="M48 54 Q 64 22 90 26 Q 72 40 62 58 Z" stroke="none" />
          <path d="M62 60 L 80 68 L 64 64 Z" stroke="none" />
          <line x1={50} y1={66} x2={48} y2={84} strokeWidth={2.5} />
        </>
      );
    default:
      return <circle cx={50} cy={50} r={20} />;
  }
}
