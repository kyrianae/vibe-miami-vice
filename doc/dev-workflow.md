# Pipeline de développement — multi-agent et Speckit

Chaque demande de dev passe par le même portail de décision avant de
choisir son chemin : **Speckit en amont du cycle d'agents**, ou **le
cycle d'agents seul**. Les deux convergent ensuite dans la même revue
croisée. Règle appliquée par `orchestrateur`, voir
`.claude/agents/orchestrateur.md`, règle « 1bis ».

## Portail de décision — règle 1bis

Speckit + agents seulement si la demande introduit **(a) une forme
structurellement nouvelle** ET **(b) part en production** — sinon,
agents seuls. Les deux conditions sont cumulatives : un cas déjà vu,
même en prod, ou une nouveauté qui reste en interne, n'active pas
Speckit.

## Diagramme

```mermaid
flowchart TD
    A[Nouvelle demande de développement] --> B{Forme structurellement nouvelle<br/>ET ship en production ?}

    B -->|oui| S1["speckit-specify<br/>spec.md"]
    S1 --> S2["speckit-plan<br/>plan.md"]
    S2 --> S3["speckit-tasks<br/>tasks.md"]
    S3 --> W["worker<br/>implémente"]

    B -->|"non — cas par défaut<br/>(majorité des demandes)"| W

    W --> T["testeur<br/>tests ciblés"]
    T --> P["pessimiste<br/>analyse critique"]
    T --> C["candide<br/>refait indépendamment"]

    P --> ARB{"orchestrateur<br/>arbitre"}
    C --> ARB

    ARB -->|corrections ciblées| W
    ARB -.->|bloqué| U["Utilisateur<br/>décision requise"]
    U -.->|reprise après décision| W
    ARB -->|validé| TG["testeur-global<br/>vérification complète"]

    TG --> CM["commit<br/>(orchestrateur)"]

    classDef speckit fill:#e1ede9,stroke:#2f6e66,color:#2b2520;
    classDef user fill:#f3e4d4,stroke:#a05a24,color:#2b2520;
    classDef commit fill:#e1ede9,stroke:#2f6e66,stroke-width:2px,color:#2b2520;
    class S1,S2,S3 speckit;
    class U user;
    class CM commit;
```

## Lecture du diagramme

Le portail de décision évalue les deux conditions de la règle 1bis.
« Oui » (les deux réunies) ouvre Speckit, qui produit spec/plan/tasks
*avant* que `worker` n'implémente. « Non » — le cas par défaut — saute
directement à `worker`. À partir de là, le chemin est identique :
`testeur` teste, puis `pessimiste` et `candide` relisent en parallèle
sous deux angles différents, et `orchestrateur` arbitre — il boucle
vers `worker` pour une correction ciblée, bascule vers l'utilisateur
quand il est bloqué (trait pointillé), ou laisse `testeur-global`
valider l'ensemble avant de commit.

Agents impliqués : `orchestrateur`, `worker`, `testeur`, `pessimiste`,
`candide`, `testeur-global` — pas d'agent « optimiste » ni « arbitre » :
l'orchestrateur arbitre lui-même, et le rapport du worker en tient lieu
côté favorable.
