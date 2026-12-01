# Résumé — avancement du plan en cours

> Vue rapide, juste le tableau récapitulatif. Détail complet de chaque
> action (Problème/Correctif/Effort/Fichiers/Statut) : `plan-mark5.md`.
> Mark 4 est clos (`plan-mark4.md`, section "## Clôture de Mark 4").

| # | Action | Statut |
|---|--------|--------|
| 1 | Page « Affichage » : vue tableau/carte | 🔷 conçu (détails rendu multi-classes à finaliser) |
| 2 | Configuration : groupements (domain) visibles dans les cartes | 🔷 conçu, dépend de l'action 1 |
| 3 | Sidebar dynamique (scope : page Affichage uniquement) | 🔷 conçu, 1 point ouvert (ET/OU entre dimensions) |
| 4 | Mini-graphe incrémental par objet (switch dans Diagramme) | 🔷 conçu, détails de rendu encore ouverts |
| 5 | Observabilité applicative : logs (Loki) + tracing (Tempo) | 🔷 conçu, détails d'intégration encore ouverts |
| 6 | ConfigurationPage.tsx : restructuration en onglets | ✅ fait |
| 7 | Monitoring applicatif (onglet Configuration, widgets custom) | 🔷 conçu, dépend de l'action 5, contenu widgets encore ouvert |
| 8 | Retrait de l'auto-expand NavigationPage.tsx (groupes repliés par défaut) | ✅ fait |
| 9 | Sidebar actuelle : layers en haut, comptages d'objets, unification | ✅ fait |
| 10 | Diagramme : agrégation des feuilles puis message si trop d'objets | 🔶 conçu, en cours d'implémentation |
| 11 | Configuration : nouvel onglet « Général » (période de grâce, réinit définitions, layers par défaut) | ✅ fait |
| 12 | Liste de tenants (Général) + sélecteur tenant global-admin | 🔶 conçu, en cours d'implémentation |
| 13 | Configuration Modèle : bouton création meta-classe (corrige régression #9) | 🔷 conçu, prêt à implémenter (#9 fait) |
| 14 | Onglet Token : création via fenêtre modale | 🔷 conçu, en attente (même fichier que 12/13/15, à grouper) |
| 15 | Onglet Ingestion : création/édition via fenêtre modale | 🔷 conçu, en attente (même fichier que 12/13/14, à grouper) |
| 16 | Bug Sidebar : choix de layer n'apparaît qu'en mode layer | 🟡 investigué, aucun bug confirmé (confusion filtre/arbre probable), attente confirmation utilisateur |
