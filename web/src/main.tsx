import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { createAppContext } from './app/context';
import { AppProviders } from './app/providers';
import { routes } from './app/router';
import './shared/i18n';
import './styles.css';

const { queryClient, api } = createAppContext();
const router = createBrowserRouter(routes);
const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing #root element.');
}

createRoot(root).render(
  <StrictMode>
    <AppProviders queryClient={queryClient} api={api}>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);
