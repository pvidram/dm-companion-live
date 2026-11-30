import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import type { Template } from '@/shared/api/types';
import { owlbear } from '@/test/fixtures';
import { recordRequests } from '@/test/handlers';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

const veteran: Template = {
  id: 'dddddddd-0000-0000-0000-000000000001',
  name: 'Bandido veterano',
  maxHp: 30,
  ac: 14,
  initiativeBonus: 3,
  hpFormula: '4d8+12',
  notes: 'Lleva una ballesta.',
};

const bodyOf = async (requests: Request[], method: string) =>
  requests.find((r) => r.method === method)!.json();

describe('Templates', () => {
  it('lists templates and shows one with its notes', async () => {
    server.use(
      http.get('/api/monsters/templates', () => HttpResponse.json([veteran])),
      http.get(`/api/monsters/templates/${veteran.id}`, () => HttpResponse.json(veteran)),
    );
    const { user } = renderRoute('/monsters?tab=templates');

    await user.click(await screen.findByRole('link', { name: /Bandido veterano/ }));

    const block = await screen.findByRole('article');
    expect(within(block).getByText('30 (4d8+12)')).toBeInTheDocument();
    expect(within(block).getByText('Lleva una ballesta.')).toBeInTheDocument();
  });

  it('validates and creates a template', async () => {
    server.use(
      http.get('/api/monsters/templates', () => HttpResponse.json([])),
      http.post('/api/monsters/templates', () => HttpResponse.json(veteran, { status: 201 })),
      http.get(`/api/monsters/templates/${veteran.id}`, () => HttpResponse.json(veteran)),
    );
    const requests = recordRequests();
    const { user, router } = renderRoute('/monsters/templates/new?tab=templates');
    const form = await screen.findByRole('form', { name: 'New template' });

    await user.type(within(form).getByLabelText('Name'), 'Bandido veterano');
    await user.clear(within(form).getByLabelText('Max HP'));
    await user.type(within(form).getByLabelText('Max HP'), '30');
    await user.clear(within(form).getByLabelText('AC'));
    await user.type(within(form).getByLabelText('AC'), '14');
    await user.clear(within(form).getByLabelText('Initiative bonus'));
    await user.type(within(form).getByLabelText('Initiative bonus'), '3');
    await user.type(within(form).getByLabelText('Hit dice (optional)'), '2d7');
    await user.click(within(form).getByRole('button', { name: 'Save template' }));
    expect(
      await within(form).findByText('Use dice like 2d8+2 (d4 to d20, up to 100 dice).'),
    ).toBeInTheDocument();

    await user.clear(within(form).getByLabelText('Hit dice (optional)'));
    await user.type(within(form).getByLabelText('Hit dice (optional)'), '4d8+12');
    await user.click(within(form).getByRole('button', { name: 'Save template' }));

    await expect.poll(() => router.state.location.pathname).toBe(`/monsters/templates/${veteran.id}`);
    expect(await bodyOf(requests, 'POST')).toEqual({
      name: 'Bandido veterano',
      maxHp: 30,
      ac: 14,
      initiativeBonus: 3,
      hpFormula: '4d8+12',
      notes: null,
    });
  });

  it('edits and deletes a template', async () => {
    server.use(
      http.get('/api/monsters/templates', () => HttpResponse.json([veteran])),
      http.get(`/api/monsters/templates/${veteran.id}`, () => HttpResponse.json(veteran)),
      http.put(`/api/monsters/templates/${veteran.id}`, () => new HttpResponse(null, { status: 204 })),
      http.delete(`/api/monsters/templates/${veteran.id}`, () => new HttpResponse(null, { status: 204 })),
    );
    const requests = recordRequests();
    const { user, router } = renderRoute(`/monsters/templates/${veteran.id}?tab=templates`);

    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    const form = screen.getByRole('form', { name: 'Edit' });
    await user.clear(within(form).getByLabelText('Name'));
    await user.type(within(form).getByLabelText('Name'), 'Capitán bandido');
    await user.click(within(form).getByRole('button', { name: 'Save template' }));
    await expect.poll(() => requests.some((r) => r.method === 'PUT')).toBe(true);
    expect(await bodyOf(requests, 'PUT')).toMatchObject({
      name: 'Capitán bandido',
      notes: 'Lleva una ballesta.',
    });

    await user.click(await screen.findByRole('button', { name: 'Delete template' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));

    await expect.poll(() => router.state.location.pathname).toBe('/monsters');
    expect(router.state.location.search).toBe('?tab=templates');
    const deleteAt = requests.findIndex((r) => r.method === 'DELETE');
    expect(deleteAt).toBeGreaterThanOrEqual(0);
    // the deleted template's detail must not be refetched (404) after the DELETE
    const refetches = requests
      .slice(deleteAt)
      .filter(
        (r) => r.method === 'GET' && new URL(r.url).pathname === `/api/monsters/templates/${veteran.id}`,
      );
    expect(refetches).toHaveLength(0);
  });

  it('copies an SRD monster into a new template', async () => {
    server.use(
      http.get('/api/srd/monsters', () => HttpResponse.json({ items: [], page: 1, total: 0 })),
      http.get('/api/srd/monsters/owlbear', () => HttpResponse.json(owlbear)),
      http.post('/api/monsters/templates/from-srd/owlbear', () =>
        HttpResponse.json(
          {
            ...veteran,
            name: 'Owlbear',
            maxHp: 59,
            ac: 13,
            initiativeBonus: 1,
            hpFormula: '7d10+21',
            notes: '',
          },
          { status: 201 },
        ),
      ),
      http.get('/api/monsters/templates', () => HttpResponse.json([])),
      http.get(`/api/monsters/templates/${veteran.id}`, () => HttpResponse.json(veteran)),
    );
    const requests = recordRequests();
    const { user, router } = renderRoute('/monsters/srd/owlbear');

    await user.click(await screen.findByRole('button', { name: 'Copy to template' }));

    await expect.poll(() => router.state.location.pathname).toBe(`/monsters/templates/${veteran.id}`);
    const copy = requests.find((r) => r.method === 'POST')!;
    expect(new URL(copy.url).searchParams.get('lang')).toBe('en');
  });

  it('leaves edit mode when switching to another cached template', async () => {
    const captain: Template = { ...veteran, id: 'dddddddd-0000-0000-0000-000000000002', name: 'Capitán' };
    server.use(
      http.get('/api/monsters/templates', () => HttpResponse.json([veteran, captain])),
      http.get(`/api/monsters/templates/${veteran.id}`, () => HttpResponse.json(veteran)),
      http.get(`/api/monsters/templates/${captain.id}`, () => HttpResponse.json(captain)),
    );
    const { user } = renderRoute(`/monsters/templates/${veteran.id}?tab=templates`);
    await screen.findByRole('article');
    await user.click(await screen.findByRole('link', { name: /Capitán/ }));
    await screen.findByRole('heading', { name: 'Capitán' });
    await user.click(screen.getByRole('link', { name: /Bandido veterano/ }));
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('form', { name: 'Edit' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: /Capitán/ }));

    expect(screen.queryByRole('form', { name: 'Edit' })).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Capitán' })).toBeInTheDocument();
  });
});
