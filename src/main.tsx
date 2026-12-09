import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Tier 1 Google Maps Demo Key quota & auth failure guardrails
let lastNonQuotaMapErrorAt = 0;

(window as unknown as {gm_authFailure?: () => void}).gm_authFailure = () => {
  if (Date.now() - lastNonQuotaMapErrorAt < 2500) {
    window.dispatchEvent(new CustomEvent('gmp-api-not-activated'));
    return;
  }
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};
const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  } else if (
    msg.includes('ApiNotActivatedMapError') ||
    msg.includes('LegacyApiNotActivatedMapError') ||
    msg.includes('RefererNotAllowedMapError') ||
    msg.includes('InvalidKeyMapError') ||
    msg.includes('ApiProjectMapError')
  ) {
    lastNonQuotaMapErrorAt = Date.now();
    window.dispatchEvent(new CustomEvent('gmp-api-not-activated', { detail: msg }));
  }
};

createRoot(document.getElementById('root')!).render(<App />);
