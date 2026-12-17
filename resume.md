# Résumé — avancement du plan en cours

> Vue rapide, juste le tableau récapitulatif. Détail complet de chaque
> action (Problème/Correctif/Effort/Fichiers/Statut) : `plan-mark17.md`
> (plan actif). Mark 16 est clos et archivé dans `finished plan/`
> (`plan-mark16.md`) — les 6 actions traitées (1, 2, 4, 5, 6, 7) sont
> livrées, action 3 déplacée vers `plan-mark17.md` action 7 (pas
> abandonnée) — voir sa section "## Clôture de Mark 16". Marks 1 à 16
> sont tous clos et archivés dans `finished plan/` (`plan-mark1.md` à
> `plan-mark16.md`).
>
> **Convention Speckit** : pilote depuis 2026-12-04 (règle 1bis de
> `.claude/agents/orchestrateur.md` : Speckit + agents seulement si
> forme structurellement nouvelle ET ship en prod), puis **override
> temporaire (2026-12-15)** le temps d'accumuler des points de
> comparaison (2 bake-offs menés, `etude/bakeoff-speckit-openspec-
> agents/`, `etude/bakeoff-colonnes-vues/`, score 1-1). **Décision
> actée (2026-12-17)** : OpenSpec est écarté, Speckit devient le défaut
> sur tout le travail réel jusqu'à nouvel ordre explicite — ce n'est
> plus une mesure provisoire en attente de bilan, voir `plan-mark17.md`
> action 3 pour le détail.
>
> Colonnes **Complexité**/**Risque**/**Commentaire** : voir
> `plan-mark13.md`/`plan-mark14.md` (archivés) pour leur définition
> d'origine — Complexité aligne l'échelle Effort sur les 3 paliers de
> revue croisée de l'orchestrateur (Minimal/Réduit/Normal) ; Risque
> évalue le danger de régression indépendamment de la complexité ;
> Commentaire regroupe démarche interactive (DI) et dépendances.

## Mark 17 — actif (héritage, outillage, Dashboard, bugs Diagramme déjà clos)

| # | Action | Statut | Complexité | Risque | Commentaire |
|---|--------|--------|------------|--------|-------------|
| 1 | Notion de classe dérivée (héritage) | 🔲 à faire — découpée en 6 sous-tâches (1a prête ; 1b/1c/1d attendent 1a ; 1e attend 1a/1c ; 1f : DI à ouvrir) | Normal (global) — détail : 1a Réduit, 1b/1d Normal, 1c Réduit, 1e Minimal, 1f Normal/Élevé | **Élevé** — 1b/1d/1f touchent le cœur de lecture/écriture et le tunnel Sidebar déjà fragile ; 1f comparable au renommage meta_class→module (4 passes nécessaires) | DI partielle (1a-1e actées, 1f à ouvrir). Dépendances : 1b/1c/1d → 1a ; 1e → 1a+1c ; 1f ordre vs 1a-1d à confirmer |
| 2 | Thread de vérification de connexion (reco/déco auto) | ✅ fait — polling 60s + events navigateur + Toast + indicateur Navbar ; correctifs 2e itération (classe HttpError, mutex checkConnectivity) | Réduit | Moyen — touche l'auth/session globale, un bug peut provoquer des déconnexions intempestives | DI faite. Dette assumée hors périmètre : pas de signal sur 502 proxy Vite ni panne Keycloak isolée |
| 3 | Remplacer Spec Kit par OpenSpec (convention projet) | ✅ clos — décision actée 2026-12-17 : OpenSpec écarté, Speckit devient le défaut permanent (plus une mesure provisoire) | Réduit | Faible — convention/outillage | DI partielle (2 bake-offs, puis décision finale de l'utilisateur) |
| 4 | Ajouter des hooks (type à clarifier) | 🔲 à faire | Indéterminé (dépend du type retenu) | Indéterminé — Claude Code hooks mal réglés = risque Moyen, hooks React/git plutôt Faible | DI oui. Chevauchement possible avec 3/5 |
| 5 | Définition de workflow configurant des contraintes | 🔲 à faire | Indéterminé (dépend du périmètre retenu) | Indéterminé — dépend fortement de ce que "contraintes" couvre réellement | DI oui. Chevauchement possible avec 3/4 |
| 6 | Gestion/affichage de l'historique des valeurs d'attribut | 🔲 à faire | Réduit (estimé) | Faible — lecture seule, additive, RBAC réutilise un pattern déjà établi | DI oui. Aucune dépendance |
| 7 | Rattrapage Dashboard (vision ergonomique IHM + tuiles KPI) | 🔲 à faire | Réduit | Faible — page isolée | Déplacée depuis plan-mark15.md 1c (2026-12-15) puis plan-mark16.md 3 (2026-12-17). À intégrer : tuiles KPI en plus du rattrapage des 3 chantiers Mark13 |
| 8 | Bug : icônes de nœuds ovales sur la vue Diagramme | ✅ fait — width/height explicites ajoutées aux 2 SVG sources (backend class_icon.py, frontend classIcons.tsx), confirmé visuellement (capture Playwright) | Minimal | Faible — correctif ciblé, 2 fichiers | DI non. Découvert et corrigé le 2026-12-16, hors cycle de plan formel |
| 9 | Bug : couleur légende Diagramme non alignée sur les objets | ✅ fait — 2 bugs distincts corrigés (legend.data sans itemStyle ; resolveClassColor traitant `null` comme `undefined`, classColorMap vide), e2e identique baseline | Minimal | Faible — correctifs ciblés, pas de régression | DI non. Découvert et corrigé le 2026-12-17, hors cycle de plan formel |
| 10 | Test e2e flaky : `contextbar-url-sync.spec.ts` utilise `localhost` | ✅ fait — 3 occurrences remplacées par des chemins relatifs | Minimal | Faible — 1 fichier de test | DI non. Repéré et corrigé le 2026-12-17, hors cycle de plan formel |
| 11 | Bug : changement de tenant ne rafraîchit pas Navigation/Diagramme (F5 requis) | 🔄 en cours — dispatché en parallèle de l'action 2, fichiers disjoints | Indéterminé avant diagnostic confirmé | Moyen — affecte l'usage courant multi-tenant | DI non. Signalé 2026-12-17, hors cycle de plan formel |
| 12 | Navbar : recherche recentrée, tenant déplacé, recherche groupée multi-sélection | ✅ fait — démarche Speckit intégrale (`specs/006-navbar-recherche-groupee/`), 6/6 tests e2e verts | Normal | Faible — additif, tunnel Sidebar inchangé | DI tenue (2 questions). Hors cycle de plan formel |
| 13 | Bug pré-existant : conflit recherche Navbar / panneau Filtres Sidebar | ✅ fait — 1ère tentative (z-index) abandonnée (cassait le sens inverse), correctif retenu : Navbar ferme son dropdown au survol de la Sidebar | Minimal | Faible — 1 écouteur d'événement | DI non. Découvert en validant l'action 12, non causé par elle |
| 14 | Recherche Navbar : surlignage du texte tapé (vidéo inversée) | ✅ fait — `highlightMatch` + `CheckableFilterListItem.labelNode` (additif), 4 groupes de résultats | Réduit | Faible — additif, aucun comportement existant changé | DI non. Hors cycle de plan formel |
