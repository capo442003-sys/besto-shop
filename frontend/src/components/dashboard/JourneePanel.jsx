import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/client';
import { formatGNF } from '../../utils/format';

/* « Journée » — en-tête du tableau de bord (maquette concept A) :
   chiffre du jour, encaissé / à encaisser / en caisse, ruban horaire des
   ventes, choses à traiter, répartition de l'argent et vendeurs du jour.
   Lecture seule : /dashboard (props) + /sales/daily-report. */

const MODE_LABELS = {
  especes: 'Espèces',
  paiement_mobile: 'Mobile',
  virement: 'Virement',
  cheque: 'Chèque',
};
const MODE_COLORS = { especes: '#f3eee7', paiement_mobile: '#9cc3ea', virement: '#d8b98a', cheque: '#b8893a' };

const num = (v) => Number(v) || 0;
const amount = (v) => formatGNF(v).replace(/\s*GNF$/, '');
const hhmm = (iso) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
function compact(v) {
  const n = num(v);
  if (n >= 1e6) return `${(Math.round(n / 1e5) / 10).toString().replace('.', ',')} M`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} k`;
  return String(Math.round(n));
}

function initials(name) {
  const p = String(name || '').trim().split(/\s+/);
  return ((p[0]?.[0] || '') + (p[1]?.[0] || '')).toUpperCase() || '·';
}

function hourOf(iso) {
  const d = new Date(iso);
  return d.getHours() + d.getMinutes() / 60;
}

function Ruban({ carts, transactions, now, closed }) {
  const sales = carts
    .filter((c) => c.validated_at)
    .map((c) => ({
      kind: 'sale',
      h: hourOf(c.validated_at),
      at: new Date(c.validated_at).getTime(),
      total: num(c.total_amount),
      credit: num(c.balance_due) > 0.5,
      cart: c,
    }));
  const validatedAt = new Map(carts.map((c) => [String(c.id), c.validated_at ? new Date(c.validated_at).getTime() : 0]));
  /* Argent reçu = recettes qui ne sont pas le paiement immédiat d'une vente (règlements, recettes manuelles,
     paiements reçus plus tard). Sortie = dépenses de caisse. */
  const moves = (transactions || [])
    .filter((t) => t.created_at)
    .map((t) => ({ t, at: new Date(t.created_at).getTime() }))
    .filter(({ t, at }) => {
      if (t.transaction_type === 'depense') return true;
      if (t.reference_type !== 'sales_cart') return true;
      const v = validatedAt.get(String(t.reference_id));
      return !v || Math.abs(at - v) > 3 * 60 * 1000;
    })
    .map(({ t, at }) => ({
      kind: t.transaction_type === 'depense' ? 'out' : 'in',
      h: hourOf(t.created_at),
      at,
      total: num(t.amount),
      label: t.description || t.reference_number || '',
    }));
  const points = [...sales, ...moves].sort((a, b) => a.h - b.h);

  const nowH = now.getHours() + now.getMinutes() / 60;
  const start = Math.min(8, ...points.map((p) => Math.floor(p.h)));
  const end = Math.max(20, Math.ceil(nowH), ...points.map((p) => Math.ceil(p.h + 0.01)));
  const span = Math.max(1, end - start);
  const x = (h) => `${((h - start) / span) * 100}%`;
  const max = Math.max(1, ...points.map((p) => p.total));
  const size = (t) => 10 + Math.sqrt(t / max) * 22;
  const hours = [];
  const step = span > 14 ? 2 : 1;
  for (let h = start; h <= end; h += step) hours.push(h);

  const saleOnly = points.filter((p) => p.kind === 'sale');
  const last = saleOnly[saleOnly.length - 1];
  const biggest = saleOnly.reduce((b, p) => (!b || p.total > b.total ? p : b), null);
  const typeLabel = (c) => (c.sale_type === 'gros' ? 'gros' : 'détail');

  return (
    <div className="jr-ruban__track" role="img" aria-label={`${saleOnly.length} ventes aujourd'hui`}>
      <div className="jr-ruban__line" />
      {points.map((p, i) => (
        <span
          key={`${p.kind}-${p.at}-${i}`}
          className={`jr-ruban__dot is-${p.kind}${p.credit ? ' is-credit' : ''}`}
          style={{ left: x(p.h), width: size(p.total), height: size(p.total) }}
          title={p.kind === 'sale'
            ? `${hhmm(p.cart.validated_at)} — ${p.cart.cart_number} · ${p.cart.client_name || 'Client'} · ${amount(p.total)}${p.credit ? ' (à encaisser)' : ''}`
            : `${p.kind === 'in' ? 'Argent reçu' : 'Sortie'} · ${amount(p.total)}${p.label ? ` — ${p.label}` : ''}`}
        />
      ))}
      {nowH >= start && nowH <= end && (
        <span className="jr-ruban__now" style={{ left: x(nowH) }}>
          <span>{now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
        </span>
      )}
      {biggest && biggest !== last && (
        <span className="jr-ruban__tag jr-ruban__tag--top" style={{ left: x(biggest.h) }}>
          <strong>{biggest.cart.client_name || 'Client'}</strong> · {typeLabel(biggest.cart)} · {amount(biggest.total)}
        </span>
      )}
      {last && (
        <span className="jr-ruban__tag jr-ruban__tag--bottom" style={{ left: x(last.h) }}>
          <strong>{last.cart.cart_number}</strong> · {last.cart.client_name || 'Client'} · {amount(last.total)}
        </span>
      )}
      {!closed && end > nowH && (
        <span className="jr-ruban__plan" style={{ left: x(end - 0.6) }}>Clôture Z</span>
      )}
      <div className="jr-ruban__hours">
        {hours.map((h) => (
          <span key={h} style={{ left: x(h) }}>{String(h % 24).padStart(2, '0')}h</span>
        ))}
      </div>
      {points.length === 0 && <p className="jr-ruban__empty">Aucune vente pour l&apos;instant aujourd&apos;hui.</p>}
    </div>
  );
}

