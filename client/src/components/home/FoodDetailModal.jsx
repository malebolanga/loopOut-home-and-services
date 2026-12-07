import React, { useEffect, useState, useMemo } from 'react';

import { motion, AnimatePresence } from 'framer-motion';

import { X, MapPin, Loader2 } from 'lucide-react';

import useLocationCoords from '../../hooks/useGeolocation';

import { authenticatedFetch } from '../../utils/authenticatedFetch';

import { FoodMedia, detectFoodItemsInText, getAccurateDistanceLabel } from './foodShared';

const FoodDetailModal = ({ item, onClose, navigate, cart = [], cartMeta, onAddToCart, onUpdateCartMeta, shopSiblings = [], onSiblingSelect }) => {
  // modalStep: 'order' (Step 1: customize meal, 3 sides, Coke & drinks) | 'review' (Step 2: View Your Order) | 'success' (Step 3: Confirmed)
  const [modalStep, setModalStep] = useState('order');
  const [orderForm, setOrderForm] = useState(() => ({
    name: cartMeta?.name || '',
    phone: cartMeta?.phone || '',
    qty: 1,
    notes: '',
    fulfilment: cartMeta?.fulfilment || 'pickup',
    deliveryAddress: cartMeta?.deliveryAddress || '',
  }));
  const [orderStatus, setOrderStatus] = useState(null); // null | 'submitting' | 'success' | 'error'
  const [errorMsg, setErrorMsg] = useState('');
  const [orderId, setOrderId] = useState('');
  const [gpsRequested, setGpsRequested] = useState(false);
  const [showFullDesc, setShowFullDesc] = useState(false);
  const { coords, city: gpsCity, error: gpsError, loading: gpsLoading, requestLocation } = useLocationCoords();

  // Selected cold drinks map: { [drinkId]: quantity }
  const [selectedDrinks, setSelectedDrinks] = useState({});

  const accurateDistance = useMemo(() => getAccurateDistanceLabel(item, coords), [item, coords]);
  const detectedDescFoods = useMemo(() => detectFoodItemsInText(item?.description), [item?.description]);
  const detectedNotesFoods = useMemo(() => detectFoodItemsInText(orderForm.notes), [orderForm.notes]);

  // Only show sides and add-ons listed by this shop for this meal.
  const availableSides = useMemo(() => {
    return [...new Set((Array.isArray(item?.sides) ? item.sides : []).map((side) => String(side).trim()).filter(Boolean))].map((side) => ({ id: side.toLowerCase().replace(/\s+/g, '_'), name: side, icon: '🥗' }));
  }, [item?.sides]);
  const requiredSidesCount = Math.min(3, availableSides.length);
  const availableDrinks = useMemo(() => (Array.isArray(item?.addOns) ? item.addOns : [])
    .filter((addOn) => addOn?.name && Number.isFinite(Number(addOn.price)) && Number(addOn.price) >= 0)
    .map((addOn, index) => ({ id: `${addOn.name}-${index}`, name: addOn.name, price: Number(addOn.price), icon: '🥤' })), [item?.addOns]);

  // Select up to three sides actually offered for this meal.
  const [selectedSides, setSelectedSides] = useState(() => {
    return (Array.isArray(item?.sides) ? item.sides : []).slice(0, 3).map((side) => String(side).toLowerCase().replace(/\s+/g, '_'));
  });
  const [validationNotice, setValidationNotice] = useState('');

  useEffect(() => {
    setSelectedSides(availableSides.slice(0, 3).map((side) => side.id));
    setSelectedDrinks({});
    setValidationNotice('');
  }, [item?.id, availableSides]);

  // Handle side selection with 3 sides policy: selecting a 4th side is disallowed; sides can be unselected and changed freely
  const handleToggleSide = (sideId) => {
    setSelectedSides((prev) => {
      if (prev.includes(sideId)) {
        // Unselect side (always allowed, making choice changeable)
        setValidationNotice('');
        return prev.filter((id) => id !== sideId);
      }
      // A meal can include at most three shop-listed sides.
      if (prev.length >= requiredSidesCount) {
        setValidationNotice(`This meal includes ${requiredSidesCount} side${requiredSidesCount === 1 ? '' : 's'}. Tap a selected side to change it.`);
        return prev;
      }
      setValidationNotice('');
      return [...prev, sideId];
    });
  };

  const selectedSideObjects = useMemo(() => {
    return selectedSides.map((id) => availableSides.find((side) => side.id === id)).filter(Boolean);
  }, [selectedSides, availableSides]);

  const selectedSideNames = useMemo(() => {
    return selectedSideObjects.map((s) => s.name);
  }, [selectedSideObjects]);

  // Drink quantity handlers
  const handleToggleDrink = (drinkId) => {
    setSelectedDrinks((prev) => {
      const current = prev[drinkId] || 0;
      return { ...prev, [drinkId]: current > 0 ? 0 : 1 };
    });
  };

  const handleUpdateDrinkQty = (drinkId, delta) => {
    setSelectedDrinks((prev) => {
      const current = prev[drinkId] || 0;
      const next = Math.max(0, current + delta);
      return { ...prev, [drinkId]: next };
    });
  };

  const drinksList = useMemo(() => {
    return Object.entries(selectedDrinks)
      .filter(([_, qty]) => qty > 0)
      .map(([id, qty]) => {
        const found = availableDrinks.find((drink) => drink.id === id);
        return found ? { ...found, qty } : null;
      })
      .filter(Boolean);
  }, [selectedDrinks, availableDrinks]);

  const drinksTotal = useMemo(() => {
    return drinksList.reduce((sum, d) => sum + d.price * d.qty, 0);
  }, [drinksList]);

  // Price calculations
  const itemTotal = item ? item.price * orderForm.qty : 0;
  const currentItemGrandTotal = itemTotal + drinksTotal;

  // Previous cart items from same shop
  const cartItemsGrandTotal = useMemo(() => {
    return cart.reduce((sum, ci) => {
      const foodPrice = ci.item.price * ci.qty;
      const drinksPrice = ci.drinks ? ci.drinks.reduce((ds, d) => ds + d.price * (d.qty || 1), 0) : 0;
      return sum + foodPrice + drinksPrice;
    }, 0);
  }, [cart]);

  const allOrdersGrandTotal = cartItemsGrandTotal + currentItemGrandTotal;

  // Estimated collection / delivery time calculation based on prepTime and fulfilment
  const collectionEstimate = useMemo(() => {
    let baseMins = 15;
    if (item?.prepTime) {
      const parsed = parseInt(String(item.prepTime).replace(/\D+/g, ''), 10);
      if (!isNaN(parsed) && parsed > 0) baseMins = parsed;
    }

    if (orderForm.fulfilment === 'delivery') {
      const minMins = baseMins + 15;
      const maxMins = baseMins + 30;
      return {
        label: 'Estimated Delivery Time',
        durationText: `${minMins}–${maxMins} mins`,
        minMins,
        maxMins,
        isDelivery: true,
      };
    }

    const minMins = Math.max(10, baseMins);
    const maxMins = minMins + 10;
    return {
      label: 'Estimated Collection Time',
      durationText: `${minMins}–${maxMins} mins`,
      minMins,
      maxMins,
      isDelivery: false,
    };
  }, [item?.prepTime, orderForm.fulfilment]);

  const estimatedWindow = useMemo(() => {
    const now = new Date();
    const tMin = new Date(now.getTime() + collectionEstimate.minMins * 60000);
    const tMax = new Date(now.getTime() + collectionEstimate.maxMins * 60000);
    const formatTime = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    return `${formatTime(tMin)} – ${formatTime(tMax)}`;
  }, [collectionEstimate]);

  useEffect(() => {
    if (!gpsRequested || !coords) return;
    const coordinates = `${coords.latitude.toFixed(6)}, ${coords.longitude.toFixed(6)}`;
    setOrderForm((form) => ({
      ...form,
      deliveryAddress: form.deliveryAddress || `${gpsCity || 'Current GPS location'} (${coordinates})`,
    }));
  }, [coords, gpsCity, gpsRequested]);

  if (!item) return null;
  const emoji = (!item.image || item.image.startsWith('http') || item.image.startsWith('/')) ? '🍱' : item.image;

  // Validation helper before moving to review or adding to cart
  const validateForm = () => {
    if (!orderForm.name.trim()) {
      setValidationNotice('⚠️ Please enter your full name.');
      return false;
    }
    if (!orderForm.phone.trim()) {
      setValidationNotice('⚠️ Please enter your contact phone number.');
      return false;
    }
    if (orderForm.fulfilment === 'delivery' && !orderForm.deliveryAddress.trim()) {
      setValidationNotice('⚠️ Please enter your delivery address.');
      return false;
    }
    if (selectedSides.length !== requiredSidesCount) {
      setValidationNotice(`Please select ${requiredSidesCount} side${requiredSidesCount === 1 ? '' : 's'} offered with this meal.`);
      return false;
    }
    setValidationNotice('');
    return true;
  };

  // Move from Step 1 ("You order what you click") to Step 2 ("View Your Order")
  const handleProceedToViewOrder = () => {
    if (!validateForm()) return;
    // Persist contact details into cartMeta
    onUpdateCartMeta?.({
      name: orderForm.name.trim(),
      phone: orderForm.phone.trim(),
      fulfilment: orderForm.fulfilment,
      deliveryAddress: orderForm.deliveryAddress.trim(),
    });
    setModalStep('review');
  };

  // "Add More" — saves current item into shared cart and closes popup so user can pick more
  const handleAddMore = () => {
    if (!validateForm()) return;
    onUpdateCartMeta?.({
      name: orderForm.name.trim(),
      phone: orderForm.phone.trim(),
      fulfilment: orderForm.fulfilment,
      deliveryAddress: orderForm.deliveryAddress.trim(),
    });
    onAddToCart?.({
      item,
      qty: orderForm.qty,
      sideNames: selectedSideNames,
      drinks: drinksList,
    });
    onClose();
  };

  // Confirm and submit order from the "View Your Order" review section
  const handleFinalOrderSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!validateForm()) {
      setModalStep('order');
      return;
    }

    setOrderStatus('submitting');
    setErrorMsg('');

    const recordLocalOrder = (finalCode, orderData) => {
      try {
        const newOrderRecord = {
          id: finalCode,
          _id: finalCode,
          orderCode: finalCode,
          shopId: item.shopId,
          shopName: item.shopName || 'Local Kitchen',
          shopImage: item.shopImage || '🍲',
          shopPhone: item.shopPhone || '',
          items: (orderData.items || []).map((orderedItem) => ({
            name: orderedItem.name,
            qty: orderedItem.quantity,
            price: orderedItem.price * orderedItem.quantity,
            sides: orderedItem.sides || [],
            drinks: orderedItem.addOns || [],
          })),
          fulfilment: orderForm.fulfilment,
          deliveryAddress: orderForm.deliveryAddress.trim(),
          totalAmount: Number(orderData.total),
          status: 'received',
          createdAt: new Date().toISOString(),
        };
        const existing = JSON.parse(localStorage.getItem('loopout_food_orders') || '[]');
        localStorage.setItem('loopout_food_orders', JSON.stringify([newOrderRecord, ...existing.slice(0, 49)]));
      } catch {
        // Keep the server order result even when local history cannot be updated.
      }
    };

    try {
      // Merge accumulated cart items with current item
      const allItems = [
        ...cart.map((ci) => ({ id: ci.item.id, quantity: ci.qty, sides: ci.sideNames || [], addOns: (ci.drinks || []).map((drink) => ({ name: drink.name, quantity: drink.qty || 1 })) })),
        { id: item.id, quantity: orderForm.qty, sides: selectedSideNames, addOns: drinksList.map((drink) => ({ name: drink.name, quantity: drink.qty || 1 })) },
      ];

      const allDrinks = [
        ...cart.flatMap((ci) => ci.drinks || []),
        ...drinksList,
      ];
      const drinksSummary = allDrinks.length > 0
        ? `Drinks: ${allDrinks.map((d) => `${d.name} x${d.qty}`).join(', ')}`
        : '';
      const allSides = [...new Set([...cart.flatMap((ci) => ci.sideNames || []), ...selectedSideNames])];
      const sidesSummary = selectedSideNames.length ? `Sides: ${selectedSideNames.join(', ')}` : '';

      const combinedNotes = [
        sidesSummary,
        drinksSummary,
        orderForm.notes.trim() ? `Notes: ${orderForm.notes.trim()}` : ''
      ].filter(Boolean).join(' | ');

      const res = await authenticatedFetch('/api/lunch/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: item.shopId,
          items: allItems,
          customerName: orderForm.name.trim(),
          customerPhone: orderForm.phone.trim(),
          fulfilment: orderForm.fulfilment,
          deliveryAddress: orderForm.deliveryAddress.trim(),
          deliveryNotes: combinedNotes,
          orderComments: combinedNotes,
          selectedSides: allSides,
        }),
      });

      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (!data.orderCode) throw new Error('The server did not confirm this food order. Please try again.');
        const code = data.orderCode;
        setOrderId(code);
        recordLocalOrder(code, data);
        setOrderStatus('success');
        setModalStep('success');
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
        key="food-modal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center"
        onClick={orderStatus !== 'submitting' ? onClose : undefined}
      >
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
        <motion.div
          key="food-modal-sheet"
          initial={{ y: '100%', opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: '100%', opacity: 0 }}
          transition={{ type: 'spring', damping: 28, stiffness: 300 }}
          onClick={(e) => e.stopPropagation()}
          className="app-bottom-sheet relative z-10 w-full max-w-md mx-0 sm:mx-4 bg-white dark:bg-gray-950 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        >
          {/* Mobile Drag handle */}
          <div className="flex justify-center pt-2.5 pb-1 sm:hidden shrink-0">
            <div className="w-10 h-1 rounded-full bg-gray-200 dark:bg-gray-700" />
          </div>

          {/* ════════════════════════════════════════════════════════════════════════
              STAGE 3: ORDER PLACED CELEBRATION (SUCCESS)
             ════════════════════════════════════════════════════════════════════════ */}
          {modalStep === 'success' ? (
            <div className="flex flex-col items-center gap-5 px-6 py-10 text-center overflow-y-auto">
              <motion.div
                initial={{ scale: 0, rotate: -20 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', damping: 12, stiffness: 220 }}
                className="w-20 h-20 rounded-3xl bg-gradient-to-tr from-emerald-500 to-teal-400 text-white flex items-center justify-center text-4xl shadow-xl shadow-emerald-500/30"
              >
                🎉
              </motion.div>
              <div>
                <p className="text-[11px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400 mb-1">
                  Order Confirmed
                </p>
                <h3 className="text-2xl font-black text-gray-900 dark:text-white leading-tight">
                  Order Placed!
                </h3>
                {orderId && (
                  <div className="inline-block mt-2 px-3 py-1 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs font-mono font-black text-amber-800 dark:text-amber-300">
                    #{orderId}
                  </div>
                )}
                <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed mt-3 max-w-xs mx-auto">
                  <strong className="text-gray-800 dark:text-gray-200">{item.shopName}</strong> has received your order. They will contact you on <strong className="text-gray-800 dark:text-gray-200">{orderForm.phone}</strong> when ready.
                </p>
              </div>

              {/* Prominent Estimated Collection / Delivery Time Card */}
              <div className="w-full p-4 rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/40 dark:to-orange-950/30 border-2 border-amber-300 dark:border-amber-700/80 flex items-center gap-3 text-left shadow-xs">
                <div className="w-11 h-11 rounded-2xl bg-amber-500 text-white flex items-center justify-center text-2xl shadow-xs shrink-0 select-none">
                  ⏱️
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-300">
                    {collectionEstimate.label}
                  </p>
                  <p className="text-sm font-black text-gray-900 dark:text-white truncate">
                    Ready in ~{collectionEstimate.durationText}
                  </p>
                  <p className="text-[11px] text-gray-600 dark:text-gray-400 mt-0.5">
                    {orderForm.fulfilment === 'delivery'
                      ? `Delivery expected around ${estimatedWindow}.`
                      : `Please collect your fresh order at ${item.shopName} between ${estimatedWindow}.`}
                  </p>
                </div>
              </div>

              {/* Order quick recap */}
              <div className="w-full p-4 rounded-2xl bg-gray-50 dark:bg-gray-900 border border-gray-100 dark:border-gray-800 text-left flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs font-black">
                  <span className="text-gray-900 dark:text-white">{item.name} × {orderForm.qty}</span>
                  <span className="text-gray-900 dark:text-white">R{itemTotal.toFixed(2)}</span>
                </div>
                <div className="text-[11px] text-gray-500 flex flex-wrap gap-1">
                  <span className="font-bold text-amber-700 dark:text-amber-400">Sides:</span> {selectedSideNames.join(', ')}
                </div>
                {drinksList.length > 0 && (
                  <div className="text-[11px] text-gray-500 flex flex-wrap gap-1">
                    <span className="font-bold text-rose-600 dark:text-rose-400">Drinks:</span> {drinksList.map((d) => `${d.name} x${d.qty}`).join(', ')}
                  </div>
                )}
                <div className="pt-2 border-t border-gray-200 dark:border-gray-800 flex items-center justify-between text-xs font-black">
                  <span className="text-gray-500 uppercase">Fulfilment</span>
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {orderForm.fulfilment === 'delivery' ? '🛵 Delivery' : '🏪 Counter Collection'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm font-black pt-1">
                  <span className="text-gray-900 dark:text-white">Total Amount</span>
                  <span className="text-amber-600 dark:text-amber-400">R{allOrdersGrandTotal.toFixed(2)}</span>
                </div>
              </div>

              <div className="w-full flex flex-col gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate('/my-orders');
                  }}
                  className="w-full py-4 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 text-white font-black rounded-2xl text-sm uppercase tracking-wider shadow-lg hover:opacity-95 active:scale-95 transition-all flex items-center justify-center gap-2"
                >
                  <span>Track Live Order &amp; Receipt 📋</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full py-3 bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-white font-black rounded-2xl text-xs uppercase tracking-wider hover:bg-gray-200 dark:hover:bg-gray-700 active:scale-95 transition-all"
                >
                  Done ✓
                </button>
              </div>
            </div>
          ) : modalStep === 'review' ? (
            /* ════════════════════════════════════════════════════════════════════════
                STAGE 2: "VIEW YOUR ORDER" SECTION (REQUESTED BY USER)
               ════════════════════════════════════════════════════════════════════════ */
            <>
              {/* Header with Back button to Edit & Close */}
              <div className="shrink-0 flex items-center justify-between px-5 pt-3 pb-3 border-b border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950">
                <button
                  type="button"
                  onClick={() => setModalStep('order')}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 text-xs font-black uppercase tracking-wider hover:bg-gray-200 dark:hover:bg-gray-700 active:scale-95 transition-all"
                >
                  <span>←</span>
                  <span>Edit Order</span>
                </button>

                <div className="text-center">
                  <h3 className="text-sm font-black text-gray-900 dark:text-white tracking-tight">
                    View Your Order
                  </h3>
                  <p className="text-[9.5px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-widest">
                    Step 2 of 2 · Final Review
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Order Review Summary */}
              <div className="overflow-y-auto flex-1 px-5 py-4 flex flex-col gap-4">
                {/* ── Shop Banner ── */}
                <div className="flex items-center gap-3 p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60">
                  <div className="w-11 h-11 rounded-xl bg-white dark:bg-gray-800 flex items-center justify-center overflow-hidden text-2xl shadow-xs shrink-0 border border-amber-100 dark:border-gray-700">
                    <FoodMedia src={item.shopImage} alt={item.shopName} fallback="🏪" className="text-2xl" imgClassName="rounded-xl" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[9px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-400">
                      Ordering From
                    </p>
                    <p className="text-sm font-black text-gray-900 dark:text-white truncate">
                      {item.shopName}
                    </p>
                    <p className="text-[10px] text-gray-500 dark:text-gray-400 truncate">
                      {item.shopAddress || 'Polokwane'} {accurateDistance ? `· 📍 ${accurateDistance}` : ''}
                    </p>
                  </div>
                </div>

                {/* ── Ordered Food Items ── */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-[10px] font-black uppercase tracking-wider text-gray-400 dark:text-gray-500">
                      Ordered Meal &amp; Items
                    </p>
                    <button
                      type="button"
                      onClick={() => setModalStep('order')}
                      className="text-[10px] font-black text-amber-600 dark:text-amber-400 hover:underline"
                    >
                      Change items
                    </button>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    {/* Main meal clicked */}
                    <div className="p-3 rounded-2xl bg-gray-50 dark:bg-gray-900 border border-gray-100 dark:border-gray-800 flex flex-col gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-white dark:bg-gray-800 flex items-center justify-center overflow-hidden shrink-0 border border-gray-100 dark:border-gray-700 select-none">
                            <FoodMedia src={item.image} alt={item.name} fallback="🍱" className="text-2xl" imgClassName="rounded-xl" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-black text-gray-900 dark:text-white truncate">
                              {item.name}
                            </p>
                            <p className="text-[10px] text-gray-400 font-semibold">
                              R{item.price} each × {orderForm.qty}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-black text-gray-900 dark:text-white shrink-0">
                          R{itemTotal.toFixed(2)}
                        </span>
                      </div>

                      {/* 3 Sides badge pill row */}
                      <div className="pt-2 border-t border-gray-100 dark:border-gray-800">
                        <p className="text-[9.5px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-400 mb-1 flex items-center gap-1">
                          <span>🥗</span> Your 3 Included Sides:
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {selectedSideObjects.map((side) => (
                            <span
                              key={side.id}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800 shadow-2xs"
                            >
                              <span>{side.icon}</span>
                              <span>{side.name}</span>
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* Selected Drinks under this item if any */}
                      {drinksList.length > 0 && (
                        <div className="pt-2 border-t border-gray-100 dark:border-gray-800">
                          <p className="text-[9.5px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400 mb-1 flex items-center gap-1">
                            <span>🥤</span> Cold Drinks Selected:
                          </p>
                          <div className="flex flex-col gap-1">
                            {drinksList.map((d) => (
                              <div
                                key={d.id}
                                className="flex items-center justify-between text-[11px] px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-100 dark:border-rose-900/60 font-bold"
                              >
                                <span className="text-gray-800 dark:text-gray-200 flex items-center gap-1">
                                  <span>{d.icon}</span> {d.name} × {d.qty}
                                </span>
                                <span className="text-rose-600 dark:text-rose-400 font-black">
                                  +R{(d.price * d.qty).toFixed(2)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Additional cart items from the same shop if any */}
                    {cart.map((ci, idx) => (
                      <div
                        key={`cart-review-${ci.item.id}-${idx}`}
                        className="p-3 rounded-2xl bg-gray-50 dark:bg-gray-900 border border-gray-100 dark:border-gray-800 flex flex-col gap-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-9 h-9 rounded-lg bg-white dark:bg-gray-800 flex items-center justify-center overflow-hidden shrink-0 border border-gray-100 dark:border-gray-700 select-none">
                              <FoodMedia src={ci.item.image} alt={ci.item.name} fallback="🍱" className="text-xl" imgClassName="rounded-lg" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-black text-gray-900 dark:text-white truncate">
                                {ci.item.name}
                              </p>
                              <p className="text-[10px] text-gray-400 font-semibold">
                                R{ci.item.price} × {ci.qty}
                              </p>
                            </div>
                          </div>
                          <span className="text-xs font-black text-gray-900 dark:text-white">
                            R{(ci.item.price * ci.qty).toFixed(2)}
                          </span>
                        </div>
                        {ci.sideNames && ci.sideNames.length > 0 && (
                          <p className="text-[9.5px] text-gray-500 font-semibold">
                            Sides: {ci.sideNames.join(', ')}
                          </p>
                        )}
                        {ci.drinks && ci.drinks.length > 0 && (
                          <p className="text-[9.5px] text-rose-500 font-semibold">
                            Drinks: {ci.drinks.map((d) => `${d.name} x${d.qty}`).join(', ')}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* ── Customer & Fulfilment Details ── */}
                <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-900 border border-gray-100 dark:border-gray-800 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                      Collection &amp; Contact
                    </p>
                    <button
                      type="button"
                      onClick={() => setModalStep('order')}
                      className="text-[10px] font-black text-amber-600 dark:text-amber-400 hover:underline"
                    >
                      Edit contact
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700">
                      <p className="text-[9px] font-black uppercase text-gray-400">Your Name</p>
                      <p className="font-black text-gray-900 dark:text-white truncate">{orderForm.name}</p>
                    </div>
                    <div className="p-2 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700">
                      <p className="text-[9px] font-black uppercase text-gray-400">Phone</p>
                      <p className="font-black text-gray-900 dark:text-white truncate">{orderForm.phone}</p>
                    </div>
                  </div>

                  {/* ── Prominent Estimated Collection Time Card in View Your Order ── */}
                  <div className="p-3 rounded-2xl bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/15 dark:from-amber-950/40 dark:to-orange-950/30 border-2 border-amber-400 dark:border-amber-600 shadow-xs flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center text-lg shadow-xs shrink-0 select-none">
                        ⏱️
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-300">
                          {collectionEstimate.label}
                        </p>
                        <p className="text-xs font-black text-gray-900 dark:text-white truncate">
                          Ready in ~{collectionEstimate.durationText}
                        </p>
                        <p className="text-[10px] text-gray-500 dark:text-gray-400 font-semibold truncate">
                          Estimated time window: <strong className="text-gray-800 dark:text-gray-200">{estimatedWindow}</strong>
                        </p>
                      </div>
                    </div>
                    <span className="text-[10.5px] font-black px-2.5 py-1 rounded-xl bg-amber-500 text-white shadow-xs shrink-0">
                      ~{collectionEstimate.durationText}
                    </span>
                  </div>

                  <div className="p-2 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 text-xs">
                    <p className="text-[9px] font-black uppercase text-gray-400 mb-0.5">Fulfilment Method</p>
                    <p className="font-black text-gray-900 dark:text-white flex items-center gap-1.5">
                      {orderForm.fulfilment === 'delivery' ? (
                        <>
                          <span>🛵 Delivery to address:</span>
                          <span className="font-normal truncate">{orderForm.deliveryAddress}</span>
                        </>
                      ) : (
                        <>
                          <span>🏪 Pick Up at Counter</span>
                          <span className="font-normal text-gray-500">({item.shopName})</span>
                        </>
                      )}
                    </p>
                  </div>

                  {orderForm.notes.trim() && (
                    <div className="p-2 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 text-xs">
                      <p className="text-[9px] font-black uppercase text-gray-400 mb-0.5">Special Requests</p>
                      <p className="text-gray-700 dark:text-gray-300 font-semibold italic">"{orderForm.notes.trim()}"</p>
                    </div>
                  )}
                </div>

                {/* ── Bill Summary ── */}
                <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-50/90 to-orange-50/80 dark:from-amber-950/30 dark:to-gray-900 border border-amber-200 dark:border-amber-800/60 flex flex-col gap-2">
                  <p className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-400">
                    Payment Breakdown
                  </p>
                  <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-300 font-semibold">
                    <span>Food Items ({cart.length + 1})</span>
                    <span>R{(cartItemsGrandTotal + itemTotal).toFixed(2)}</span>
                  </div>
                  {drinksTotal > 0 && (
                    <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-300 font-semibold">
                      <span>Cold Drinks &amp; Extras</span>
                      <span>+R{drinksTotal.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-300 font-semibold">
                    <span>Fulfilment</span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                      {orderForm.fulfilment === 'delivery' ? 'Free Delivery' : 'Free Collection'}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-amber-200 dark:border-amber-800 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-black text-gray-900 dark:text-white uppercase tracking-wider">
                        Total To Pay
                      </p>
                      <p className="text-[10px] text-gray-400 font-semibold">Pay at counter upon collection</p>
                    </div>
                    <p className="text-2xl font-black text-gray-900 dark:text-white">
                      R{allOrdersGrandTotal.toFixed(2)}
                    </p>
                  </div>
                </div>

                {/* Error message if order fails */}
                {(orderStatus === 'error' || errorMsg) && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-300 text-xs font-bold text-center">
                    {errorMsg || 'Could not place order. Please try again.'}
                  </div>
                )}
              </div>

              {/* ── Sticky Confirm CTA Button ── */}
              <div className="shrink-0 px-5 pt-3 pb-6 border-t border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950 flex flex-col gap-2">
                <button
                  type="button"
                  disabled={orderStatus === 'submitting'}
                  onClick={handleFinalOrderSubmit}
                  className="w-full py-4 bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 text-white font-black rounded-2xl text-sm uppercase tracking-wider shadow-lg shadow-amber-500/25 hover:opacity-95 active:scale-95 transition-all disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {orderStatus === 'submitting' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Placing Order…</span>
                    </>
                  ) : (
                    <>
                      <span>✅ Confirm &amp; Place Order</span>
                      <span className="opacity-90">· R{allOrdersGrandTotal.toFixed(2)}</span>
                    </>
                  )}
                </button>

                <div className="flex items-center justify-between px-1">
                  <button
                    type="button"
                    onClick={() => setModalStep('order')}
                    className="text-[11px] font-black text-gray-500 hover:text-gray-800 dark:hover:text-white"
                  >
                    ← Back to edit
                  </button>
                  <button
                    type="button"
                    onClick={handleAddMore}
                    className="text-[11px] font-black text-amber-600 dark:text-amber-400 hover:underline"
                  >
                    ➕ Add more meals first
                  </button>
                </div>
              </div>
            </>
          ) : (
            /* ════════════════════════════════════════════════════════════════════════
                STAGE 1: ORDER WHAT YOU CLICK (CUSTOMIZE MEAL, SIDES & COKE)
               ════════════════════════════════════════════════════════════════════════ */
            <>
              {/* Header with Title and Close */}
              <div className="shrink-0 flex items-center justify-between px-5 pt-3 pb-3 border-b border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950">
                <div>
                  <h3 className="text-sm font-black text-gray-900 dark:text-white tracking-tight flex items-center gap-1.5">
                    <span>Order Your Food</span>
                    <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-800">
                      Step 1 of 2
                    </span>
                  </h3>
                  <p className="text-[10px] text-gray-400 font-semibold truncate max-w-[240px]">
                    {item.shopName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Order Form */}
              <div className="overflow-y-auto flex-1 px-5 py-4 flex flex-col gap-4">

                {/* ── Meal Hero Preview Card ── */}
                <div className="p-3.5 rounded-3xl bg-gradient-to-br from-amber-50/90 via-orange-50/50 to-rose-50/40 dark:from-gray-900 dark:to-gray-900 border border-amber-200/70 dark:border-gray-800 shadow-xs flex flex-col gap-2.5">
                  <div className="flex items-center gap-3">
                    <div className="w-16 h-16 rounded-2xl bg-white dark:bg-gray-800 flex items-center justify-center overflow-hidden text-4xl shadow-sm shrink-0 border border-amber-100 dark:border-gray-700 select-none">
                      <FoodMedia src={item.image} alt={item.name} fallback="🍱" className="text-4xl" imgClassName="rounded-2xl" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        {item.tag && <span className="text-[8.5px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-rose-500 text-white shadow-2xs">{item.tag}</span>}
                        {accurateDistance && (
                          <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                            📍 {accurateDistance}
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-black text-gray-900 dark:text-white leading-tight truncate">
                        {item.name}
                      </h4>
                      <p className="text-[11px] text-gray-500 dark:text-gray-400 font-semibold truncate">
                        {item.shopName} · <strong className="text-gray-900 dark:text-white font-black">R{item.price}</strong>
                      </p>
                    </div>
                  </div>

                  {/* Quantity selector */}
                  <div className="pt-2 border-t border-amber-200/60 dark:border-gray-800 flex items-center justify-between">
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                        Quantity
                      </p>
                      <p className="text-xs font-black text-amber-700 dark:text-amber-400">
                        R{(item.price * orderForm.qty).toFixed(2)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setOrderForm((f) => ({ ...f, qty: Math.max(1, f.qty - 1) }))}
                        className="w-8 h-8 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 flex items-center justify-center text-sm font-black text-gray-700 dark:text-gray-200 hover:bg-gray-100 transition-all active:scale-95 shadow-xs"
                      >
                        −
                      </button>
                      <span className="w-8 text-center font-black text-base text-gray-900 dark:text-white">
                        {orderForm.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => setOrderForm((f) => ({ ...f, qty: f.qty + 1 }))}
                        className="w-8 h-8 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 flex items-center justify-center text-sm font-black text-gray-700 dark:text-gray-200 hover:bg-gray-100 transition-all active:scale-95 shadow-xs"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Expand description snippet */}
                  {item.description && (
                    <div className="pt-1">
                      <p className={`text-[11px] text-gray-600 dark:text-gray-400 leading-relaxed ${showFullDesc ? '' : 'line-clamp-2'}`}>
                        {item.description}
                      </p>
                      {item.description.length > 90 && (
                        <button
                          type="button"
                          onClick={() => setShowFullDesc(!showFullDesc)}
                          className="text-[10px] font-bold text-amber-600 dark:text-amber-400 hover:underline mt-0.5"
                        >
                          {showFullDesc ? 'Show less' : 'Read more details'}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Validation Notice Banner */}
                <AnimatePresence>
                  {validationNotice && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center justify-between gap-2 shadow-xs"
                    >
                      <span>{validationNotice}</span>
                      <button
                        type="button"
                        onClick={() => setValidationNotice('')}
                        className="text-sm font-black p-0.5 hover:opacity-75"
                      >
                        ✕
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* ── Contact Details (Name & Phone) ── */}
                <div className="flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs">👤</span>
                    <label className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                      Your Details
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <input
                        type="text"
                        required
                        placeholder="Full Name *"
                        value={orderForm.name}
                        onChange={(e) => setOrderForm((f) => ({ ...f, name: e.target.value }))}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white text-xs font-semibold placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-amber-400 transition-all"
                      />
                    </div>
                    <div>
                      <input
                        type="tel"
                        required
                        placeholder="Phone Number *"
                        value={orderForm.phone}
                        onChange={(e) => setOrderForm((f) => ({ ...f, phone: e.target.value }))}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white text-xs font-semibold placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-amber-400 transition-all"
                      />
                    </div>
                  </div>
                </div>

                {/* ── Fulfilment (Pick Up vs Delivery) ── */}
                <div>
                  <label className="text-[10px] font-black uppercase tracking-wider text-gray-400 block mb-1.5">
                    How would you like your food?
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { value: 'pickup', icon: '🏪', label: 'Pick up at Counter' },
                      { value: 'delivery', icon: '🛵', label: 'Delivery' },
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setOrderForm((f) => ({ ...f, fulfilment: opt.value }))}
                        className={`py-2.5 rounded-xl border text-xs font-black transition-all cursor-pointer ${
                          orderForm.fulfilment === opt.value
                            ? 'border-amber-500 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 shadow-2xs'
                            : 'border-gray-200 bg-gray-50 text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'
                        }`}
                      >
                        {opt.icon} {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* ── Estimated Collection / Delivery Time in Step 1 ── */}
                  <div className="mt-2.5 flex items-center justify-between p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 shadow-2xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center text-sm shadow-xs shrink-0 select-none">
                        ⏱️
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-300">
                          {collectionEstimate.label}
                        </p>
                        <p className="text-xs font-bold text-gray-900 dark:text-white truncate">
                          Ready in ~{collectionEstimate.durationText} <span className="text-gray-400 font-normal">({estimatedWindow})</span>
                        </p>
                      </div>
                    </div>
                    <span className="text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-200 dark:bg-amber-900 text-amber-900 dark:text-amber-200 shrink-0">
                      {orderForm.fulfilment === 'delivery' ? 'Delivery' : 'Counter Pick Up'}
                    </span>
                  </div>

                  {orderForm.fulfilment === 'delivery' && (
                    <div className="mt-2.5">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-wider">
                          Delivery address
                        </label>
                        <button
                          type="button"
                          onClick={() => { setGpsRequested(true); requestLocation(); }}
                          className="inline-flex items-center gap-1 text-[10px] font-black text-rose-600 dark:text-rose-400 hover:underline"
                        >
                          {gpsLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <MapPin className="w-3 h-3" />}
                          Use my GPS
                        </button>
                      </div>
                      <textarea
                        required
                        rows={2}
                        placeholder="Street address, suburb, town"
                        value={orderForm.deliveryAddress}
                        onChange={(e) => setOrderForm((f) => ({ ...f, deliveryAddress: e.target.value }))}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white text-xs font-semibold placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-amber-400 transition-all resize-none"
                      />
                    </div>
                  )}
                </div>

                {availableSides.length > 0 && <div className="p-3.5 rounded-2xl bg-gradient-to-br from-amber-50/80 via-white to-orange-50/60 dark:from-gray-900 dark:via-gray-900 dark:to-gray-800 border-2 border-amber-200 dark:border-amber-700/60 shadow-xs">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-base">🥗</span>
                        <label className="text-xs font-black text-gray-900 dark:text-white uppercase tracking-wider block">
                          Choose Your Sides
                        </label>
                      </div>
                      <p className="text-[10px] text-gray-500 dark:text-gray-400 font-bold mt-0.5">
                        Choose up to {requiredSidesCount} shop-listed side{requiredSidesCount === 1 ? '' : 's'}
                      </p>
                    </div>

                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border shadow-2xs flex items-center gap-1 ${
                      selectedSides.length === requiredSidesCount
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                    }`}>
                      {selectedSides.length === requiredSidesCount ? `✓ ${requiredSidesCount}/${requiredSidesCount} Selected` : `${selectedSides.length}/${requiredSidesCount} Selected`}
                    </span>
                  </div>

                  {/* Interactive Sides Grid */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {availableSides.map((side) => {
                      const isSelected = selectedSides.includes(side.id);
                      return (
                        <button
                          key={side.id}
                          type="button"
                          onClick={() => handleToggleSide(side.id)}
                          className={`flex items-center justify-between p-2 rounded-xl text-left border transition-all active:scale-95 cursor-pointer ${
                            isSelected
                              ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white border-amber-500 shadow-sm ring-1 ring-amber-400'
                              : 'bg-white dark:bg-gray-800 hover:bg-amber-50/50 dark:hover:bg-gray-750 text-gray-800 dark:text-gray-200 border-gray-200 dark:border-gray-700'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-base select-none shrink-0">{side.icon}</span>
                            <div className="min-w-0">
                              <span className={`text-xs font-black block truncate ${isSelected ? 'text-white' : 'text-gray-900 dark:text-white'}`}>
                                {side.name}
                              </span>
                              {side.desc && (
                                <span className={`text-[9px] block truncate ${isSelected ? 'text-amber-100' : 'text-gray-400 dark:text-gray-500'}`}>
                                  {side.desc}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className={`shrink-0 ml-1.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black ${
                            isSelected
                              ? 'bg-white text-amber-600 shadow-xs'
                              : 'bg-gray-100 dark:bg-gray-700 text-gray-400'
                          }`}>
                            {isSelected ? '✓' : '+'}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Selected Sides Summary Pills */}
                  <div className="mt-2.5 pt-2 border-t border-amber-200/60 dark:border-gray-800 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-black uppercase text-amber-900 dark:text-amber-300">
                      Your Sides:
                    </span>
                    {selectedSides.length === 0 ? (
                      <span className="text-[10px] font-semibold text-rose-500 italic">No sides selected yet.</span>
                    ) : (
                      selectedSideObjects.map((s) => (
                        <span
                          key={s.id}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-black bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 shadow-2xs"
                        >
                          <span>{s.icon}</span>
                          <span>{s.name}</span>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); handleToggleSide(s.id); }}
                            className="ml-1 text-amber-700 hover:text-rose-600 font-bold"
                            title={`Remove ${s.name}`}
                          >
                            ×
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                </div>}

                {/* Show only add-ons entered by the shop for this meal. */}
                {availableDrinks.length > 0 && <>
                <div className="p-3.5 rounded-2xl bg-gradient-to-br from-rose-50/70 via-white to-red-50/40 dark:from-gray-900 dark:via-gray-900 dark:to-gray-800 border-2 border-rose-200 dark:border-rose-900/60 shadow-xs">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-base">🥤</span>
                        <label className="text-xs font-black text-gray-900 dark:text-white uppercase tracking-wider block">
                          Add a Cold Drink
                        </label>
                      </div>
                      <p className="text-[10px] text-gray-500 dark:text-gray-400 font-bold mt-0.5">
                        Select Coke or cold beverages to complete your meal
                      </p>
                    </div>
                    {drinksList.length > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                        {drinksList.reduce((s, d) => s + d.qty, 0)} added (+R{drinksTotal})
                      </span>
                    )}
                  </div>

                  {/* Cold Drinks Selector Grid */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {availableDrinks.map((drink) => {
                      const qty = selectedDrinks[drink.id] || 0;
                      const isSelected = qty > 0;
                      return (
                        <div
                          key={drink.id}
                          className={`flex items-center justify-between p-2 rounded-xl border transition-all ${
                            isSelected
                              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-400 dark:border-rose-800 ring-1 ring-rose-300 dark:ring-rose-800'
                              : 'bg-white dark:bg-gray-800 hover:bg-rose-50/40 dark:hover:bg-gray-750 border-gray-200 dark:border-gray-700'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleDrink(drink.id)}
                            className="flex items-center gap-1.5 min-w-0 text-left flex-1 cursor-pointer"
                          >
                            <span className="text-base select-none shrink-0">{drink.icon}</span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1">
                                <span className="text-xs font-black text-gray-900 dark:text-white truncate">
                                  {drink.name}
                                </span>
                              </div>
                              <span className="text-[9.5px] font-bold text-rose-600 dark:text-rose-400 block">
                                +R{drink.price.toFixed(2)}
                              </span>
                            </div>
                          </button>

                          {/* Stepper or Add button */}
                          {isSelected ? (
                            <div className="flex items-center gap-1 shrink-0 ml-1">
                              <button
                                type="button"
                                onClick={() => handleUpdateDrinkQty(drink.id, -1)}
                                className="w-5 h-5 rounded-md bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-xs font-black text-gray-700 dark:text-gray-200 hover:bg-gray-300"
                              >
                                −
                              </button>
                              <span className="text-xs font-black text-rose-600 dark:text-rose-400 w-3 text-center">
                                {qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleUpdateDrinkQty(drink.id, 1)}
                                className="w-5 h-5 rounded-md bg-rose-600 text-white flex items-center justify-center text-xs font-black hover:bg-rose-700"
                              >
                                +
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleToggleDrink(drink.id)}
                              className="shrink-0 ml-1.5 px-2 py-1 rounded-lg bg-gray-100 dark:bg-gray-700 text-[10px] font-black text-gray-600 dark:text-gray-300 hover:bg-rose-600 hover:text-white transition-colors cursor-pointer"
                            >
                              + Add
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {drinksList.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-rose-100 dark:border-gray-800 flex items-center justify-between text-[11px] font-black text-rose-700 dark:text-rose-300">
                      <span>Drinks Total:</span>
                      <span>+R{drinksTotal.toFixed(2)}</span>
                    </div>
                  )}
                </div>
                </>}

                {/* ── Special Requests / Notes ── */}
                <div>
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-wider block mb-1">
                    Special Requests <span className="normal-case font-normal">(optional)</span>
                  </label>
                  <textarea
                    rows={2}
                    placeholder="e.g. Extra spicy, sauce on the side, well done..."
                    value={orderForm.notes}
                    onChange={(e) => setOrderForm((f) => ({ ...f, notes: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white text-xs font-semibold placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-amber-400 transition-all resize-none"
                  />
                  {detectedNotesFoods.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      <span className="text-[9px] font-bold text-amber-700 uppercase">Detected:</span>
                      {detectedNotesFoods.map((f) => (
                        <span key={f.id} className="text-[9.5px] font-black px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-200">
                          {f.icon} {f.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* ── YOU MIGHT ALSO LIKE (Suggested Pairings from Same Shop) ── */}
                {shopSiblings.length > 0 && (
                  <div className="rounded-2xl overflow-hidden border border-violet-200 dark:border-violet-900/60 shadow-xs">
                    {/* Header */}
                    <div className="px-3.5 py-2.5 bg-gradient-to-r from-violet-500/10 via-purple-500/8 to-fuchsia-500/10 dark:from-violet-950/60 dark:to-fuchsia-950/40 border-b border-violet-200 dark:border-violet-900/60 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500 flex items-center justify-center text-sm shadow-xs shrink-0">
                          ✨
                        </div>
                        <div>
                          <p className="text-[10px] font-black uppercase tracking-wider text-violet-800 dark:text-violet-300">
                            You Might Also Like
                          </p>
                          <p className="text-[9px] text-violet-600/70 dark:text-violet-400/70 font-semibold">
                            Pairs well · From {item.shopName}
                          </p>
                        </div>
                      </div>
                      <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800">
                        {shopSiblings.length} items
                      </span>
                    </div>

                    {/* Horizontal Scroll of Suggestion Cards */}
                    <div className="flex gap-2 overflow-x-auto scrollbar-hide p-3 bg-white/60 dark:bg-gray-900/60">
                      {shopSiblings.map((sib, idx) => {
                        // Generate pairing reason based on position / tag
                        const pairingLabel = sib.tag || '';
                        const isInCart = cart.some(ci => ci.item.id === sib.id);
                        return (
                          <div
                            key={sib.id}
                            className="shrink-0 w-[130px] rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden hover:border-violet-400 dark:hover:border-violet-700 hover:shadow-md transition-all group"
                          >
                            {/* Emoji / Image section */}
                            <div className="relative h-[52px] bg-gradient-to-br from-amber-50 via-orange-50 to-rose-50 dark:from-gray-800 dark:to-gray-800 flex items-center justify-center overflow-hidden">
                              <FoodMedia src={sib.image} alt={sib.name} fallback="🍱" className="text-3xl select-none" />
                              {/* Pairing tag badge */}
                              {pairingLabel && <div className="absolute top-1 left-1">
                                <span className="text-[7.5px] font-black px-1.5 py-0.5 rounded-md bg-violet-600 text-white uppercase tracking-wider shadow-xs leading-none">
                                  {pairingLabel}
                                </span>
                              </div>}
                              {isInCart && (
                                <div className="absolute top-1 right-1">
                                  <span className="text-[7px] font-black px-1 py-0.5 rounded bg-emerald-500 text-white">✓ In cart</span>
                                </div>
                              )}
                            </div>

                            {/* Info */}
                            <div className="p-2 flex flex-col gap-1.5">
                              <div>
                                <p className="text-[10.5px] font-black text-gray-900 dark:text-white leading-tight line-clamp-2">
                                  {sib.name}
                                </p>
                                {sib.description && (
                                  <p className="text-[8.5px] text-gray-400 font-normal mt-0.5 line-clamp-1 leading-snug">
                                    {sib.description}
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-black text-amber-600 dark:text-amber-400">
                                  R{sib.price}
                                </span>
                                {sib.prepTime && (
                                  <span className="text-[8px] text-gray-400 font-semibold">
                                    ⏱ {sib.prepTime}
                                  </span>
                                )}
                              </div>

                              {/* Add to order button */}
                              <button
                                type="button"
                                onClick={() => {
                                  if (onSiblingSelect) onSiblingSelect(sib);
                                }}
                                className="w-full py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider bg-violet-100 dark:bg-violet-950/60 text-violet-800 dark:text-violet-200 border border-violet-200 dark:border-violet-800 hover:bg-violet-600 hover:text-white hover:border-violet-600 dark:hover:bg-violet-600 dark:hover:text-white transition-all active:scale-95 cursor-pointer"
                              >
                                + Add to Order
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Footer hint */}
                    <div className="px-3.5 py-2 bg-violet-50/60 dark:bg-violet-950/20 border-t border-violet-100 dark:border-violet-900/40">
                      <p className="text-[9px] text-violet-600 dark:text-violet-400 font-semibold text-center">
                        💡 Tap <strong>"+ Add to Order"</strong> to open that meal and add it to your order
                      </p>
                    </div>
                  </div>
                )}

                {/* Cart summary if already accumulated items */}
                {cart.length > 0 && (
                  <div className="flex items-center gap-2 p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                    <span className="text-base">🛒</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-black text-emerald-800 dark:text-emerald-300">
                        {cart.length} item{cart.length !== 1 ? 's' : ''} already in your order
                      </p>
                      <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold truncate">
                        {cart.map((ci) => `${ci.item.name} ×${ci.qty}`).join(' · ')}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* ── Sticky Bottom CTA Bar: "View Your Order →" & "Add More" ── */}
              <div className="shrink-0 px-5 pt-3 pb-6 border-t border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950 flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs font-black mb-1">
                  <span className="text-gray-400 uppercase tracking-wider">Subtotal:</span>
                  <span className="text-lg text-gray-900 dark:text-white">
                    R{allOrdersGrandTotal.toFixed(2)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {/* Add More button */}
                  <button
                    type="button"
                    onClick={handleAddMore}
                    className="py-3.5 px-3 rounded-2xl bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 text-xs font-black uppercase tracking-wider hover:bg-gray-200 dark:hover:bg-gray-700 active:scale-95 transition-all flex flex-col items-center justify-center gap-0.5"
                  >
                    <span>➕ Add More</span>
                    <span className="text-[9px] font-normal lowercase opacity-70">from this shop</span>
                  </button>

                  {/* Primary CTA: "View Your Order →" (MOVES TO REVIEW SECTION) */}
                  <button
                    type="button"
                    onClick={handleProceedToViewOrder}
                    className="py-3.5 px-3 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-amber-500/25 hover:opacity-95 active:scale-95 transition-all flex flex-col items-center justify-center gap-0.5"
                  >
                    <span>View Your Order →</span>
                    <span className="text-[9px] font-normal lowercase opacity-90">review &amp; confirm</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};

// ─── Food Specials Strip (Shown when there is NO "Your Upcoming") ─────────────

// ─── Order Review Sheet ────────────────────────────────────────────────────────
// Slide-up panel that lets users review their full cart before placing the order.

export default FoodDetailModal;
