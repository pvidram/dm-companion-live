import { act, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { i18n } from '@/shared/i18n';
import { goblinSummary, owlbear, owlbearSummary } from '@/test/fixtures';
import { recordRequests } from '@/test/handlers';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

function srdHandlers() {
  return [
    http.get('/api/srd/monsters', ({ request }) => {
      const url = new URL(request.url);
      const spanish = url.searchParams.get('lang') === 'es';
      const owl = { ...owlbearSummary, name: spanish ? 'Oso lechuza' : 'Owlbear' };
      const items = url.searchParams.get('q') === 'owl' ? [owl] : [owl, goblinSummary];
      return HttpResponse.json({
        items,
        page: Number(url.searchParams.get('page') ?? 1),
        total: items.length,
      });
    }),
    http.get('/api/srd/monsters/owlbear', () => HttpResponse.json(owlbear)),
  ];
}

const searches = (requests: Request[]) =>
  requests
    .map((r) => new URL(r.url))
    .filter((url) => url.pathname === '/api/srd/monsters')
    .map((url) => url.searchParams.get('q'));

describe('SrdList', () => {
  it('debounces the search and keeps it in the URL', async () => {
    server.use(...srdHandlers());
    const requests = recordRequests();
    const { user, router } = renderRoute('/monsters');
    expect(await screen.findByRole('link', { name: /Goblin Warrior/ })).toBeInTheDocument();

    await user.type(screen.getByRole('searchbox', { name: 'Search monsters' }), 'owl');

    await expect.poll(() => router.state.location.search).toContain('q=owl');
    await expect.poll(() => screen.queryByRole('link', { name: /Goblin Warrior/ })).toBeNull();
    expect(searches(requests)).toEqual([null, 'owl']);
  });

  it('asks for names in the UI language', async () => {
    server.use(...srdHandlers());
    const requests = recordRequests();
    await act(() => i18n.changeLanguage('es'));

    renderRoute('/monsters');

    expect(await screen.findByRole('link', { name: /Oso lechuza/ })).toHaveTextContent(
      'Grande · Monstruosidad · VD 3',
    );
    const search = requests.map((r) => new URL(r.url)).find((url) => url.pathname === '/api/srd/monsters');
    expect(search?.searchParams.get('lang')).toBe('es');
  });

  it('opens the stat block of the selected monster and keeps the search', async () => {
    server.use(...srdHandlers());
    const { user, router } = renderRoute('/monsters?q=owl');

    await user.click(await screen.findByRole('link', { name: /Owlbear/ }));

    expect(router.state.location.pathname).toBe('/monsters/srd/owlbear');
    expect(router.state.location.search).toBe('?q=owl');
    const block = await screen.findByRole('article');
    expect(within(block).getByRole('heading', { level: 2, name: 'Owlbear' })).toBeInTheDocument();
    expect(within(block).getByRole('heading', { level: 3, name: 'Actions' })).toBeInTheDocument();
  });

  it('pages through the results', async () => {
    server.use(
      http.get('/api/srd/monsters', ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get('page') ?? 1);
        return HttpResponse.json({ items: [page === 1 ? owlbearSummary : goblinSummary], page, total: 21 });
      }),
    );
    const { user, router } = renderRoute('/monsters');

    expect(await screen.findByText('Page 1 of 2')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Next' }));

    expect(await screen.findByRole('link', { name: /Goblin Warrior/ })).toBeInTheDocument();
    expect(router.state.location.search).toContain('page=2');
  });
});
