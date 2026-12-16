# Résumé — avancement du plan en cours

> Vue rapide, juste le tableau récapitulatif. Détail complet de chaque
> action (Problème/Correctif/Effort/Fichiers/Statut) : `plan-mark16.md`
> (plan actif, passe visuelle/ergonomique) et `plan-mark17.md` (plan
> préparé, ex-contenu de Mark 16 — héritage/outillage/Dashboard,
> renommé le 2026-12-17 sur demande explicite de l'utilisateur). Mark
> 15 est clos et archivé dans `finished plan/` (`plan-mark15.md`) —
> toutes ses actions (1/2/3/4) livrées, voir sa section "## Clôture de
> Mark 15". Marks 1 à 15 sont tous clos et archivés dans
> `finished plan/` (`plan-mark1.md` à `plan-mark15.md`).
>
> **Convention Speckit** : pilote depuis 2026-12-04 (règle 1bis de
> `.claude/agents/orchestrateur.md` : Speckit + agents seulement si
> forme structurellement nouvelle ET ship en prod). **Override
> temporaire (2026-12-15)** : Spec Kit devient le défaut sur le travail
> réel à venir (pas seulement des bake-offs isolés), le temps
> d'accumuler des points de comparaison avant une nouvelle session de
> bilan — 2 bake-offs déjà menés (`etude/bakeoff-speckit-openspec-
> agents/`, `etude/bakeoff-colonnes-vues/`), score 1-1, voir
> `plan-mark17.md` action 3 pour le détail et la suite.
>
> Colonnes **Complexité**/**Risque**/**Commentaire** : voir
> `plan-mark13.md`/`plan-mark14.md` (archivés) pour leur définition
> d'origine — Complexité aligne l'échelle Effort sur les 3 paliers de
> revue croisée de l'orchestrateur (Minimal/Réduit/Normal) ; Risque
> évalue le danger de régression indépendamment de la complexité ;
> Commentaire regroupe démarche interactive (DI) et dépendances.

## Mark 16 — actif (passe visuelle/ergonomique concrète, créé 2026-12-17)

| # | Action | Statut | Complexité | Risque | Commentaire |
|---|--------|--------|------------|--------|-------------|
| 1 | Profondeur — ombres et rayons de coin unifiés | ✅ fait — box-shadow sur cartes/dropdown, 42 border-radius unifiés en tokens, e2e identique baseline | Minimal | Faible — CSS seulement | DI non. Aucune dépendance |
| 2 | Micro-interactions (boutons, hover, tunnel Sidebar) | 🔄 partiel — bouton (scale au clic) + hover ligne faits ; tunnel Sidebar volontairement non touché (display non animable, risque a11y disproportionné) | Réduit | Faible — transitions CSS, animation à vérifier sur le tunnel | DI non. Aucune dépendance |
| 3 | Dashboard en tuiles KPI | ➡️ déplacée vers `plan-mark17.md` action 7 | — | — | « Dashboard plus tard plan 17 » (2026-12-17) |
| 4 | Skeleton loaders | ✅ fait — SkeletonBlock.tsx générique, adopté sur TableView (chargement attributs groupe) | Minimal | Faible — nouveau composant + adoption ciblée | DI non. Aucune dépendance |
| 5 | Accent de couleur cohérent | ✅ vérifié, rien à changer — déjà cohérent partout (CTA/actif/focus), hypothèse initiale ne se confirme pas | Minimal | Faible — recherche + remplacements | DI non. Aucune dépendance |
| 6 | Empty states avec icône | ✅ fait — EmptyIcon/ErrorIcon ajoutées (EmptyState.tsx), adoptées sur ~10 points d'usage (Sidebar, NavigationPage, Diagram, Configuration) | Minimal | Faible — 1 composant + adoption | DI non. Aucune dépendance |
| 7 | Diagramme — légende repliable + menu contextuel clampé | 🔲 à faire | Réduit | Faible — 2 correctifs ciblés | DI non. Aucune dépendance |

## Mark 17 — préparé (ex-Mark 16 : héritage, outillage, Dashboard, bugs Diagramme déjà clos)

| # | Action | Statut | Complexité | Risque | Commentaire |
|---|--------|--------|------------|--------|-------------|
| 1 | Notion de classe dérivée (héritage) | 🔲 à faire — découpée en 6 sous-tâches (1a prête ; 1b/1c/1d attendent 1a ; 1e attend 1a/1c ; 1f : DI à ouvrir) | Normal (global) — détail : 1a Réduit, 1b/1d Normal, 1c Réduit, 1e Minimal, 1f Normal/Élevé | **Élevé** — 1b/1d/1f touchent le cœur de lecture/écriture et le tunnel Sidebar déjà fragile ; 1f comparable au renommage meta_class→module (4 passes nécessaires) | DI partielle (1a-1e actées, 1f à ouvrir). Dépendances : 1b/1c/1d → 1a ; 1e → 1a+1c ; 1f ordre vs 1a-1d à confirmer |
| 2 | Thread de vérification de connexion (reco/déco auto) | 🔲 à faire | Réduit si polling sur le mécanisme d'auth existant, Normal si architecture type WebSocket | Moyen — touche l'auth/session globale, un bug peut provoquer des déconnexions intempestives | DI oui. Aucune dépendance |
| 3 | Remplacer Spec Kit par OpenSpec (convention projet) | 🔄 en cours — 2 bake-offs menés, résultat 1-1, objectif recadré vers des critères de choix par tâche (pas une bascule unique) | Réduit | Faible — convention/outillage, bake-off réversible | DI partielle. Spec Kit en défaut temporaire pour le travail réel (voir header) le temps d'accumuler des données |
| 4 | Ajouter des hooks (type à clarifier) | 🔲 à faire | Indéterminé (dépend du type retenu) | Indéterminé — Claude Code hooks mal réglés = risque Moyen, hooks React/git plutôt Faible | DI oui. Chevauchement possible avec 3/5 |
| 5 | Définition de workflow configurant des contraintes | 🔲 à faire | Indéterminé (dépend du périmètre retenu) | Indéterminé — dépend fortement de ce que "contraintes" couvre réellement | DI oui. Chevauchement possible avec 3/4 |
| 6 | Gestion/affichage de l'historique des valeurs d'attribut | 🔲 à faire | Réduit (estimé) | Faible — lecture seule, additive, RBAC réutilise un pattern déjà établi | DI oui. Aucune dépendance |
| 7 | Rattrapage Dashboard (vision ergonomique IHM + tuiles KPI) | 🔲 à faire | Réduit | Faible — page isolée | Déplacée depuis plan-mark15.md 1c (2026-12-15). À intégrer : tuiles KPI (plan-mark16.md action 3, proposition 2026-12-17) en plus du rattrapage des 3 chantiers Mark13 |
| 8 | Bug : icônes de nœuds ovales sur la vue Diagramme | ✅ fait — width/height explicites ajoutées aux 2 SVG sources (backend class_icon.py, frontend classIcons.tsx), confirmé visuellement (capture Playwright) | Minimal | Faible — correctif ciblé, 2 fichiers | DI non. Découvert et corrigé le 2026-12-16, hors cycle de plan formel |
| 9 | Bug : couleur légende Diagramme non alignée sur les objets | ✅ fait — 2 bugs distincts corrigés (legend.data sans itemStyle ; resolveClassColor traitant `null` comme `undefined`, classColorMap vide), e2e identique baseline | Minimal | Faible — correctifs ciblés, pas de régression | DI non. Découvert et corrigé le 2026-12-17, hors cycle de plan formel |
