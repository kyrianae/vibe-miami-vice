# 1. Objectif du projet et catalogue des fonctionnalités livrées

> Fait partie de [`specifications/`](README.md) — voir l'index pour le mapping des sections.

Miami Vice est un **modélisateur de données générique** : il permet de définir
un schéma de données (modules → classes → attributs typés, avec
jointures 1-1 et 1-N entre objets) sous forme de JSON, de le charger dans
PostgreSQL, puis de créer/lire/modifier des instances (« objets ») conformes
à ce schéma via une API REST Flask et une interface React.

Le modèle n'est pas figé dans des tables SQL métier : il est entièrement
dynamique — toute entité (« classe ») et ses attributs sont décrits dans des
documents JSON stockés en base, interprétés à la volée par le backend et le
frontend. Deux exemples de domaines sont fournis (`model/organisation.json` :
personnes, rôles, groupes, société, organigramme ; `model/reseau.json` :
adresses IP, VLAN, équipements réseau).

## 1.1 Catalogue des fonctionnalités livrées

Cette section recense, par thème, les fonctionnalités ajoutées au-delà du
cœur générique décrit ci-dessus (livrées par `plan-mark1.md`/`plan-mark2.md`/
`plan-mark3.md`). Chaque entrée reste volontairement courte (quoi/pourquoi/
exemple) : le détail technique (contrat API, schéma JSON, composants
frontend) reste dans [03-modele-donnees.md](03-modele-donnees.md)/
[04-api-backend.md](04-api-backend.md)/[05-frontend.md](05-frontend.md), ce
catalogue n'en est qu'une vue d'ensemble avec renvois précis.

### 1.1.1 Multi-tenant

Une notion de tenant permet de restreindre une classe (et donc les objets qui
en découlent) à un ou plusieurs tenants — portée directement par les
groupes/rôles Keycloak plutôt que par une table applicative dédiée. Une
classe sans tenant déclaré reste accessible depuis n'importe quel tenant.
Permet d'héberger plusieurs organisations/clients sur une même instance sans
dupliquer l'infrastructure : un tenant-admin ne voit et ne modifie que son
périmètre, un global-admin voit tout. Détail technique :
[02-architecture.md](02-architecture.md) §2bis (`backend/auth/rbac.py`),
RBAC décrit route par route dans
[04-api-backend.md](04-api-backend.md).

### 1.1.2 Authentification (Keycloak)

L'API, initialement entièrement ouverte, est protégée par un Bearer JWT
validé contre un realm Keycloak — couvrant à la fois des comptes de service
(automatisation, flux `client_credentials`) et une connexion humaine directe
par login/mot de passe. Certaines routes sensibles (purge, révélation d'un
secret) exigent un token valide même en lecture (`401` sinon), les routes de
lecture générique restant ouvertes par défaut (filtrage tenant appliqué
séparément). Détail technique :
[02-architecture.md](02-architecture.md) §2bis (`backend/auth/auth.py`).

### 1.1.3 Historisation et suppression différée (cycle de vie des objets)

Toute modification d'un attribut ouvre une nouvelle ligne versionnée
(`valid_from`/`valid_to`) au lieu d'écraser la valeur précédente — l'état
passé d'un objet reste reconstituable. Supprimer un objet est une opération
**logique** (`deleted_at`), avec fermeture en cascade des jointures entrantes
scopée au tenant de l'acteur ; une purge physique différée (période de grâce
configurable, 30 jours par défaut) retire ensuite définitivement les objets
soft-deleted. Évite la perte de donnée accidentelle immédiate tout en
gardant un mécanisme de nettoyage réel. Détail technique :
[04-api-backend.md](04-api-backend.md) §4.11,
[03-modele-donnees.md](03-modele-donnees.md) §3.4.

### 1.1.4 Stockage de fichiers

Une interface abstraite (`FileStorage`) découple le code applicatif du
backend de stockage réel ; l'implémentation fournie (`LocalFileStorage`)
écrit à plat sur disque avec un versionnement entier par
`(classe, objet, attribut)` — jamais d'écrasement, cohérent avec
l'historisation ci-dessus. Remplaçable par S3/MinIO plus tard sans modifier
les routes qui l'utilisent. Détail technique :
[04-api-backend.md](04-api-backend.md) §4.6.

