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

Cache : mémoire process (dict) + fichier sur disque sous
<FILE_STORAGE_ROOT>/_class_icon_cache/<clé>.svg - pas de nouvelle table SQL
(cohérent avec "aucune nouvelle colonne/table par défaut" de l'action 3) :
réutilise la même racine de stockage que FileStorage (action 2) plutôt qu'un
répertoire totalement séparé, sans pour autant passer par l'API FileStorage
(pas de triplet class/object_id/attribut pertinent ici, une classe n'est pas
un objet). Régénéré uniquement si absent des deux caches. Clé de cache
désormais composite (palette active + color_index + class_db_id + nom de
classe, cf. _cache_key ci-dessous, plan-mark13.md action 5) : un changement de
palette active ou de color_index d'une classe doit produire un SVG différent,
la clé doit donc en dépendre. `class_db_id` est inclus pour éviter toute
collision entre deux classes homonymes de modules différents (bug corrigé le
2026-12-12, revue croisée) : sans lui, deux classes de même nom mais de
`class_db_id` différents (ex. mineral/pierre et chantier/pierre) partageaient
la même clé et la couleur de la 1re appelée « fuyait » vers la 2e. Les
anciennes entrées de cache (ancien format de clé, sans `class_db_id`)
restent sur disque mais ne sont plus jamais relues ni écrites, aucune purge
nécessaire (orphelines, ignorées).

Couleur résolue (plan-mark13.md action 5) : palette active (config globale
`app_config.class_color_palette`, lue par l'appelant HTTP - ce module reste
sans dépendance DB) + `color_index` du schéma de la classe si présent, sinon
repli déterministe `class_db_id % len(palette)` (stable_ids, cf.
routes_read.py) - voir backend/files/color_palette.py (resolve_class_color).
Remplace l'ancien hash SHA-256 du nom de classe (non lié à la base, non
configurable).
"""
import os
from xml.sax.saxutils import escape as _xml_escape

from files.color_palette import DEFAULT_PALETTE_ID, resolve_class_color

ICON_VIEWBOX = "0 0 64 64"
ICON_STROKE_WIDTH = 0  # pas de trait sur un rond plein + texte ; constante
# conservée pour une future étape d'homogénéisation d'un SVG externe
# (normalisation de stroke-width), voir docstring de module.

CLASS_ICON_CACHE_SUBDIR = "_class_icon_cache"

_memory_cache = {}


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
    de stroke, cf. ICON_STROKE_WIDTH)."""
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{viewbox}">{inner_markup}</svg>'


def _render_fallback_markup(class_name, color):
    initials = _xml_escape(_initials_for_class(class_name))
    circle = f'<circle cx="32" cy="32" r="30" fill="{color}" stroke-width="{ICON_STROKE_WIDTH}" />'
    text = (
        '<text x="32" y="33" text-anchor="middle" dominant-baseline="central" '
        'font-family="sans-serif" font-size="22" font-weight="600" fill="#ffffff">'
        f"{initials}</text>"
    )
    return circle + text


def _sanitize_cache_filename(cache_key):
    """Nom de fichier de cache sûr pour une clé composite arbitraire - jamais
    de composant de chemin (`/`, `..`) : une entrée invalide produit
    simplement un nom de fichier dégradé (pas d'erreur), le pire cas étant
    une régénération superflue, jamais un path traversal."""
    safe = "".join(c if (c.isalnum() or c in ("_", "-", ".")) and c != ".." else "_" for c in cache_key)
    return safe or "_"


def _cache_key(class_name, palette_id, color_index, class_db_id):
    """Clé composite palette + color_index + class_db_id + nom de classe (voir
    docstring de module) : garantit un fichier/entrée mémoire distinct par
    couleur effectivement rendue, pas seulement par nom de classe. Inclut
    `class_db_id` pour éviter toute collision entre deux classes homonymes de
    modules différents (même nom, `class_db_id` distinct) sans `color_index`
    explicite : sans cela, les deux partageraient la même clé et la 2e classe
    appelée récupérerait en cache la couleur résolue pour la 1re (bug corrigé
    plan-mark13.md action 5, revue croisée du 2026-12-12)."""
    return (
        f"{palette_id}__{color_index if color_index is not None else '-'}"
        f"__{class_db_id if class_db_id is not None else '-'}__{class_name}"
    )


def _cache_file_path(cache_key):
    root = os.environ.get("FILE_STORAGE_ROOT", "/data/files")
    return os.path.join(root, CLASS_ICON_CACHE_SUBDIR, f"{_sanitize_cache_filename(cache_key)}.svg")


def generate_class_fallback_icon(class_name, class_db_id=None, color_index=None, palette_id=DEFAULT_PALETTE_ID):
    """Retourne le SVG (str) de secours pour `class_name` : rond uni (couleur
    résolue via resolve_class_color - palette active + color_index du schéma
    si présent, sinon repli `class_db_id % len(palette)`, voir
    files/color_palette.py) avec les initiales de la classe centrées dedans
    (voir _initials_for_class). Mis en cache (mémoire process puis disque) :
    généré une seule fois par clé composite (palette, color_index, class_db_id,
    nom), jamais recalculé à chaque requête."""
    key = _cache_key(class_name, palette_id, color_index, class_db_id)
    cached = _memory_cache.get(key)
    if cached is not None:
        return cached

    cache_path = _cache_file_path(key)
    if os.path.isfile(cache_path):
        with open(cache_path, "r", encoding="utf-8") as f:
            svg = f.read()
        _memory_cache[key] = svg
        return svg

    color = resolve_class_color(palette_id, class_db_id, color_index)
    svg = _normalize_svg(_render_fallback_markup(class_name, color))

    os.makedirs(os.path.dirname(cache_path), exist_ok=True)
    with open(cache_path, "w", encoding="utf-8") as f:
        f.write(svg)
    _memory_cache[key] = svg
    return svg
