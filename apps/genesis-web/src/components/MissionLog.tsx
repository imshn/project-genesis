import { useEffect, useRef, useState } from 'react';
import { tip } from '../state/tips.ts';
import { audio } from '../audio/AudioEngine.ts';
import { useCampaign, loadCampaign, resetCampaign } from '../state/campaign.ts';
import { useGenesis } from '../state/store.ts';
import { KindBadge } from './QuantityRow.tsx';
import { MEDIA, useMedia } from '../media.ts';

const CHAPTER_LINES: Record<number, string> = {
  1: 'Somewhere among these stars there may be a world where life can begin. Find a star and look at its planets.',
  2: 'Readings from orbit only go so far. Take the rover down and touch the ground.',
  3: 'Life as we know it needs liquid water. Find a world that can hold it.',
  4: 'Test the ideas about how life begins, then give it a chance to start.',
  5: 'Let evolution run. Watch lineages split, and see who learns to hunt.',
  6: 'Run a living world forward through deep time. Oxygen, complex cells, forests and giants: what can this world become?',
  7: 'One world is a curiosity. Two would be a pattern.',
};

const CHAPTERS: Record<number, string> = {
  1: 'Scout',
  2: 'Land',
  3: 'Habitable worlds',
  4: 'Life',
  5: 'Evolution',
  6: 'Deep time',
  7: 'Beyond one star',
};

/** Compact objective tracker at the top of every screen, the full log on click, and unlock toasts. */
export function MissionTracker() {
  const seed = useGenesis((s) => s.config?.seed);
  const st = useCampaign((s) => s.state);
  const open = useCampaign((s) => s.open);
  const set = useCampaign((s) => s.set);
  const toasts = useCampaign((s) => s.toasts);
  const dismiss = useCampaign((s) => s.dismiss);
  useEffect(() => {
    void loadCampaign();
  }, [seed]);
  const cur = st.current;
  // Sounds for unlocks.
  const lastToast = useRef(0);
  useEffect(() => {
    const t = toasts[toasts.length - 1];
    if (!t || t.key <= lastToast.current) return;
    lastToast.current = t.key;
    audio.cue(t.kind === 'objective' ? 'objective' : t.kind === 'theory' ? 'theory' : 'rank');
  }, [toasts]);
  // Chapter title cards: shown once per chapter per universe, when it opens.
  const loadedSeed = useCampaign((s) => s.seed);
  const [card, setCard] = useState<number | null>(null);
  useEffect(() => {
    if (!loadedSeed || st.complete) return;
    const key = `genesis-chapter-seen:${loadedSeed}`;
    const seen = Number(localStorage.getItem(key) ?? 0);
    if (st.chapter > seen) {
      localStorage.setItem(key, String(st.chapter));
      const show = setTimeout(() => setCard(st.chapter), st.chapter === 1 ? 1200 : 2500);
      const hide = setTimeout(() => setCard(null), (st.chapter === 1 ? 1200 : 2500) + 5200);
      return () => {
        clearTimeout(show);
        clearTimeout(hide);
      };
    }
  }, [st.chapter, loadedSeed]);
  useEffect(() => {
    if (st.chapter >= 2) tip('log');
    if (st.chapter >= 7) tip('second');
  }, [st.chapter]);
  const chapterArt = useMedia(card != null ? MEDIA.chapter(card) : null);
  return (
    <>
      {card != null && (
        <div className={`chapter-card ${chapterArt ? 'with-art' : ''}`} data-testid="chapter-card">
          {chapterArt && <img className="cc-art" src={chapterArt} alt="" title="Illustration (generated artwork, not a simulation view)" />}
          <div className="cc-kicker">Chapter {card}</div>
          <div className="cc-title">{CHAPTERS[card]}</div>
          <div className="cc-line">{CHAPTER_LINES[card]}</div>
        </div>
      )}
      <button className="mission-pill" data-testid="mission-pill" onClick={() => set({ open: true })} title="Open the mission log">
        {cur ? (
          <>
            <span className="mp-chapter">Ch. {cur.objective.chapter}</span>
            <span className="mp-title">{cur.objective.title}</span>
            <span className="mp-count mono">
              {Math.floor(cur.value)}/{cur.objective.target}
            </span>
          </>
        ) : (
          <span className="mp-title">Campaign complete</span>
        )}
        <span className="mp-score mono" data-testid="mission-score">
          {st.score} pts
        </span>
      </button>
      <div className="unlock-toasts">
        {toasts.map((t) => (
          <button key={t.key} className={`unlock unlock-${t.kind}`} data-testid="unlock-toast" onClick={() => dismiss(t.key)}>
            <strong>{t.title}</strong>
            <span>{t.detail}</span>
          </button>
        ))}
      </div>
      {open && <MissionLog onClose={() => set({ open: false })} />}
    </>
  );
}

