import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import type { TableDetail } from '@/shared/api/types';
import { recordRequests } from '@/test/handlers';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

const id = 'aaaaaaaa-0000-0000-0000-000000000001';
const table: TableDetail = {
  id,
  name: 'Costa de Sal',
  characters: [
    { id: 'cccccccc-0000-0000-0000-000000000001', name: 'Lyra', maxHp: 20, ac: 15, dexModifier: 2 },
  ],
};

describe('TableDetailPage', () => {
  it('shows the characters of the table', async () => {
    server.use(http.get(`/api/tables/${id}`, () => HttpResponse.json(table)));

    renderRoute(`/tables/${id}`);

    expect(await screen.findByRole('heading', { level: 1, name: 'Costa de Sal' })).toBeInTheDocument();
    const row = screen.getByRole('listitem', { name: 'Lyra' });
    expect(within(row).getByText('HP 20 · AC 15 · Dex +2')).toBeInTheDocument();
  });

  it('validates and adds a character', async () => {
    server.use(
      http.get(`/api/tables/${id}`, () => HttpResponse.json(table)),
      http.post(`/api/tables/${id}/characters`, () =>
        HttpResponse.json(
          { id: 'cccccccc-0000-0000-0000-000000000002', name: 'Nim', maxHp: 18, ac: 14, dexModifier: 3 },
          { status: 201 },
        ),
      ),
    );
    const requests = recordRequests();
    const { user } = renderRoute(`/tables/${id}`);
    const form = await screen.findByRole('form', { name: 'Add character' });

    await user.type(within(form).getByLabelText('Name'), 'Nim');
    await user.clear(within(form).getByLabelText('Max HP'));
    await user.type(within(form).getByLabelText('Max HP'), '0');
    await user.click(within(form).getByRole('button', { name: 'Add character' }));
    expect(await within(form).findByText('Max HP must be at least 1.')).toBeInTheDocument();

    await user.clear(within(form).getByLabelText('Max HP'));
    await user.type(within(form).getByLabelText('Max HP'), '18');
    await user.clear(within(form).getByLabelText('AC'));
    await user.type(within(form).getByLabelText('AC'), '14');
    await user.clear(within(form).getByLabelText('Dex modifier'));
    await user.type(within(form).getByLabelText('Dex modifier'), '3');
    await user.click(within(form).getByRole('button', { name: 'Add character' }));

    await expect.poll(() => requests.find((r) => r.method === 'POST')).toBeDefined();
    expect(await requests.find((r) => r.method === 'POST')!.json()).toEqual({
      name: 'Nim',
      maxHp: 18,
      ac: 14,
      dexModifier: 3,
    });
  });

  it('deletes the table after confirmation and goes back to the list', async () => {
    server.use(
      http.get(`/api/tables/${id}`, () => HttpResponse.json(table)),
      http.delete(`/api/tables/${id}`, () => new HttpResponse(null, { status: 204 })),
      http.get('/api/tables', () => HttpResponse.json([])),
    );
    const { user, router } = renderRoute(`/tables/${id}`);

    await user.click(await screen.findByRole('button', { name: 'Delete table' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Tables' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/tables');
  });

  it('says so when the table does not exist', async () => {
    server.use(http.get(`/api/tables/${id}`, () => new HttpResponse(null, { status: 404 })));

    renderRoute(`/tables/${id}`);

    expect(await screen.findByText('Not found.')).toBeInTheDocument();
  });
});
