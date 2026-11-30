import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import type { TableDetail } from '@/shared/api/types';
import { CODE, dmSnapshot, SESSION_ID } from '@/test/combat-fixtures';
import { createFakeHub } from '@/test/fake-hub';
import { problem, recordRequests } from '@/test/handlers';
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
  it('does not refetch the deleted table after the DELETE', async () => {
    server.use(
      http.get(`/api/tables/${id}`, () => HttpResponse.json(table)),
      http.delete(`/api/tables/${id}`, () => new HttpResponse(null, { status: 204 })),
    );
    const requests = recordRequests();
    const { user, router } = renderRoute(`/tables/${id}`);

    await user.click(await screen.findByRole('button', { name: 'Delete table' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Tables' })).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 50));

    const deleteIndex = requests.findIndex((r) => r.method === 'DELETE');
    expect(deleteIndex).toBeGreaterThan(-1);
    expect(
      requests.slice(deleteIndex + 1).some((r) => r.method === 'GET' && r.url.endsWith(`/api/tables/${id}`)),
    ).toBe(false);
    expect(router.state.location.pathname).toBe('/tables');
  });

  it('keeps the typed character values when the server rejects them', async () => {
    server.use(
      http.get(`/api/tables/${id}`, () => HttpResponse.json(table)),
      http.post(`/api/tables/${id}/characters`, () => problem(400, 'InvalidValue')),
    );
    const { user } = renderRoute(`/tables/${id}`);
    const form = await screen.findByRole('form', { name: 'Add character' });

    await user.type(within(form).getByLabelText('Name'), 'Nim');
    await user.click(within(form).getByRole('button', { name: 'Add character' }));

    expect(await within(form).findByText('Some value is not valid.')).toBeInTheDocument();
    expect(within(form).getByLabelText('Name')).toHaveValue('Nim');
    expect(within(form).getByLabelText('Max HP')).toHaveValue(10);
  });

  it('keeps the typed table name when the server rejects the rename', async () => {
    server.use(
      http.get(`/api/tables/${id}`, () => HttpResponse.json(table)),
      http.put(`/api/tables/${id}`, () => problem(400, 'InvalidValue')),
    );
    const { user } = renderRoute(`/tables/${id}`);

    const input = await screen.findByLabelText('Table name');
    await user.clear(input);
    await user.type(input, 'Otra mesa');
    await user.click(screen.getByRole('button', { name: 'Rename' }));

    expect(await screen.findByText('Some value is not valid.')).toBeInTheDocument();
    expect(screen.getByLabelText('Table name')).toHaveValue('Otra mesa');
  });

  it('drops a failed update error when the edit is cancelled', async () => {
    server.use(
      http.get(`/api/tables/${id}`, () => HttpResponse.json(table)),
      http.put(`/api/tables/${id}/characters/${table.characters[0]!.id}`, () => problem(400, 'InvalidValue')),
    );
    const { user } = renderRoute(`/tables/${id}`);

    const row = await screen.findByRole('listitem', { name: 'Lyra' });
    await user.click(within(row).getByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('button', { name: 'Save character' }));
    expect(await screen.findByText('Some value is not valid.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(
      within(screen.getByRole('listitem', { name: 'Lyra' })).getByRole('button', { name: 'Edit' }),
    );

    expect(screen.queryByText('Some value is not valid.')).not.toBeInTheDocument();
  });

  it('starts a combat for the table and opens its screen', async () => {
    server.use(
      http.get(`/api/tables/${id}`, () => HttpResponse.json(table)),
      http.post(`/api/tables/${id}/sessions`, () =>
        HttpResponse.json({ sessionId: SESSION_ID, joinCode: CODE }, { status: 201 }),
      ),
    );
    const hub = createFakeHub();
    hub.reply('Join', () => dmSnapshot());
    const { user, router } = renderRoute(`/tables/${id}`, { connectionFactory: hub.factory });

    await user.click(await screen.findByRole('button', { name: 'Start combat' }));

    await expect.poll(() => router.state.location.pathname).toBe(`/combat/${CODE}`);
    expect(await screen.findByRole('list', { name: 'Initiative order' })).toBeInTheDocument();
  });

  it('goes back to the live combat instead of offering to start another', async () => {
    server.use(
      http.get(`/api/tables/${id}`, () =>
        HttpResponse.json({ ...table, activeSession: { code: CODE, status: 'Active' } }),
      ),
    );
    const hub = createFakeHub();
    hub.reply('Join', () => dmSnapshot());
    const { user, router } = renderRoute(`/tables/${id}`, { connectionFactory: hub.factory });

    const link = await screen.findByRole('link', { name: `Back to combat (${CODE})` });
    expect(screen.queryByRole('button', { name: 'Start combat' })).not.toBeInTheDocument();
    await user.click(link);

    await expect.poll(() => router.state.location.pathname).toBe(`/combat/${CODE}`);
  });

  it('says so and switches to "Back to combat" when a combat was already started elsewhere', async () => {
    let live = false;
    server.use(
      http.get(`/api/tables/${id}`, () =>
        HttpResponse.json(live ? { ...table, activeSession: { code: CODE, status: 'Lobby' } } : table),
      ),
      http.post(`/api/tables/${id}/sessions`, () => {
        live = true;
        return problem(409, 'SessionAlreadyActive');
      }),
    );
    const { user } = renderRoute(`/tables/${id}`);

    await user.click(await screen.findByRole('button', { name: 'Start combat' }));

    expect(await screen.findByText('This table already has a combat in progress.')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: `Back to combat (${CODE})` })).toBeInTheDocument();
  });
});