### 1.1.5 Types d'attribut riches (fichier, image, csv, select, secret, datasource, boolean)

Le jeu de types d'un attribut est passé de 5 (`string`/`integer`/`float`/
`joint-1-1`/`joint-1-n`) à 12 : `file`/`image`/`csv` (pointeur vers le
stockage de fichiers), `select` (liste fermée de valeurs), `secret` (valeur
chiffrée, jamais renvoyée en clair par la lecture générique), `datasource`
(pointeur vers une connexion externe, ex. Prometheus) et `boolean` (case à
cocher). Couvre des besoins métier courants sans sortir du modèle dynamique
générique. Exemple : un attribut `statut` de type `select` sur un ticket
(`ouvert`/`en_cours`/`resolu`/`ferme`), ou un mot de passe de connexion
stocké chiffré et masqué (`"••••••••"`) à la lecture. Détail technique :
[03-modele-donnees.md](03-modele-donnees.md) §3.2bis/§3.2ter/§3.2quater,
[04-api-backend.md](04-api-backend.md) §4.6/§4.7/§4.8,
[05-frontend.md](05-frontend.md) §6.8/§6.9/§6.10.

### 1.1.6 Logo d'objet et icône de classe

Une classe peut définir une icône par défaut (jeu fixe d'icônes embarquées,
pas un upload libre) et chaque objet peut porter son propre logo (attribut
réservé de type `image`), avec possibilité de réutiliser par référence le
logo déjà uploadé d'un autre objet plutôt que de dupliquer les octets. Rend
la page Diagramme plus lisible sans ouvrir une porte d'upload non contrôlée.
Détail technique : [03-modele-donnees.md](03-modele-donnees.md) §3.2bis,
[04-api-backend.md](04-api-backend.md) §4.6,
[05-frontend.md](05-frontend.md) §6.8.

### 1.1.7 Framework de dashboard configurable

Une page Dashboard permet de créer des « tabs » affichant un sous-ensemble
d'objets d'une classe donnée, avec un filtre d'égalité optionnel —
entièrement porté par le modèle dynamique existant (aucune route ni table
backend dédiée). Offre des vues métier prêtes à l'emploi sans développement
spécifique par vue, ex. un tab « Serveurs en production » filtré sur
`environnement = prod`. Détail technique :
[03-modele-donnees.md](03-modele-donnees.md) §3.2ter,
[05-frontend.md](05-frontend.md) §6.11.

### 1.1.8 Extension du modèle CMDB embarqué

Le catalogue de classes fourni par défaut (`model/*.json`) a été fortement
enrichi : compute (serveurs physiques/VM, OS, baies), clusters (Kubernetes,
hyperviseurs, clusters applicatifs haute disponibilité), applicatif
(modules, conteneurs, interfaces, flux de données, versions d'application/
module), réseau (zones, équipements, entrées DNS), organisation (sociétés,
départements, contacts), localisation (bâtiments/étages/salles) et des
« besoins » métier reliant ces CI techniques. Fournit un jeu de données
représentatif d'une CMDB d'entreprise, utilisable tel quel ou comme base à
personnaliser — ex. un besoin « haute disponibilité du site web » référence
les serveurs/clusters applicatifs qui le couvrent. Détail technique :
[03-modele-donnees.md](03-modele-donnees.md) §3.3.

### 1.1.9 Layers — calques d'affichage statiques et dynamiques

