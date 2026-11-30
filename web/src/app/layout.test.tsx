import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { me, recordRequests } from '@/test/handlers';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

describe('AppLayout', () => {
  it('shows the sections and the signed-in DM', async () => {
    renderRoute('/tables');

    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Tables' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Monsters' })).toBeInTheDocument();
    expect(screen.getByText('Ana')).toBeInTheDocument();
  });

  it('shows the SRD attribution in both languages', async () => {
    const { user } = renderRoute('/tables');

    expect(
      await screen.findByText(/System Reference Document 5\.2\.1.*Creative Commons Attribution 4\.0/),
    ).toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Language' }), 'es');

    expect(
      screen.getByText(
        /documento de referencia del sistema 5\.2\.1.*reconocimiento 4\.0 de Creative Commons/,
      ),
    ).toBeInTheDocument();
  });

  it('switches the language', async () => {
    const { user } = renderRoute('/tables');

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Language' }), 'es');

    const nav = screen.getByRole('navigation', { name: 'Principal' });
    expect(within(nav).getByRole('link', { name: 'Mesas' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('es');
  });

  it('signs out with the antiforgery token and returns to the landing page', async () => {
    server.use(http.post('/api/auth/logout', () => new HttpResponse(null, { status: 204 })));
    const requests = recordRequests();
    const { user, router } = renderRoute('/tables');

    await user.click(await screen.findByRole('button', { name: 'Sign out' }));

    expect(await screen.findByRole('button', { name: 'Sign in (dev)' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    const logout = requests.find((r) => new URL(r.url).pathname === '/api/auth/logout');
    expect(logout?.headers.get('X-CSRF-TOKEN')).toBe('token-1');
  });

  it('stays signed in and shows an error when the logout request fails', async () => {
    server.use(http.post('/api/auth/logout', () => new HttpResponse(null, { status: 500 })));
    const { user, router } = renderRoute('/tables');

    await user.click(await screen.findByRole('button', { name: 'Sign out' }));

    expect(await screen.findByText('The server had a problem. Try again in a moment.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(screen.getByText('Ana')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/tables');
  });

  it('fetches a fresh antiforgery token after signing out and in again', async () => {
    server.use(
      http.post('/api/auth/logout', () => new HttpResponse(null, { status: 204 })),
      http.post('/dev/login', () => HttpResponse.json(me)),
    );
    const requests = recordRequests();
    const { user } = renderRoute('/tables');

    await user.click(await screen.findByRole('button', { name: 'Sign out' }));
    await user.click(await screen.findByRole('button', { name: 'Sign in (dev)' }));
    await user.click(await screen.findByRole('button', { name: 'Sign out' }));
    await screen.findByRole('button', { name: 'Sign in (dev)' });

    const tokenFetches = requests.filter((r) => new URL(r.url).pathname === '/api/auth/antiforgery');
    expect(tokenFetches).toHaveLength(2);
  });
});
