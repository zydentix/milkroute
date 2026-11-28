import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(<App />);

// Offline support: register the service worker on the real site (not inside previews/iframes).
if ('serviceWorker' in navigator && import.meta.env.PROD && window.top === window.self && location.protocol === 'https:') {
  import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true })).catch(() => {});
}
