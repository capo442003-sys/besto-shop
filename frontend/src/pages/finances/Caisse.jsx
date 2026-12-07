import { useEffect, useState, useMemo } from 'react';
import api from '../../api/client';
import { formatGNF, formatCashReference, cashTransactionTypeLabel } from '../../utils/format';
import { useNotify } from '../../hooks/useNotify';
import { apiErrorMessage } from '../../utils/apiError';
import AlertBanner from '../../components/AlertBanner';
import { useConfirm } from '../../context/ConfirmContext';
import { useStoreSettings } from '../../context/StoreSettingsContext';
import { useAuth } from '../../context/AuthContext';
import { stockQueryParams } from '../../utils/pvScope';
import { usePvFilter } from '../../context/PvFilterContext';
import PvFilterBar from '../../components/PvFilterBar';
import { useSocket } from '../../hooks/useSocket';
import { sumCashTransactions } from '../../utils/calculations';
import { downloadReportPdf } from '../../utils/printReportPdf';

/** Nombre sans « GNF » (l'unité est affichée à part). */
const num = (v) => formatGNF(v).replace(/\s*GNF\s*/i, '').trim();

function dayLabel(date) {
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

function timeLabel(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

/** Cascade : fond + entrées − sorties = solde théorique. */
function Cascade({ summary }) {
  const steps = [
    { key: 'open', label: "Fond d'ouverture", value: summary.opening_balance, kind: 'base' },
    { key: 'sales', label: 'Ventes encaissées', value: summary.sales_collected, kind: 'in' },
    { key: 'settle', label: 'Règlements reçus', value: summary.settlement_collected, kind: 'in' },
    { key: 'rec', label: 'Recettes manuelles', value: summary.manual_recettes, kind: 'in' },
    { key: 'dep', label: 'Dépenses manuelles', value: summary.manual_depenses, kind: 'out' },
  ];
  let cum = 0;
  const rows = steps.map((s) => {
    const v = Number(s.value) || 0;
    let from;
    let to;
    if (s.kind === 'base') { from = 0; to = v; cum = v; }
    else if (s.kind === 'in') { from = cum; to = cum + v; cum += v; }
    else { from = cum - v; to = cum; cum -= v; }
    return { ...s, v, from, to };
  });
  const expected = Number(summary.expected_balance) || 0;
  rows.push({ key: 'total', label: 'Solde théorique', v: expected, kind: 'total', from: 0, to: expected });

  const lo = Math.min(0, ...rows.map((r) => Math.min(r.from, r.to)));
  const hi = Math.max(1, ...rows.map((r) => Math.max(r.from, r.to)));
  const pct = (x) => ((x - lo) / (hi - lo)) * 100;

  return (
    <ol className="cx-cascade">
      {rows.map((r) => {
        const a = Math.min(r.from, r.to);
        const b = Math.max(r.from, r.to);
        const sign = r.kind === 'in' ? '+' : r.kind === 'out' ? '−' : '';
        return (
          <li key={r.key} className={`cx-cascade__row is-${r.kind}`}>
            <span className="cx-cascade__label">{r.label}</span>
            <span className="cx-cascade__track">
              <span
                className="cx-cascade__bar"
                style={{ left: `${pct(a)}%`, width: `${Math.max(pct(b) - pct(a), r.v ? 0.8 : 0)}%` }}
              />
            </span>
            <span className="cx-cascade__amount">{r.v ? `${sign}${num(r.v)}` : '—'}</span>
          </li>
        );
      })}
    </ol>
  );
}

export default function Caisse() {
  const { user, userRoles } = useAuth();
  const pvFilter = usePvFilter();
  const isAdmin = userRoles().includes('administrateur');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [data, setData] = useState(null);
  const [form, setForm] = useState({ transaction_type: 'depense', amount: '', description: '', category: '' });
  const [closeForm, setCloseForm] = useState({ opening_balance: '', counted_balance: '', signature_name: '', notes: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const notify = useNotify();
  const confirm = useConfirm();
  const { store } = useStoreSettings();

  const summary = data?.closure_summary;

  const caisseParams = useMemo(
    () => ({ date, ...stockQueryParams(user), ...pvFilter.queryParams }),
    [date, user, pvFilter.queryParams],
  );

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const r = await api.get('/finances/caisse', { params: caisseParams });
      setData(r.data);
      const s = r.data.closure_summary;
      if (s && !s.is_closed) {
        setCloseForm((f) => ({
          ...f,
          opening_balance: s.opening_balance != null ? String(s.opening_balance) : '',
          signature_name: f.signature_name || user?.full_name || '',
        }));
      }
    } catch (e) {
      setError(apiErrorMessage(e, 'Impossible de charger la caisse'));
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [date, pvFilter.queryParams]);

  useSocket((event) => {
    if (event === 'dashboard:refresh' || event === 'cash:closed') load();
  });

  const closeParams = () => ({ ...stockQueryParams(user), ...pvFilter.queryParams });

  const deleteTransaction = async (tx) => {
    const linked = tx.reference_type
      ? `\n\nLiée à : ${formatCashReference(tx)}.`
      : '';
    const ok = await confirm({
      title: 'Supprimer l\'opération',
      message: `Supprimer cette opération de caisse (${formatGNF(tx.amount)}) ?${linked}\n\nLe journal et le tableau de bord seront mis à jour.`,
      confirmLabel: 'Supprimer',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await api.delete(`/finances/transactions/${tx.id}`);
      notify.success('Opération supprimée');
      load();
    } catch (e) {
      setError(apiErrorMessage(e, 'Suppression impossible'));
    }
  };

  const save = async () => {
    setError('');
    if (!form.amount || parseFloat(form.amount) <= 0) {
      setError('Saisissez un montant valide');
      return;
    }
    const typeLabel = form.transaction_type === 'recette' ? 'recette' : 'dépense';
    const ok = await confirm({
      title: 'Enregistrer l\'opération',
      message: `Enregistrer une ${typeLabel} de ${formatGNF(form.amount)} en caisse ?`,
      confirmLabel: 'Enregistrer',
    });
    if (!ok) return;
    try {
      await api.post('/finances/transactions', { ...form, cash_date: date });
      notify.success('Opération de caisse enregistrée');
      setForm({ transaction_type: form.transaction_type, amount: '', description: '', category: '' });
      load();
    } catch (e) {
      setError(apiErrorMessage(e, 'Impossible d\'enregistrer l\'opération'));
    }
  };

  const reopenDay = async () => {
    const ok = await confirm({
      title: 'Rouvrir la journée',
      message: `Rouvrir la caisse du ${date} ? Réservé à l'administrateur.`,
      confirmLabel: 'Rouvrir',
      variant: 'warning',
    });
    if (!ok) return;
    try {
      await api.post('/finances/caisse/reopen', { cash_date: date, reason: 'Correction admin', ...closeParams() });
      notify.success('Journée rouverte');
      load();
    } catch (e) {
      setError(apiErrorMessage(e));
    }
  };

  const printClosure = async () => {
    try {
      const { data } = await api.get('/finances/caisse/closure-report', { params: { date, ...closeParams() } });
      const s = data.summary;
      await downloadReportPdf({
        store,
        title: `Clôture caisse — ${date}`,
        subtitle: store?.store_name || 'BESTO SHOP',
        head: ['Libellé', 'Montant'],
        body: [
          ['Fond ouverture', formatGNF(s.opening_balance)],
          ['Encaissements ventes', formatGNF(s.sales_collected)],
          ['Règlements', formatGNF(s.settlement_collected)],
          ['Recettes manuelles', formatGNF(s.manual_recettes)],
          ['Dépenses manuelles', formatGNF(s.manual_depenses)],
          ['Solde théorique', formatGNF(s.expected_balance)],
          ['Montant compté', formatGNF(s.closure?.counted_balance ?? 0)],
          ['Écart', formatGNF(s.closure?.variance ?? 0)],
        ],
      });
    } catch (e) {
      notify.error(apiErrorMessage(e));
    }
  };

  const closeDay = async () => {
    const counted = parseFloat(closeForm.counted_balance);
    if (!Number.isFinite(counted) || counted < 0) {
      setError('Saisissez le montant réellement compté en caisse');
      return;
    }
    const expected = summary?.expected_balance ?? 0;
    const ecart = counted - expected;
    const ok = await confirm({
      title: 'Clôture de caisse (Z)',
      message: `Solde théorique : ${formatGNF(expected)} · Compté : ${formatGNF(counted)} · Écart : ${formatGNF(ecart)}. Confirmer la clôture du ${date} ?`,
      confirmLabel: 'Clôturer',
      variant: Math.abs(ecart) > 1000 ? 'warning' : 'default',
    });
    if (!ok) return;
    try {
      await api.post('/finances/caisse/close', {
        cash_date: date,
        counted_balance: counted,
        opening_balance: closeForm.opening_balance || undefined,
        signature_name: closeForm.signature_name,
        notes: closeForm.notes,
        ...closeParams(),
      });
      notify.success('Clôture enregistrée');
      load();
    } catch (e) {
      setError(apiErrorMessage(e, 'Impossible de clôturer'));
    }
  };

  if (loading && !data) return <p className="cx__loading">Chargement de la caisse…</p>;
  if (!data) return <AlertBanner message={error || 'Données indisponibles'} />;

  const transactions = data.transactions || [];
  const txTotals = sumCashTransactions(transactions);
  const closed = summary?.is_closed;
  const closure = summary?.closure;
  const expected = Number(summary?.expected_balance) || 0;
  const entries = summary
    ? (Number(summary.sales_collected) || 0) + (Number(summary.settlement_collected) || 0) + (Number(summary.manual_recettes) || 0)
    : 0;

  const countedRaw = closeForm.counted_balance;
  const counted = parseFloat(countedRaw);
  const hasCount = countedRaw !== '' && Number.isFinite(counted);
  const liveGap = hasCount ? counted - expected : 0;
  const gapTone = !hasCount ? '' : Math.abs(liveGap) < 1 ? 'is-ok' : liveGap < 0 ? 'is-short' : 'is-over';
  const gapText = !hasCount
    ? 'Saisissez le montant compté'
    : Math.abs(liveGap) < 1
      ? 'La caisse est juste'
      : liveGap < 0
        ? `Il manque ${formatGNF(-liveGap)}`
        : `Surplus de ${formatGNF(liveGap)}`;

  const isRecette = form.transaction_type === 'recette';
  const variance = closure?.variance ?? 0;
  const varianceTone = Math.abs(variance) < 1 ? 'is-ok' : variance < 0 ? 'is-short' : 'is-over';

  return (
    <div className="cx">
      <header className="cx__top">
        <div className="cx__hero">
          <p className="cx__eyebrow">
            <span>Caisse · {dayLabel(date)}</span>
            <span className={`cx__status ${closed ? 'is-closed' : 'is-open'}`}>
              {closed ? 'Clôturée' : 'Ouverte'}
            </span>
          </p>
          <p className="cx__big">
            <span className="cx__big-num">{summary ? num(expected) : num(data.solde)}</span>
            <span className="cx__big-unit">GNF {closed ? 'attendus à la clôture' : 'attendus en caisse'}</span>
          </p>
          {summary && (
            <p className="cx__sub">
              Fond {num(summary.opening_balance)} · <span className="is-in">+{num(entries)} entrés</span>
              {' '}· <span className="is-out">−{num(summary.manual_depenses)} sortis</span>
            </p>
          )}
        </div>
        <div className="cx__tools">
          <PvFilterBar compact />
          <input
            type="date"
            className="cx__date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-label="Date de la caisse"
          />
          <button type="button" className="cx__ghost" onClick={load} disabled={loading}>Actualiser ↻</button>
          <button type="button" className="cx__ghost" onClick={printClosure}>PDF clôture</button>
          {closed && isAdmin && (
            <button type="button" className="cx__ghost is-warn" onClick={reopenDay}>Rouvrir (admin)</button>
          )}
        </div>
      </header>

      {error && <AlertBanner message={error} onClose={() => setError('')} />}

      <div className="cx__grid">
        {summary && (
          <section className="cx__card cx__flow">
            <div className="cx__card-head">
              <h2>D&apos;où vient le solde</h2>
              <span className="cx__muted">fond + entrées − sorties</span>
            </div>
            <Cascade summary={summary} />
          </section>
        )}

        {summary && (
          <section className={`cx__card cx__count ${closed ? 'is-closed' : ''}`}>
            {closed ? (
              <>
                <div className="cx__card-head">
                  <h2>Journée clôturée</h2>
                  {closure?.closed_at && <span className="cx__muted">à {timeLabel(closure.closed_at)}</span>}
                </div>
                <dl className="cx__facts">
                  <div><dt>Compté</dt><dd>{formatGNF(closure?.counted_balance ?? 0)}</dd></div>
                  <div><dt>Écart</dt><dd className={varianceTone}>{formatGNF(variance)}</dd></div>
                  {closure?.signature_name && <div><dt>Signé par</dt><dd>{closure.signature_name}</dd></div>}
                  {closure?.notes && <div className="is-wide"><dt>Notes</dt><dd>{closure.notes}</dd></div>}
                </dl>
              </>
            ) : (
              <>
                <div className="cx__card-head">
                  <h2>Compter la caisse</h2>
                  <span className="cx__muted">clôture Z</span>
                </div>
                <label className="cx__count-field">
                  <span>Montant compté (espèces + mobile)</span>
                  <span className="cx__count-input">
                    <input
                      type="number"
                      min="0"
                      inputMode="numeric"
                      placeholder="0"
                      value={closeForm.counted_balance}
                      onChange={(e) => setCloseForm({ ...closeForm, counted_balance: e.target.value })}
                      onKeyDown={(e) => e.key === 'Enter' && closeDay()}
                    />
                    <em>GNF</em>
                  </span>
                </label>
                <p className={`cx__gap ${gapTone}`}>{gapText}</p>
                <div className="cx__fields">
                  <label>
                    <span>Fond d&apos;ouverture</span>
                    <input
                      type="number"
                      min="0"
                      value={closeForm.opening_balance}
                      onChange={(e) => setCloseForm({ ...closeForm, opening_balance: e.target.value })}
                    />
                  </label>
                  <label>
                    <span>Responsable</span>
                    <input
                      value={closeForm.signature_name}
                      onChange={(e) => setCloseForm({ ...closeForm, signature_name: e.target.value })}
                    />
                  </label>
                  <label className="is-wide">
                    <span>Notes</span>
                    <input value={closeForm.notes} onChange={(e) => setCloseForm({ ...closeForm, notes: e.target.value })} />
                  </label>
                </div>
                <button type="button" className="cx__primary" onClick={closeDay}>Clôturer la journée (Z)</button>
              </>
            )}
          </section>
        )}

        {!closed && (
          <section className="cx__card cx__op">
            <div className="cx__card-head">
              <h2>Opération manuelle</h2>
            </div>
            <div className="cx__seg" role="radiogroup" aria-label="Type d'opération">
              <button
                type="button"
                role="radio"
                aria-checked={!isRecette}
                className={!isRecette ? 'is-active is-out' : ''}
                onClick={() => setForm({ ...form, transaction_type: 'depense' })}
              >
                − Dépense
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={isRecette}
                className={isRecette ? 'is-active is-in' : ''}
                onClick={() => setForm({ ...form, transaction_type: 'recette' })}
              >
                + Recette
              </button>
            </div>
            <div className="cx__fields">
              <label>
                <span>Montant</span>
                <input
                  type="number"
                  min="1"
                  inputMode="numeric"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  onKeyDown={(e) => e.key === 'Enter' && save()}
                />
              </label>
              <label>
                <span>Description</span>
                <input
                  value={form.description}
                  placeholder={isRecette ? 'ex. apport du gérant' : 'ex. transport, crédit téléphone'}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  onKeyDown={(e) => e.key === 'Enter' && save()}
                />
              </label>
            </div>
            <button type="button" className={`cx__primary ${isRecette ? '' : 'is-out'}`} onClick={save}>
              Enregistrer la {isRecette ? 'recette' : 'dépense'}
            </button>
          </section>
        )}
      </div>

      <section className="cx__card cx__journal">
        <div className="cx__card-head">
          <h2>Journal du jour</h2>
          <span className="cx__muted">{transactions.length} opération{transactions.length > 1 ? 's' : ''}</span>
          <span className="cx__chips">
            <span className="is-in">+{num(txTotals.recettes)}</span>
            <span className="is-out">−{num(txTotals.depenses)}</span>
            <span>= {num(txTotals.net)}</span>
          </span>
        </div>
        {transactions.length === 0 ? (
          <p className="cx__empty">Aucune opération ce jour.</p>
        ) : (
          <ul className="cx__list">
            {transactions.map((t) => {
              const out = t.transaction_type === 'depense';
              return (
                <li key={t.id} className={out ? 'is-out' : 'is-in'}>
                  <span className="cx__time">{timeLabel(t.created_at)}</span>
                  <span className="cx__what">
                    <strong>{t.description || cashTransactionTypeLabel(t)}</strong>
                    <small>
                      {cashTransactionTypeLabel(t)}
                      {t.reference_type ? ` · ${formatCashReference(t)}` : ''}
                      {t.category ? ` · ${t.category}` : ''}
                    </small>
                  </span>
                  <span className="cx__amt">{out ? '−' : '+'}{num(t.amount)}</span>
                  {isAdmin && (
                    <button
                      type="button"
                      className="cx__del"
                      onClick={() => deleteTransaction(t)}
                      title="Supprimer cette opération"
                      aria-label="Supprimer cette opération"
                    >
                      ✕
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {transactions.length > 0 && (
          <p className="cx__total">
            <span>Total journal</span>
            <strong>{formatGNF(txTotals.net)}</strong>
          </p>
        )}
      </section>
    </div>
  );
}
