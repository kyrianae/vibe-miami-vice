# Conventions de composants partagés — frontend

> Issu de `plan-mark15.md` action 1b (rapport ergonomique 2026-12-15,
> zone 7 : patterns UI dupliqués/ad-hoc). Objectif : que les
> *nouvelles* fonctionnalités adoptent directement le socle de
> composants déjà en place, plutôt que de réimplémenter un pattern déjà
> résolu ailleurs — ce qui a créé les duplications que cette action
> corrige (`Tabs.tsx`/`SegmentedControl.tsx`, `.modal-overlay` nu,
> `window.confirm`).
>
> `doc/dev-workflow.md` couvre le pipeline d'agents (Speckit/worker/
> testeur/...), pas les conventions de code frontend : ce fichier est
> le point de référence dédié pour celles-ci. `specifications/
> 05-frontend.md` reste la source de vérité détaillée sur l'état et le
> contrat de chaque composant (props, comportement) ; ce document-ci
> ne liste que la règle à suivre et le composant à utiliser.

## Choisir 1 parmi N (sélecteur à options mutuellement exclusives)

Utiliser `frontend/src/components/SegmentedControl.tsx` — composant
contrôlé (`options`/`value`/`onChange`), accessible
(`role="radiogroup"`/`role="radio"`, roving tabindex, navigation
clavier complète).

Si un panneau de contenu est associé à chaque option (cas « onglets »),
utiliser `frontend/src/components/Tabs.tsx`, qui délègue déjà son
sélecteur à `SegmentedControl` — ne pas dupliquer sa logique de
panneaux. Par défaut l'onglet inactif est démonté (comportement
historique). Si les composants enfants portent un état local qui ne
doit pas se perdre au changement d'onglet (ex. une requête tapée dans
un onglet « Debug »), passer `keepMounted` : tous les panneaux restent
montés, l'onglet inactif est simplement caché en CSS
(`display: none`). Ce flag augmente le travail fait au montage de la
page (tous les panneaux s'initialisent, pas seulement celui affiché) —
à réserver aux cas qui en ont réellement besoin, pas à activer par
défaut.

**Ne jamais réimplémenter un bouton-groupe ad-hoc** (ex. l'ancien
`view-mode-switch` de la Navbar, les anciens `layout-btn`/badges/
`btn-group` cités par l'audit UX 2026-12-15 zone 9.3) : passer par l'un
des deux composants ci-dessus, quitte à l'étendre si son contrat ne
suffit pas plutôt que de contourner.

## Modales

Toute fenêtre modale passe par `frontend/src/components/Modal.tsx`
(props `open`/`title`/`onClose`/`onRequestClose`/`isDirty`/
`hideCloseButton`/`footer`). Il gère de façon uniforme ce qu'une
`.modal-overlay` écrite à la main oublie systématiquement : Echap,
focus-trap (Tab/Shift+Tab cyclent dans la modale), restauration du
focus sur l'élément déclencheur à la fermeture, ARIA
(`role="dialog"`, `aria-modal`, `aria-labelledby`).

**Ne jamais écrire un nouveau `.modal-overlay`/`.modal` à la main** —
même pour un besoin qui semble simple au départ : c'est exactement
ainsi que les instances existantes ont divergé (pas d'Escape, pas de
focus-trap, fermeture au clic extérieur sans confirmation même avec un
formulaire non enregistré).

## Confirmation destructive

Toute confirmation avant une action destructive (suppression, etc.)
passe par `frontend/src/components/ConfirmDialog.tsx`, bâti sur
`Modal.tsx` — cohérent visuellement avec le reste de l'app, focus-trap
et Echap inclus, contrairement à `window.confirm`.

**Ne jamais utiliser `window.confirm`** pour une suppression ou une
action destructive. (Une confirmation de type « fermer sans valider »
sur un contenu non enregistré — pas une suppression — peut rester en
`window.confirm` au cas par cas ; documenter le choix s'il diverge de
cette règle, comme fait dans `specifications/05-frontend.md`.)
