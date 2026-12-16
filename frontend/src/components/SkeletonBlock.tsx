/**
 * Bloc de chargement animé générique (plan-mark16.md action 4,
 * 2026-12-17) : évoque la forme du contenu à venir (ligne de texte,
 * ligne de tableau, tuile...) plutôt qu'un spinner/texte générique
 * (`LoadingState`, réservé aux chargements de page/section entière).
 * Composition libre par le consommateur (largeur/hauteur/nombre), pas
 * de variante prédéfinie par cas d'usage - reste générique et
 * réutilisable (cf. doc/conventions-frontend.md, Mark13/1b).
 */

export interface SkeletonBlockProps {
  width?: string | number;
  height?: string | number;
  count?: number;
  gap?: number;
  borderRadius?: string;
}

export default function SkeletonBlock({
  width = '100%',
  height = 14,
  count = 1,
  gap = 8,
  borderRadius = 'var(--radius-sm)',
}: SkeletonBlockProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap }} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className="skeleton-block"
          style={{ width, height, borderRadius }}
        />
      ))}
    </div>
  );
}