function MissionLog({ onClose }: { onClose(): void }) {
  const st = useCampaign((s) => s.state);
  const [tab, setTab] = useState<'objectives' | 'theories' | 'score'>('objectives');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const visible = st.objectives.filter((o) => o.objective.chapter <= st.chapter);
  const chapters = [...new Set(visible.map((o) => o.objective.chapter))];
  const unlocked = st.theories.filter((t) => t.unlocked).length;
  return (
    <div className="mission-backdrop" onClick={onClose}>
      <div className="mission-log card" data-testid="mission-log" onClick={(e) => e.stopPropagation()}>
        <div className="ml-head">
          <div>
            <h2>Mission: find life</h2>
            <div className="muted">
              Rank <strong className="rank">{st.rank}</strong> · {st.score} points
              {st.nextRank && ` · ${st.nextRank.at - st.score} to ${st.nextRank.title}`}
            </div>
          </div>
          <button className="ghost" onClick={onClose} data-testid="mission-close">
            Close
          </button>
        </div>
        <div className="tabs">
          <button className={`tab ${tab === 'objectives' ? 'active' : ''}`} onClick={() => setTab('objectives')}>
            Objectives
          </button>
          <button className={`tab ${tab === 'theories' ? 'active' : ''}`} data-testid="tab-theories" onClick={() => setTab('theories')}>
            Theories ({unlocked}/{st.theories.length})
          </button>
          <button className={`tab ${tab === 'score' ? 'active' : ''}`} onClick={() => setTab('score')}>
            Score
          </button>
        </div>
        <div className="ml-body">
          {tab === 'objectives' && (
            <div data-testid="objectives">
              <p className="muted">
                Somewhere in this universe there may be a world where life can begin. Scout star systems, land, collect samples, test the origin-of-life
                hypotheses, then seed life and see what evolves. Chapters open one after another.
              </p>
              {chapters.map((c) => (
                <div key={c}>
                  <h3>
                    Chapter {c} · {CHAPTERS[c]}
                  </h3>
                  {visible
                    .filter((o) => o.objective.chapter === c)
                    .map((o) => (
                      <div key={o.objective.id} className={`objective ${o.done ? 'done' : ''} ${st.current === o ? 'current' : ''}`} data-testid={`objective-${o.objective.id}`}>
                        <span className="ob-check">{o.done ? '✓' : '○'}</span>
                        <div className="ob-text">
                          <strong>{o.objective.title}</strong> <span>{o.objective.goal}</span>
                          {!o.done && <div className="muted small">{o.objective.hint}</div>}
                          {o.objective.target > 1 && !o.done && (
                            <div className="progress">
                              <div style={{ width: `${(100 * o.value) / o.objective.target}%` }} />
                            </div>
                          )}
                        </div>
                        <span className="mono muted">{o.done ? `+${o.objective.bonus}` : `${Math.floor(o.value)}/${o.objective.target}`}</span>
                      </div>
                    ))}
                </div>
              ))}
              {st.complete && <p className="ok">You found life, watched it evolve and found a second world where it could begin. Keep exploring to raise your score.</p>}
            </div>
          )}
          {tab === 'theories' && (
            <div data-testid="theories">
              <p className="muted">Each theory unlocks when you observe the effect it explains.</p>
              {st.theories.map(({ theory, unlocked }) => (
                <div key={theory.id} className={`theory ${unlocked ? '' : 'locked'}`} data-testid={`theory-${theory.id}`}>
                  {unlocked && <TheoryArt id={theory.id} />}
                  <strong>{unlocked ? theory.title : `Locked: ${theory.title}`}</strong>
                  {unlocked ? (
                    <>
                      <p>{theory.summary}</p>
                      <p className="muted source">{theory.citation}</p>
                    </>
                  ) : (
                    <p className="muted small">{theory.unlock}</p>
                  )}
                </div>
              ))}
            </div>
          )}
          {tab === 'score' && (
            <div data-testid="score">
              <p className="muted small">
                <KindBadge kind="fictional" /> Points are a game score that rewards exploration. They are not a scientific measurement.
              </p>
              {st.breakdown.length === 0 && <p className="muted">No points yet.</p>}
              {st.breakdown.map((l) => (
                <div key={l.label} className="note-row">
                  <span>{l.label}</span>
                  <span className="mono">{l.points}</span>
                </div>
              ))}
              <div className="note-row total">
                <span>Total</span>
                <span className="mono">{st.score}</span>
              </div>
              <button
                className="ghost small-btn"
                onClick={() => {
                  if (window.confirm('Reset the campaign for this universe? Your notebook samples are kept.')) void resetCampaign();
                }}
              >
                Reset campaign for this universe
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Illustration for an unlocked theory, when the generated artwork ships with the build. */
function TheoryArt({ id }: { id: string }) {
  const url = useMedia(MEDIA.theory(id));
  return url ? <img className="theory-art" src={url} alt="" title="Illustration (generated artwork)" data-testid={`theory-art-${id}`} /> : null;
}
