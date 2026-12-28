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
      </defs>
      <circle cx="50" cy="50" r="38" stroke={stroke} strokeWidth="9" />
      <path d="M66 47C58 43 49 47 40 57c-8 9-15 4-12-4 4-10 13-9 23 1 9 10 18 13 23 5 4-7 0-13-8-12Z" stroke={stroke} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      {showPin && <>
        <path d="M69 49s-10-9.3-10-16.5a10 10 0 1 1 20 0C79 39.7 69 49 69 49Z" fill={color || `url(#${gradientId}-pin)`} stroke={color || `url(#${gradientId}-pin)`} strokeWidth="2" strokeLinejoin="round" />
        <circle cx="69" cy="34.5" r="2.8" fill={color === 'white' ? '#BE123C' : '#FFFFFF'} />
      </>}
      {showPlus && <path d="M69 26v15m-7.5-7.5h15" stroke={color || `url(#${gradientId}-pin)`} strokeWidth="5" strokeLinecap="round" />}
      {showHandle && <path d="M23 23 7 7" stroke={stroke} strokeWidth="10" strokeLinecap="round" />}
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
