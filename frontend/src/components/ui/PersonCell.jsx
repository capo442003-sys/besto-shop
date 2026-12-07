/* Cellule « personne » : pastille d'initiales + nom + sous-titre (matricule, fonction…). */
const AV_COLORS = ['#f2a488', '#9cc3ea', '#e9d3c6', '#d6ccc0', '#d8b98a'];

export function personInitials(name) {
  const p = String(name || '').trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] || '') + (p[1]?.[0] || '')).toUpperCase() || '·';
}

function colorFor(name) {
  let h = 0;
  for (const ch of String(name || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AV_COLORS[h % AV_COLORS.length];
}

export default function PersonCell({ name, sub, muted = false }) {
  return (
    <span className={`person-cell${muted ? ' is-muted' : ''}`}>
      <span className="person-cell__av" style={{ background: colorFor(name) }} aria-hidden>{personInitials(name)}</span>
      <span className="person-cell__id">
        <strong>{name || '—'}</strong>
        {sub && <small>{sub}</small>}
      </span>
    </span>
  );
}
