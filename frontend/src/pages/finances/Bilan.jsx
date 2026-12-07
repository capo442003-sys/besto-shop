import { useCallback, useEffect, useState } from 'react';
import api from '../../api/client';
import { formatGNF } from '../../utils/format';
import { useNotify } from '../../hooks/useNotify';
import { usePvFilter } from '../../context/PvFilterContext';

const MODE_LABELS = {
  especes: 'Espèces',
  paiement_mobile: 'Paiement mobile',
  virement: 'Virement',
  cheque: 'Chèque',
};

function isoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function presetRange(key) {
  const now = new Date();
  if (key === 'today') return { date_from: isoDate(now), date_to: isoDate(now) };
  if (key === 'last_month') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    return { date_from: isoDate(start), date_to: isoDate(end) };
  }
  if (key === 'year') return { date_from: `${now.getFullYear()}-01-01`, date_to: isoDate(now) };
  return { date_from: isoDate(new Date(now.getFullYear(), now.getMonth(), 1)), date_to: isoDate(now) };
}

const pct = (v) => `${(Number(v || 0) * 100).toFixed(1).replace('.', ',')} %`;
const fmtDate = (s) => (s ? s.split('-').reverse().join('/') : '');

function Row({ label, value, sign, strong, muted, indent }) {
  const amount = sign === '-' && value ? `− ${formatGNF(value)}` : formatGNF(value);
  return (
    <tr className={`${strong ? 'bilan-row--strong' : ''}${muted ? ' bilan-row--muted' : ''}`}>
      <td style={indent ? { paddingLeft: '1.75rem' } : undefined}>{label}</td>
      <td className="bilan-amount">{amount}</td>
    </tr>
  );
}

