import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { AuthProvider } from './components/AuthProvider';
import { ErrorBoundary } from './components/ErrorBoundary';

// Google Maps Platform Demo-Key Quota Defense (Tier 1: window.gm_authFailure + console.error tap)
declare global {
  interface Window {
    gm_authFailure?: () => void;
    __gmpQuotaNotified?: boolean;
  }
}

const dispatchGmpQuotaEvent = (reason: string) => {
  if (window.__gmpQuotaNotified) return;
  window.__gmpQuotaNotified = true;
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded', { detail: { reason } }));
};

window.gm_authFailure = () => {
  dispatchGmpQuotaEvent('gm_authFailure');
};

const originalConsoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  try {
    const joined = args.map((a) => (typeof a === 'string' ? a : String(a ?? ''))).join(' ');
    if (
      /Google Maps JavaScript API|OverQuotaMapError|QuotaExceeded|ApiNotActivatedMapError|BillingNotEnabledMapError|InvalidKeyMapError/i.test(
        joined
      )
    ) {
      dispatchGmpQuotaEvent(joined.slice(0, 180));
    }
  } catch {
    // ignore inspection errors
  }
  originalConsoleError(...args);
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <AuthProvider>
        <App />
      </AuthProvider>
    </ErrorBoundary>
  </StrictMode>
);
