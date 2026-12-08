# Résumé — avancement du plan en cours

> Vue rapide, juste le tableau récapitulatif. Détail complet de chaque
> action (Problème/Correctif/Effort/Fichiers/Statut) : `plan-mark11.md`.
> Marks 1 à 10 sont tous clos et archivés dans `finished plan/`
> (`plan-mark1.md` à `plan-mark10.md`).
>
> **Convention Speckit (pilote depuis 2026-12-04)** : une action pilotée
> via [GitHub Spec Kit](https://github.com/github/spec-kit)
> (`specs/<feature>/`, voir `.specify/memory/constitution.md`) affiche
> ici l'avancement réel de son `tasks.md` (X/Y tâches cochées), pas
> seulement un statut générique "conçu"/"en cours" — tant que la revue
> testeur/pessimiste/candide n'a pas rendu son verdict, le statut reste
> qualifié d'« implémenté, en attente de revue », jamais « fait ». Voir
> aussi la règle 1bis de `.claude/agents/orchestrateur.md` : Speckit +
> agents seulement si forme structurellement nouvelle ET ship en prod —
> sinon agents seuls.

| # | Action | Statut |
|---|--------|--------|
| 1 | Brancher le jeu de démo « gémologie » dans l'onglet Démo | ✅ fait |
| 2 | Type `image` unifié (download/externe, multi-valeur) + classe `gisement` | ✅ fait |
| 3 | Sidebar utilisable sur Diagramme + sélection multi-classes/objets | 🔲 à faire — démarche interactive à ouvrir (groupée avec l'action 5) |
| 4 | Tri et filtrage des colonnes en vue tableau (Navigation) | 🔲 à faire — dispatch différé après l'action 2 |
| 5 | Icônes œil de la Sidebar : incohérence meta-classe/layer vs classe | 🔲 à faire — démarche interactive à ouvrir (groupée avec l'action 3) |
| 6 | Vue tableau (Navigation) : groupes dépliés par défaut | 🔲 à faire — dispatch différé après l'action 2 |
| 7 | Palette de couleurs configurable pour les classes | 🔲 à faire — dispatch différé après l'action 2, point à clarifier (id de classe) |
| 8 | Normaliser les classes en lignes DB avec id stable | 🔲 **PRIORITÉ** — dispatch différé après l'action 2, avant 3/5/6/7 |
| 9 | Notion de classe dérivée (héritage) | 🔲 à faire — démarche interactive différée, explicitement pas maintenant |
