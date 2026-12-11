import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import { AuthProvider } from './providers/AuthProvider.tsx';
import { ThemeProvider } from './providers/ThemeProvider.tsx';
import { AppRouter } from './routes/AppRouter.tsx';
import './styles/partner.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <AuthProvider>
          <AppRouter />
        </AuthProvider>
      </ThemeProvider>
    </MotionConfig>
  </StrictMode>,
);
