import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initOtaUpdater } from './utils/otaUpdater';

// Initialize instant OTA updates (Service Worker skipWaiting/clientsClaim + version check on startup/visibilitychange)
initOtaUpdater();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
