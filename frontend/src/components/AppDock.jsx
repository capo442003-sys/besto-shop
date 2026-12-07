import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

/**
 * Dock de navigation flottant (maquette concept A) — bureau uniquement.
 * Chaque entrée respecte les permissions existantes (can / reglement).
 */
const LEFT = [
  { to: '/', label: 'Journée', end: true, show: (c) => c('dashboard', 'view') },
  {
    to: '/ventes/inventaire',
    label: 'Ventes',
    show: (c) => c('ventes', 'view'),
    match: (p) => p.startsWith('/ventes') && !/^\/ventes\/(vendre|clients|bons-commande)/.test(p),
  },
  { to: '/ventes/clients', label: 'Clients', show: (c) => c('ventes', 'view') },
  { to: '/produits/liste', label: 'Catalogue', show: (c) => c('produits', 'view'),
    match: (p) => p.startsWith('/produits') && !p.startsWith('/produits/stocks') },
  { to: '/produits/stocks', label: 'Stock', show: (c) => c('produits', 'view') },
];

const RIGHT = [
  { to: '/ventes/bons-commande', label: 'Commandes', show: (c) => c('ventes', 'create') },
  { to: '/finances/caisse', label: 'Caisse', show: (c) => c('finances', 'view') },
  { to: '/finances/bilan', label: 'Bilan', show: (c) => c('finances', 'view'),
    match: (p) => /^\/finances\/(bilan|historique|charges)/.test(p) },
  { to: '/employes', label: 'Équipe', show: (c) => c('employes', 'view') },
  { to: '/parametres', label: 'Réglages', show: (c) => c('parametres', 'view') },
];

function DockLink({ item, pathname }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) => {
        const active = item.match ? item.match(pathname) : isActive;
        return `app-dock__item${active ? ' is-active' : ''}`;
      }}
    >
      {item.label}
    </NavLink>
  );
}

export default function AppDock() {
  const { can } = useAuth();
  const { pathname } = useLocation();
  const left = LEFT.filter((i) => i.show(can));
  const right = RIGHT.filter((i) => i.show(can));
  const canSell = can('ventes', 'create');

  return (
    <nav className="app-dock bmb-print-skip" aria-label="Navigation principale">
      {left.map((i) => <DockLink key={i.to} item={i} pathname={pathname} />)}
      {canSell && (
        <NavLink
          to="/ventes/vendre"
          className={({ isActive }) => `app-dock__sell${isActive ? ' is-active' : ''}`}
          title="Vendre (F2)"
        >
          <span>Vendre</span>
          <kbd>F2</kbd>
        </NavLink>
      )}
      {right.map((i) => <DockLink key={i.to} item={i} pathname={pathname} />)}
    </nav>
  );
}
