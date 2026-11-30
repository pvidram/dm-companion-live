import { createContext, useContext } from 'react';
import { type CombatConnectionFactory, createSignalrConnection } from './combat-connection';

/** The way screens open a hub connection. The default is the real SignalR one; tests provide a fake. */
export const CombatConnectionContext = createContext<CombatConnectionFactory>(createSignalrConnection);

export function useCombatConnectionFactory(): CombatConnectionFactory {
  return useContext(CombatConnectionContext);
}
