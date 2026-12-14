# Spec Delta

## Purpose

Permet à un utilisateur de retrouver rapidement, depuis n'importe quelle page, un objet déjà chargé dans l'application en tapant un texte dans la Navbar, puis de le sélectionner d'un clic.

## ADDED Requirements

### Requirement: Zone de recherche dans la Navbar
La Navbar SHALL afficher une zone de texte permettant de saisir une recherche.

#### Scenario: Zone de recherche visible
- **WHEN** l'utilisateur est authentifié et affiche n'importe quelle page de l'application
- **THEN** une zone de texte de recherche est visible dans la Navbar

### Requirement: Recherche client sur les objets déjà chargés
Le système SHALL filtrer, sans appel réseau supplémentaire, les objets déjà chargés dans l'application (périmètre RBAC/tenant courant) dont le nom affiché ou la valeur d'un attribut de type texte contient le texte saisi, en ignorant la casse (correspondance sous-chaîne).

#### Scenario: Correspondance sur le nom affiché
- **WHEN** l'utilisateur saisit un texte qui est une sous-chaîne (insensible à la casse) du nom affiché d'un objet déjà chargé
- **THEN** cet objet apparaît dans les résultats

#### Scenario: Correspondance sur un attribut texte
- **WHEN** l'utilisateur saisit un texte qui est une sous-chaîne (insensible à la casse) de la valeur d'un attribut de type texte d'un objet déjà chargé
- **THEN** cet objet apparaît dans les résultats

#### Scenario: Casse différente
- **WHEN** l'utilisateur saisit un texte avec une casse différente de celle du nom affiché ou de l'attribut correspondant
- **THEN** la correspondance est tout de même trouvée

### Requirement: Liste déroulante de résultats limitée
Le système SHALL afficher les résultats de recherche dans une liste déroulante sous la zone de texte, limitée à 10 résultats au maximum.

#### Scenario: Plus de 10 correspondances
- **WHEN** plus de 10 objets correspondent au texte saisi
- **THEN** seuls les 10 premiers résultats sont affichés dans la liste déroulante

### Requirement: Message "Aucun résultat"
Le système SHALL afficher un message "Aucun résultat" quand aucun objet déjà chargé ne correspond au texte saisi.

#### Scenario: Aucune correspondance
- **WHEN** l'utilisateur saisit un texte non vide qui ne correspond à aucun objet déjà chargé
- **THEN** la liste déroulante affiche le message "Aucun résultat"

### Requirement: Sélection d'un résultat
Un clic sur un résultat de la liste déroulante SHALL sélectionner l'objet correspondant comme le ferait un clic normal sur cet objet dans la vue Navigation.

#### Scenario: Clic sur un résultat
- **WHEN** l'utilisateur clique sur un résultat de la liste déroulante
- **THEN** l'objet correspondant devient l'objet sélectionné de l'application (même effet qu'un clic sur sa ligne dans la vue Navigation)
