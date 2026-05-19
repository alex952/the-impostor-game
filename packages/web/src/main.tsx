import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <div>Impostor web placeholder. Implemented by story S-050.</div>
    </StrictMode>
  );
}
