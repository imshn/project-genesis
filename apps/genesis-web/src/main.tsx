import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './styles.css';
import { simulation } from './sim/client.ts';

// Automation hook for end-to-end tests and power users (console scripting).
(window as unknown as { genesis: typeof simulation }).genesis = simulation;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