export default function Bilan() {
  const pv = usePvFilter();
  const [filters, setFilters] = useState(() => ({ ...presetRange('month'), delivery_point_id: '' }));
  const [preset, setPreset] = useState('month');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const notify = useNotify();

  const load = useCallback((f) => {
    setLoading(true);
    const params = { date_from: f.date_from, date_to: f.date_to };
    if (f.delivery_point_id) params.delivery_point_id = f.delivery_point_id;
    return api.get('/finances/bilan', { params })
      .then((r) => setData(r.data))
      .catch((err) => notify.apiError(err, 'Impossible de charger le bilan'))
      .finally(() => setLoading(false));
  }, [notify]);

  useEffect(() => { load(filters); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const applyPreset = (key) => {
    const next = { ...filters, ...presetRange(key) };
    setPreset(key);
    setFilters(next);
    load(next);
  };

  const v = data?.ventes;
  const enc = data?.encaissements;
  const dep = data?.depenses;
  const net = data?.resultat_net ?? 0;
  const globalCosts = data?.perimetre?.couts_globaux_inclus !== false;

  return (
    <div className="card table-main bilan-page">
      <div className="table-main-toolbar">
        <h3>Bilan / Compte de résultat</h3>
        <div className="btn-group">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()} disabled={!data}>Imprimer</button>
        </div>
      </div>

      <div className="btn-group" style={{ marginBottom: '0.75rem', flexWrap: 'wrap' }}>
        {[['today', "Aujourd'hui"], ['month', 'Ce mois'], ['last_month', 'Mois dernier'], ['year', 'Cette année']].map(([k, label]) => (
          <button
            key={k}
            type="button"
            className={`btn btn-sm ${preset === k ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => applyPreset(k)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="bmb-filters-panel">
        <div className="bmb-filters-panel__item">
          <label>Date début</label>
          <input type="date" value={filters.date_from} onChange={(e) => { setPreset(''); setFilters({ ...filters, date_from: e.target.value }); }} />
        </div>
        <div className="bmb-filters-panel__item">
          <label>Date fin</label>
          <input type="date" value={filters.date_to} onChange={(e) => { setPreset(''); setFilters({ ...filters, date_to: e.target.value }); }} />
        </div>
        {pv.canFilter && (
          <div className="bmb-filters-panel__item">
            <label>Point de vente</label>
            <select value={filters.delivery_point_id} onChange={(e) => setFilters({ ...filters, delivery_point_id: e.target.value })}>
              <option value="">Tous les points de vente</option>
              {pv.deliveryPoints.map((dp) => (
                <option key={dp.id} value={dp.id}>{dp.code} — {dp.name}</option>
              ))}
            </select>
          </div>
        )}
        <div className="bmb-filters-panel__item" style={{ alignSelf: 'end' }}>
          <button type="button" className="btn btn-primary" onClick={() => load(filters)} disabled={loading}>
            {loading ? 'Calcul…' : 'Calculer'}
          </button>
        </div>
      </div>

      {data && v && (
        <>
          <p className="dash-chart-sub" style={{ margin: '0.75rem 0 1rem' }}>
            Période du <strong>{fmtDate(data.periode.from)}</strong> au <strong>{fmtDate(data.periode.to)}</strong>
            {filters.delivery_point_id ? ' — point de vente sélectionné' : ' — tous les points de vente'}.
          </p>

          <div className="stat-grid">
            <div className="stat-card">
              <div className="label">Chiffre d&apos;affaires</div>
              <div className="value">{formatGNF(v.chiffre_affaires + data.bons_commande.total)}</div>
              <small>{v.nombre} vente(s){data.bons_commande.nombre ? ` + ${data.bons_commande.nombre} bon(s) de commande` : ''}</small>
            </div>
            <div className="stat-card">
              <div className="label">Marge brute</div>
              <div className="value">{formatGNF(data.couts.marge_brute)}</div>
              <small>Taux de marge {pct(data.couts.taux_marge)} (prix d&apos;achat réels)</small>
            </div>
            <div className="stat-card">
              <div className="label">Dépenses</div>
              <div className="value">{formatGNF(dep.total)}</div>
              <small>{globalCosts ? 'Charges + sorties de caisse + salaires' : 'Non déduites (dépenses communes à tous les PV)'}</small>
            </div>
            <div className="stat-card">
              <div className="label">Résultat net</div>
              <div className="value" style={{ color: net < 0 ? 'var(--danger, #b3261e)' : 'var(--success, #2f7d4f)' }}>{formatGNF(net)}</div>
              <small>{net < 0 ? 'Perte sur la période' : 'Bénéfice sur la période'}</small>
            </div>
          </div>

          {!globalCosts && (
            <p className="alert alert-info" style={{ marginTop: '1rem' }}>
              Bilan d&apos;un seul point de vente : les charges, sorties de caisse manuelles et salaires sont communs à
              toute la boutique et ne sont pas déduits ici. Choisissez « Tous les points de vente » pour le résultat complet.
            </p>
          )}

          <div className="bilan-grid">
            <section>
              <h4 className="bilan-title">Compte de résultat</h4>
              <table className="table bilan-table">
                <tbody>
                  <Row label="Ventes au détail" value={v.ca_detail} indent />
                  <Row label="Ventes en gros" value={v.ca_gros} indent />
                  <Row label="Bons de commande finalisés" value={data.bons_commande.total} indent />
                  {data.autres_produits > 0 && <Row label="Autres recettes (saisies en caisse)" value={data.autres_produits} indent />}
                  <Row label="Total des produits" value={v.chiffre_affaires + data.bons_commande.total + (data.autres_produits || 0)} strong />
                  <Row label="Coût d'achat des articles vendus" value={data.couts.achats_marchandises} sign="-" />
                  <Row label="Marge brute (ventes)" value={data.couts.marge_brute} strong />
                  {dep.charges_detail.map((c) => (
                    <Row key={`c-${c.libelle}`} label={`Charge : ${c.libelle}`} value={c.total} sign="-" indent />
                  ))}
                  {globalCosts && !dep.charges_detail.length && <Row label="Charges" value={0} indent muted />}
                  {dep.sorties_detail.map((c) => (
                    <Row key={`s-${c.libelle}`} label={`Sortie de caisse : ${c.libelle}`} value={c.total} sign="-" indent />
                  ))}
                  {globalCosts && (
                    <Row label={`Salaires versés${dep.salaires_nb ? ` (${dep.salaires_nb} paiement(s))` : ''}`} value={dep.salaires} sign="-" indent />
                  )}
                  <Row label="Total des dépenses" value={dep.total} sign="-" strong />
                  <Row label="Résultat net" value={net} strong />
                </tbody>
              </table>
            </section>

            <section>
              <h4 className="bilan-title">Argent encaissé</h4>
              <table className="table bilan-table">
                <tbody>
                  {enc.par_mode.length === 0 && <Row label="Aucun encaissement de vente" value={0} muted />}
                  {enc.par_mode.map((m) => (
                    <Row key={m.mode} label={`Ventes — ${MODE_LABELS[m.mode] || m.mode}`} value={m.total} indent />
                  ))}
                  <Row label="Bons de commande" value={enc.bons_commande} indent />
                  {globalCosts && <Row label="Avances clients reçues" value={enc.avances_clients} indent />}
                  {globalCosts && enc.reglements_anciennes_dettes > 0 && <Row label="Règlements d'anciennes dettes" value={enc.reglements_anciennes_dettes} indent />}
                  {globalCosts && enc.recettes_manuelles > 0 && <Row label="Recettes saisies en caisse" value={enc.recettes_manuelles} indent />}
                  <Row label="Total encaissé" value={enc.total} strong />
                  <Row label="Reste à encaisser sur les ventes de la période" value={v.reste_a_encaisser} strong />
                </tbody>
              </table>

              <h4 className="bilan-title">Activité</h4>
              <table className="table bilan-table">
                <tbody>
                  <tr><td>Nombre de ventes</td><td className="bilan-amount">{v.nombre}</td></tr>
                  <tr><td>Articles vendus</td><td className="bilan-amount">{Number(v.articles_vendus).toLocaleString('fr-FR')}</td></tr>
                  <Row label="Panier moyen" value={Math.round(v.panier_moyen)} />
                  <Row label="Remises accordées" value={v.remises} />
                </tbody>
              </table>
              {v.lignes_sans_prix_achat > 0 && (
                <p className="form-hint">
                  {v.lignes_sans_prix_achat} ligne(s) vendue(s) sans prix d&apos;achat enregistré : leur coût est compté à 0,
                  la marge peut être surestimée. Renseignez le prix d&apos;achat des articles concernés.
                </p>
              )}
            </section>
          </div>

          <p className="form-hint" style={{ marginTop: '1rem' }}>
            Les avances clients sont de l&apos;argent reçu, pas encore une vente : elles apparaissent dans « Argent encaissé »
            mais pas dans le résultat. Les ventes annulées sont exclues.
          </p>
        </>
      )}
    </div>
  );
}