Un tag `layers` posé sur une classe (filtre d'affichage pur, pas du RBAC)
permet de regrouper des classes transverses à plusieurs modules
(`infra`/`applicatif`/`organisationnel`/`fonctionnel`/`metier`...) et de les
filtrer ensemble dans la Sidebar/Diagramme. Un complément (« layer
dynamique ») permet en plus à un attribut `select` de faire varier le layer
effectif d'un objet selon sa valeur courante — ex. un serveur de type `vm`
ne porte jamais le layer `physique`, contrairement à un serveur physique de
la même classe. Une liste de layers par défaut (configurable par
global-admin dans la page Configuration) est en plus toujours proposée
dans la Sidebar/Diagramme, même si aucune classe du modèle ne les
référence encore — évite qu'un layer attendu (ex. `metier`) disparaisse
simplement parce que le modèle chargé ne compte provisoirement aucune
classe taguée avec. Détail technique :
[03-modele-donnees.md](03-modele-donnees.md) §3.2ter/§3.2sexies,
[04-api-backend.md](04-api-backend.md) §4.11 (`GET`/`PUT
/api/config/default_layers`), [05-frontend.md](05-frontend.md) §6.12.

### 1.1.10 Liens transitifs du graphe (page Diagramme)

Quand un filtre de classe masque un nœud intermédiaire d'une chaîne de
jointures (A→B→C, B masqué), le lien logique entre A et C est reconstitué
(trait pointillé) plutôt que simplement perdu. Préserve la lisibilité des
relations métier malgré un filtrage actif — ex. masquer la classe `poste`
ne casse pas visuellement le lien entre une personne et son service. Détail
technique : [05-frontend.md](05-frontend.md) §6.4.

### 1.1.11 IHM de configuration : tous les types d'attribut

La page Configuration permet de créer/éditer un attribut de n'importe quel
type supporté par le modèle (plus seulement 5 des 11/12 existants), avec une
colonne « Options » adaptée par type (classes cibles, séparateur `csv`,
valeurs `select`...) et des validations bloquantes qui comblent des trous du
schéma JSON (ex. un tableau `values`/`classes` vide passerait la validation
JSON Schema mais échouerait plus tard de façon confuse). Détail technique :
[05-frontend.md](05-frontend.md) §6.10.

### 1.1.12 Autosuggest

Un attribut texte marqué `autosuggest` propose, à la saisie, les valeurs
déjà utilisées (actives seulement) les plus proches de la frappe en cours
(tri par distance d'édition), plutôt qu'une liste figée comme `select`.
Réduit les doublons/fautes de frappe sur des champs répétitifs (ville,
version logicielle...) sans imposer un ensemble fermé de valeurs — ex. taper
« Gen » sur la localisation d'un datacenter propose « Genève »/« Geneva »
déjà saisis ailleurs. Détail technique :
[03-modele-donnees.md](03-modele-donnees.md) §3.2quinquies,
[04-api-backend.md](04-api-backend.md) §4.9,
[05-frontend.md](05-frontend.md) §6.9.

### 1.1.13 Recherche globale

> **Mis à jour (`plan-mark6.md` action 9, 2026-12-04)** : l'onglet
> Recherche dédié décrit ci-dessous a été **supprimé**, fusionné dans
> Navigation sous forme d'un champ Recherche simple — voir §1.1.21
> (Vue tableau/carte dans Navigation) et [05-frontend.md](05-frontend.md)
> §6.24.
>
> **Mis à jour (correctif de régression, 2026-12-15, `plan-mark14.md`
> action 2)** : la route API `GET /api/search` est de nouveau consommée
> par le frontend — pas un retour de l'ancien onglet Recherche ci-dessous
> (pas de facettes/`fuzzy`/`history` exposés côté UI), mais un usage
> distinct par le bandeau de recherche de `Navbar.tsx` (substring simple,
> insensible à la casse, `fuzzy=false`/`history=false`), qui remplace une
> recherche 100% client cassée sur session fraîche — voir
> [05-frontend.md](05-frontend.md) §6.36.

Un onglet Recherche interrogeait en un seul appel tous les objets/attributs
texte, toutes classes/modules confondues, avec des facettes
(layers/classes/attributs) permettant d'affiner la liste affichée, et deux
options (`fuzzy`, recherche approchante ; `history`, inclut les valeurs
historisées) — permettait de retrouver un objet sans connaître d'avance sa
classe. **Capacité perdue, assumée** : plus de recherche transverse toutes
classes confondues sans présélection — le champ Recherche qui remplace cet
onglet (Navigation) ne filtre que ce qui est déjà sélectionné dans l'arbre
(classe/layer). Détail technique : [04-api-backend.md](04-api-backend.md)
§4.10 (route API, inchangée), [05-frontend.md](05-frontend.md) §6.14/§6.24.

### 1.1.14 Validation à la création de classe

Le module d'une nouvelle classe peut être déduit automatiquement de
son nom (cas non ambigu, une seule classe dans le formulaire) plutôt que de
bloquer la sauvegarde ; le nom de classe est garanti unique tous
modules confondus, vérifié côté frontend ET backend. Évite une saisie
inutile et une collision silencieuse de nom de classe entre deux
modules. Détail technique : [04-api-backend.md](04-api-backend.md) §4.4.

### 1.1.15 Durcissement sécurité : unicité attribut/classe et résolution deny-priority

Toute déclaration dupliquée d'un nom d'attribut au sein d'une classe, ou
d'un nom de classe au sein d'un même module, est bloquée à l'écriture
(`409`). Pour des données de schéma déjà existantes avant ce durcissement,
toute ambiguïté restante est résolue en priorité « deny » : une déclaration
`secret` l'emporte toujours sur une déclaration non-secrète du même nom, sur
tous les points de code qui résolvent un attribut par nom (chiffrement,
masquage en lecture, routes dédiées). Ferme une fuite potentielle de secret
en clair découverte en revue croisée. Détail technique :
[04-api-backend.md](04-api-backend.md) §4.4/§4.7/§4.9.

### 1.1.16 Outil d'ingestion avec binding

Permet de définir un *binding* (nom, module/classe cible, mapping de
colonnes CSV vers des attributs) et de l'exécuter manuellement, à la
demande, sur un fichier CSV uploadé : une ligne de données = une tentative
de création d'un objet de la classe cible, via la même fonction de création
d'objet que l'API générique. Une ligne en échec (attribut inconnu, valeur
non convertible...) est reportée sans bloquer le reste de l'import. Stockage
dédié (`ingestion_binding`), hors du modèle dynamique — un binding n'est pas
un objet métier, il n'apparaît jamais dans Navigation. Pas de scheduler/
récurrence (exécution unique à la demande uniquement). Détail technique :
[03-modele-donnees.md](03-modele-donnees.md) §3.2nonies,
[04-api-backend.md](04-api-backend.md) §4.12,
[05-frontend.md](05-frontend.md) §6.17.

### 1.1.17 Champ conditionnel (`visible_if`)

Un attribut peut être déclaré visible seulement si un autre attribut de la
même classe porte une valeur donnée (ou satisfait un calcul simple), plutôt
que d'afficher en permanence des champs sans rapport avec le cas courant.
Réduit le bruit visuel d'un formulaire portant beaucoup d'attributs rarement
tous pertinents à la fois — ex. un champ « raison du refus » qui n'apparaît
que si `statut = refuse`. Détail technique :
[03-modele-donnees.md](03-modele-donnees.md) §3.2octies,
[05-frontend.md](05-frontend.md) §6.16.

### 1.1.18 Sélection en cascade générique

Un attribut de type jointure peut être chaîné à d'autres jointures de la
même classe (`cascade`), chacune filtrée par la valeur choisie sur la
précédente, plutôt que de laisser plusieurs sélecteurs indépendants proposer
des combinaisons incohérentes. Exemple : choisir une Salle restreint
automatiquement le Bâtiment puis l'Étage proposés à ceux réellement
compatibles. Détail technique :
[03-modele-donnees.md](03-modele-donnees.md) §3.2septies,
[05-frontend.md](05-frontend.md) §6.10bis.

### 1.1.19 Révélation d'un secret et permissions de visibilité par classe

Un attribut `secret` masqué par défaut (§1.1.5) peut être révélé en clair
via un bouton dédié (« œil ») dans l'IHM, mais seulement si un moteur de
permission générique (règles par classe, au-delà du simple
`isGlobalAdmin`) l'autorise pour l'utilisateur courant — évite qu'un secret
chiffré reste soit totalement inaccessible, soit visible par n'importe quel
utilisateur authentifié. Détail technique :
[04-api-backend.md](04-api-backend.md) §4.7/§4.13,
[05-frontend.md](05-frontend.md) §6.9.

### 1.1.20 Tokens de service Keycloak et scellement dédié des secrets révélés

Un global-admin peut créer, depuis l'IHM, un vrai service account Keycloak
(flux `client_credentials`) dédié à un usage d'automatisation (scripts,
intégrations tierces). Chaque token de service reçoit en plus sa propre
paire de clés RSA : quand ce token révèle un attribut `secret` via l'API
(§1.1.5/§1.1.19), la valeur en clair n'est jamais renvoyée telle quelle —
elle est scellée (enveloppe RSA-OAEP + AES-256-GCM) avec la clé publique du
token appelant, évitant qu'un secret transite en clair sur un canal
automatisé. Détail technique :
[04-api-backend.md](04-api-backend.md) §4.14,
[05-frontend.md](05-frontend.md) §6.19.

### 1.1.21 Vue tableau/carte dans Navigation

La page Navigation propose, pour la classe actuellement sélectionnée, une
bascule tableau/carte (nombre de cartes par ligne configurable). En vue
carte, les domaines (`domain`) d'une classe peuvent être cochés/décochés
depuis Configuration pour contrôler ce qui apparaît dans la carte
(`card_visible_domains`) — vue carte en lecture seule, sans édition
possible. **Historique** : initialement livré (`plan-mark5.md` actions 1-3)
sur une page Navbar « Affichage » séparée, alimentée par un panneau de
filtre à facettes propre (dimension Layer/Domaine/Module) distinct de
la sidebar mono-sélection de Navigation/Configuration/Diagramme — jugée
redondante par l'utilisateur (duplication du mécanisme de parcours
d'objets) et **fusionnée dans Navigation** par `plan-mark6.md` action 8 :
page et panneau de filtre à facettes supprimés, Navigation reste l'unique
point d'entrée pour parcourir les objets. **Champ Recherche** (ajout
`plan-mark6.md` action 9) : un champ texte libre dans le même panneau de
filtre, après la sélection de classe — filtre substring client-side sur
les objets déjà sélectionnés (classe/layer courants), remplace la page
Recherche dédiée (§1.1.13, retirée). Détail technique :
[03-modele-donnees.md](03-modele-donnees.md) §3.2decies,
[05-frontend.md](05-frontend.md) §6.2/§6.20/§6.22/§6.24.

