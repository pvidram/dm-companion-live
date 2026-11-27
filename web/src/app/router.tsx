import type { RouteObject } from 'react-router';
import { LandingPage } from '@/features/auth/landing-page';
import { RequireDm } from '@/features/auth/require-dm';
import { AppLayout } from './layout';
import { NotFoundPage } from './not-found';
import { MonstersPlaceholder, TablesPlaceholder } from './placeholders';

export const routes: RouteObject[] = [
  { path: '/', element: <LandingPage /> },
  {
    element: <RequireDm />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { path: '/tables', element: <TablesPlaceholder /> },
          { path: '/monsters', element: <MonstersPlaceholder /> },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
];
