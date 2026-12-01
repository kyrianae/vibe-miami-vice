# Résumé — avancement du plan en cours

> Vue rapide, juste le tableau récapitulatif. Détail complet de chaque
> action (Problème/Correctif/Effort/Fichiers/Statut) : `plan-mark5.md`.
> Mark 4 est clos (`plan-mark4.md`, section "## Clôture de Mark 4").

| # | Action | Statut |
|---|--------|--------|
| 1 | Page « Affichage » : vue tableau/carte | 🔶 conçu, en cours d'implémentation (groupé avec #3) |
| 2 | Configuration : groupements (domain) visibles dans les cartes | 🔷 conçu, dépend de l'action 1 |
| 3 | Sidebar dynamique (scope : page Affichage uniquement) | 🔶 conçu, en cours d'implémentation (groupé avec #1) |
| 4 | Mini-graphe incrémental par objet (switch dans Diagramme) | 🔶 conçu, en cours d'implémentation |
| 5 | Observabilité applicative : logs (Loki) + tracing (Tempo) | 🔷 conçu, détails d'intégration encore ouverts |
| 6 | ConfigurationPage.tsx : restructuration en onglets | ✅ fait (retrait du placeholder Monitoring à prévoir avec l'action 7) |
| 7 | Monitoring applicatif (page Navbar dédiée, widgets custom) | 🔷 conçu, dépend de l'action 5, contenu widgets encore ouvert — révisé : page Navbar, plus un onglet Configuration |
| 8 | Retrait de l'auto-expand NavigationPage.tsx (groupes repliés par défaut) | ✅ fait |
| 9 | Sidebar actuelle : layers en haut, comptages d'objets, unification | ✅ fait |
| 10 | Diagramme : agrégation des feuilles puis message si trop d'objets | ✅ fait |
| 11 | Configuration : nouvel onglet « Général » (période de grâce, réinit définitions, layers par défaut) | ✅ fait |
| 12 | Liste de tenants (Général) + sélecteur tenant global-admin | ✅ fait |
| 13 | Configuration Modèle : bouton création meta-classe (corrige régression #9) | ✅ fait |
| 14 | Onglet Token : création via fenêtre modale | ✅ fait |
| 15 | Onglet Ingestion : création/édition via fenêtre modale | ✅ fait |
| 16 | Sidebar : chips Layers indexées sur le switch meta-class/layer | ✅ fait |
| 17 | Extraction stack monitoring (docker-compose.monitoring.yml) | ✅ fait |
| 18 | OTel Collector + métriques natives Claude Code au dashboard | 🔶 conçu, en cours d'implémentation |
| 19 | Consolider le compose monitoring dans monitoring-stack/ | 🔷 conçu, en attente (fin de l'action 18) |
