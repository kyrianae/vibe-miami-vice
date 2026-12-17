# Phase 1 Data Model: Recherche Navbar groupée multi-sélection

Pas de nouvelle entité persistée (aucun changement backend/DB). Ce document
couvre l'état en mémoire (React) concerné et l'interface de props qui
traverse `App.tsx` → `Navbar.tsx`/`Sidebar.tsx`.

## État partagé (déjà existant dans `App.tsx`, aucun nouveau champ)

| État | Type | Détenu par | Consommé par (avant) | Consommé par (après cette feature) |
|------|------|-----------|----------------------|-------------------------------------|
| `axis` | `TunnelAxis` (`'layer' \| 'module'`) | `App.tsx` | Sidebar | Sidebar + Navbar |
| `selectedLayers` | `Set<string>` | `App.tsx` | Sidebar, pages | Sidebar, pages, Navbar |
| `selectedModules` | `Set<string>` | `App.tsx` | Sidebar, pages | Sidebar, pages, Navbar |
| `selectedClasses` | `Set<string>` (clé `"<module>::<class>"`) | `App.tsx` | Sidebar, pages | Sidebar, pages, Navbar |
| `hiddenObjectIds` | `Set<number>` | `App.tsx` | Sidebar, DiagramPage | Sidebar, DiagramPage, Navbar |
| `workingTenant` | `string \| null` | `App.tsx` | déjà partout (Navbar y compris depuis plan-mark18) | inchangé |

**Invariant préservé** (déjà en place, pas introduit par cette feature) :
`selectedLayers` et `selectedModules` ne sont jamais tous les deux non-vides
— un changement d'axe vide l'autre, ET `selectedClasses` ET
`hiddenObjectIds` (reset en cascade complet, cf. Décision 1 de
`research.md`).

## Nouveau handler partagé (`App.tsx`)

```ts
function handleAxisChange(next: TunnelAxis) {
  if (next === axis) return;
  setAxis(next);
  if (next === 'layer') setSelectedModules(new Set());
  else setSelectedLayers(new Set());
  setSelectedClasses(new Set());
  setHiddenObjectIds(new Set());
}
```

Remplace l'actuel `handleAxisChange` local de `Sidebar.tsx` (qui, en plus de
ces lignes, pilotait aussi `setLevel1Done`/`setLevel2Done`/
`setLevel3Collapsed`/`setOpenLevel` — ces 4 states RESTENT locaux à
`Sidebar.tsx`, propres à l'affichage de son propre tunnel visuel, pas à
l'état partagé). `Sidebar.tsx` appelle désormais ce handler remonté (reçu en
prop `onAxisChange`, remplaçant son usage actuel qui ne faisait que
`setAxis` côté App) PUIS applique ses 4 resets locaux. `Navbar.tsx` reçoit
et appelle la même prop, sans rien connaître des 4 states internes de
Sidebar.

## Entité d'affichage : résultat groupé (purement local à `Navbar.tsx`, pas d'état partagé)

```ts
interface GroupedResult {
  kind: 'module' | 'layer' | 'class' | 'object';
  value: string;        // nom de module/layer, clé composite "<module>::<class>", ou id d'objet (string)
  label: string;        // texte affiché
  module?: string;      // uniquement pour kind === 'class' | 'object' (badge module)
}
```

Dérivé localement dans `Navbar.tsx` à chaque frappe (filtrage client sur
`classes`/`defaultLayers`/modules dérivés, déjà en mémoire) + le résultat
serveur existant (`apiSearch`) pour le groupe Objets — jamais stocké dans
`App.tsx`, car purement un résultat de recherche transitoire, pas un état de
sélection.

## Nouveau prop de `CheckableFilterList.tsx`

| Prop | Type | Défaut | Effet |
|------|------|--------|-------|
| `hideSearch` | `boolean` | `false` | Masque la barre de recherche + bascules regex/case-sensitive internes. Aucun changement de comportement pour les usages existants (Sidebar.tsx, qui ne le passe pas). |
