import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import type { TableSummary } from '@/shared/api/types';
import { problem, recordRequests } from '@/test/handlers';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

const costa: TableSummary = {
  id: 'aaaaaaaa-0000-0000-0000-000000000001',
  name: 'Costa de Sal',
  characterCount: 3,
};
const cripta: TableSummary = {
  id: 'aaaaaaaa-0000-0000-0000-000000000002',
  name: 'La cripta',
  characterCount: 0,
};

describe('TablesPage', () => {
  it('lists the tables with their character count', async () => {
    server.use(http.get('/api/tables', () => HttpResponse.json([costa])));

    renderRoute('/tables');

    const link = await screen.findByRole('link', { name: /Costa de Sal/ });
    expect(link).toHaveAttribute('href', `/tables/${costa.id}`);
    expect(link).toHaveTextContent('3 characters');
  });

  it('validates the name before sending anything', async () => {
    server.use(http.get('/api/tables', () => HttpResponse.json([])));
    const requests = recordRequests();
    const { user } = renderRoute('/tables');

    await user.click(await screen.findByRole('button', { name: 'Create table' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The name must have 1 to 80 characters.');
    expect(requests.some((r) => r.method === 'POST')).toBe(false);
  });

  it('creates a table with the antiforgery token and refreshes the list', async () => {
    let tables: TableSummary[] = [];
    server.use(
      http.get('/api/tables', () => HttpResponse.json(tables)),
      http.post('/api/tables', () => {
        tables = [cripta];
        return HttpResponse.json({ id: cripta.id, name: cripta.name, characters: [] }, { status: 201 });
      }),
    );
    const requests = recordRequests();
    const { user } = renderRoute('/tables');

    await user.type(await screen.findByLabelText('New table name'), '  La cripta ');
    await user.click(screen.getByRole('button', { name: 'Create table' }));

    expect(await screen.findByRole('link', { name: /La cripta/ })).toBeInTheDocument();
    const post = requests.find((r) => r.method === 'POST')!;
    expect(post.headers.get('X-CSRF-TOKEN')).toBe('token-1');
    expect(await post.json()).toEqual({ name: 'La cripta' });
    expect(screen.getByLabelText('New table name')).toHaveValue('');
  });

  it('shows the error code the server answers', async () => {
    server.use(
      http.get('/api/tables', () => HttpResponse.json([])),
      http.post('/api/tables', () => problem(400, 'InvalidValue')),
    );
    const { user } = renderRoute('/tables');

    await user.type(await screen.findByLabelText('New table name'), 'X');
    await user.click(screen.getByRole('button', { name: 'Create table' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Some value is not valid.');
  });

  it('returns to the landing page when the session expires', async () => {
    server.use(http.get('/api/tables', () => new HttpResponse(null, { status: 401 })));
    const { router } = renderRoute('/tables');

    expect(await screen.findByRole('button', { name: 'Sign in (dev)' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });
});