function Donut({ parts, total, centerTop, centerMain, centerSub }) {
  const r = 62;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <svg viewBox="0 0 160 160" className="jr-donut" aria-hidden="true">
      <circle cx="80" cy="80" r={r} fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="16" />
      {total > 0 && parts.map((p) => {
        const len = (p.value / total) * c;
        const el = (
          <circle
            key={p.label}
            cx="80" cy="80" r={r} fill="none"
            stroke={p.color} strokeWidth="16"
            strokeDasharray={`${Math.max(0, len - 2)} ${c}`}
            strokeDashoffset={-offset}
            transform="rotate(-90 80 80)"
          />
        );
        offset += len;
        return el;
      })}
      <text x="80" y="66" textAnchor="middle" className="jr-donut__cap">{centerTop}</text>
      <text x="80" y="92" textAnchor="middle" className="jr-donut__main">{centerMain}</text>
      <text x="80" y="110" textAnchor="middle" className="jr-donut__sub">{centerSub}</text>
    </svg>
  );
}

export default function JourneePanel({
  data,
  pvParams,
  pvLabel,
  can,
  showReglement,
  loading,
  onRefresh,
  dailyTarget = 0,
}) {
  const [report, setReport] = useState(null);
  const [cash, setCash] = useState(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(t);
  }, []);

  const paramsKey = JSON.stringify(pvParams || {});
  const canViewSales = can('ventes', 'view');
  useEffect(() => {
    if (!canViewSales) return undefined;
    let alive = true;
    const d = new Date();
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    api.get('/sales/daily-report', { params: { ...(pvParams || {}), date } })
      .then((r) => { if (alive) setReport(r.data); })
      .catch(() => { if (alive) setReport(null); });
    return () => { alive = false; };
    // Rechargé avec le tableau de bord (data) et le filtre PV.
  }, [paramsKey, data, canViewSales]); // eslint-disable-line react-hooks/exhaustive-deps

  const canViewCash = can('finances', 'view');
  useEffect(() => {
    if (!canViewCash) return undefined;
    let alive = true;
    const d = new Date();
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    api.get('/finances/caisse', { params: { ...(pvParams || {}), date } })
      .then((r) => { if (alive) setCash(r.data); })
      .catch(() => { if (alive) setCash(null); });
    return () => { alive = false; };
  }, [paramsKey, data, canViewCash]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Rafraîchissement automatique (la maquette n'a pas de bouton « Actualiser ») */
  useEffect(() => {
    if (!onRefresh) return undefined;
    const t = setInterval(() => { if (!document.hidden) onRefresh(); }, 120000);
    return () => clearInterval(t);
  }, [onRefresh]);

  const vj = data?.ventes_jour || {};
  const sold = num(vj.montant);
  const count = num(vj.paniers);
  const avgBasket = count > 0 ? sold / count : 0;

  const compare = useMemo(() => {
    const days = (data?.evolution_ca_7j || []).slice(0, -1).map((d) => num(d.montant)).filter((v) => v > 0);
    if (!days.length || sold <= 0) return null;
    const avg = days.reduce((a, b) => a + b, 0) / days.length;
    const pct = Math.round(((sold - avg) / avg) * 100);
    return { pct, up: pct >= 0 };
  }, [data, sold]);

  const dateLabel = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const transactions = cash?.transactions || [];
  const isClosed = Boolean(cash?.closure_summary?.is_closed);
  const firstAt = [
    ...(report?.carts || []).map((c) => c.validated_at || c.created_at),
    ...transactions.map((t) => t.created_at),
  ].filter(Boolean).map((v) => new Date(v).getTime()).filter((t) => new Date(t).toDateString() === now.toDateString());
  const openedAt = firstAt.length ? new Date(Math.min(...firstAt)) : null;
  const cashStatus = isClosed
    ? 'caisse clôturée'
    : openedAt
      ? `caisse ouverte depuis ${openedAt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
      : 'caisse pas encore ouverte';

  /* Où est l'argent */
  const modes = (report?.encaissements?.payment_modes || []).filter((m) => num(m.total_amount) > 0);
  const credit = num(vj.reste);
  const parts = [
    ...modes.map((m) => ({
      label: MODE_LABELS[m.payment_mode] || m.payment_mode,
      value: num(m.total_amount),
      color: MODE_COLORS[m.payment_mode] || '#d6ccc0',
    })),
    ...(credit > 0 ? [{ label: 'Crédit', value: credit, color: '#f2a488' }] : []),
  ];
  const partsTotal = parts.reduce((a, p) => a + p.value, 0);
  const collectedPct = sold > 0 ? Math.round((num(vj.encaisse) / sold) * 100) : 0;
  const targetPct = dailyTarget > 0 ? Math.round((sold / dailyTarget) * 100) : null;

  /* À traiter */
  const todo = [];
  if (data?.caisse_hier_non_cloturee && can('finances', 'view')) {
    todo.push({ to: '/finances/caisse', title: 'Caisse d’hier non clôturée', sub: 'Clôturer avant de continuer', tone: 'warn' });
  }
  const cc = data?.creances_clients;
  if (showReglement && cc && num(cc.count) > 0) {
    todo.push({ to: '/ventes/reglement', title: `${num(cc.count)} vente${num(cc.count) > 1 ? 's' : ''} à encaisser`, sub: `${formatGNF(cc.total)} dus par les clients` });
  }
  const waiting = data?.paniers_en_attente || [];
  if (waiting.length > 0 && can('ventes', 'create')) {
    todo.push({ to: '/ventes/vendre', title: `${waiting.length} panier${waiting.length > 1 ? 's' : ''} en attente`, sub: waiting.slice(0, 2).map((p) => `${p.cart_number} · ${amount(p.total_amount)}`).join(' — ') });
  }
  const sg = data?.stock_general;
  const low = num(sg?.alertes) + num(sg?.epuises);
  if (low > 0 && can('produits', 'view')) {
    todo.push({ to: '/produits/stocks', title: `${low} article${low > 1 ? 's' : ''} à réassortir`, sub: `${num(sg?.epuises)} épuisé(s), ${num(sg?.alertes)} sous le seuil` });
  }

  const sellers = (data?.vendeurs_jour || []).slice(0, 3);
  const sellerSpan = useMemo(() => {
    const m = new Map();
    (report?.carts || []).forEach((c) => {
      if (!c.validated_at || !c.seller_name) return;
      const h = new Date(c.validated_at).getHours();
      const cur = m.get(c.seller_name) || [h, h];
      m.set(c.seller_name, [Math.min(cur[0], h), Math.max(cur[1], h + 1)]);
    });
    return m;
  }, [report]);
  const carts = report?.carts || [];
  const AV_COLORS = ['#f2a488', '#9cc3ea', '#e9d3c6', '#d6ccc0', '#b8893a'];

  return (
    <section className="jr" aria-label="Journée">
      <div className="jr__top">
        <div className="jr__hero">
          <p className="jr__eyebrow" aria-busy={loading || undefined}>
            {dateLabel} · {cashStatus}
          </p>
          <h1 className="jr__big">
            <span className="jr__big-num">{amount(sold)}</span>
            <span className="jr__big-unit">GNF vendus</span>
          </h1>
          <p className="jr__sub">
            {count} vente{count > 1 ? 's' : ''}
            {count > 0 && <> · panier moyen {amount(avgBasket)}</>}
            {compare && (
              <> · <span className={compare.up ? 'is-up' : 'is-down'}>{compare.up ? '+' : ''}{compare.pct} %</span> sur une journée habituelle</>
            )}
          </p>
        </div>
        <div className="jr__kpis">
          <div className="jr__kpi">
            <span>Encaissé</span>
            <strong className="is-denim">{amount(vj.encaisse)}</strong>
          </div>
          <div className="jr__kpi">
            <span>À encaisser</span>
            <strong className="is-terra">{amount(vj.reste)}</strong>
          </div>
          {can('finances', 'view') && data?.caisse != null && (
            <Link to="/finances/caisse" className="jr__kpi jr__kpi--link">
              <span>En caisse</span>
              <strong>{amount(data.caisse)}</strong>
            </Link>
          )}
        </div>
      </div>

      {can('ventes', 'view') && (
        <div className="jr__card jr__ruban">
          <div className="jr__card-head">
            <h2>Le ruban de la journée</h2>
            <span className="jr__muted">chaque point est un événement, sa taille suit le montant</span>
            <span className="jr__legend">
              <i className="is-sale" /> vente <i className="is-in" /> argent reçu <i className="is-out" /> sortie
            </span>
          </div>
          {report ? <div className="jr-ruban__scroll"><Ruban carts={carts} transactions={transactions} now={now} closed={isClosed} /></div> : <p className="jr__muted">Chargement des ventes…</p>}
        </div>
      )}

      <div className="jr__row">
        <div className="jr__card">
          <div className="jr__card-head">
            <h2>À traiter</h2>
            <span className="jr__count">{todo.length}</span>
          </div>
          {todo.length === 0 ? (
            <p className="jr__ok">Rien d&apos;urgent. Bonne journée !</p>
          ) : (
            <ul className="jr__todo">
              {todo.map((t) => (
                <li key={t.to + t.title}>
                  <Link to={t.to} className={t.tone === 'warn' ? 'is-warn' : ''}>
                    <span>
                      <strong>{t.title}</strong>
                      {t.sub && <small>{t.sub}</small>}
                    </span>
                    <i aria-hidden>→</i>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="jr__card jr__card--money">
          <div className="jr__money">
          <Donut
            parts={parts}
            total={partsTotal}
            centerTop={targetPct != null ? 'OBJECTIF' : 'ENCAISSÉ'}
            centerMain={`${targetPct != null ? targetPct : collectedPct} %`}
            centerSub={targetPct != null ? `de ${compact(dailyTarget)}` : 'des ventes'}
          />
          <div>
            <h2 className="jr__money-title">Où est l&apos;argent</h2>
            {parts.length === 0 ? (
              <p className="jr__muted">Pas encore d&apos;argent reçu aujourd&apos;hui.</p>
            ) : (
              <ul className="jr__money-list">
                {parts.map((p) => (
                  <li key={p.label}>
                    <span><i style={{ background: p.color }} />{p.label}</span>
                    <strong>{amount(p.value)}</strong>
                  </li>
                ))}
              </ul>
            )}
          </div>
          </div>
        </div>

        <div className="jr__card jr__staff">
          <div className="jr__card-head">
            <h2>En poste</h2>
            {pvLabel && <span className="jr__muted">{pvLabel}</span>}
          </div>
          {sellers.length === 0 ? (
            <p className="jr__muted">Aucune vente enregistrée par un vendeur aujourd&apos;hui.</p>
          ) : (
            <ul>
              {sellers.map((s, i) => (
                <li key={s.name + i}>
                  <span className="jr__av" style={{ background: AV_COLORS[i % AV_COLORS.length] }}>{initials(s.name)}</span>
                  <span className="jr__staff-name">
                    <strong>{s.name}</strong>
                    <small>
                      {sellerSpan.get(s.name) && `${String(sellerSpan.get(s.name)[0]).padStart(2, '0')}–${String(sellerSpan.get(s.name)[1]).padStart(2, '0')} · `}
                      {num(s.paniers)} vente{num(s.paniers) > 1 ? 's' : ''}
                    </small>
                  </span>
                  <strong className="jr__staff-total">{amount(s.total)}</strong>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
