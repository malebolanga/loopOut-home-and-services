/* eslint-disable react/prop-types */
import { Link, useNavigate } from "react-router-dom";
import { StarIcon as StarIconSolid } from '@heroicons/react/24/solid';
import { motion } from "framer-motion";
import { 
  Heart, 
  MapPin, 
  Star, 
  Sparkles,
  ThumbsUp,
  ThumbsDown,
  Clock,
  Briefcase,
  Calendar,
  User,
  LayoutGrid,
  GraduationCap,
  Wrench,
  Camera,
  Users,
  Check
} from 'lucide-react';
import { useMemo } from "react";
import { useSelector } from "react-redux";
import React from 'react';
import "../styles/ListingDetails.scss";
import ImageGallery from "./ImageGallery";
import { useWishlist } from "../hooks/useWishlist";
import { useSearchIntelligence } from "../hooks/useSearchIntelligence";
import { useCompare } from "../hooks/useCompare";
import LoopOutBanner from "./LoopOutBanner";

const HELPER_ICON_CONFIG = {
  tutor:        { icon: GraduationCap, bg: 'bg-blue-50',   text: 'text-blue-700',   label: 'Education' },
  caregiver:    { icon: Heart,         bg: 'bg-rose-50',   text: 'text-rose-700',   label: 'Care' },
  handyman:     { icon: Wrench,        bg: 'bg-slate-50',  text: 'text-slate-700',  label: 'Technical' },
  cleaner:      { icon: Sparkles,      bg: 'bg-emerald-50', text: 'text-emerald-700', label: 'Hygiene' },
  domestic:     { icon: Sparkles,      bg: 'bg-emerald-50', text: 'text-emerald-700', label: 'Domestic' },
  maid:         { icon: Sparkles,      bg: 'bg-teal-50',    text: 'text-teal-700',    label: 'Maid' },
  beauty:       { icon: Sparkles,      bg: 'bg-pink-50',    text: 'text-pink-700',    label: 'Aesthetics' },
  barber:       { icon: Sparkles,      bg: 'bg-indigo-50',  text: 'text-indigo-700',  label: 'Grooming' },
  tattoo:       { icon: Sparkles,      bg: 'bg-zinc-100',   text: 'text-zinc-700',   label: 'Artistry' },
  photography:  { icon: Camera,        bg: 'bg-violet-50',  text: 'text-violet-700',  label: 'Media' },
  chef:         { icon: User,          bg: 'bg-orange-50',  text: 'text-orange-700',  label: 'Culinary' },
  carwash:      { icon: Sparkles,      bg: 'bg-cyan-50',     text: 'text-cyan-700',    label: 'Car Wash' },
  tyre:         { icon: Wrench,        bg: 'bg-slate-100',   text: 'text-slate-800',   label: 'Tyre Help' },
  moving:       { icon: Wrench,        bg: 'bg-amber-50',    text: 'text-amber-700',   label: 'Moving' },
  other:        { icon: Briefcase,     bg: 'bg-rose-50',     text: 'text-rose-700',    label: 'Other Services' },
};

