import type { ReactNode } from 'react';
import type { CombatConnectionFactory } from './combat-connection';
import { CombatConnectionContext } from './combat-connection-context';

export function CombatConnectionProvider({
  factory,
  children,
}: {
  factory: CombatConnectionFactory;
  children: ReactNode;
}) {
  return <CombatConnectionContext.Provider value={factory}>{children}</CombatConnectionContext.Provider>;
}
