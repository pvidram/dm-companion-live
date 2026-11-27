import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { recordRequests } from '@/test/handlers';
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
});
