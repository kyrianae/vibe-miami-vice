"""Icône de secours générée localement pour une classe sans logo NI icône
choisie manuellement (plan-mark3.md action 4, point 1bis ; détail de
conception : specifications/07-roadmap.md §10.8).

Décision actée (vérification faite le 2026-11-14, voir plan-mark3.md) :
svgrepo.com n'est PAS utilisé. Leur page de recherche est une SPA sans
contenu statique scrappable par une simple requête HTTP, et il n'existe
aucune API `api.svgrepo.com` documentée (404 constaté à la vérification).
Conformément à la clause de repli explicitement prévue par la spec ("si
indisponible/trop fragile, le fallback rond+nom devient le comportement
par défaut permanent, pas un bloqueur, un choix de repli assumé"), ce
module n'implémente AUCUN appel réseau : seul le chemin de repli local
(rond + initiales de la classe) est implémenté, comme comportement par
défaut permanent - pas un filet de sécurité temporaire.

Répartition frontend/backend (à ne pas confondre) :
- Le jeu fixe d'icônes choisies manuellement (champ "icon" du schéma,
  point 1) est entièrement embarqué côté frontend (frontend/src/
  classIcons.tsx) - ce module ne les sert JAMAIS.
- Ce module ne génère/sert QUE le fallback automatique, dernier recours
  avant la couleur de palette (§6.4), pour une classe sans logo ni icône
  manuelle. Route HTTP : GET /api/class_icon/<module>/<class>
  (routes_read.py), appelée par le frontend seulement dans ce cas précis.

Étape d'« homogénéisation » (_normalize_svg) : isolée bien qu'elle ne fasse
aujourd'hui qu'envelopper le SVG généré dans un viewBox fixe (pas de
stroke sur un rond plein + texte) - structuré ainsi pour qu'un futur appel
réseau externe (si jamais une source d'icônes fiable est retenue) puisse
brancher sur cette même étape de normalisation sans réécrire le reste du
module.

Aucun cache (ni mémoire process ni disque) : le SVG de secours est généré
100% à la volée à chaque appel HTTP, fonction pure (même entrée → même
sortie, aucun état conservé entre deux requêtes). Décision actée le
2026-12-12 (retrait du cache disque qui produisait des fichiers orphelins
sous `<FILE_STORAGE_ROOT>/_class_icon_cache/`, cf. plan-mark14.md action 7) :
le calcul (rond + initiales, pas d'I/O externe) est trivial, le refaire à
chaque requête est négligeable en coût CPU.

Couleur résolue (plan-mark13.md action 5) : palette active (config globale
`app_config.class_color_palette`, lue par l'appelant HTTP - ce module reste
sans dépendance DB) + `color_index` du schéma de la classe si présent, sinon
repli déterministe `class_db_id % len(palette)` (stable_ids, cf.
routes_read.py) - voir backend/files/color_palette.py (resolve_class_color).
Remplace l'ancien hash SHA-256 du nom de classe (non lié à la base, non
configurable).
"""
from xml.sax.saxutils import escape as _xml_escape

from files.color_palette import DEFAULT_PALETTE_ID, resolve_class_color

ICON_VIEWBOX = "0 0 64 64"
ICON_STROKE_WIDTH = 0  # pas de trait sur un rond plein + texte ; constante
# conservée pour une future étape d'homogénéisation d'un SVG externe
# (normalisation de stroke-width), voir docstring de module.


def _initials_for_class(class_name):
    """Initiales affichées dans le rond : nom tel quel (majuscules) si <= 4
    caractères visibles, sinon 2 premières lettres de chaque mot distinct (ou
    les 2 premières lettres du seul mot si un seul mot), selon la consigne
    "initiales si le nom dépasse ~3-4 caractères visibles"."""
    cleaned = class_name.replace("_", " ").replace("-", " ").strip()
    if not cleaned:
        return "?"
    if len(cleaned) <= 4:
        return cleaned.upper()
    words = [w for w in cleaned.split() if w]
    if len(words) >= 2:
        return (words[0][0] + words[1][0]).upper()
    return words[0][:2].upper()


def _normalize_svg(inner_markup, viewbox=ICON_VIEWBOX):
    """Étape d'« homogénéisation », isolée pour qu'un futur appel réseau
    externe (non implémenté ici, voir docstring de module) puisse brancher
    dessus sans refactoring : enveloppe le markup interne dans un <svg> au
    viewBox fixe. Rien d'autre à normaliser pour un rond plein + texte (pas
    de stroke, cf. ICON_STROKE_WIDTH).

    `width`/`height` explicites (correctif plan-mark16.md, icônes de
    nœuds Diagramme rendues ovales) : un <svg> utilisé comme source
    d'image (new Image() + canvas drawImage, cf. `image://` ECharts côté
    frontend) sans attributs `width`/`height` peut retomber sur une
    taille intrinsèque par défaut dépendante du navigateur (souvent non
    carrée), le `viewBox` seul n'étant pas garanti suffire à en déduire
    l'aspect réel avant rasterisation - déformation constatée en usage
    réel (capture d'écran) sur les nœuds utilisant cette icône de
    secours. Les deux dimensions du viewBox sont réutilisées telles
    quelles, aucune valeur en dur supplémentaire."""
    w, h = viewbox.split()[2:4]
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{viewbox}" width="{w}" height="{h}">{inner_markup}</svg>'


def _render_fallback_markup(class_name, color):
    initials = _xml_escape(_initials_for_class(class_name))
    circle = f'<circle cx="32" cy="32" r="30" fill="{color}" stroke-width="{ICON_STROKE_WIDTH}" />'
    text = (
        '<text x="32" y="33" text-anchor="middle" dominant-baseline="central" '
        'font-family="sans-serif" font-size="22" font-weight="600" fill="#ffffff">'
        f"{initials}</text>"
    )
    return circle + text


def generate_class_fallback_icon(class_name, class_db_id=None, color_index=None, palette_id=DEFAULT_PALETTE_ID):
    """Retourne le SVG (str) de secours pour `class_name` : rond uni (couleur
    résolue via resolve_class_color - palette active + color_index du schéma
    si présent, sinon repli `class_db_id % len(palette)`, voir
    files/color_palette.py) avec les initiales de la classe centrées dedans
    (voir _initials_for_class). Fonction pure : recalculée à chaque appel,
    aucun cache (voir docstring de module)."""
    color = resolve_class_color(palette_id, class_db_id, color_index)
    return _normalize_svg(_render_fallback_markup(class_name, color))
