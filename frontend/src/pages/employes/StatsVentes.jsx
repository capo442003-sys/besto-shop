import { useEffect, useState, useMemo } from 'react';
import api from '../../api/client';
import { formatGNF } from '../../utils/format';
import { useNotify } from '../../hooks/useNotify';
import FinHero from '../../components/finances/FinHero';
import PersonCell from '../../components/ui/PersonCell';

const gnf = (v) => formatGNF(v).replace(/\s*GNF\s*/i, '').trim();

export default function StatsVentes() {
  const [list, setList] = useState([]);
  const [filters, setFilters] = useState({ date_from: '', date_to: '' });
  const notify = useNotify();

  const load = () => api.get('/employees/sales-stats', { params: filters })
    .then((r) => setList(r.data))
    .catch((err) => notify.apiError(err, 'Impossible de charger les statistiques'));
  useEffect(() => { load(); }, []);

  const totals = useMemo(() => ({
    paniers: list.reduce((s, e) => s + (parseInt(e.paniers_count, 10) || 0), 0),
    ventes: list.reduce((s, e) => s + (parseFloat(e.total_ventes) || 0), 0),
  }), [list]);
  const ranked = useMemo(
    () => [...list].sort((a, b) => (parseFloat(b.total_ventes) || 0) - (parseFloat(a.total_ventes) || 0)),
    [list]
  );
  const best = ranked.find((e) => (parseFloat(e.total_ventes) || 0) > 0);
  const period = filters.date_from || filters.date_to
    ? `du ${filters.date_from || '…'} au ${filters.date_to || '…'}`
    : 'toute la période';

  return (
    <div className="card table-main">
      <FinHero
        eyebrow={`Performances · ${period}`}
        value={gnf(totals.ventes)}
        sub={`${totals.paniers} panier${totals.paniers > 1 ? 's' : ''} · panier moyen ${totals.paniers ? gnf(totals.ventes / totals.paniers) : '—'}`}
        chips={best ? [{ label: 'Meilleur vendeur', value: best.name, tone: 'in' }] : []}
      />
      <div className="bmb-filters-panel">
        <div className="bmb-filters-panel__item">
          <label>Date début</label>
          <input type="date" value={filters.date_from} onChange={(e) => setFilters({ ...filters, date_from: e.target.value })} />
        </div>
        <div className="bmb-filters-panel__item">
          <label>Date fin</label>
          <input type="date" value={filters.date_to} onChange={(e) => setFilters({ ...filters, date_to: e.target.value })} />
        </div>
        <div className="bmb-filters-panel__item" style={{ alignSelf: 'end' }}>
          <button type="button" className="btn btn-primary" onClick={load}>Rechercher</button>
        </div>
      </div>
      <div className="bmb-data-table-wrap table-scroll">
        <table className="bmb-data-table table-full">
          <thead><tr><th>Vendeur</th><th className="col-num">Paniers</th><th className="col-num">Total ventes</th><th className="share-col">Part des ventes</th></tr></thead>
          <tbody>
            {list.length === 0 ? (
              <tr><td colSpan={4} className="table-empty">Aucune statistique pour cette période</td></tr>
            ) : ranked.map((e, i) => {
              const pct = totals.ventes > 0 ? ((parseFloat(e.total_ventes) || 0) / totals.ventes) * 100 : 0;
              return (
                <tr key={e.id}>
                  <td><PersonCell name={e.name} sub={`${i + 1}${i === 0 ? 'er' : 'e'} · ${e.matricule}`} /></td>
                  <td className="col-num">{e.paniers_count}</td>
                  <td className="col-num">{formatGNF(e.total_ventes)}</td>
                  <td className="share-col">
                    <span className="share-bar"><i style={{ width: `${pct}%` }} /></span>
                    <small>{Math.round(pct)} %</small>
                  </td>
                </tr>
              );
            })}
          </tbody>
          {list.length > 0 && (
            <tfoot>
              <tr className="bmb-data-table-total-row">
                <td><strong>Total ({list.length})</strong></td>
                <td className="col-num"><strong>{totals.paniers}</strong></td>
                <td className="col-num"><strong>{formatGNF(totals.ventes)}</strong></td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
