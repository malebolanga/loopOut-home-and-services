import React, { useState, useMemo } from 'react';

import { motion, AnimatePresence } from 'framer-motion';

import { X, Loader2 } from 'lucide-react';

import { authenticatedFetch } from '../../utils/authenticatedFetch';

import { FoodMedia } from './foodShared';

const OrderReviewSheet = ({ cart, cartMeta, onClose, onClearCart, onUpdateCartMeta, onRemoveItem }) => {
  const [contact, setContact] = useState({
    name: cartMeta?.name || '',
    phone: cartMeta?.phone || '',
    fulfilment: cartMeta?.fulfilment || 'pickup',
    deliveryAddress: cartMeta?.deliveryAddress || '',
  });
  const [orderStatus, setOrderStatus] = useState(null); // null | 'submitting' | 'success' | 'error'
  const [errorMsg, setErrorMsg] = useState('');
  const [orderId, setOrderId] = useState('');

  const shopName = cart[0]?.item.shopName || 'Shop';
  const shopImage = cart[0]?.item.shopImage || '🏪';
  const shopId = cart[0]?.item.shopId;
  const total = cart.reduce((s, ci) => {
    const food = ci.item.price * ci.qty;
    const drinks = ci.drinks ? ci.drinks.reduce((ds, d) => ds + d.price * (d.qty || 1), 0) : 0;
    return s + food + drinks;
  }, 0);

  const sheetEstimate = useMemo(() => {
    let baseMins = 15;
    const prep = cart[0]?.item.prepTime;
    if (prep) {
      const parsed = parseInt(String(prep).replace(/\D+/g, ''), 10);
      if (!isNaN(parsed) && parsed > 0) baseMins = parsed;
    }
    if (contact.fulfilment === 'delivery') {
      const minMins = baseMins + 15;
      const maxMins = baseMins + 30;
      return {
        label: 'Estimated Delivery Time',
        durationText: `${minMins}–${maxMins} mins`,
        minMins,
        maxMins,
      };
    }
    const minMins = Math.max(10, baseMins);
    const maxMins = minMins + 10;
    return {
      label: 'Estimated Collection Time',
      durationText: `${minMins}–${maxMins} mins`,
      minMins,
      maxMins,
    };
  }, [cart, contact.fulfilment]);

  const sheetWindow = useMemo(() => {
    const now = new Date();
    const tMin = new Date(now.getTime() + sheetEstimate.minMins * 60000);
    const tMax = new Date(now.getTime() + sheetEstimate.maxMins * 60000);
    const formatTime = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    return `${formatTime(tMin)} – ${formatTime(tMax)}`;
  }, [sheetEstimate]);

  if (!cart.length) return null;

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (!contact.name.trim() || !contact.phone.trim()) {
      setErrorMsg('Please enter your name and phone number.');
      return;
    }
    if (contact.fulfilment === 'delivery' && !contact.deliveryAddress.trim()) {
      setErrorMsg('Please enter a delivery address.');
      return;
    }
    setErrorMsg('');
    setOrderStatus('submitting');

    try {
      const allItems = cart.map((ci) => ({
        id: ci.item.id,
        quantity: ci.qty,
        sides: ci.sideNames || [],
        addOns: (ci.drinks || []).map((drink) => ({ name: drink.name, quantity: drink.qty || 1 })),
      }));
      const allSides = [...new Set(cart.flatMap((ci) => ci.sideNames || []))];
      const sidesText = allSides.length ? `Sides: ${allSides.join(', ')}` : '';
      const allDrinks = cart.flatMap((ci) => ci.drinks || []);
      const drinksText = allDrinks.length ? `Drinks: ${allDrinks.map((d) => `${d.name} x${d.qty}`).join(', ')}` : '';
      const combinedNotes = [sidesText, drinksText].filter(Boolean).join(' | ');

      const res = await authenticatedFetch('/api/lunch/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId,
          items: allItems,
          customerName: contact.name.trim(),
          customerPhone: contact.phone.trim(),
          fulfilment: contact.fulfilment,
          deliveryAddress: contact.deliveryAddress.trim(),
          deliveryNotes: combinedNotes,
          orderComments: combinedNotes,
          selectedSides: allSides,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (!data.orderCode) throw new Error('The server did not confirm this food order. Please try again.');
        setOrderId(data.orderCode);
        onUpdateCartMeta?.(contact);
        setOrderStatus('success');
      } else {
        const data = await res.json().catch(() => ({}));
        setErrorMsg(data.message || 'Could not place order. Please try again.');
        setOrderStatus('error');
      }
    } catch (error) {
      setErrorMsg(error.message || 'Could not connect to food ordering. Your order was not submitted.');
      setOrderStatus('error');
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        key="order-review-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[250] flex items-end sm:items-center justify-center"
        onClick={orderStatus !== 'submitting' ? onClose : undefined}
      >
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
        <motion.div
          key="order-review-sheet"
          initial={{ y: '100%', opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: '100%', opacity: 0 }}
          transition={{ type: 'spring', damping: 30, stiffness: 320 }}
          onClick={(e) => e.stopPropagation()}
          className="relative z-10 w-full max-w-md mx-0 sm:mx-4 bg-white dark:bg-gray-950 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        >
          {/* Drag handle (mobile) */}
          <div className="flex justify-center pt-3 pb-1 sm:hidden shrink-0">
            <div className="w-10 h-1 rounded-full bg-gray-200 dark:bg-gray-700" />
          </div>

          {/* ── SUCCESS STATE ── */}
          {orderStatus === 'success' ? (
            <div className="flex flex-col items-center gap-5 px-8 py-12 text-center">
              <motion.div
                initial={{ scale: 0, rotate: -15 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', damping: 14, stiffness: 200 }}
                className="text-7xl select-none"
              >
                🎉
              </motion.div>
              <div>
                <p className="font-black text-gray-900 dark:text-white text-xl mb-1">Order Placed!</p>
                {orderId && (
                  <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-widest mb-2">
                    #{orderId}
                  </p>
                )}
                <p className="text-sm text-gray-500 dark:text-gray-400 leading-relaxed">
                  <span className="font-bold text-gray-700 dark:text-gray-300">{shopName}</span> will
                  contact you on{' '}
                  <span className="font-bold text-gray-700 dark:text-gray-300">{contact.phone}</span> shortly.
                </p>
              </div>

              {/* Estimated Collection Time on Cart Order Success */}
              <div className="w-full p-4 rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/40 dark:to-orange-950/30 border-2 border-amber-300 dark:border-amber-700/80 flex items-center gap-3 text-left shadow-xs">
                <div className="w-10 h-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center text-xl shadow-xs shrink-0 select-none">
                  ⏱️
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-300">
                    {sheetEstimate.label}
                  </p>
                  <p className="text-sm font-black text-gray-900 dark:text-white truncate">
                    Ready in ~{sheetEstimate.durationText}
                  </p>
                  <p className="text-[11px] text-gray-600 dark:text-gray-400 mt-0.5">
                    {contact.fulfilment === 'delivery'
                      ? `Delivery expected around ${sheetWindow}.`
                      : `Please collect your fresh order at ${shopName} between ${sheetWindow}.`}
                  </p>
                </div>
              </div>
              <div className="w-full flex flex-col gap-2 mt-2">
                <button
                  onClick={() => { onClearCart(); onClose(); }}
                  className="w-full py-4 bg-gradient-to-r from-amber-500 to-rose-500 text-white font-black rounded-2xl text-sm uppercase tracking-wider shadow-lg hover:opacity-90 active:scale-95 transition-all"
                >
                  Done ✓
                </button>
                <button
                  onClick={() => window.location.href = '/food'}
                  className="w-full py-3 text-amber-600 dark:text-amber-400 font-black text-xs uppercase tracking-wider hover:underline"
                >
                  View full menu →
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* ── HEADER ── */}
              <div className="shrink-0 flex items-center gap-3 px-5 pt-5 pb-4 border-b border-gray-100 dark:border-gray-800">
                <div className="w-10 h-10 rounded-2xl bg-amber-50 dark:bg-gray-800 flex items-center justify-center overflow-hidden text-xl shrink-0 border border-amber-100 dark:border-gray-700">
                  <FoodMedia src={shopImage} alt={shopName} fallback="🏪" className="text-xl" imgClassName="rounded-2xl" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[10px] font-black uppercase tracking-widest text-amber-600 dark:text-amber-400">
                    Review Your Order
                  </p>
                  <p className="font-black text-gray-900 dark:text-white text-sm truncate">{shopName}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {onClearCart && (
                    <button
                      type="button"
                      onClick={() => { onClearCart(); onClose(); }}
                      className="text-[10px] font-bold text-rose-500 hover:text-rose-600 dark:text-rose-400 px-2 py-1 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    onClick={onClose}
                    className="w-8 h-8 flex items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors shrink-0"
                  >
                    <X className="w-4 h-4 text-gray-600 dark:text-gray-300" />
                  </button>
                </div>
              </div>

              {/* ── SCROLLABLE BODY ── */}
              <div className="overflow-y-auto flex-1 px-5 py-4">
                <form id="order-review-form" onSubmit={handlePlaceOrder} className="flex flex-col gap-5">

                  {/* ── ITEMS LIST ── */}
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-wider text-gray-400 dark:text-gray-500 mb-3">
                      Your Items ({cart.length})
                    </p>
                    <div className="flex flex-col gap-3">
                      {cart.map((ci, idx) => {
                        return (
                          <motion.div
                            key={`${ci.item.id}-${idx}`}
                            initial={{ opacity: 0, x: -12 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: idx * 0.06 }}
                            className="flex gap-3 p-3 rounded-2xl bg-gray-50 dark:bg-gray-900 border border-gray-100 dark:border-gray-800"
                          >
                            <div className="w-11 h-11 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 flex items-center justify-center overflow-hidden text-2xl shrink-0 shadow-xs">
                              <FoodMedia src={ci.item.image} alt={ci.item.name} fallback="🍱" className="text-2xl" imgClassName="rounded-xl" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <p className="font-black text-gray-900 dark:text-white text-sm leading-tight truncate">
                                  {ci.item.name}
                                </p>
                                <div className="flex items-center gap-2 shrink-0">
                                  <p className="font-black text-gray-900 dark:text-white text-sm">
                                    R{(ci.item.price * ci.qty).toFixed(2)}
                                  </p>
                                  {onRemoveItem && (
                                    <button
                                      type="button"
                                      onClick={() => onRemoveItem(idx)}
                                      aria-label={`Remove ${ci.item.name}`}
                                      title="Remove item"
                                      className="text-gray-400 hover:text-rose-500 p-0.5 rounded transition-colors"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                              <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">
                                R{ci.item.price} × {ci.qty}
                              </p>
                              {/* Sides chips */}
                              {ci.sideNames && ci.sideNames.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                  {ci.sideNames.map((side) => (
                                    <span
                                      key={side}
                                      className="inline-flex items-center text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                                    >
                                      {side}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {/* Drinks chips */}
                              {ci.drinks && ci.drinks.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {ci.drinks.map((d) => (
                                    <span
                                      key={d.id}
                                      className="inline-flex items-center text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
                                    >
                                      {d.icon} {d.name} ×{d.qty} (+R{(d.price * d.qty).toFixed(2)})
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>
                  </div>

                  {/* ── ORDER TOTAL ── */}
                  <div className="flex items-center justify-between px-4 py-3 rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/30 dark:to-orange-950/20 border border-amber-200 dark:border-amber-800">
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-400">
                        Order Total
                      </p>
                      <p className="text-[10px] text-amber-600 dark:text-amber-500 font-semibold">
                        {cart.length} item{cart.length !== 1 ? 's' : ''} · Pay at counter
                      </p>
                    </div>
                    <p className="text-2xl font-black text-gray-900 dark:text-white tracking-tight">
                      R{total.toFixed(2)}
                    </p>
                  </div>

                  {/* ── DIVIDER ── */}
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-px bg-gray-100 dark:bg-gray-800" />
                    <span className="text-[9px] font-black uppercase text-gray-400 tracking-widest">Contact Details</span>
                    <div className="flex-1 h-px bg-gray-100 dark:bg-gray-800" />
                  </div>

                  {/* ── CONTACT FIELDS ── */}
                  <div className="flex flex-col gap-3">
                    <div>
                      <label className="text-[10px] font-black uppercase tracking-wider text-gray-400 block mb-1.5">
                        Your Name
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Full name"
                        value={contact.name}
                        onChange={(e) => setContact((c) => ({ ...c, name: e.target.value }))}
                        className="w-full px-4 py-3 rounded-2xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white text-sm font-semibold placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-amber-400 transition-all"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-black uppercase tracking-wider text-gray-400 block mb-1.5">
                        Phone Number
                      </label>
                      <input
                        type="tel"
                        required
                        placeholder="e.g. 082 000 0000"
                        value={contact.phone}
                        onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))}
                        className="w-full px-4 py-3 rounded-2xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white text-sm font-semibold placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-amber-400 transition-all"
                      />
                    </div>
                  </div>

                  {/* ── FULFILLMENT ── */}
                  <div>
                    <label className="text-[10px] font-black uppercase tracking-wider text-gray-400 block mb-1.5">
                      How would you like it?
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { value: 'pickup', icon: '🏪', label: 'Pick Up' },
                        { value: 'delivery', icon: '🛵', label: 'Delivery' },
                      ].map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setContact((c) => ({ ...c, fulfilment: opt.value }))}
                          className={`py-3 rounded-xl border text-xs font-black transition-all ${
                            contact.fulfilment === opt.value
                              ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
                              : 'border-gray-200 bg-gray-50 text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'
                          }`}
                        >
                          {opt.icon} {opt.label}
                        </button>
                      ))}
                    </div>
                    {contact.fulfilment === 'delivery' && (
                      <div className="mt-2">
                        <textarea
                          required
                          rows={2}
                          placeholder="Street address, suburb and city"
                          value={contact.deliveryAddress}
                          onChange={(e) => setContact((c) => ({ ...c, deliveryAddress: e.target.value }))}
                          className="w-full px-4 py-3 rounded-2xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white text-sm font-semibold placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-amber-400 transition-all resize-none mt-1"
                        />
                      </div>
                    )}

                    {/* Estimated Collection / Delivery Time Banner in Cart Review */}
                    <div className="mt-3 p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between gap-3 shadow-2xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-xl select-none">⏱️</span>
                        <div className="min-w-0">
                          <p className="text-[10px] font-black uppercase text-amber-800 dark:text-amber-300">
                            {sheetEstimate.label}
                          </p>
                          <p className="text-xs font-bold text-gray-900 dark:text-white truncate">
                            Ready in ~{sheetEstimate.durationText} <span className="text-gray-400 font-normal">({sheetWindow})</span>
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-200 dark:bg-amber-900 text-amber-900 dark:text-amber-200 uppercase shrink-0">
                        ~{sheetEstimate.durationText}
                      </span>
                    </div>
                  </div>

                  {/* ── ERROR ── */}
                  {(orderStatus === 'error' || errorMsg) && (
                    <motion.p
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="text-[11px] text-rose-500 font-bold text-center bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl px-3 py-2"
                    >
                      {errorMsg || 'Failed to place order. Please try again.'}
                    </motion.p>
                  )}

                </form>
              </div>

              {/* ── STICKY FOOTER CTA ── */}
              <div className="shrink-0 px-5 pt-3 pb-6 border-t border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950">
                <button
                  form="order-review-form"
                  type="submit"
                  disabled={orderStatus === 'submitting'}
                  className="w-full py-4 bg-gradient-to-r from-amber-500 to-rose-500 text-white font-black rounded-2xl text-sm uppercase tracking-wider shadow-lg shadow-amber-200 dark:shadow-rose-900/30 hover:opacity-90 active:scale-95 transition-all disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {orderStatus === 'submitting' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Placing Order…
                    </>
                  ) : (
                    <>
                      ✅ Place Order · R{total.toFixed(2)}
                    </>
                  )}
                </button>
                <p className="text-center text-[10px] text-gray-400 dark:text-gray-600 font-semibold mt-2">
                  Pay at the counter upon collection
                </p>
              </div>
            </>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};

export default OrderReviewSheet;
