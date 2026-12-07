/**
 * En-tête « chiffre clé » des écrans Finances (langage Journée / concept A).
 * chips : [{ label, value, tone?: 'in' | 'out' | 'muted' }]
 */
export default function FinHero({ eyebrow, value, unit = 'GNF', tone = '', sub, chips = [], aside }) {
  return (
    <header className="fin-hero">
      <div className="fin-hero__main">
        {eyebrow && <p className="fin-hero__eyebrow">{eyebrow}</p>}
        <p className="fin-hero__big">
          <span className={`fin-hero__num ${tone ? `is-${tone}` : ''}`}>{value}</span>
          {unit && <span className="fin-hero__unit">{unit}</span>}
        </p>
        {sub && <p className="fin-hero__sub">{sub}</p>}
      </div>
      {(chips.length > 0 || aside) && (
        <div className="fin-hero__side">
          {chips.map((c) => (
            <div key={c.label} className="fin-hero__chip">
              <span>{c.label}</span>
              <strong className={c.tone ? `is-${c.tone}` : ''}>{c.value}</strong>
            </div>
          ))}
          {aside}
        </div>
      )}
    </header>
  );
}
