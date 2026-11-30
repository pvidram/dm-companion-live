import { screen } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { goblinSummary, owlbear, owlbearSummary } from '@/test/fixtures';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

describe('SrdDetail and favourites', () => {
  it('marks a favourite at once and rolls back when the server fails', async () => {
    server.use(
      http.get('/api/srd/monsters', () => HttpResponse.json({ items: [owlbearSummary], page: 1, total: 1 })),
      http.get('/api/srd/monsters/owlbear', () => HttpResponse.json(owlbear)),
      http.put('/api/monsters/favorites/owlbear', async () => {
        await delay(100);
        return new HttpResponse(null, { status: 500 });
      }),
    );
    const { user } = renderRoute('/monsters/srd/owlbear');
    const star = await screen.findByRole('button', { name: 'Add to favourites' });

    await user.click(star);

    expect(screen.getByRole('button', { name: 'Remove from favourites' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(await screen.findByText('The server had a problem. Try again in a moment.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add to favourites' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('lists favourites in their own tab', async () => {
    server.use(
      http.get('/api/monsters/favorites', () => HttpResponse.json([{ ...goblinSummary, isFavorite: true }])),
      http.get('/api/srd/monsters/goblin-warrior', () =>
        HttpResponse.json({ ...owlbear, slug: 'goblin-warrior', name: 'Goblin Warrior', isFavorite: true }),
      ),
    );
    const { user, router } = renderRoute('/monsters?tab=favorites');

    await user.click(await screen.findByRole('link', { name: /Goblin Warrior/ }));

    expect(router.state.location.pathname).toBe('/monsters/srd/goblin-warrior');
    expect(router.state.location.search).toBe('?tab=favorites');
  });

  it('says when a monster does not exist', async () => {
    server.use(
      http.get('/api/srd/monsters', () => HttpResponse.json({ items: [], page: 1, total: 0 })),
      http.get('/api/srd/monsters/kraken', () =>
        HttpResponse.json({ code: 'MonsterNotFound' }, { status: 404 }),
      ),
    );

    renderRoute('/monsters/srd/kraken');

    expect(await screen.findByText('That monster does not exist.')).toBeInTheDocument();
  });
});
