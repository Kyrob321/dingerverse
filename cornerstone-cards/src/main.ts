import './ui/style.css';
import { App } from './app';
import { GAME_TITLE } from './data/config';

document.title = GAME_TITLE;

// Block accidental page zoom and scroll while playing (pinch zoom is handled by the scene).
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => { if ((e.target as HTMLElement).closest('#game')) e.preventDefault(); });
document.addEventListener('touchmove', (e) => {
  const t = e.target as HTMLElement;
  if (t.closest('#game') && e.touches.length > 1) e.preventDefault();
}, { passive: false });

// PWA bits only when hosted over http(s). Skipped on file:// so the double-clicked build makes no requests.
if (location.protocol === 'https:' || location.protocol === 'http:') {
  const link = document.createElement('link');
  link.rel = 'manifest';
  link.href = './manifest.webmanifest';
  document.head.appendChild(link);
  if ('serviceWorker' in navigator && !(globalThis as { __noSW?: boolean }).__noSW) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => undefined); });
  }
}

const app = new App();
(globalThis as { __app?: App }).__app = app;
import('./sim/orders').then((o) => { (globalThis as { __cc?: unknown }).__cc = { repeatLastOrder: o.repeatLastOrder }; });
void app.boot();
