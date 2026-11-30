import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { createAppContext } from '@/app/context';
import { AppProviders } from '@/app/providers';
import { routes } from '@/app/router';
import type { CombatConnectionFactory } from '@/features/combat/hub/combat-connection';
import { CombatConnectionProvider } from '@/features/combat/hub/combat-connection-provider';

/** Tests never reach a real hub: a screen that opens a connection must be given a fake one. */
const refuseConnections: CombatConnectionFactory = () => {
  throw new Error('This test opened a hub connection: pass `connectionFactory` (createFakeHub().factory).');
};

export interface RenderRouteOptions {
  connectionFactory?: CombatConnectionFactory;
}

/** The whole app at `path`, with a fresh cache, no retries and (when given) a fake hub. */
export function renderRoute(
  path: string | { pathname: string; state: unknown },
  { connectionFactory = refuseConnections }: RenderRouteOptions = {},
) {
  const { queryClient, api } = createAppContext();
  queryClient.setDefaultOptions({
    queries: { retry: false, staleTime: Infinity },
    mutations: { retry: false },
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const user = userEvent.setup();
  const view = render(
    <AppProviders queryClient={queryClient} api={api}>
      <CombatConnectionProvider factory={connectionFactory}>
        <RouterProvider router={router} />
      </CombatConnectionProvider>
    </AppProviders>,
  );
  return { ...view, router, user, queryClient };
}
