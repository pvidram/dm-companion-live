import type { RouteObject } from 'react-router';
import { LandingPage } from '@/features/auth/landing-page';
import { RequireDm } from '@/features/auth/require-dm';
import { TableDetailPage } from '@/features/tables/table-detail-page';
import { TablesPage } from '@/features/tables/tables-page';
import { AppLayout } from './layout';
import { NotFoundPage } from './not-found';
import { MonstersPlaceholder } from './placeholders';

export const routes: RouteObject[] = [
  { path: '/', element: <LandingPage /> },
  {
    element: <RequireDm />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { path: '/tables', element: <TablesPage /> },
          { path: '/tables/:id', element: <TableDetailPage /> },
          { path: '/monsters', element: <MonstersPlaceholder /> },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
];
