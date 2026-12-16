# Résumé — avancement du plan en cours

> Vue rapide, juste le tableau récapitulatif. Détail complet de chaque
> action (Problème/Correctif/Effort/Fichiers/Statut) : `plan-mark15.md`
> (plan actif) et `plan-mark16.md` (plan préparé, en attente). Mark 14
> est clos et archivé dans `finished plan/` (`plan-mark14.md`) —
> clôture par découpage explicite (2026-12-15), pas "toutes actions
> terminées" : actions 2/3/7 livrées, action 4 partie dans
> `plan-mark15.md`, le reste (1/5/6/8/9/10) parti dans `plan-mark16.md`.
> Marks 1 à 14 sont tous clos et archivés dans `finished plan/`
> (`plan-mark1.md` à `plan-mark14.md`).
>
> **Convention Speckit** : pilote depuis 2026-12-04 (règle 1bis de
> `.claude/agents/orchestrateur.md` : Speckit + agents seulement si
> forme structurellement nouvelle ET ship en prod). **Override
> temporaire (2026-12-15)** : Spec Kit devient le défaut sur le travail
> réel à venir (pas seulement des bake-offs isolés), le temps
> d'accumuler des points de comparaison avant une nouvelle session de
> bilan — 2 bake-offs déjà menés (`etude/bakeoff-speckit-openspec-
> agents/`, `etude/bakeoff-colonnes-vues/`), score 1-1, voir
> `plan-mark16.md` action 3 pour le détail et la suite.
>
> Colonnes **Complexité**/**Risque**/**Commentaire** : voir
> `plan-mark13.md`/`plan-mark14.md` (archivés) pour leur définition
> d'origine — Complexité aligne l'échelle Effort sur les 3 paliers de
> revue croisée de l'orchestrateur (Minimal/Réduit/Normal) ; Risque
> évalue le danger de régression indépendamment de la complexité ;
> Commentaire regroupe démarche interactive (DI) et dépendances.

## Mark 15 — actif (scindé de Mark 14 action 4, 2026-12-15)

| # | Action | Statut | Complexité | Risque | Commentaire |
|---|--------|--------|------------|--------|-------------|
| 1a | Vision ergonomique IHM — fondations CSS | ✅ fait — commit `8793a45`, testeur 9/9 + testeur-global OK | Minimal | Faible — additif CSS pur | Variables fantômes (`--color-hover`/`--color-bg-card`) + `--color-danger/success/warning` + tokens `--font-size-*`/`--space-*`/`--radius-*` |
| 1b | Vision ergonomique IHM — cohérence transverse composants | ✅ fait — `Tabs.tsx` délègue à `SegmentedControl.tsx` (+ `keepMounted`), `Modal.tsx` adopté partout (4 modales + `DualListModal.tsx`), `ConfirmDialog.tsx` créé (remplace le `window.confirm` de suppression), conventions dans `doc/conventions-frontend.md`, `specifications/05-frontend.md` §6.38, build OK — revue croisée complète (testeur+pessimiste 2 itérations, testeur-global OK), correctifs : confirmation Escape sur 2 modales NavigationPage.tsx, ResizeObserver EChart OverviewPage.tsx, bouton ✕ Modal.tsx désactivé visuellement, §6.38 complété | Réduit | Moyen — remplacements Tabs/Modal/confirmation sur plusieurs pages | Unifier Tabs.tsx/SegmentedControl.tsx, adopter Modal.tsx partout, remplacer window.confirm, extraire best practices |
| 1d | Vision ergonomique IHM — zones mortes CSS | ✅ fait — commit `18be3ac`, ~267 lignes supprimées, build OK x2 | Minimal | Faible — suppression pure | `.filters` reconfirmé vivant ; vérification visuelle 3 thèmes recommandée (non faite, pas de navigateur dispo) |
| 1e | Vision ergonomique IHM — zones mortes TS/TSX | ✅ fait — commit `92d94b0`, 2 itérations | Minimal | Faible — suppression ciblée | `readOnly` DiagramPage.tsx réintégré (dette actée plan-mark2 §7a, pas du code mort) ; 4 paramètres inutilisés retirés NavigationPage.tsx |
| 1f | Vision ergonomique IHM — zones mortes HTML/gabarits | ✅ fait — commit `260373c` | Minimal | Nul — aucun changement de code | Constat : aucun HTML/gabarit mort (SPA React pure, pas de templating serveur) |
| 1g | Vision ergonomique IHM — modularité | ✅ fait — commit `8b166f1`. `NavigationPage.tsx` 3501→998 lignes, `ConfigurationPage.tsx` 2239→218 lignes, `JointMultiPicker.tsx` factorisé, hook `useModeleSectionState.ts` extrait, 21 tests Vitest, build+e2e vérifiés OK (identique baseline 25/11) | Réduit | Moyen — refactor sur fichiers denses (NavigationPage/ConfigurationPage) | Factoriser duplication, découper fichiers trop gros — détail complet `plan-mark15.md` §1 |
| 2 | Correctif : boucle de navigation sur l'URL racine nue | ✅ fait — Speckit `specs/004-fix-navigation-loop/`, 8/8 tâches. Garde ajoutée App.tsx, test Vitest reproduisant le bug (vérifié), e2e identique baseline 25/11 | Minimal (confirmé a posteriori) | Faible une fois corrigé — e2e confirme zéro régression | DI non. Méthodologie : Spec Kit (défaut temporaire 2026-12-15). T005 (vérif. navigateur réel) non faite par l'agent, ouverte pour l'utilisateur |
| 3 | Passe de nettoyage — fichiers/worktrees de bake-off terminés | ✅ fait (revue) — 9 worktrees/branches recensés, rien supprimé (décision explicite : attendre la décision bake-off plan-mark16.md action 3), aucun scratch isolé trouvé | Minimal | Faible — pas de code applicatif modifié | DI non. Dépend indirectement de plan-mark16.md action 3 pour une future suppression |
| 4 | Bug : légende diagramme ne reflète pas les vraies couleurs | 🔲 à faire — noté pour plus tard | Minimal | Faible — correctif ciblé, 1 fichier | DI non. Préexistant (Mark13 action 5), pas lié à 1a-1g. Aucune dépendance |

