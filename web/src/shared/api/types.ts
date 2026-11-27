import type { paths } from './schema';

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
export type TableSummary = ResponseBody<'/api/tables', 'get'>[number];
export type TableDetail = ResponseBody<'/api/tables/{id}', 'get'>;
export type Character = TableDetail['characters'][number];
export type CharacterInput = RequestBody<'/api/tables/{id}/characters', 'post'>;
export type SrdSearchResult = ResponseBody<'/api/srd/monsters', 'get'>;
export type SrdSummary = SrdSearchResult['items'][number];
export type SrdMonster = ResponseBody<'/api/srd/monsters/{slug}', 'get'>;
export type Template = ResponseBody<'/api/monsters/templates/{id}', 'get'>;
export type TemplateInput = RequestBody<'/api/monsters/templates', 'post'>;
