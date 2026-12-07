import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import SearchSelect from '../../components/SearchSelect';
import AlertBanner from '../../components/AlertBanner';
import Etoffe from '../../components/ui/Etoffe';
import { formatGNF, formatQty, SALE_TYPES, PAYMENT_MODES } from '../../utils/format';

/* Écran « Vendre » (maquette concept A) : plein écran sombre, grille
   d'articles à gauche, ticket à droite. Toute la logique métier reste dans
   Vendre.jsx ; cette vue n'affiche que des props. */

const TILE_LIMIT = 60;

function effectiveStockDispo(info) {
  if (!info) return null;
  const v = info.effectively_available ?? info.remaining ?? info.pos_available ?? info.available;
  return v == null ? null : parseFloat(v);
}

function initials(label) {
  const parts = String(label || '').split(' — ')[0].trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '·';
}

function useClock() {
  const fmt = () => new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const [now, setNow] = useState(fmt);
  useEffect(() => {
    const t = setInterval(() => setNow(fmt()), 20000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export default function VendrePosView({
  message,
  onCloseMessage,
  cart,
  prefs,
  lineForm,
  setLineForm,
  loading,
  lineAdding = false,
  hasLines,
  hasClient,
  canValidate,
  cartTotal,
  stockInfo,
  stockLoading = false,
  linePreview,
  selectedClient,
  selectedProductOpt,
  sellerHeaderLabel,
  pvLabel = '',
  comptoirClient,
  productInputRef,
  quantityInputRef,
  searchClients,
  searchProducts,
  onClientChange,
  selectComptoirClient,
  onSaleTypeChange,
  onProductChange,
  addLine,
  removeLine,
  cancelCart,
  onRequestValidate,
  onPayLater,
  showPayLater = true,
  payment,
  setPayment,
  useClientAdvance = false,
  setUseClientAdvance,
  clientAdvanceBalance = 0,
  dejaEncaisse,
  resteActuel,
  validateLabel,
  createClientFromSearch,
  onQuitCaisse,
}) {
  const clock = useClock();
  const clientInputRef = useRef(null);
  const ticketRef = useRef(null);
  const lineCount = cart?.lines?.length || 0;
  const advanceAvailable = Math.max(0, Number(clientAdvanceBalance) || 0);
  const advanceApplied = useClientAdvance && advanceAvailable > 0.005
    ? Math.min(resteActuel, advanceAvailable)
    : 0;
  const cashDueAfterAdvance = Math.max(0, resteActuel - advanceApplied);

  const saleType = cart.sale_type || prefs.sale_type || 'detail';
  const rawProduct = selectedProductOpt?.raw || null;
  const catalogPrice = rawProduct
    ? Number(saleType === 'gros' ? rawProduct.wholesale_price : rawProduct.retail_price) || 0
    : 0;
  const typedPrice = Number(String(lineForm.unit_price ?? '').replace(/[^\d.]/g, '')) || 0;
  const priceChanged = Boolean(lineForm.product_id && catalogPrice > 0 && typedPrice > 0 && Math.round(typedPrice) !== Math.round(catalogPrice));

  /* ---- Grille d'articles (mêmes données que la recherche) ---- */
  const [catalog, setCatalog] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [category, setCategory] = useState('');
  useEffect(() => {
    let alive = true;
    searchProducts('')
      .then((opts) => { if (alive) setCatalog(opts); })
      .catch(() => { if (alive) setCatalog([]); })
      .finally(() => { if (alive) setCatalogLoading(false); });
    return () => { alive = false; };
    // Rechargé à chaque ajout/retrait pour garder les stocks à jour.
  }, [searchProducts, lineCount, cart.delivery_point_id]);

  const categories = useMemo(() => {
    const set = new Set();
    catalog.forEach((o) => { if (o.raw?.category_name) set.add(o.raw.category_name); });
    return [...set].sort((a, b) => a.localeCompare(b, 'fr'));
  }, [catalog]);
  const visible = useMemo(
    () => (category ? catalog.filter((o) => o.raw?.category_name === category) : catalog),
    [catalog, category],
  );

  /* ---- Raccourcis clavier : F2 article, F3 client (F10 géré par Vendre.jsx) ---- */
  useEffect(() => {
    const onKey = (e) => {
      if (document.querySelector('.confirm-overlay')) return;
      if (e.key === 'F2') { e.preventDefault(); productInputRef.current?.focus(); }
      if (e.key === 'F3') { e.preventDefault(); clientInputRef.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [productInputRef]);

  /* ---- État du paiement ---- */
  const amountTyped = Number(String(payment?.amount_paid ?? '').replace(/[^\d.]/g, '')) || 0;
  let payStatus = null;
  if (hasLines && cartTotal > 0) {
    if (advanceApplied > 0.005 && amountTyped <= 0.005 && cashDueAfterAdvance <= 0.005) {
      payStatus = { tone: 'ok', text: 'Panier entièrement couvert par l’avance client.' };
    } else if (amountTyped <= 0.005 && advanceApplied <= 0.005) {
      payStatus = {
        tone: 'info',
        text: showPayLater
          ? 'Saisissez le montant reçu, cochez l’avance ou choisissez « Encaisser plus tard ».'
          : 'Saisissez le montant reçu ou cochez l’avance client.',
      };
    } else if (amountTyped > cashDueAfterAdvance + 1) {
      payStatus = { tone: 'warn', text: `Montant trop élevé — reste ${formatGNF(cashDueAfterAdvance)}.` };
    } else if (amountTyped < cashDueAfterAdvance - 0.5) {
      payStatus = { tone: 'warn', text: `Encaissement partiel : reste ${formatGNF(cashDueAfterAdvance - amountTyped)} à régler par la caisse.` };
    } else {
      payStatus = { tone: 'ok', text: 'Paiement complet.' };
    }
  }

  // Petit effet visuel quand le total change
  const [bump, setBump] = useState(false);
  const prevTotal = useRef(cartTotal);
  useEffect(() => {
    if (prevTotal.current !== cartTotal) {
      prevTotal.current = cartTotal;
      setBump(true);
      const t = setTimeout(() => setBump(false), 450);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [cartTotal]);

  const stockText = (() => {
    if (!lineForm.product_id) return null;
    if (stockLoading) return { tag: 'Stock : chargement…', note: '' };
    if (!stockInfo) return { tag: 'Stock : —', note: '' };
    const dispo = effectiveStockDispo(stockInfo) ?? 0;
    const magasin = parseFloat(stockInfo.available ?? stockInfo.total_stock ?? dispo);
    const reserved = parseFloat(stockInfo.reserved_others || 0);
    const notes = [];
    if (reserved > 0.005) notes.push(`${formatQty(magasin)} en magasin, ${formatQty(reserved)} réservé(s) dans d'autres paniers ouverts`);
    if (stockInfo.in_cart > 0) notes.push(`dont ${formatQty(stockInfo.in_cart)} dans le panier`);
    return { tag: `${formatQty(dispo)} disponible(s) en caisse`, note: notes.join(' · '), low: dispo <= 5 };
  })();

  const pickTile = (opt) => {
    if (loading) return;
    onProductChange(String(opt.value), opt);
  };

  const encaisserLabel = loading
    ? validateLabel
    : hasLines && cartTotal > 0
      ? `Encaisser ${formatGNF(cartTotal)}`
      : validateLabel;

  // Rendu dans <body> : un parent animé (transform) casserait le plein écran.
  return createPortal(
    <div className="vx">
      <div className="vx__glow vx__glow--terra" aria-hidden="true" />
      <div className="vx__glow vx__glow--denim" aria-hidden="true" />

      {message && (
        <AlertBanner message={message} onClose={onCloseMessage} className="vx__alert" />
      )}

      <header className="vx__bar vx-glass">
        <div className="vx__crumb">
          <button type="button" className="vx__quit" onClick={onQuitCaisse}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="m15 18-6-6 6-6" /></svg>
            Quitter
          </button>
          <span className="vx__brand">BESTO<span>.</span>SHOP</span>
          <span className="vx__sep" aria-hidden>/</span>
          <strong>Vendre</strong>
        </div>
        <div className="vx__keys" aria-label="Raccourcis clavier">
          <kbd>F2</kbd> article <kbd>F3</kbd> client <kbd>F10</kbd> encaisser
        </div>
        <div className="vx__who">
          {pvLabel && <span>{pvLabel}</span>}
          <span className="vx__num">{clock}</span>
          <span className="vx__av" title={sellerHeaderLabel}>{initials(sellerHeaderLabel)}</span>
        </div>
      </header>

      <div className="vx__grid">
        <section className="vx__main" aria-label="Saisie des articles">
          <div className="vx__entry vx-glass">
            <div className="vx__entry-row">
              <div className={`vx__entry-search${rawProduct ? ' vx__entry-search--swatch' : ''}`}>
                {rawProduct && (
                  <Etoffe
                    className="vx__entry-swatch"
                    category={rawProduct.category_name}
                    name={rawProduct.name}
                    photo={rawProduct.image_url}
                    mini
                  />
                )}
                <SearchSelect
                  ref={productInputRef}
                  className="search-select--pos-product vx__search"
                  listClassName="search-select__list--pos-product"
                  listMaxHeight={320}
                  value={lineForm.product_id}
                  selectedOption={selectedProductOpt}
                  placeholder="Scanner ou chercher un article"
                  loadOptions={searchProducts}
                  onChange={onProductChange}
                  disabled={loading}
                />
              </div>
              <label className="vx__field vx__field--qty" htmlFor="pos-qty">
                <small>Qté</small>
                <input
                  id="pos-qty"
                  ref={quantityInputRef}
                  type="text"
                  inputMode="decimal"
                  value={lineForm.quantity}
                  disabled={!lineForm.product_id}
                  onChange={(e) => setLineForm({ ...lineForm, quantity: e.target.value })}
                  onFocus={(e) => e.target.select()}
                  onKeyDown={(e) => { if (e.key === 'Enter' && lineForm.product_id) { e.preventDefault(); addLine(); } }}
                />
              </label>
              <label className={`vx__field vx__field--price${priceChanged ? ' is-changed' : ''}`} htmlFor="pos-price">
                <small>Prix unitaire</small>
                <input
                  id="pos-price"
                  type="text"
                  inputMode="numeric"
                  placeholder="0"
                  value={lineForm.unit_price}
                  disabled={!lineForm.product_id}
                  onChange={(e) => setLineForm({ ...lineForm, unit_price: e.target.value })}
                  onFocus={(e) => e.target.select()}
                  onKeyDown={(e) => { if (e.key === 'Enter' && lineForm.product_id) { e.preventDefault(); addLine(); } }}
                />
              </label>
              <button
                type="button"
                className="vx__add"
                onClick={addLine}
                disabled={loading || lineAdding || !lineForm.product_id}
              >
                {lineAdding ? 'Ajout…' : 'Ajouter'}
              </button>
            </div>

            {stockText && (
              <div className="vx__stock" aria-live="polite">
                <span className={`vx__stock-tag${stockText.low ? ' is-low' : ''}`}>{stockText.tag}</span>
                {stockText.note && <span>{stockText.note}</span>}
                {priceChanged && (
                  <span className="vx__price-note">
                    Prix modifié (catalogue {formatGNF(catalogPrice)})
                    <button type="button" onClick={() => setLineForm({ ...lineForm, unit_price: String(catalogPrice) })}>Rétablir</button>
                  </span>
                )}
                <strong className="vx__line-preview">Ligne : {formatGNF(linePreview)}</strong>
              </div>
            )}
          </div>

          {categories.length > 0 && (
            <div className="vx__chips" role="group" aria-label="Catégories">
              <button type="button" className={`vx__chip${!category ? ' is-on' : ''}`} onClick={() => setCategory('')}>Tout</button>
              {categories.map((c) => (
                <button key={c} type="button" className={`vx__chip${category === c ? ' is-on' : ''}`} onClick={() => setCategory(c)}>{c}</button>
              ))}
            </div>
          )}

          <div className="vx__tiles">
            {catalogLoading && catalog.length === 0 && <p className="vx__muted">Chargement des articles…</p>}
            {!catalogLoading && catalog.length === 0 && <p className="vx__muted">Aucun article disponible pour ce point de vente.</p>}
            {visible.slice(0, TILE_LIMIT).map((opt) => {
              const p = opt.raw || {};
              const dispo = p.pos_available ?? p.total_stock;
              const n = dispo == null ? null : parseFloat(dispo);
              const out = n != null && n <= 0;
              const price = Number(saleType === 'gros' ? p.wholesale_price : p.retail_price) || 0;
              const active = String(lineForm.product_id) === String(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  className={`vx__tile vx-glass${active ? ' is-active' : ''}${out ? ' is-out' : ''}`}
                  onClick={() => pickTile(opt)}
                  disabled={out || loading}
                  title={opt.label}
                >
                  <span className="vx__tile-ph">
                    <Etoffe category={p.category_name} name={p.name} photo={p.image_url} className="vx__tile-etoffe" />
                    <span className="vx__tile-ref">{p.reference}</span>
                  </span>
                  <strong className="vx__tile-name">{p.name}</strong>
                  <span className="vx__tile-meta">
                    <span className="vx__num">{price > 0 ? formatGNF(price).replace(/\s*GNF$/, '') : '—'}</span>
                    {n != null && (
                      <span className={out || n <= 2 ? 'is-low' : ''}>
                        {out ? 'Épuisé' : n <= 2 ? `${formatQty(n)} restant${n > 1 ? 's' : ''}` : `${formatQty(n)} en stock`}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          {visible.length > TILE_LIMIT && (
            <p className="vx__muted">+ {visible.length - TILE_LIMIT} autres articles : utilisez la recherche (F2).</p>
          )}
        </section>

        <aside className="vx__ticket vx-glass" aria-label="Ticket" ref={ticketRef}>
          <div className="vx__ticket-top">
            <div className="vx__ticket-head">
              <span className="vx__ticket-title">Ticket {cart.cart_number ? <span className="vx__num">{cart.cart_number}</span> : null}</span>
              <div className="vx__seg" role="group" aria-label="Type de vente">
                {SALE_TYPES.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    className={saleType === t.value ? 'is-on' : ''}
                    disabled={loading || hasLines}
                    onClick={() => onSaleTypeChange(t.value)}
                    title={hasLines ? 'Verrouillé : le panier contient des articles' : undefined}
                  >
                    {t.value === 'gros' ? 'Gros' : 'Détail'}
                  </button>
                ))}
              </div>
            </div>

            <div className="vx__client">
              <SearchSelect
                ref={clientInputRef}
                className="search-select--pos-client vx__client-search"
                listClassName="search-select__list--pos-client"
                listMaxHeight={280}
                label="Client"
                value={cart.client_id ? String(cart.client_id) : ''}
                selectedOption={selectedClient || (cart.client_name ? { value: cart.client_id, label: cart.client_name } : null)}
                placeholder="Rechercher un client… (F3)"
                loadOptions={searchClients}
                onChange={onClientChange}
                disabled={loading}
                allowCreate={Boolean(createClientFromSearch)}
                onCreateOption={createClientFromSearch}
              />
              <div className="vx__client-actions">
                {advanceAvailable > 0.005 && (
                  <span className="vx__advance-chip">Avance {formatGNF(advanceAvailable)}</span>
                )}
                {comptoirClient && (
                  <button
                    type="button"
                    className={`vx__mini${String(cart.client_id) === String(comptoirClient.id) ? ' is-on' : ''}`}
                    onClick={selectComptoirClient}
                    disabled={loading}
                  >
                    Comptoir
                  </button>
                )}
              </div>
            </div>
            {!hasClient && hasLines && (
              <p className="vx__warn">Sélectionnez un client pour valider la vente.</p>
            )}
          </div>

          <div className="vx__lines">
            {!hasLines ? (
              <div className="vx__empty">
                <p>Ticket vide.</p>
                <span>Touchez un article ou scannez son code.</span>
              </div>
            ) : (
              <ul>
                {cart.lines.map((l) => (
                  <li key={l.id} className="vx__line">
                    <Etoffe className="vx__line-swatch" category={l.category_name} name={l.product_name} photo={l.image_url} mini />
                    <span className="vx__line-info">
                      <strong title={l.product_name}>{l.product_name}</strong>
                      <span>{formatQty(l.quantity)} × {formatGNF(l.unit_price)}</span>
                    </span>
                    <span className="vx__line-total vx__num">{formatGNF(l.line_total)}</span>
                    <button
                      type="button"
                      className="vx__line-del"
                      onClick={() => removeLine(l.id)}
                      disabled={loading}
                      aria-label={`Retirer ${l.product_name}`}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M18 6 6 18M6 6l12 12" /></svg>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="vx__lines-foot">
              <button type="button" className="vx__link vx__link--danger" onClick={cancelCart} disabled={loading}>Annuler le panier</button>
              <span>{lineCount} article{lineCount > 1 ? 's' : ''}</span>
            </div>
          </div>

          <div className="vx__pay">
            <div className="vx__total">
              <span>Total · {saleType === 'gros' ? 'gros' : 'détail'}</span>
              <strong className={`vx__num${bump ? ' is-bump' : ''}`}>{formatGNF(cartTotal)}</strong>
            </div>
            {hasLines && dejaEncaisse > 0 && (
              <div className="vx__total-meta">
                <span>Encaissé <strong>{formatGNF(dejaEncaisse)}</strong></span>
                {resteActuel > 0 && <span className="is-due">Reste <strong>{formatGNF(resteActuel)}</strong></span>}
              </div>
            )}

            {hasLines && cartTotal > 0 && advanceAvailable > 0.005 && (
              <div className="vx__advance">
                <label>
                  <input
                    type="checkbox"
                    checked={useClientAdvance}
                    disabled={loading}
                    onChange={(e) => setUseClientAdvance?.(e.target.checked)}
                  />
                  <span>Utiliser l&apos;avance client ({formatGNF(advanceAvailable)} disponible)</span>
                </label>
                {useClientAdvance && advanceApplied > 0.005 && (
                  <div className="vx__advance-detail" role="status">
                    <span>Déduit de l&apos;avance : <strong>{formatGNF(advanceApplied)}</strong></span>
                    <span>Solde après vente : <strong>{formatGNF(Math.max(0, advanceAvailable - advanceApplied))}</strong></span>
                    {cashDueAfterAdvance > 0.005
                      ? <span>Complément à encaisser : <strong>{formatGNF(cashDueAfterAdvance)}</strong></span>
                      : <span>Panier entièrement couvert par l&apos;avance</span>}
                  </div>
                )}
              </div>
            )}

            {hasLines && cartTotal > 0 && (
              <>
                <div className="vx__modes" role="radiogroup" aria-label="Mode de paiement">
                  {PAYMENT_MODES.map((m) => {
                    const active = (payment?.payment_mode || 'especes') === m.value;
                    return (
                      <button
                        key={m.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={active ? 'is-on' : ''}
                        disabled={loading}
                        onClick={() => setPayment((p) => ({ ...p, payment_mode: m.value }))}
                      >
                        {m.value === 'paiement_mobile' ? 'Mobile' : m.label}
                      </button>
                    );
                  })}
                </div>
                <label className="vx__amount" htmlFor="pos-pay-amount">
                  <span>{useClientAdvance && advanceApplied > 0.005 ? 'Espèces / complément' : 'Montant encaissé'}</span>
                  <input
                    id="pos-pay-amount"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    className="vx__num"
                    placeholder={cashDueAfterAdvance > 0 ? String(Math.round(cashDueAfterAdvance)) : '0'}
                    value={payment?.amount_paid ?? ''}
                    disabled={loading}
                    onChange={(e) => setPayment((p) => ({ ...p, amount_paid: e.target.value }))}
                    onFocus={(e) => e.target.select()}
                  />
                </label>
              </>
            )}

            {payStatus && (
              <p className={`vx__status vx__status--${payStatus.tone}`} role="status">{payStatus.text}</p>
            )}

            <button
              type="button"
              className="vx__validate"
              onClick={onRequestValidate}
              disabled={loading || !canValidate}
            >
              {encaisserLabel}
            </button>
            {showPayLater && hasLines && cartTotal > 0 && (
              <button
                type="button"
                className="vx__link vx__later"
                onClick={onPayLater}
                disabled={loading || !canValidate}
              >
                Encaisser plus tard
              </button>
            )}
          </div>
        </aside>
      </div>

      <div className="vx__mobile-bar" aria-label="Raccourci validation">
        <button
          type="button"
          className="vx__mobile-info"
          onClick={() => ticketRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          disabled={!lineCount}
        >
          <span>{lineCount} article{lineCount > 1 ? 's' : ''}</span>
          <strong className="vx__num">{formatGNF(cartTotal)}</strong>
        </button>
        <button
          type="button"
          className="vx__mobile-go"
          onClick={onRequestValidate}
          disabled={loading || !canValidate}
        >
          {hasLines ? 'Encaisser' : 'Ticket vide'}
        </button>
      </div>
    </div>,
    document.body,
  );
}
