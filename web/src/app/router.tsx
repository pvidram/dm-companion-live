import type { RouteObject } from 'react-router';
import { LandingPage } from '@/features/auth/landing-page';
import { RequireDm } from '@/features/auth/require-dm';
import { CombatPage } from '@/features/combat/dm/combat-page';
import { JoinPage } from '@/features/combat/player/join-page';
import { PlayPage } from '@/features/combat/player/play-page';
import { MonstersPage } from '@/features/monsters/monsters-page';
import { TableDetailPage } from '@/features/tables/table-detail-page';
import { TablesPage } from '@/features/tables/tables-page';
import { AppLayout } from './layout';
import { NotFoundPage } from './not-found';

export const routes: RouteObject[] = [
  { path: '/', element: <LandingPage /> },
  {
    element: <RequireDm />,
    children: [
      // The combat screen uses the whole window: it has its own header instead of the app layout.
      { path: '/combat/:code', element: <CombatPage /> },
      {
        element: <AppLayout />,
        children: [
          { path: '/tables', element: <TablesPage /> },
          { path: '/tables/:id', element: <TableDetailPage /> },
          { path: '/monsters', element: <MonstersPage /> },
          { path: '/monsters/srd/:slug', element: <MonstersPage /> },
          { path: '/monsters/templates/:id', element: <MonstersPage /> },
        ],
      },
    ],
  },
  // The player flow is public: guests have no DM session and use their own layout.
  { path: '/join', element: <JoinPage /> },
  { path: '/play/:code', element: <PlayPage /> },
  { path: '*', element: <NotFoundPage /> },
];
