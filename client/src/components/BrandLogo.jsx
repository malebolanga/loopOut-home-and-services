import React, { useId } from 'react';
import { motion } from 'framer-motion';

/**
 * BrandIcon renders the loopout logo SVG.
 */
export const BrandIcon = ({ className = "h-12 w-12", color, showHandle = true, showPin = true, showPlus = false }) => {
  const gradientId = `loopout-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const stroke = color || `url(#${gradientId})`;
  return (
  <div className={`relative flex items-center justify-center ${className}`}>
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="relative z-10 h-full w-full"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={gradientId} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#E61E4D" />
          <stop offset="100%" stopColor="#FF6B6B" />
        </linearGradient>
        <linearGradient id={`${gradientId}-pin`} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#E11D48" />
          <stop offset="50%" stopColor="#F97316" />
          <stop offset="100%" stopColor="#FBBF24" />
        </linearGradient>
        <linearGradient id={`${gradientId}-glass`} x1="18%" y1="8%" x2="88%" y2="92%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="55%" stopColor="#FFF7F8" />
          <stop offset="100%" stopColor="#FFE4E9" />
        </linearGradient>
      </defs>
      {showHandle && <path d="M63 60 85 82" stroke={stroke} strokeWidth="8" strokeLinecap="round" />}
      <circle cx="43" cy="39" r="28" fill={`url(#${gradientId}-glass)`} stroke={stroke} strokeWidth="7" />
      <path d="M23 25c4-7 10-11 17-12" stroke="white" strokeOpacity="0.95" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M27 30c2-3 4-5 7-6" stroke="#FFFFFF" strokeOpacity="0.72" strokeWidth="2" strokeLinecap="round" />
      <path d="M24 49c5-7 10-7 15-1s10 6 15 0 9-6 13-1" stroke={stroke} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      {showPin && <>
        <path d="M55 34s-6-5.2-6-9.5a6 6 0 1 1 12 0c0 4.3-6 9.5-6 9.5Z" fill={color || `url(#${gradientId}-pin)`} stroke={color || `url(#${gradientId}-pin)`} strokeWidth="1.6" strokeLinejoin="round" />
        <circle cx="55" cy="24.5" r="1.8" fill={color === 'white' ? '#BE123C' : '#FFFFFF'} />
      </>}
      {showPlus && <path d="M55 21v7m-3.5-3.5h7" stroke={color || `url(#${gradientId}-pin)`} strokeWidth="2.5" strokeLinecap="round" />}
    </svg>
  </div>
  );
};

/**
 * BrandLogo combines the animated BrandIcon with optional gradient text.
 */
const BrandLogo = ({ className = "h-8 w-auto", showText = true, textColor = "text-slate-900 dark:text-white" }) => {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      whileHover={{ scale: 1.02 }}
      className={`flex items-center gap-3 ${className} select-none cursor-pointer`}
    >
      <BrandIcon className="h-full w-auto aspect-square" />
      {showText && (
        <span className="text-2xl font-black tracking-tight">
          <span className={textColor}>loop</span>
          <span className="text-[#E61E4D]">Out</span>
        </span>
      )}
    </motion.div>
  );
};

export default BrandLogo;