function HelperTypePill({ type }) {
  const cfg = HELPER_ICON_CONFIG[type] || { icon: User, bg: 'bg-gray-50', text: 'text-gray-500', label: 'Professional' };
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-widest ${cfg.bg} ${cfg.text} border border-black/5 shadow-sm`}>
      <Icon className="w-2.5 h-2.5" />
      {cfg.label}
    </span>
  );
}

const formatPriceValue = (price) => {
  if (price === undefined || price === null) return 'N/A';
  return new Intl.NumberFormat("en-ZA").format(price);
};

function HelperItem({ helper, className = "", reducedSize = false }) {
  const navigate = useNavigate();
  const { isFavorite, toggleFavorite } = useWishlist(helper, 'helper');
  const { isCompared, toggleCompare } = useCompare(helper);
  const { recordView } = useSearchIntelligence();
  const ratingCount = Number(helper.ratingCount ?? helper.comments?.length ?? 0);
  const ratingAverage = Number(helper.rating) || 0;
  const servicePrices = useMemo(() => (Array.isArray(helper.serviceList) ? helper.serviceList.map((service) => Number(service.price)).filter((price) => Number.isFinite(price) && price >= 0) : []), [helper.serviceList]);
  const lowestServicePrice = servicePrices.length ? Math.min(...servicePrices) : null;
  const todayName = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][new Date().getDay()];
  const todaySchedule = helper.operatingHours?.[todayName];
  const toMinutes = (value) => {
    const [hour, minute] = String(value || '').split(':').map(Number);
    return Number.isFinite(hour) && Number.isFinite(minute) ? hour * 60 + minute : null;
  };
  const currentMinutes = new Date().getHours() * 60 + new Date().getMinutes();
  const openMinute = toMinutes(todaySchedule?.open);
  const closeMinute = toMinutes(todaySchedule?.close);
  const hoursToday = !todaySchedule ? 'Hours not listed'
    : todaySchedule.closed ? 'Closed today'
      : openMinute !== null && closeMinute !== null && currentMinutes >= openMinute && currentMinutes < closeMinute
        ? `Open until ${todaySchedule.close}`
        : `Hours ${todaySchedule.open}–${todaySchedule.close}`;
  const owner = typeof helper.userRef === 'object' ? helper.userRef : null;

  const handleCardClick = () => {
    if (!helper?._id) return;
    recordView(helper);
    const storedClicks = JSON.parse(localStorage.getItem('helperClicks')) || {};
    storedClicks[helper._id] = (storedClicks[helper._id] || 0) + 1;
    localStorage.setItem('helperClicks', JSON.stringify(storedClicks));
    // Use specific route based on helper type if it exists in App.jsx
    const typeRoutes = ['beauty', 'photography', 'barber', 'tattoo', 'chef'];
    let path = `/helper/${helper._id}`;
    
    if (typeRoutes.includes(helper.type)) {
      path = `/${helper.type}/${helper._id}`;
    } else if (helper.type === 'tutor') {
      path = `/privatetutor/${helper._id}`;
    }
    
    navigate(path);
  };

  if (!helper?._id) return <div className="animate-pulse bg-gray-50 rounded-[2.5rem] h-[400px] w-full" />;

  if (reducedSize) {
    return (
      <article onClick={handleCardClick} className="min-w-0 cursor-pointer bg-white text-slate-900">
        <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-slate-100 sm:rounded-2xl">
          <ImageGallery imageUrls={helper.imageUrls || []} type="helper" alt={helper.name} className="h-full w-full object-cover" />
          <button type="button" aria-label={isFavorite ? 'Remove from saved helpers' : 'Save helper'} onClick={(event) => { event.stopPropagation(); toggleFavorite(); }} className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-slate-700 shadow-sm">
            <Heart className={`h-4 w-4 ${isFavorite ? 'fill-rose-500 text-rose-500' : ''}`} />
          </button>
        </div>
        <div className="min-w-0 pt-2">
          <div className="flex min-w-0 items-start justify-between gap-2">
            <h3 className="min-w-0 truncate text-[13px] font-semibold leading-5 text-slate-900 sm:text-sm">{helper.name || 'Local professional'}</h3>
            {ratingAverage > 0 && <span className="shrink-0 text-[11px] font-medium text-slate-700">★ {ratingAverage.toFixed(1)}</span>}
          </div>
          <p className="mt-0.5 truncate text-[11px] text-slate-500">{helper.address || helper.near || 'Area not listed'}</p>
          <p className="mt-1 text-[12px] text-slate-700"><span className="font-semibold text-slate-900">{lowestServicePrice !== null ? `R${formatPriceValue(lowestServicePrice)}` : helper.regularPrice != null ? `R${formatPriceValue(helper.regularPrice)}` : 'Price on request'}</span>{lowestServicePrice !== null || helper.regularPrice != null ? <span className="text-slate-500">{helper.type === 'tutor' ? ' / hour' : helper.type === 'chef' ? ' / guest' : ' / service'}</span> : null}</p>
        </div>
      </article>
    );
  }

  return (
    <div
      onClick={handleCardClick}
      className={`${className} cursor-pointer flex flex-col bg-transparent w-full border-0 shadow-none rounded-none `}
    >
      {/* Image section */}
      <div className={`relative ${reducedSize ? 'aspect-[16/10]' : 'aspect-[4/3]'} overflow-hidden rounded-2xl bg-gray-100 mb-2`}>
        <ImageGallery
          imageUrls={helper.imageUrls || []}
          type="helper"
          alt={helper.name}
          className="w-full h-full object-cover"
        />
        
        {/* Top Overlays */}
        <div className="absolute top-3 left-3 right-3 flex items-center justify-between z-10 pointer-events-none">
          <HelperTypePill type={helper.type} />
          <div className="flex items-center gap-2 pointer-events-auto">
            <button
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleCompare();
              }}
              title="Compare Provider"
              className="w-8 h-8 bg-white/80 backdrop-blur-md border border-white/40 rounded-xl shadow-md flex items-center justify-center text-gray-900 active:scale-90 transition-transform"
            >
              <LayoutGrid className={`w-3.5 h-3.5 ${isCompared ? 'text-indigo-600' : 'text-gray-400'}`} />
            </button>
            <button
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleFavorite();
              }}
              title="Save to Wishlist"
              className="w-8 h-8 bg-white/80 backdrop-blur-md border border-white/40 rounded-xl shadow-md flex items-center justify-center text-gray-900 active:scale-90 transition-transform"
            >
              <Heart className={`w-3.5 h-3.5 ${isFavorite ? 'text-rose-500 fill-rose-500' : 'text-gray-400'}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Info Section below the image */}
      <div className="flex flex-col mt-1">
        <div className="flex justify-between items-start gap-2">
          <div className="flex-1 min-w-0">
            <p className={`font-semibold text-gray-900 truncate ${reducedSize ? 'text-[14px]' : 'text-[15px]'}`}>
              {helper.address || helper.near || 'Location not provided'}
            </p>
            
            <p className="text-gray-500 text-[13px] truncate leading-tight mt-0.5">
              {helper.name}
            </p>
            
            <p className="text-gray-500 text-[13px] truncate leading-tight">
              {helper.type ? helper.type.charAt(0).toUpperCase() + helper.type.slice(1) : 'Professional'}
            </p>
            <p className="mt-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">{hoursToday}</p>
            {helper.providerType && <p className="mt-0.5 text-[10px] font-medium capitalize text-gray-400">{helper.providerType === 'individual' ? 'Independent professional' : 'Business / team'}</p>}
          </div>

          <div className="flex flex-col items-end gap-2 shrink-0">
            {ratingCount > 0 && ratingAverage > 0 ? <div className="flex items-center gap-1 mt-0.5" aria-label={`${ratingAverage.toFixed(1)} from ${ratingCount} reviews`}>
              <StarIconSolid className="w-3.5 h-3.5 text-amber-400" />
              <span className="font-medium text-gray-900 text-[13px]">{ratingAverage.toFixed(1)} <span className="text-gray-500">({ratingCount})</span></span>
            </div> : ratingCount > 0 ? <span className="text-[10px] font-semibold text-gray-500">{ratingCount} review{ratingCount === 1 ? '' : 's'}</span> : <span className="text-[10px] font-semibold text-gray-500">New · no reviews</span>}
            {owner && owner.avatar && (
              <Link
                to={`/user/${owner._id}`}
                onClick={(e) => e.stopPropagation()}
                className={`${reducedSize ? 'w-4 h-4' : 'w-4.5 h-4.5'} rounded-full border border-gray-150 overflow-hidden shadow-sm hover:scale-110 transition-transform pointer-events-auto shrink-0`}
                title={`Posted by ${owner.username}`}
              >
                <img src={owner.avatar} alt={owner.username} loading="lazy" className="w-full h-full object-cover" />
              </Link>
            )}
          </div>
        </div>

        <div className="flex items-baseline gap-1 mt-1">
          {lowestServicePrice !== null ? <><span className="text-gray-500 text-[11px]">Services from</span><span className="font-semibold text-gray-900 text-[15px]">R {formatPriceValue(lowestServicePrice)}</span></>
            : <><span className="text-gray-500 text-[11px]">From</span><span className="font-semibold text-gray-900 text-[15px]">R {formatPriceValue(helper.regularPrice)}</span><span className="text-gray-500 font-normal text-[12px]">{helper.type === 'tutor' ? '/ hour' : helper.type === 'chef' ? '/ guest' : '/ service'}</span></>}
        </div>
      </div>
    </div>
  );
}

export default React.memo(HelperItem);
