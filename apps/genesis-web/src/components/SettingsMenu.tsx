import { useEffect, useState } from 'react';
import { resetTips } from '../state/tips.ts';
import { GRAPHICS, useSettings, type GraphicsPreset } from '../state/settings.ts';
import { audio } from '../audio/AudioEngine.ts';
import { openCodex } from './LineageCodex.tsx';

const PRESET_TEXT: Record<GraphicsPreset, string> = {
  low: 'No shadows, fewer rocks and particles, reduced resolution. For laptops and integrated graphics.',
  medium: 'Hard shadows, moderate scatter and weather.',
  high: 'Soft shadows, ambient occlusion, bloom, dense rocks and weather.',
  ultra: 'Highest-resolution shadows and terrain, the most particles and stars. Needs a strong GPU.',
};

export function SettingsButton() {
  const setOpen = useSettings((s) => s.setOpen);
  const muted = useSettings((s) => s.muted);
  const update = useSettings((s) => s.update);
  return (
    <div className="corner-buttons">
      <button className="icon-btn" title="Earth's family trees: from the first cell to us" data-testid="codex-open" onClick={() => openCodex('humans')}>
        🧬
      </button>
      <button className="icon-btn" title={muted ? 'Unmute' : 'Mute'} data-testid="mute" onClick={() => update({ muted: !muted })}>
        {muted ? '🔇' : '🔊'}
      </button>
      <button
        className="icon-btn"
        title="Settings"
        data-testid="settings-open"
        onClick={() => {
          audio.cue('open');
          setOpen(true);
        }}
      >
        ⚙
      </button>
    </div>
  );
}

export function SettingsMenu() {
  const s = useSettings();
  const [tab, setTab] = useState<'graphics' | 'audio' | 'controls'>('graphics');
  useEffect(() => {
    if (!s.open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && s.setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [s.open]);
  if (!s.open) return null;
  const close = () => {
    audio.cue('close');
    s.setOpen(false);
  };
  const slider = (label: string, key: 'master' | 'music' | 'effects' | 'ambience') => (
    <label className="set-row">
      <span>{label}</span>
      <input type="range" min={0} max={1} step={0.05} value={s[key]} onChange={(e) => s.update({ [key]: Number(e.target.value) })} />
      <span className="mono muted">{Math.round(s[key] * 100)}%</span>
    </label>
  );
  return (
    <div className="mission-backdrop" onClick={close}>
      <div className="mission-log card settings" data-testid="settings" onClick={(e) => e.stopPropagation()}>
        <div className="ml-head">
          <h2>Settings</h2>
          <button className="ghost" onClick={close} data-testid="settings-close">
            Close
          </button>
        </div>
        <div className="tabs">
          {(['graphics', 'audio', 'controls'] as const).map((t) => (
            <button key={t} className={`tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)} data-testid={`settings-tab-${t}`}>
              {t[0].toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
        <div className="ml-body">
          {tab === 'graphics' && (
            <div>
              <div className="preset-grid">
                {(Object.keys(GRAPHICS) as GraphicsPreset[]).map((p) => (
                  <button key={p} className={`preset-card ${s.graphics === p ? 'active' : ''}`} data-testid={`graphics-${p}`} onClick={() => s.update({ graphics: p })}>
                    <strong>{p[0].toUpperCase() + p.slice(1)}</strong>
                    <span>{PRESET_TEXT[p]}</span>
                  </button>
                ))}
              </div>
              <p className="muted small">
                Shadows {GRAPHICS[s.graphics].shadowMap ? `${GRAPHICS[s.graphics].shadowMap} px` : 'off'} · ambient occlusion {GRAPHICS[s.graphics].ambientOcclusion ? 'on' : 'off'} · bloom{' '}
                {GRAPHICS[s.graphics].bloom ? 'on' : 'off'} · {GRAPHICS[s.graphics].rocks} rocks · {GRAPHICS[s.graphics].particles} weather particles · terrain {GRAPHICS[s.graphics].terrainGrid}² cells. Changes
                apply immediately on a planet surface.
              </p>
              <label className="set-row">
                <span>Rover model</span>
                <select data-testid="rover-model" value={s.roverModel} onChange={(e) => s.update({ roverModel: e.target.value as 'higgsfield' | 'procedural' })}>
                  <option value="higgsfield">Generated model (Higgsfield)</option>
                  <option value="procedural">Articulated (spinning wheels, visible suspension)</option>
                </select>
              </label>
            </div>
          )}
          {tab === 'audio' && (
            <div>
              {slider('Master', 'master')}
              {slider('Music', 'music')}
              {slider('Effects', 'effects')}
              {slider('Ambience', 'ambience')}
              <label className="set-row">
                <span>Mute everything</span>
                <input type="checkbox" checked={s.muted} onChange={(e) => s.update({ muted: e.target.checked })} />
              </label>
              <p className="muted small">All sound is synthesised live in your browser. On airless worlds outside sounds are silent, because there is no air to carry them.</p>
            </div>
          )}
          {tab === 'controls' && (
            <div>
              <label className="set-row">
                <span>Mouse sensitivity</span>
                <input type="range" min={0.3} max={2.5} step={0.1} value={s.mouseSensitivity} onChange={(e) => s.update({ mouseSensitivity: Number(e.target.value) })} />
                <span className="mono muted">{s.mouseSensitivity.toFixed(1)}×</span>
              </label>
              <label className="set-row">
                <span>Invert vertical look</span>
                <input type="checkbox" checked={s.invertY} onChange={(e) => s.update({ invertY: e.target.checked })} />
              </label>
              <label className="set-row">
                <span>Show tutorial hints</span>
                <input type="checkbox" checked={s.tutorials} onChange={(e) => s.update({ tutorials: e.target.checked })} />
              </label>
              <label className="set-row">
                <span>Play the Big Bang for new universes</span>
                <input type="checkbox" data-testid="bigbang-intro" checked={s.bigBangIntro} onChange={(e) => s.update({ bigBangIntro: e.target.checked })} />
              </label>
              <button className="ghost small" data-testid="replay-tips" onClick={resetTips}>
                Replay tutorial hints
              </button>
              <table className="keys">
                <tbody>
                  {[
                    ['W / S or ↑ / ↓', 'Drive forward / reverse'],
                    ['A / D or ← / →', 'Steer'],
                    ['Shift', 'Boost'],
                    ['Space', 'Hop thrusters'],
                    ['Mouse drag · wheel', 'Orbit and zoom the camera'],
                    ['C', 'Recentre the camera'],
                    ['V', 'Mast camera'],
                    ['Q / E', 'Scan / collect a sample'],
                    ['F', 'Step out of the rover / climb back in'],
                    ['Click · Esc', 'On foot: capture the mouse to look / release it'],
                    ['Tab', 'Readings panel'],
                  ].map(([k, v]) => (
                    <tr key={k}>
                      <td>
                        <kbd>{k}</kbd>
                      </td>
                      <td>{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
