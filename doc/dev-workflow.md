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

    W --> CPLX{"Palier de complexité<br/>jugé par orchestrateur"}

    CPLX -->|"Minimal<br/>mécanique, 1 fichier, risque ~nul"| T1["testeur<br/>tests ciblés"]
    CPLX -->|"Réduit<br/>petite tâche, angles multiples"| T2["testeur<br/>tests ciblés"]
    CPLX -->|"Normal (défaut)<br/>dès qu'un doute existe"| T3["testeur<br/>tests ciblés"]

    T2 --> PC["analyste combiné<br/>(pessimiste + candide en 1 rapport)"]
    T3 --> P["pessimiste<br/>analyse critique"]
    T3 --> C["candide<br/>refait indépendamment"]

    T1 --> ARB{"orchestrateur<br/>arbitre"}
    PC --> ARB
    P --> ARB
    C --> ARB

    ARB -.->|"résumé worker révèle<br/>plus de complexité"| T3

    ARB -->|corrections ciblées| W
    ARB -.->|bloqué| U["Utilisateur<br/>décision requise"]
    U -.->|reprise après décision| W
    ARB -->|validé| TG["testeur-global<br/>vérification complète"]

    TG --> CM["commit<br/>(orchestrateur)"]

    classDef speckit fill:#e1ede9,stroke:#2f6e66,color:#2b2520;
    classDef user fill:#f3e4d4,stroke:#a05a24,color:#2b2520;
    classDef commit fill:#e1ede9,stroke:#2f6e66,stroke-width:2px,color:#2b2520;
    classDef light fill:#eef2ff,stroke:#4f5fae,color:#2b2520;
    class S1,S2,S3 speckit;
    class U user;
    class CM commit;
    class T1,PC light;
```

## Lecture du diagramme

Le portail de décision évalue les deux conditions de la règle 1bis.
« Oui » (les deux réunies) ouvre Speckit, qui produit spec/plan/tasks
*avant* que `worker` n'implémente. « Non » — le cas par défaut — saute
directement à `worker`.

À partir de `worker`, l'orchestrateur juge le **palier de complexité**
de la revue croisée (trois niveaux, jamais choisi par défaut) :
- **Minimal** (mécanique, un seul fichier, risque de régression
  quasi nul) : `testeur` seul, pas de `pessimiste`/`candide`.
- **Réduit** (petite tâche mais plusieurs angles possibles) :
  `testeur` + un analyste combiné couvrant les deux angles en un seul
  rapport.
- **Normal** (défaut dès qu'un doute existe) : `testeur` +
  `pessimiste` + `candide`, les 3 en parallèle.

Si en cours de route le résumé de `worker` révèle une complexité plus
grande que prévue, l'orchestrateur rattrape en dispatchant
`pessimiste`/`candide` avant d'arbitrer (trait pointillé vers le
palier normal) — jamais de maintien sur un palier allégé par inertie.

Depuis l'arbitrage, le chemin est identique quel que soit le palier :
`orchestrateur` arbitre — il boucle vers `worker` pour une correction
ciblée, bascule vers l'utilisateur quand il est bloqué (trait
pointillé), ou laisse `testeur-global` valider l'ensemble avant de
commit.

Agents impliqués : `orchestrateur`, `worker`, `testeur`, `pessimiste`,
`candide`, `testeur-global` — pas d'agent « optimiste » ni « arbitre » :
l'orchestrateur arbitre lui-même, et le rapport du worker en tient lieu
côté favorable.
