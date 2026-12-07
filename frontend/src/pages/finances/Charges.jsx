import { useEffect, useState, useMemo } from 'react';
import api from '../../api/client';
import { formatGNF, formatDateOnly } from '../../utils/format';
import { useNotify } from '../../hooks/useNotify';
import { apiErrorMessage } from '../../utils/apiError';
import AlertBanner from '../../components/AlertBanner';
import { useConfirm } from '../../context/ConfirmContext';
import { parseChargesApiResponse } from '../../utils/calculations';
import FinHero from '../../components/finances/FinHero';

const num = (v) => formatGNF(v).replace(/\s*GNF\s*/i, '').trim();

export default function Charges() {
  const [list, setList] = useState([]);
  const [chargeSummary, setChargeSummary] = useState(null);
  const [types, setTypes] = useState([]);
  const [form, setForm] = useState({ charge_type_id: '', amount: '', charge_date: new Date().toISOString().slice(0, 10), notes: '' });
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');
  const notify = useNotify();
  const confirm = useConfirm();

  const load = () => api.get('/finances/charges').then((r) => {
    const parsed = parseChargesApiResponse(r.data);
    setList(parsed.items);
    setChargeSummary(parsed.summary);
  }).catch((e) => {
    setError(apiErrorMessage(e, 'Impossible de charger les charges'));
  });

  useEffect(() => {
    load();
    api.get('/finances/charge-types').then((r) => setTypes(r.data)).catch(() => {});
  }, []);

  const chargeCount = chargeSummary?.count ?? list.length;

  const totalCharges = useMemo(
    () => (chargeSummary
      ? parseFloat(chargeSummary.total || 0)
      : list.reduce((s, c) => s + (parseFloat(c.amount) || 0), 0)),
    [chargeSummary, list]
  );

  const byType = useMemo(() => {
    const m = new Map();
    for (const c of list) {
      const k = c.charge_type_name || 'Sans type';
      m.set(k, (m.get(k) || 0) + (parseFloat(c.amount) || 0));
    }
    return [...m.entries()].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total);
  }, [list]);

  const save = async () => {
    setError('');
    if (!form.charge_type_id) { setError('Sélectionnez un type de charge'); return; }
    if (!form.amount || parseFloat(form.amount) <= 0) { setError('Saisissez un montant valide'); return; }
    const ok = await confirm({
      title: 'Enregistrer la charge',
      message: `Enregistrer une charge de ${formatGNF(form.amount)} ?`,
      confirmLabel: 'Enregistrer',
    });
    if (!ok) return;
    try {
      await api.post('/finances/charges', form);
      notify.success('Charge enregistrée');
      setForm({ charge_type_id: '', amount: '', charge_date: new Date().toISOString().slice(0, 10), notes: '' });
      setShowForm(false);
      load();
    } catch (e) {
      setError(apiErrorMessage(e, 'Impossible d\'enregistrer la charge'));
    }
  };

  return (
    <div className="card table-main">
      <FinHero
        eyebrow="Charges enregistrées"
        value={num(totalCharges)}
        sub={`${chargeCount} charge${chargeCount > 1 ? 's' : ''}${byType.length ? ` · ${byType.length} type${byType.length > 1 ? 's' : ''}` : ''}`}
        aside={(
          <button type="button" className="btn btn-accent" onClick={() => setShowForm(true)}>+ Ajouter une charge</button>
        )}
      />
      {byType.length > 0 && (
        <ul className="fin-split" aria-label="Répartition par type">
          {byType.map((t) => (
            <li key={t.name}>
              <span className="fin-split__label">{t.name}</span>
              <span className="fin-split__track">
                <span className="fin-split__bar" style={{ width: `${Math.max(2, (t.total / byType[0].total) * 100)}%` }} />
              </span>
              <span className="fin-split__amount">{num(t.total)}</span>
              <span className="fin-split__pct">{totalCharges ? Math.round((t.total / totalCharges) * 100) : 0} %</span>
            </li>
          ))}
        </ul>
      )}
      {error && <AlertBanner message={error} onClose={() => setError('')} />}
      {showForm && (
        <div className="inline-form-panel">
          <div className="inline-form-grid form-compact">
            <div className="form-group">
              <label>Type</label>
              <select value={form.charge_type_id} onChange={(e) => setForm({ ...form, charge_type_id: e.target.value })}>
                <option value="">—</option>
                {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <div className="form-group"><label>Montant</label><input type="number" min="1" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
            <div className="form-group"><label>Date</label><input type="date" value={form.charge_date} onChange={(e) => setForm({ ...form, charge_date: e.target.value })} /></div>
            <div className="form-group" style={{ gridColumn: '1 / -1' }}>
              <label>Note (facultatif)</label>
              <textarea rows={2} maxLength={500} placeholder="Ex. : facture électricité de novembre, loyer boutique Madina…" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
          </div>
          <div className="btn-group">
            <button type="button" className="btn btn-primary" onClick={save}>Enregistrer</button>
            <button type="button" className="btn btn-secondary" onClick={() => setShowForm(false)}>Annuler</button>
          </div>
        </div>
      )}
      <div className="bmb-data-table-wrap table-scroll">
        <table className="bmb-data-table table-full">
          <thead><tr><th>Date</th><th>Type</th><th className="col-num">Montant</th><th>Notes</th></tr></thead>
          <tbody>
            {list.length === 0 ? (
              <tr><td colSpan={4} className="table-empty">Aucune charge enregistrée</td></tr>
            ) : list.map((c) => (
              <tr key={c.id}><td>{formatDateOnly(c.charge_date)}</td><td>{c.charge_type_name}</td><td className="col-num">{formatGNF(c.amount)}</td><td>{c.notes}</td></tr>
            ))}
          </tbody>
          {list.length > 0 && (
            <tfoot>
              <tr className="bmb-data-table-total-row">
                <td colSpan={2}><strong>Total ({chargeCount})</strong></td>
                <td className="col-num"><strong>{formatGNF(totalCharges)}</strong></td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
