// Encodage d'état dans l'URL (plan-mark13.md action 7, liens partageables).
//
// Convention de cohabitation URL/localStorage (décidée en dispatch) :
// l'URL devient la source de vérité pour TOUT ce module d'état dès que la
// query string contient AU MOINS UN des paramètres suivis ici (lien partagé
// ouvert) - dans ce cas chaque paramètre absent prend sa valeur par défaut
// "neutre" (jamais un repli silencieux vers localStorage, qui pourrait
// réintroduire un réglage différent de celui réellement partagé). Une visite
// sans AUCUN de ces paramètres (navigation normale, favori sur l'URL nue)
// continue de restaurer les réglages persistés en localStorage, comportement
// inchangé. Voir `App.tsx` (hasUrlState).
//
// Paramètre `colstate` (plan-mark13.md action 7, itération 3) : propre à
// NavigationPage.tsx (ignoré ailleurs), mais levé dans App.tsx avec le reste
// de cet état - un seul effet de sync URL (un seul `setSearchParams`)
// élimine la race condition confirmée entre deux useEffect indépendants qui
// patchaient l'URL dans le même commit React (`setSearchParams(prev => ...)`
// n'est PAS un état live composé comme `useState` : `prev` reste mémoïsé sur
// `location.search` du dernier rendu, donc le second effet à s'exécuter
// écrasait toujours le premier). colstate garde son propre régime de
// cohabitation URL/localStorage : jamais persisté en localStorage
// (comportement inchangé), donc PAS dans URL_STATE_KEYS/hasAnyUrlState
// ci-dessous (qui ne gouvernent que le repli localStorage des 8 autres
// paramètres) - son état initial est lu directement depuis l'URL, sans garde
// `hasUrlState`.
export const URL_STATE_KEYS = ['tenant', 'axis', 'layers', 'modules', 'classes', 'hidden', 'view', 'cards'] as const;

export function hasAnyUrlState(params: URLSearchParams): boolean {
  return URL_STATE_KEYS.some((k) => params.has(k));
}

export function parseStringSetParam(params: URLSearchParams, key: string): Set<string> {
  const raw = params.get(key);
  if (!raw) return new Set();
  return new Set(raw.split(',').map((v) => v.trim()).filter(Boolean));
}

export function parseNumberSetParam(params: URLSearchParams, key: string): Set<number> {
  const raw = params.get(key);
  if (!raw) return new Set();
  const out = new Set<number>();
  for (const part of raw.split(',')) {
    const n = Number(part);
    if (Number.isFinite(n)) out.add(n);
  }
  return out;
}

export function setOrDeleteParam(params: URLSearchParams, key: string, value: string | null): void {
  if (value === null || value === '') params.delete(key);
  else params.set(key, value);
}

export function setOrDeleteSetParam(params: URLSearchParams, key: string, value: Set<string> | Set<number>): void {
  setOrDeleteParam(params, key, [...value].join(','));
}

// Tri/filtre de colonne, vue tableau (plan-mark13.md action 2) : JSON compact
// {[groupKey]: {s?: {a: attrName, d: direction}, f?: {[attrName]: valeurs[]}}},
// groupes sans tri NI filtre omis. Levé depuis NavigationPage.tsx dans
// App.tsx par l'action 7 itération 3 (voir commentaire URL_STATE_KEYS
// ci-dessus) - reste ici pour être importé par les deux (App.tsx écrit,
// NavigationPage.tsx lit/modifie via les props reçues).
export type ColumnSortState = Record<string, { attrName: string; direction: 'asc' | 'desc' } | null>;
export type ColumnFiltersState = Record<string, Record<string, Set<string> | null>>;

interface SerializedColState {
  s?: { a: string; d: 'asc' | 'desc' };
  f?: Record<string, string[]>;
}

export function serializeColState(columnSort: ColumnSortState, columnFilters: ColumnFiltersState): string {
  const out: Record<string, SerializedColState> = {};
  const groupKeys = new Set([...Object.keys(columnSort), ...Object.keys(columnFilters)]);
  for (const groupKey of groupKeys) {
    const sort = columnSort[groupKey];
    const filters = columnFilters[groupKey] || {};
    const f: Record<string, string[]> = {};
    for (const [attrName, values] of Object.entries(filters)) {
      if (values && values.size > 0) f[attrName] = [...values];
    }
    const entry: SerializedColState = {};
    if (sort) entry.s = { a: sort.attrName, d: sort.direction };
    if (Object.keys(f).length > 0) entry.f = f;
    if (entry.s || entry.f) out[groupKey] = entry;
  }
  return Object.keys(out).length > 0 ? JSON.stringify(out) : '';
}

export function parseColState(raw: string | null): { columnSort: ColumnSortState; columnFilters: ColumnFiltersState } {
  if (!raw) return { columnSort: {}, columnFilters: {} };
  try {
    const parsed = JSON.parse(raw) as Record<string, SerializedColState>;
    const columnSort: ColumnSortState = {};
    const columnFilters: ColumnFiltersState = {};
    for (const [groupKey, entry] of Object.entries(parsed)) {
      if (entry.s) columnSort[groupKey] = { attrName: entry.s.a, direction: entry.s.d };
      if (entry.f) {
        columnFilters[groupKey] = Object.fromEntries(
          Object.entries(entry.f).map(([attrName, values]) => [attrName, new Set(values)]),
        );
      }
    }
    return { columnSort, columnFilters };
  } catch {
    return { columnSort: {}, columnFilters: {} };
  }
}
