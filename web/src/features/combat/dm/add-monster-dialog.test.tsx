import { act, screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { toast } from 'sonner';
import { describe, expect, it, vi } from 'vitest';
import type { DmView, Template } from '@/shared/api/types';
import { i18n } from '@/shared/i18n';
import { CODE, commandFailure, commandOk, dmSnapshot, dmView } from '@/test/combat-fixtures';
import { createFakeHub } from '@/test/fake-hub';
import { goblinSummary, owlbearSummary } from '@/test/fixtures';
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
  notes: '',
};

function openCombat(view: DmView = dmView()) {
  server.use(
    http.get('/api/srd/monsters', ({ request }) => {
      const q = new URL(request.url).searchParams.get('q');
      const items = q === 'gob' ? [goblinSummary] : [owlbearSummary, goblinSummary];
      return HttpResponse.json({ items, page: 1, total: items.length });
    }),
    http.get('/api/monsters/templates', () => HttpResponse.json([veteran])),
  );
  const hub = createFakeHub();
  hub.reply('Join', () => dmSnapshot(view));
  hub.reply('AddMonster', () => commandOk(6));
  const app = renderRoute(`/combat/${CODE}`, { connectionFactory: hub.factory });
  return { hub, ...app };
}

async function openDialog(user: UserEvent) {
  await user.click(await screen.findByRole('button', { name: 'Add monster' }));
  return screen.findByRole('dialog');
}

