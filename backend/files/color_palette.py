"""Palettes de couleurs standards pour les classes du modèle (plan-mark13.md
action 5). Point d'entrée UNIQUE et partagé pour toute résolution de couleur
par classe, backend (class_icon.py, fallback SVG) et frontend (DiagramPage.tsx
lit ces mêmes valeurs via GET /api/config/class_color_palette, routes_admin.py) :
avant cette action, les 10 hex de CLASS_COLORS étaient dupliqués en dur des
deux côtés (cause du bug de couleurs incohérentes entre l'icône de secours
backend et le diagramme frontend), ce module est désormais la seule source.

Trois palettes :
- "defaut" : les 10 hex historiques (plan-mark3.md action 4), conservées
  telles quelles pour ne pas changer l'apparence par défaut du projet.
- "material" : 10 teintes Material Design 500 (choix arbitraire parmi les
  teintes officielles, une par groupe de couleur pour un contraste visuel
  maximal entre classes adjacentes).
- "daltonisme" : palette Okabe & Ito (2008), référence standard pour un rendu
  distinguable en cas de daltonisme (huit couleurs d'origine), étendue à 10
  entrées avec deux tons neutres supplémentaires pour couvrir le même nombre
  de classes simultanées que les deux autres palettes.
"""

STANDARD_PALETTES = {
    "defaut": {
        "label": "Défaut",
        "colors": (
            "#e06c75", "#61afef", "#98c379", "#c678dd", "#e5c07b",
            "#56b6c2", "#d19a66", "#be5046", "#7ec8e3", "#f0a0c0",
        ),
    },
    "material": {
        "label": "Material",
        "colors": (
            "#f44336", "#e91e63", "#9c27b0", "#3f51b5", "#2196f3",
            "#009688", "#4caf50", "#ff9800", "#795548", "#607d8b",
        ),
    },
    "daltonisme": {
        "label": "Daltonisme (Okabe-Ito)",
        "colors": (
            "#e69f00", "#56b4e9", "#009e73", "#f0e442", "#0072b2",
            "#d55e00", "#cc79a7", "#000000", "#999999", "#44aa99",
        ),
    },
}

DEFAULT_PALETTE_ID = "defaut"


def is_valid_palette_id(palette_id):
    return palette_id in STANDARD_PALETTES


def get_palette_colors(palette_id):
    """Tuple de hex pour `palette_id`, repli sur DEFAULT_PALETTE_ID si
    `palette_id` est inconnu (config corrompue/valeur orpheline d'une
    ancienne version) - jamais d'exception ici, la résolution de couleur
    doit toujours réussir."""
    palette = STANDARD_PALETTES.get(palette_id) or STANDARD_PALETTES[DEFAULT_PALETTE_ID]
    return palette["colors"]


def list_palettes_for_api():
    """Représentation JSON-sérialisable de toutes les palettes standards,
    consommée par GET /api/config/class_color_palette (routes_admin.py) pour
    que le frontend peuple son sélecteur sans dupliquer les hex."""
    return [
        {"id": palette_id, "label": palette["label"], "colors": list(palette["colors"])}
        for palette_id, palette in STANDARD_PALETTES.items()
    ]


def resolve_class_color(palette_id, class_db_id, color_index=None):
    """Couleur hex résolue pour une classe : `color_index` (du schéma,
    index dans la palette active) si présent et dans les bornes, sinon
    repli déterministe `class_db_id % len(palette)` (stable_ids, cf.
    routes_read.py) ; si ni l'un ni l'autre n'est disponible (classe pas
    encore synchronisée en base), première couleur de la palette."""
    colors = get_palette_colors(palette_id)
    if color_index is not None:
        try:
            idx = int(color_index)
        except (TypeError, ValueError):
            idx = None
        if idx is not None and 0 <= idx < len(colors):
            return colors[idx]
    if class_db_id is not None:
        return colors[class_db_id % len(colors)]
    return colors[0]
