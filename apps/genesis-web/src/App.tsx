import { useGenesis } from './state/store.ts';
import { CreateUniverse } from './components/CreateUniverse.tsx';
import { CosmicView } from './components/CosmicView.tsx';
import { SystemView } from './components/SystemView.tsx';
import { LabView } from './components/LabView.tsx';
import { SurfaceView } from './components/SurfaceView.tsx';
import { LifeView } from './components/LifeView.tsx';
import { MissionTracker } from './components/MissionLog.tsx';

export function App() {
  const screen = useGenesis((s) => s.screen);
  const error = useGenesis((s) => s.error);
  const set = useGenesis((s) => s.set);
  return (
    <>
      {screen === 'create' ? <CreateUniverse /> : screen === 'system' ? <SystemView /> : screen === 'lab' ? <LabView /> : screen === 'surface' ? <SurfaceView /> : screen === 'life' ? <LifeView /> : <CosmicView />}
      {screen !== 'create' && <MissionTracker />}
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
