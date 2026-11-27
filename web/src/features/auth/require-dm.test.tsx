import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

describe('RequireDm', () => {
  it('sends a signed-out visitor to the landing page', async () => {
    server.use(http.get('/api/auth/me', () => new HttpResponse(null, { status: 401 })));
    const { router } = renderRoute('/monsters');

    expect(await screen.findByRole('button', { name: 'Sign in (dev)' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it('shows an unknown route as not found', async () => {
    renderRoute('/nowhere');

    expect(await screen.findByText('Page not found.')).toBeInTheDocument();
  });
});
