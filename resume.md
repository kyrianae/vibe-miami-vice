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
| 1 | Vision ergonomique IHM — 1a CSS / 1b Cohérence composants / 1c Dashboard / 1d CSS mort / 1e TS mort / 1f HTML mort / 1g Modularité | 🔄 en cours — 1a **✅ fait** (commit `8793a45`, testeur 9/9 + testeur-global OK), 1f **✅ fait** (aucun HTML/gabarit mort, périmètre vide par nature), 1d **✅ fait** (~267 lignes CSS mortes supprimées de `styles.css`, build OK x2, 0 faux positif), 1e **✅ fait** (DiagramPage.tsx `readOnly` conservé — dette actée plan-mark2 §7a, non du code mort ; NavigationPage.tsx 4 paramètres `i` inutilisés retirés ; build + testeur-global OK, 2 itérations), 1b/1c/1g à dispatcher/finaliser | 1a Minimal (fait), 1f Minimal (fait), 1d Minimal (fait), 1e Minimal (fait), 1b/1g Réduit, 1c Réduit | Faible (1a/1f/1d/1e fait, 1c ciblé) à Moyen (1b/1g, remplacements/refactor sur plusieurs pages) | DI tenue, cadrage clos. 1d-1g ajoutées 2026-12-15 (passe fraîche zones mortes + modularité, indépendante de 1a-1c). 1b/1c/1g restent dispatchables en parallèle |
| 2 | Correctif : boucle de navigation sur l'URL racine nue | 🔲 à faire — diagnostic à approfondir | Indéterminé avant diagnostic, probablement Minimal/Réduit une fois la cause identifiée | Moyen — touche le routing central (`App.tsx`), un correctif maladroit peut casser la navigation entre pages | DI non. Méthodologie : Spec Kit (défaut temporaire 2026-12-15). Aucune dépendance |
| 3 | Passe de nettoyage — fichiers/worktrees de bake-off terminés | 🔲 à faire | Minimal | Faible — suppressions ciblées, pas de code applicatif | DI non. Aucune dépendance |

## Mark 16 — préparé (reliquats de Mark 14, en attente)

| # | Action | Statut | Complexité | Risque | Commentaire |
|---|--------|--------|------------|--------|-------------|
| 1 | Notion de classe dérivée (héritage) | 🔲 à faire — découpée en 6 sous-tâches (1a prête ; 1b/1c/1d attendent 1a ; 1e attend 1a/1c ; 1f : DI à ouvrir) | Normal (global) — détail : 1a Réduit, 1b/1d Normal, 1c Réduit, 1e Minimal, 1f Normal/Élevé | **Élevé** — 1b/1d/1f touchent le cœur de lecture/écriture et le tunnel Sidebar déjà fragile ; 1f comparable au renommage meta_class→module (4 passes nécessaires) | DI partielle (1a-1e actées, 1f à ouvrir). Dépendances : 1b/1c/1d → 1a ; 1e → 1a+1c ; 1f ordre vs 1a-1d à confirmer |
| 2 | Thread de vérification de connexion (reco/déco auto) | 🔲 à faire | Réduit si polling sur le mécanisme d'auth existant, Normal si architecture type WebSocket | Moyen — touche l'auth/session globale, un bug peut provoquer des déconnexions intempestives | DI oui. Aucune dépendance |
| 3 | Remplacer Spec Kit par OpenSpec (convention projet) | 🔄 en cours — 2 bake-offs menés, résultat 1-1, objectif recadré vers des critères de choix par tâche (pas une bascule unique) | Réduit | Faible — convention/outillage, bake-off réversible | DI partielle. Spec Kit en défaut temporaire pour le travail réel (voir header) le temps d'accumuler des données |
| 4 | Ajouter des hooks (type à clarifier) | 🔲 à faire | Indéterminé (dépend du type retenu) | Indéterminé — Claude Code hooks mal réglés = risque Moyen, hooks React/git plutôt Faible | DI oui. Chevauchement possible avec 3/5 |
| 5 | Définition de workflow configurant des contraintes | 🔲 à faire | Indéterminé (dépend du périmètre retenu) | Indéterminé — dépend fortement de ce que "contraintes" couvre réellement | DI oui. Chevauchement possible avec 3/4 |
| 6 | Gestion/affichage de l'historique des valeurs d'attribut | 🔲 à faire | Réduit (estimé) | Faible — lecture seule, additive, RBAC réutilise un pattern déjà établi | DI oui. Aucune dépendance |
