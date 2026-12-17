# Phase 0 Research: Recherche Navbar groupée multi-sélection

Aucun `NEEDS CLARIFICATION` restant dans le Technical Context du plan — les
2 ambiguïtés fonctionnelles ont déjà été levées en `/speckit-clarify` (voir
spec.md). Ce document couvre les décisions techniques d'implémentation
restantes (comment, pas quoi).

## Décision 1 — Où vit `handleAxisChange` ?

- **Decision**: Remonter `handleAxisChange` de `Sidebar.tsx` (actuellement
  une fonction locale, lignes ~337-349) vers `App.tsx`, comme un nouveau
  handler partagé (ex. `handleAxisChange(next: TunnelAxis)`) qui regroupe les
  7 setters déjà appelés (`onAxisChange`/`setAxis`, `onSelectedModulesChange`/
  `onSelectedLayersChange`, `onSelectedClassesChange`,
  `onHiddenObjectIdsChange`, plus les 3 states internes au tunnel visuel de
  Sidebar — `setLevel1Done`/`setLevel2Done`/`setLevel3Collapsed`/
  `setOpenLevel`, qui RESTENT dans `Sidebar.tsx` car ils ne concernent que
  l'affichage de son propre tunnel, pas l'état partagé).
- **Rationale**: FR-006 exige explicitement "exactement le même reset en
  cascade" pour Navbar ET Sidebar — la seule façon de garantir ça sans
  dupliquer la logique (et risquer une divergence future) est une source
  unique. `App.tsx` est déjà le détenteur de tous les états concernés
  (`axis`/`selectedLayers`/`selectedModules`/`selectedClasses`/
  `hiddenObjectIds`), c'est l'endroit naturel.
- **Alternatives considered**:
  - Dupliquer une version simplifiée dans `Navbar.tsx` : rejeté, viole
    explicitement FR-006 (risque de divergence silencieuse entre les 2
    points d'entrée, exactement ce que la clarification visait à éviter).
  - Exporter `handleAxisChange` depuis `Sidebar.tsx` et l'importer dans
    `Navbar.tsx` : rejeté, couplage étrange entre deux composants frères
    (Navbar dépendant d'un internal de Sidebar) et la partie "reset des 3
    states internes au tunnel visuel" n'a de sens que dans Sidebar — en
    extraire seulement la partie état partagé est plus propre.

## Décision 2 — Comment exposer Modules/Layers/Classes au composant Navbar ?

- **Decision**: `Navbar.tsx` fetch lui-même `apiReadClasses()` (déjà fait
  aujourd'hui pour résoudre les noms affichés des objets) et ajoute un fetch
  `apiGetDefaultLayers()` (actuellement fait uniquement par `Sidebar.tsx`).
  Les modules sont dérivés côté client des classes déjà chargées (un module
  = l'ensemble distinct des `ClassInfo.module`), pas un fetch séparé.
- **Rationale**: Ces 2 listes sont des référentiels globaux non filtrés par
  le tunnel (déjà le cas pour `apiReadClasses` dans Navbar aujourd'hui) —
  dupliquer ce fetch (déjà présent côté Sidebar) est cohérent avec la
  Constitution V (duplication acceptée entre deux zones aux responsabilités
  distinctes) plutôt que de faire dépendre Navbar de l'état interne de
  Sidebar, ou l'inverse.
- **Alternatives considered**:
  - Faire remonter `classes`/`defaultLayers` dans `App.tsx` et les passer en
    props aux deux : plus "DRY" mais première étape d'une centralisation
    plus large non demandée ici (hors scope, et cf. Constitution V — la
    duplication actuelle entre Sidebar/Navbar pour `apiReadClasses` existe
    déjà sans qu'elle ait été identifiée comme un problème).

## Décision 3 — Rendu des 4 groupes dans le dropdown Navbar

- **Decision**: Remplacer le `<ul className="navbar-search-results">` plat
  actuel par 4 sous-sections (Modules, Layers, Classes, Objets), chacune
  affichée seulement si elle a au moins un résultat. Modules/Layers/Classes
  réutilisent `CheckableFilterList` en mode `inline`, avec un nouveau prop
  optionnel `hideSearch?: boolean` (défaut `false`, rétrocompatible avec les
  usages existants dans `Sidebar.tsx`) qui masque la barre de recherche/
  regex/case-sensitive interne du composant — redondante ici puisque
  `items` reçu par chaque `CheckableFilterList` est déjà pré-filtré par le
  texte tapé dans la barre Navbar. Le groupe Objets garde un rendu dédié
  (groupé par classe, ligne = nom cliquable + case à cocher séparée), car
  son interaction (clic = ouvrir, case = masquer/afficher) ne correspond pas
  au pattern `CheckableFilterList` (un seul geste par ligne).
- **Rationale**: Évite de réinventer un composant de case à cocher déjà
  éprouvé (Constitution V, réutilisation naturelle) tout en respectant le
  comportement spécifique du groupe Objets (FR-009, double interaction).
- **Alternatives considered**: tout re-coder à la main (rejeté, duplique un
  pattern déjà résolu) ; plier le groupe Objets dans `CheckableFilterList`
  également (rejeté, ce composant n'a pas de notion de "clic sur le label
  ouvre autre chose que le toggle", changer son contrat pour ce seul usage
  serait une réutilisation forcée — Constitution V).
