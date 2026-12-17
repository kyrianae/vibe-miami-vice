import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Liste à cocher avec recherche (plan-mark13.md action 9, pattern précisé
 * par l'utilisateur dans l'action 1 — 2026-12-08). Destiné à remplacer les
 * chips de layer de `Sidebar.tsx` et le futur multi-sélecteur de
 * classes/objets (hors périmètre de ce cycle : composant seul, aucune
 * adoption ici).
 *
 * Affichage compact par défaut : seuls les éléments sélectionnés sont
 * visibles (sous forme de chips). Au survol ou au clic sur ce compact,
 * une combo-list déroulante (popover) liste tous les éléments disponibles
 * avec une case à cocher chacun, plus une recherche texte en tête
 * (bascules "regex" et "case-sensitive", cumulables) et des boutons
 * "Tout"/"Rien".
 *
 * Composant contrôlé : `selectedValues`/`onChange`, pas de logique métier
 * ni de fetch. Si le pattern regex saisi est invalide, l'erreur est
 * absorbée (try/catch) : la liste reste filtrée avec la dernière regex
 * valide (ou non filtrée si aucune n'a jamais été valide) et un indicateur
 * d'erreur discret s'affiche.
 *
 * Le popover est rendu via un portail vers `document.body`, positionné en
 * `fixed` à partir du rect du déclencheur (recalculé à l'ouverture) pour
 * éviter le clipping dans un parent `overflow:auto` (ex. Sidebar).
 * Correctif Groupe 2 (plan-mark13.md, arbitrage croisé 2026-12-09).
 *
 * Mode `inline` (plan-mark13.md action 1, tunnel Sidebar) : rend
 * uniquement le corps de la liste (recherche + regex + case-sensitive +
 * Tout/Rien + options à cocher), toujours affiché en flux normal dans son
 * conteneur parent — pas de trigger compact, pas de popover/portail, pas
 * d'ouverture au survol/clic. Même logique de filtrage/sélection que le
 * mode popover par défaut, seule la présentation diffère. Utilisé pour
 * chaque niveau du tunnel (layers/modules/classes/objets), qui a besoin
 * de la liste toujours visible plutôt que dévoilée au survol.
 *
 * Ctrl/Cmd+clic sur une ligne (hors case à cocher) = raccourci de toggle
 * équivalent à la case à cocher (correctif post revue croisée 2026-12-10,
 * plan-mark13.md action 1) - cohabite avec la case, actif en mode inline et
 * popover.
 */

export interface CheckableFilterListItem {
  value: string;
  label: string;
  /**
   * Rendu optionnel en remplacement du texte brut de `label` (plan-mark17
   * action 12, surlignage de la recherche Navbar groupée) - `label`
   * reste utilisé tel quel pour le filtrage interne (recherche/regex) et
   * l'attribut accessible, seul l'affichage change. Défaut : `label`.
   */
  labelNode?: ReactNode;
}

export interface CheckableFilterListProps {
  items: CheckableFilterListItem[];
  selectedValues: string[];
  onChange: (selectedValues: string[]) => void;
  /** Libellé affiché quand rien n'est sélectionné. Défaut "Rien sélectionné". */
  placeholder?: string;
  /** Placeholder du champ de recherche. Défaut "Rechercher...". */
  searchPlaceholder?: string;
  ariaLabel?: string;
  className?: string;
  /** Rendu inline, toujours ouvert, sans trigger/popover (plan-mark13.md action 1). Défaut false. */
  inline?: boolean;
  /**
   * Focus le champ de recherche au montage, mode inline uniquement
   * (plan-mark13.md action 1, correctif focus clavier post revue croisée
   * 2026-12-10 — symétrique à `openedBy==='click'` côté popover). Destiné
   * aux réouvertures de niveau du tunnel déclenchées au clavier depuis
   * `Sidebar.tsx` (chip Entrée/Espace ou Suppr), pas au montage initial de
   * la Sidebar. Défaut false.
   */
  autoFocusSearch?: boolean;
  /**
   * Masque la barre de recherche + bascules regex/case-sensitive internes
   * (plan-mark18.md, panneau de recherche groupée Navbar) : utile quand
   * `items` est déjà pré-filtré par un champ de recherche externe (la
   * barre Navbar), pour ne pas doubler le filtrage. Défaut false, aucun
   * impact sur les usages existants (tunnel Sidebar) qui ne le passent
   * pas.
   */
  hideSearch?: boolean;
}

function compileRegex(search: string, caseSensitive: boolean, lastValid: RegExp | null): { regex: RegExp | null; error: boolean } {
  try {
    return { regex: new RegExp(search, caseSensitive ? '' : 'i'), error: false };
  } catch {
    return { regex: lastValid, error: true };
  }
}

type OpenedBy = 'hover' | 'click' | null;

export default function CheckableFilterList({
  items,
  selectedValues,
  onChange,
  placeholder = 'Rien sélectionné',
  searchPlaceholder = 'Rechercher...',
  ariaLabel,
  className,
  inline = false,
  autoFocusSearch = false,
  hideSearch = false,
}: CheckableFilterListProps) {
  const [open, setOpen] = useState(false);
  const [openedBy, setOpenedBy] = useState<OpenedBy>(null);
  const [search, setSearch] = useState('');
  const [useRegex, setUseRegex] = useState(false);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left?: number; right?: number } | null>(null);
  const lastValidRegexRef = useRef<RegExp | null>(null);
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const baseId = useId();

  const selectedSet = useMemo(() => new Set(selectedValues), [selectedValues]);
  const selectedItems = useMemo(
    () => items.filter((it) => selectedSet.has(it.value)),
    [items, selectedSet],
  );

  const regexResult = useMemo(() => {
    if (!useRegex || search.trim() === '') return null;
    const result = compileRegex(search, caseSensitive, lastValidRegexRef.current);
    if (!result.error) lastValidRegexRef.current = result.regex;
    return result;
  }, [search, useRegex, caseSensitive]);

  const { filteredItems, regexError } = useMemo(() => {
    if (search.trim() === '') return { filteredItems: items, regexError: false };
    if (useRegex) {
      const re = regexResult?.regex ?? null;
      const error = regexResult?.error ?? false;
      if (!re) return { filteredItems: items, regexError: error };
      return { filteredItems: items.filter((it) => re.test(it.label)), regexError: error };
    }
    const haystackOf = (label: string) => (caseSensitive ? label : label.toLowerCase());
    const needle = caseSensitive ? search : search.toLowerCase();
    return { filteredItems: items.filter((it) => haystackOf(it.label).includes(needle)), regexError: false };
  }, [items, search, useRegex, caseSensitive, regexResult]);

  const computePopoverPos = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const estimatedWidth = Math.min(360, Math.max(240, rect.width));
    const overflowsRight = rect.left + estimatedWidth > window.innerWidth;
    if (overflowsRight) {
      setPopoverPos({ top: rect.bottom + 4, right: window.innerWidth - rect.right });
    } else {
      setPopoverPos({ top: rect.bottom + 4, left: rect.left });
    }
  };

  useEffect(() => {
    if (!open) return;
    computePopoverPos();
    if (openedBy === 'click') searchInputRef.current?.focus();

    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        wrapperRef.current && !wrapperRef.current.contains(target) &&
        popoverRef.current && !popoverRef.current.contains(target)
      ) {
        setOpen(false);
        setOpenedBy(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        setOpenedBy(null);
        triggerRef.current?.focus();
      }
    };
    const onReposition = () => computePopoverPos();
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, openedBy]);

  useEffect(() => () => {
    if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
  }, []);

  // Focus clavier mode inline (correctif post revue croisée 2026-12-10) :
  // une fois au montage seulement, pas à chaque re-render — symétrique au
  // `searchInputRef.current?.focus()` du mode popover ci-dessus.
  useEffect(() => {
    if (inline && autoFocusSearch) searchInputRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cancelScheduledClose = () => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  };

  const scheduleHoverClose = () => {
    cancelScheduledClose();
    closeTimeoutRef.current = setTimeout(() => {
      setOpen(false);
      setOpenedBy(null);
    }, 180);
  };

  const handleGroupMouseEnter = () => {
    cancelScheduledClose();
    if (!open) {
      computePopoverPos();
      setOpen(true);
      setOpenedBy('hover');
    }
  };

  const handleGroupMouseLeave = () => {
    if (openedBy === 'hover') scheduleHoverClose();
  };

  const openByClick = () => {
    cancelScheduledClose();
    if (!open) computePopoverPos();
    setOpen((v) => {
      const next = !v;
      setOpenedBy(next ? 'click' : null);
      return next;
    });
  };

  const onTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openByClick();
    }
  };

  const toggleItem = (value: string) => {
    if (selectedSet.has(value)) {
      onChange(selectedValues.filter((v) => v !== value));
    } else {
      onChange([...selectedValues, value]);
    }
  };

  const selectAll = () => {
    const filteredValues = new Set(filteredItems.map((it) => it.value));
    const merged = new Set(selectedValues);
    filteredValues.forEach((v) => merged.add(v));
    onChange(Array.from(merged));
  };
  const selectNone = () => {
    const filteredValues = new Set(filteredItems.map((it) => it.value));
    onChange(selectedValues.filter((v) => !filteredValues.has(v)));
  };

  const body = (
    <>
      {!hideSearch && (
        <div className="checkable-filter-list-search-row">
          <input
            ref={searchInputRef}
            type="text"
            className="checkable-filter-list-search-input"
            placeholder={searchPlaceholder}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button
            type="button"
            className={`checkable-filter-list-flag-btn${useRegex ? ' checkable-filter-list-flag-btn-active' : ''}`}
            aria-pressed={useRegex}
            title="Interpréter la recherche comme une expression régulière"
            onClick={() => setUseRegex((v) => !v)}
          >
            .*
          </button>
          <button
            type="button"
            className={`checkable-filter-list-flag-btn${caseSensitive ? ' checkable-filter-list-flag-btn-active' : ''}`}
            aria-pressed={caseSensitive}
            title="Respecter la casse"
            onClick={() => setCaseSensitive((v) => !v)}
          >
            Aa
          </button>
        </div>
      )}
      {regexError && (
        <div className="checkable-filter-list-error">Expression régulière invalide — dernier filtre valide conservé</div>
      )}

      <div className="checkable-filter-list-bulk-actions">
        <button type="button" className="checkable-filter-list-bulk-btn" onClick={selectAll}>Tout</button>
        <button type="button" className="checkable-filter-list-bulk-btn" onClick={selectNone}>Rien</button>
      </div>

      <div className="checkable-filter-list-options">
        {filteredItems.map((it, idx) => {
          const inputId = `${baseId}-opt-${idx}`;
          const checked = selectedSet.has(it.value);
          return (
            <label
              key={it.value}
              htmlFor={inputId}
              className="checkable-filter-list-option"
              onClick={(e) => {
                // Ctrl/Cmd+clic sur la ligne (hors case à cocher elle-même) =
                // raccourci équivalent à cliquer la case (plan-mark13.md
                // action 1, correctif post revue croisée 2026-12-10) : les
                // deux modes cohabitent. Un clic simple sans modificateur
                // garde le comportement natif du <label> (toggle via la case
                // ciblée par htmlFor), inchangé.
                if ((e.ctrlKey || e.metaKey) && (e.target as HTMLElement).tagName !== 'INPUT') {
                  e.preventDefault();
                  toggleItem(it.value);
                }
              }}
            >
              <input
                id={inputId}
                type="checkbox"
                checked={checked}
                onChange={() => toggleItem(it.value)}
              />
              {it.labelNode ?? it.label}
            </label>
          );
        })}
        {filteredItems.length === 0 && (
          <div className="checkable-filter-list-no-match">Aucun résultat</div>
        )}
      </div>
    </>
  );

  if (inline) {
    return (
      <div
        className={`checkable-filter-list checkable-filter-list-inline${className ? ` ${className}` : ''}`}
        role="group"
        aria-label={ariaLabel}
      >
        {body}
      </div>
    );
  }

  return (
    <div
      ref={wrapperRef}
      className={`checkable-filter-list${className ? ` ${className}` : ''}`}
      onMouseEnter={handleGroupMouseEnter}
      onMouseLeave={handleGroupMouseLeave}
    >
      <button
        ref={triggerRef}
        type="button"
        className="checkable-filter-list-trigger"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={openByClick}
        onKeyDown={onTriggerKeyDown}
      >
        {selectedItems.length === 0 ? (
          <span className="checkable-filter-list-placeholder">{placeholder}</span>
        ) : (
          selectedItems.map((it) => (
            <span key={it.value} className="checkable-filter-list-chip">
              {it.label}
            </span>
          ))
        )}
      </button>

      {open && popoverPos && createPortal(
        <div
          ref={popoverRef}
          className="checkable-filter-list-popover"
          role="group"
          aria-label={ariaLabel}
          style={{
            top: popoverPos.top,
            left: popoverPos.left,
            right: popoverPos.right,
          }}
          onMouseEnter={handleGroupMouseEnter}
          onMouseLeave={handleGroupMouseLeave}
        >
          {body}
        </div>,
        document.body,
      )}
    </div>
  );
}