## Mark 16 — préparé (reliquats de Mark 14, en attente)

| # | Action | Statut | Complexité | Risque | Commentaire |
|---|--------|--------|------------|--------|-------------|
| 1 | Notion de classe dérivée (héritage) | 🔲 à faire — découpée en 6 sous-tâches (1a prête ; 1b/1c/1d attendent 1a ; 1e attend 1a/1c ; 1f : DI à ouvrir) | Normal (global) — détail : 1a Réduit, 1b/1d Normal, 1c Réduit, 1e Minimal, 1f Normal/Élevé | **Élevé** — 1b/1d/1f touchent le cœur de lecture/écriture et le tunnel Sidebar déjà fragile ; 1f comparable au renommage meta_class→module (4 passes nécessaires) | DI partielle (1a-1e actées, 1f à ouvrir). Dépendances : 1b/1c/1d → 1a ; 1e → 1a+1c ; 1f ordre vs 1a-1d à confirmer |
| 2 | Thread de vérification de connexion (reco/déco auto) | 🔲 à faire | Réduit si polling sur le mécanisme d'auth existant, Normal si architecture type WebSocket | Moyen — touche l'auth/session globale, un bug peut provoquer des déconnexions intempestives | DI oui. Aucune dépendance |
| 3 | Remplacer Spec Kit par OpenSpec (convention projet) | 🔄 en cours — 2 bake-offs menés, résultat 1-1, objectif recadré vers des critères de choix par tâche (pas une bascule unique) | Réduit | Faible — convention/outillage, bake-off réversible | DI partielle. Spec Kit en défaut temporaire pour le travail réel (voir header) le temps d'accumuler des données |
| 4 | Ajouter des hooks (type à clarifier) | 🔲 à faire | Indéterminé (dépend du type retenu) | Indéterminé — Claude Code hooks mal réglés = risque Moyen, hooks React/git plutôt Faible | DI oui. Chevauchement possible avec 3/5 |
| 5 | Définition de workflow configurant des contraintes | 🔲 à faire | Indéterminé (dépend du périmètre retenu) | Indéterminé — dépend fortement de ce que "contraintes" couvre réellement | DI oui. Chevauchement possible avec 3/4 |
| 6 | Gestion/affichage de l'historique des valeurs d'attribut | 🔲 à faire | Réduit (estimé) | Faible — lecture seule, additive, RBAC réutilise un pattern déjà établi | DI oui. Aucune dépendance |
| 7 | Rattrapage Dashboard (vision ergonomique IHM) | 🔲 à faire | Réduit | Faible — page isolée | Déplacée depuis plan-mark15.md 1c (2026-12-15). Socle composants, contrat d'erreur unifié, confirmation partagée (patterns déjà créés par plan-mark15.md 1b) |
