import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, onTestFinished } from 'vitest';
import { me } from '@/test/handlers';
import { healthPolicy } from './session';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

const signedOut = http.get('/api/auth/me', () => new HttpResponse(null, { status: 401 }));

describe('LandingPage', () => {
  it('tells a DM sent back from a combat that the session expired', async () => {
    server.use(signedOut);

    renderRoute({ pathname: '/', state: { notice: 'expired' } });

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Your session expired or the combat is gone. Sign in again to keep running it.',
    );
  });

  it('says the server is waking up until the server answers', async () => {
    let calls = 0;
    server.use(
      signedOut,
      http.get('/api/auth/providers', () =>
        ++calls === 1
          ? new HttpResponse(null, { status: 503 })
          : HttpResponse.json({ google: true, dev: true }),
      ),
    );

    renderRoute('/');

    expect(screen.getByRole('status')).toHaveTextContent('Waking up the server…');
    expect(
      await screen.findByRole('button', { name: 'Sign in (dev)' }, { timeout: 4000 }),
    ).toBeInTheDocument();
  });

  it('says the server is down after the retries and recovers on Retry', async () => {
    const original = { ...healthPolicy };
    Object.assign(healthPolicy, { retries: 1, delayMs: 10 });
    onTestFinished(() => void Object.assign(healthPolicy, original));
    let up = false;
    server.use(
      signedOut,
      http.get('/api/auth/providers', () =>
        up ? HttpResponse.json({ google: true, dev: true }) : new HttpResponse(null, { status: 503 }),
      ),
    );
    const { user } = renderRoute('/');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The server is not answering. Try again in a moment.',
    );
    up = true;
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('button', { name: 'Sign in (dev)' })).toBeInTheDocument();
  });

  it('offers Google sign-in back to the tables', async () => {
    server.use(signedOut);

    renderRoute('/');

    expect(await screen.findByRole('link', { name: 'Sign in with Google' })).toHaveAttribute(
      'href',
      '/api/auth/google/login?returnUrl=%2Ftables',
    );
  });

  it('signs in with the dev button and opens the tables', async () => {
    server.use(
      signedOut,
      http.post('/dev/login', () => HttpResponse.json(me)),
    );
    const { user, router } = renderRoute('/');

    await user.click(await screen.findByRole('button', { name: 'Sign in (dev)' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Tables' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/tables');
  });

  it('sends a signed-in DM straight to the tables', async () => {
    renderRoute('/');

    expect(await screen.findByRole('heading', { level: 1, name: 'Tables' })).toBeInTheDocument();
  });

  it('shows only Google when dev sign-in is off', async () => {
    server.use(
      signedOut,
      http.get('/api/auth/providers', () => HttpResponse.json({ google: true, dev: false })),
    );

    renderRoute('/');

    expect(await screen.findByRole('link', { name: 'Sign in with Google' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign in (dev)' })).not.toBeInTheDocument();
  });

  it('shows only the dev button when Google is not configured', async () => {
    server.use(
      signedOut,
      http.get('/api/auth/providers', () => HttpResponse.json({ google: false, dev: true })),
    );

    renderRoute('/');

    expect(await screen.findByRole('button', { name: 'Sign in (dev)' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sign in with Google' })).not.toBeInTheDocument();
  });

  it('says sign-in is not configured when the server offers no method', async () => {
    server.use(
      signedOut,
      http.get('/api/auth/providers', () => HttpResponse.json({ google: false, dev: false })),
    );

    renderRoute('/');

    expect(await screen.findByText('Sign-in is not configured on this server.')).toBeInTheDocument();
  });
});
