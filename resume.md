# Résumé — avancement du plan en cours

> Vue rapide, juste le tableau récapitulatif. Détail complet de chaque
> action (Problème/Correctif/Effort/Fichiers/Statut) : `plan-mark12.md`.
> Marks 1 à 11 sont tous clos et archivés dans `finished plan/`
> (`plan-mark1.md` à `plan-mark11.md`).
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
| 1 | Sidebar utilisable sur Diagramme + sélection multi-classes/objets | 🔲 à faire — démarche interactive à ouvrir (groupée avec l'action 3) |
| 2 | Tri et filtrage des colonnes en vue tableau (Navigation) | 🔲 à faire |
| 3 | Icônes œil de la Sidebar : incohérence meta-classe/layer vs classe | 🔲 à faire — démarche interactive à ouvrir (groupée avec l'action 1) |
| 4 | Vue tableau (Navigation) : groupes dépliés par défaut | 🔲 à faire |
| 5 | Palette de couleurs configurable pour les classes | 🔲 à faire |
| 6 | Notion de classe dérivée (héritage) | 🔲 à faire — démarche interactive différée, explicitement pas maintenant |
| 7 | Groupe Affichage (Navbar) : régression table/carte + menu déroulant | ✅ fait |
| 8 | Renommer « meta_class » en « module » (vocabulaire + code + DB) | 🔲 à faire — dispatch différé après l'action 7 (collision de fichiers) |
| 9 | Modale/carte objet : grouper les attributs par domaine (« sub-card ») | 🔲 à faire — dispatch différé après les actions 7/8 (même fichier) |
| 10 | État de la vue encodé dans l'URL (liens partageables) | 🔲 à faire — démarche interactive à ouvrir (choix d'architecture routing) |
