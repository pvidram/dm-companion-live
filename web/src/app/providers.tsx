import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Toaster } from 'sonner';
import type { Api } from '@/shared/api/client';
import { ApiContext } from '@/shared/api/context';

export function AppProviders({
  queryClient,
  api,
  children,
}: {
  queryClient: QueryClient;
  api: Api;
  children: ReactNode;
}) {
  return (
    <QueryClientProvider client={queryClient}>
      <ApiContext.Provider value={api}>
        {children}
        <Toaster position="top-center" richColors closeButton />
      </ApiContext.Provider>
    </QueryClientProvider>
  );
}
