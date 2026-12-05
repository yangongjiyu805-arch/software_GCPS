import { createRoot } from 'react-dom/client';

const root = createRoot(document.getElementById('root')!);

// The public cover and workspace use different stylesheets.
if (location.pathname === '/') {
  void import('./Cover').then(({ Cover }) => root.render(<Cover />));
} else {
  void import('./App').then(({ App }) => root.render(<App />));
}