describe('Add monster dialog', () => {
  it('adds an SRD monster with a count and rolled hit points', async () => {
    const { hub, user } = openCombat();
    const dialog = await openDialog(user);

    await user.clear(within(dialog).getByLabelText('Count'));
    await user.type(within(dialog).getByLabelText('Count'), '3');
    await user.click(within(dialog).getByRole('radio', { name: 'Rolled' }));
    await user.click(await within(dialog).findByRole('button', { name: 'Add Owlbear' }));

    expect(hub.callsTo('AddMonster')).toEqual([
      {
        method: 'AddMonster',
        args: [{ source: { srdSlug: 'owlbear' }, count: 3, rollHp: true, isHidden: false }, 5],
      },
    ]);
    expect(await within(dialog).findByText('Added Owlbear')).toBeInTheDocument();
  });

  it('searches the SRD with a debounce and stays open for the next monster', async () => {
    const { hub, user } = openCombat();
    const requests = recordRequests();
    const dialog = await openDialog(user);
    await within(dialog).findByRole('button', { name: 'Add Owlbear' });

    await user.type(within(dialog).getByRole('searchbox', { name: 'Search monsters' }), 'gob');

    await waitFor(() =>
      expect(within(dialog).queryByRole('button', { name: 'Add Owlbear' })).not.toBeInTheDocument(),
    );
    const searched = requests
      .map((r) => new URL(r.url))
      .filter((url) => url.pathname === '/api/srd/monsters');
    expect(searched.at(-1)?.searchParams.get('q')).toBe('gob');
    await user.click(within(dialog).getByRole('button', { name: 'Add Goblin Warrior' }));
    await waitFor(() => expect(hub.callsTo('AddMonster')).toHaveLength(1));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('adds a template, hidden', async () => {
    const { hub, user } = openCombat();
    const dialog = await openDialog(user);

    await user.click(within(dialog).getByRole('tab', { name: 'Templates' }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Add hidden' }));
    await user.click(await within(dialog).findByRole('button', { name: 'Add Bandido veterano' }));

    expect(hub.callsTo('AddMonster')[0]?.args).toEqual([
      { source: { templateId: veteran.id }, count: 1, rollHp: false, isHidden: true },
      5,
    ]);
  });

  it('validates and adds an ad hoc monster; a blank hit dice formula is sent as null', async () => {
    const { hub, user } = openCombat();
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('tab', { name: 'Ad hoc' }));
    const form = await within(dialog).findByRole('form', { name: 'Ad hoc' });

    await user.type(within(form).getByLabelText('Name'), 'Cultist');
    await user.clear(within(form).getByLabelText('Max HP'));
    await user.type(within(form).getByLabelText('Max HP'), '0');
    await user.click(within(form).getByRole('button', { name: 'Add' }));
    expect(await within(form).findByText('Max HP must be at least 1.')).toBeInTheDocument();
    expect(hub.callsTo('AddMonster')).toHaveLength(0);

    await user.clear(within(form).getByLabelText('Max HP'));
    await user.type(within(form).getByLabelText('Max HP'), '12');
    await user.clear(within(form).getByLabelText('AC'));
    await user.type(within(form).getByLabelText('AC'), '12');
    await user.clear(within(form).getByLabelText('Initiative bonus'));
    await user.type(within(form).getByLabelText('Initiative bonus'), '1');
    await user.click(within(form).getByRole('button', { name: 'Add' }));

    await waitFor(() => expect(hub.callsTo('AddMonster')).toHaveLength(1));
    expect(hub.callsTo('AddMonster')[0]?.args).toEqual([
      {
        source: { custom: { name: 'Cultist', maxHp: 12, ac: 12, initiativeBonus: 1, hpFormula: null } },
        count: 1,
        rollHp: false,
        isHidden: false,
      },
      5,
    ]);
  });

  it('says on every tab that templates are copied, so editing one later changes nothing in the combat', async () => {
    const { user } = openCombat();
    const dialog = await openDialog(user);
    const note = /editing a template later does not change monsters already in a combat/;

    for (const tab of ['SRD', 'Templates', 'Ad hoc']) {
      await user.click(within(dialog).getByRole('tab', { name: tab }));
      expect(within(dialog).getByText(note)).toBeInTheDocument();
    }
  });

  it('refuses a count outside 1 to 20', async () => {
    const { user } = openCombat();
    const dialog = await openDialog(user);

    await user.clear(within(dialog).getByLabelText('Count'));
    await user.type(within(dialog).getByLabelText('Count'), '21');

    expect(await within(dialog).findByText('Use a number from 1 to 20.')).toBeInTheDocument();
    expect(await within(dialog).findByRole('button', { name: 'Add Owlbear' })).toBeDisabled();
  });

  it('toasts a rejection and does not claim the monster was added', async () => {
    const error = vi.spyOn(toast, 'error');
    const { hub, user } = openCombat();
    hub.reply('AddMonster', () => commandFailure('MonsterNotFound', 5));
    const dialog = await openDialog(user);

    await user.click(await within(dialog).findByRole('button', { name: 'Add Owlbear' }));

    await waitFor(() => expect(error).toHaveBeenCalled());
    expect(error.mock.calls[0]?.[0]).toBe('That monster does not exist.');
    expect(within(dialog).queryByText('Added Owlbear')).not.toBeInTheDocument();
  });

  it('is not offered once the combat has ended', async () => {
    openCombat(dmView({ status: 'Ended' }));
    await screen.findByRole('list', { name: 'Initiative order' });

    expect(screen.queryByRole('button', { name: 'Add monster' })).not.toBeInTheDocument();
  });

  it('disables the inputs and the Add buttons while a command is in flight', async () => {
    const { hub, user } = openCombat();
    let release: () => void = () => undefined;
    hub.reply(
      'AddMonster',
      () =>
        new Promise((resolve) => {
          release = () => resolve(commandOk(6));
        }),
    );
    const dialog = await openDialog(user);
    await user.click(await within(dialog).findByRole('button', { name: 'Add Owlbear' }));

    await waitFor(() => expect(within(dialog).getByLabelText('Count')).toBeDisabled());
    expect(within(dialog).getByRole('button', { name: 'Add Owlbear' })).toBeDisabled();
    await user.click(within(dialog).getByRole('tab', { name: 'Ad hoc' }));
    const form = await within(dialog).findByRole('form', { name: 'Ad hoc' });
    for (const label of ['Name', 'Max HP', 'AC', 'Initiative bonus']) {
      expect(within(form).getByLabelText(label)).toBeDisabled();
    }
    expect(within(form).getByRole('button', { name: 'Add' })).toBeDisabled();

    await act(async () => release());

    await waitFor(() => expect(within(form).getByLabelText('Name')).toBeEnabled());
    expect(within(dialog).getByLabelText('Count')).toBeEnabled();
    expect(within(form).getByRole('button', { name: 'Add' })).toBeEnabled();
  });

  it('is available in Spanish', async () => {
    await act(() => i18n.changeLanguage('es'));
    const { user } = openCombat();

    await user.click(await screen.findByRole('button', { name: 'Añadir monstruo' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('tab', { name: 'Plantillas' })).toBeInTheDocument();
    expect(
      within(dialog).getByText(/editar una plantilla después no cambia los monstruos/),
    ).toBeInTheDocument();
  });
});