### 1.1.22 Mini-graphe incrémental par objet

Depuis la page Diagramme, un mode alternatif part d'un seul objet
sélectionné (clic simple dans Navigation) et permet d'étendre
progressivement son voisinage par clic droit (menu listant les objets liés
dans les deux sens, jointures entrantes et sortantes), au lieu de charger
d'un coup le graphe filtré complet. Permet d'explorer un objet précis sans
le coût (ni le bruit visuel) d'une vue d'ensemble. Détail technique :
[05-frontend.md](05-frontend.md) §6.21 (⚠️ route backend `GET /api/read/
object/<id>/related` non documentée dans
[04-api-backend.md](04-api-backend.md), seulement dans ce §6.21 — gap
identifié, non traité dans cette action, portée au-delà d'une simple
correction de catalogue).

### 1.1.23 Comptages d'objets par classe/layer/module

Un endpoint dédié renvoie le nombre d'objets par `(module, class)`,
scopé tenant comme les autres routes de lecture, agrégé côté frontend par
layer/module et affiché directement dans la sidebar (classes, layers,
modules) — évite de charger tous les objets d'une classe juste pour en
connaître le volume. Détail technique :
[04-api-backend.md](04-api-backend.md) §4.15.

### 1.1.24 Page Overview : observabilité applicative et statistiques objets

