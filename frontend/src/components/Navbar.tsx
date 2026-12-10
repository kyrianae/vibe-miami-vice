// Navbar (plan-mark13.md action 11) : vidée de tous ses contrôles,
// désormais migrés vers le rail d'icônes de `Sidebar.tsx` (navigation entre
// pages, thème, tenant de travail, RO/RW, vue tableau/carte, déconnexion).
// Composant conservé monté (pas supprimé) : sera repensé en Mark 14 comme
// bandeau de recherche (zone de texte) - hors périmètre de l'action 11.
export default function Navbar() {
  return (
    <nav className="navbar">
      <h1>Miami Vice</h1>
    </nav>
  );
}
