import { useEffect, useRef, useState } from 'react';

/**
 * Sélecteur à N options mutuellement exclusives (doc/audit-ux-2026-12-09.md
 * point 9.3 : 5 implémentations ad-hoc d'un "choisir 1 parmi N" — Tabs,
 * Navbar view-mode-switch, DiagramPage layout-btn, Sidebar badges,
 * Dashboard/Navigation btn-group). Composant contrôlé : la sélection vient
 * des props (`value`/`onChange`), seul le focus clavier est géré en interne
 * (roving tabindex).
 *
 * Accessibilité : `role="radiogroup"` sur le conteneur, chaque option en
 * `role="radio"` + `aria-checked`, une seule option tabbable à la fois
 * (celle sélectionnée, ou celle survolée/focusée au clavier), navigation
 * flèches gauche/droite/haut/bas entre options activées, Entrée/Espace
 * sélectionne l'option focusée, Home/End vont à la première/dernière option
 * activée.
 */

export interface SegmentedControlOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SegmentedControlProps {
  options: SegmentedControlOption[];
  value: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
  className?: string;
}

export default function SegmentedControl({ options, value, onChange, ariaLabel, className }: SegmentedControlProps) {
  const [focusedValue, setFocusedValue] = useState(value);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    setFocusedValue(value);
  }, [value]);

  const enabledOptions = options.filter((o) => !o.disabled);

  const focusOption = (optionValue: string) => {
    setFocusedValue(optionValue);
    buttonRefs.current[optionValue]?.focus();
  };

  const moveFocus = (fromValue: string, direction: 1 | -1) => {
    if (enabledOptions.length === 0) return;
    const idx = enabledOptions.findIndex((o) => o.value === fromValue);
    const safeIdx = idx === -1 ? 0 : idx;
    const nextIdx = (safeIdx + direction + enabledOptions.length) % enabledOptions.length;
    focusOption(enabledOptions[nextIdx].value);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, option: SegmentedControlOption) => {
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        e.preventDefault();
        moveFocus(option.value, 1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        e.preventDefault();
        moveFocus(option.value, -1);
        break;
      case 'Home':
        if (enabledOptions[0]) {
          e.preventDefault();
          focusOption(enabledOptions[0].value);
        }
        break;
      case 'End':
        if (enabledOptions.length > 0) {
          e.preventDefault();
          focusOption(enabledOptions[enabledOptions.length - 1].value);
        }
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (!option.disabled) onChange(option.value);
        break;
      default:
        break;
    }
  };

  const rovingValue =
    focusedValue && enabledOptions.some((o) => o.value === focusedValue) ? focusedValue : enabledOptions[0]?.value;

  return (
    <div
      className={`segmented-control${className ? ` ${className}` : ''}`}
      role="radiogroup"
      aria-label={ariaLabel}
    >
      {options.map((option) => {
        const checked = option.value === value;
        const isTabbable = option.value === rovingValue;
        return (
          <button
            key={option.value}
            ref={(el) => {
              buttonRefs.current[option.value] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-disabled={option.disabled || undefined}
            disabled={option.disabled}
            tabIndex={isTabbable ? 0 : -1}
            className={`segmented-control-option${checked ? ' segmented-control-option-active' : ''}`}
            onClick={() => {
              if (option.disabled) return;
              setFocusedValue(option.value);
              onChange(option.value);
            }}
            onFocus={() => setFocusedValue(option.value)}
            onKeyDown={(e) => handleKeyDown(e, option)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
