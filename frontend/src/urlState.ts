// Encodage d'état dans l'URL (plan-mark13.md action 7, liens partageables).
//
// Convention de cohabitation URL/localStorage (correctif régression, résolu
// PAR CHAMP - l'ancien flag global `hasUrlState`/`hasAnyUrlState` faisait
// basculer TOUT le bloc d'état sur la query string dès qu'UN SEUL de ses 8
// paramètres était présent, retombant les 7 autres à leur défaut neutre au
// lieu de leur repli localStorage) : chaque champ (`tenant`, `axis`,
// `layers`, `modules`, `classes`, `hidden`, `view`, `cards`) vérifie
// indépendamment sa propre présence pour sa lecture initiale
// (`searchParams.has('xxx')`, voir App.tsx). Itération 2 (régression
// confirmée par revue croisée, 2026-12-10) : pour les 4 champs réellement
// PERSISTÉS en localStorage (`tenant`, `view`, `cards`, `layers`), la garde
// d'ÉCRITURE localStorage ne peut pas relire `searchParams` en direct -
// l'effet de sync état -> URL de App.tsx réécrit ces mêmes clés en continu
// dès qu'elles diffèrent de leur défaut neutre, donc une garde live resterait
// bloquée "vrai" pour toujours dès le premier choix utilisateur non-neutre.
// Ces 4 champs figent donc un booléen UNE SEULE FOIS au montage
// (`xWasInUrlAtMount`, App.tsx) - absent de l'URL à l'ouverture, le champ se
// restaure depuis son propre localStorage et continue d'y être persisté
// pour toute la session ; présent à l'ouverture (lien partagé), l'URL en est
// la source de vérité initiale et le localStorage du destinataire n'est
// jamais réécrit par cette session.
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
// (comportement inchangé) - son état initial est lu directement depuis
// l'URL, sans garde de repli localStorage (rien à y replier).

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
// App.tsx par l'action 7 itération 3 (voir commentaire d'en-tête de ce
// fichier ci-dessus) - reste ici pour être importé par les deux (App.tsx écrit,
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
