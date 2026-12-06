import { useGenesis } from './state/store.ts';
import { TipToast } from './components/TipToast.tsx';
import { CreateUniverse } from './components/CreateUniverse.tsx';
import { CosmicView } from './components/CosmicView.tsx';
import { SystemView } from './components/SystemView.tsx';
import { LabView } from './components/LabView.tsx';
import { SurfaceView } from './components/SurfaceView.tsx';
import { LifeView } from './components/LifeView.tsx';
import { BigBangView } from './components/BigBangView.tsx';
import { useEffect } from 'react';
import { MissionTracker } from './components/MissionLog.tsx';
import { SettingsButton, SettingsMenu } from './components/SettingsMenu.tsx';
import { LineageCodex } from './components/LineageCodex.tsx';
import { audio } from './audio/AudioEngine.ts';

export function App() {
  const screen = useGenesis((s) => s.screen);
  const error = useGenesis((s) => s.error);
  const set = useGenesis((s) => s.set);
  useEffect(() => {
    // The surface sets its own soundscape from the planet; every other screen has its own.
    if (screen !== 'surface') audio.setScene(screen === 'create' || screen === 'bigbang' ? 'menu' : screen === 'life' ? 'life' : screen === 'lab' ? 'lab' : screen === 'system' ? 'system' : 'cosmic');
  }, [screen]);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest?.('button')) audio.cue('click');
    };
    window.addEventListener('click', onClick, true);
    return () => window.removeEventListener('click', onClick, true);
  }, []);
  return (
    <>
      <div className={`screen-fade screen-${screen}`} key={screen} />
      <SettingsButton />
      <SettingsMenu />
      <LineageCodex />
      <TipToast />
      {screen === 'create' ? <CreateUniverse /> : screen === 'system' ? <SystemView /> : screen === 'lab' ? <LabView /> : screen === 'surface' ? <SurfaceView /> : screen === 'life' ? <LifeView /> : screen === 'bigbang' ? <BigBangView /> : <CosmicView />}
      {screen !== 'create' && screen !== 'bigbang' && <MissionTracker />}
      {error && screen !== 'create' && (
        <div className="toast" role="alert">
          <strong>{error.message}</strong>
          {error.issues && (
            <ul>
              {error.issues.slice(0, 5).map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          )}
          <button className="ghost small" onClick={() => set({ error: null })}>
            Dismiss
          </button>
        </div>
      )}
    </>
  );
}
