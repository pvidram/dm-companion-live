import type { components, paths } from './schema';

type Json<R> = R extends { content: { 'application/json': infer B } } ? B : never;
type Responses<P extends keyof paths, M extends keyof paths[P]> = paths[P][M] extends { responses: infer R }
  ? R
  : never;

/** The JSON body of the 200 (or 201) response of an endpoint. */
export type ResponseBody<P extends keyof paths, M extends keyof paths[P]> =
  Responses<P, M> extends { 200: infer R }
    ? Json<R>
    : Responses<P, M> extends { 201: infer R }
      ? Json<R>
      : never;

/** The JSON request body of an endpoint. */
export type RequestBody<P extends keyof paths, M extends keyof paths[P]> = paths[P][M] extends {
  requestBody?: { content: { 'application/json': infer B } };
}
  ? B
  : never;

export type Me = ResponseBody<'/api/auth/me', 'get'>;
export type AuthProviders = ResponseBody<'/api/auth/providers', 'get'>;
export type TableSummary = ResponseBody<'/api/tables', 'get'>[number];
export type TableDetail = ResponseBody<'/api/tables/{id}', 'get'>;
export type Character = TableDetail['characters'][number];
export type CharacterInput = RequestBody<'/api/tables/{id}/characters', 'post'>;
export type SrdSearchResult = ResponseBody<'/api/srd/monsters', 'get'>;
export type SrdSummary = SrdSearchResult['items'][number];
export type SrdMonster = ResponseBody<'/api/srd/monsters/{slug}', 'get'>;
export type Template = ResponseBody<'/api/monsters/templates/{id}', 'get'>;
export type TemplateInput = RequestBody<'/api/monsters/templates', 'post'>;

type Schemas = components['schemas'];

export type DmView = Schemas['DmView'];
export type DmCombatant = DmView['combatants'][number];
export type PlayerView = Schemas['PlayerView'];
export type PlayerCombatant = PlayerView['combatants'][number];
export type HpBand = Schemas['HpBand'];
export type LogEntry = Schemas['LogEntryDto'];
export type SnapshotResult = Schemas['SnapshotResult'];
export type CommandResult = Schemas['CommandResult'];
export type AddMonsterInput = Schemas['AddMonsterInput'];
export type MonsterSourceInput = Schemas['MonsterSourceInput'];
export type CustomMonsterInput = Schemas['CustomMonsterInput'];
/** Every error code a hub call can answer: the domain's plus `SessionNotFound` and `NotJoined`. */
export type CombatErrorCode = Schemas['CombatErrorCode'];
export type JoinRequest = RequestBody<'/api/sessions/{code}/join', 'post'>;
export type JoinResponse = ResponseBody<'/api/sessions/{code}/join', 'post'>;