Une page accessible à tous (pas de gating RBAC) expose, en 3 sous-onglets
(Santé/Debug/Stats objets), l'état de l'application elle-même sans sortir
vers Grafana : services up/down et latences (Prometheus), recherche de
logs et traces récentes (Loki/Tempo, tracing bout-en-bout backend ET
frontend), et des comptages/tendances d'objets CMDB (job planifié
APScheduler émettant des métriques OTel toutes les heures). Le backend
agit en proxy — le frontend ne parle jamais directement à Prometheus/Loki/
Tempo. Détail technique : [02-architecture.md](02-architecture.md)
§6/§6bis/§6ter, [04-api-backend.md](04-api-backend.md) §4.16,
[05-frontend.md](05-frontend.md) §6.23.

### 1.1.25 Registre des tenants et sélecteur de tenant pour global-admin

Un registre explicite des tenants connus (`known_tenants`, configurable en
page Configuration) remplace les chaînes de caractères libres précédemment
non validées ; un global-admin dispose désormais d'un sélecteur de tenant
à la création d'un objet (absent jusque-là, seul un tenant-admin multi-
tenant en disposait). Détail technique :
[04-api-backend.md](04-api-backend.md) §4.13 (`GET`/`PUT /api/config/
known_tenants`), [05-frontend.md](05-frontend.md) §6.3.
