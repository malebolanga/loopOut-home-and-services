import React from 'react';
import { motion } from 'framer-motion';

/**
 * BrandIcon renders the loopout logo SVG.
 */
export const BrandIcon = ({ className = "h-12 w-12", color = "url(#logoGradient)" }) => (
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
        <linearGradient id="logoGradient" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#E11D48" />
          <stop offset="100%" stopColor="#BE123C" />
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="38" fill="rgba(255,255,255,0.08)" stroke={color} strokeWidth="9" />
      {/* A simple route loops through the mark and ends at a destination pin. */}
      <path d="M27 64h7c8 0 8-18 17-18 7 0 7 12 13 12 3 0 5-4 6-9" stroke={color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M69 49s-10-9.3-10-16.5a10 10 0 1 1 20 0C79 39.7 69 49 69 49Z" fill={color} stroke={color} strokeWidth="2" strokeLinejoin="round" />
      <circle cx="69" cy="34.5" r="2.8" fill={color === 'white' ? '#BE123C' : '#FFFFFF'} />
      <path d="M23 23 7 7" stroke={color} strokeWidth="10" strokeLinecap="round" />
    </svg>
  </div>
);

/**
 * BrandLogo combines the animated BrandIcon with optional gradient text.
 */
const BrandLogo = ({ className = "h-8 w-auto", showText = true, textColor = "text-[#222222]" }) => {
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
          <span className="text-rose-500">loop</span>
          <span className="text-orange-500">Out</span>
        </span>
      )}
    </motion.div>
  );
};

export default BrandLogo;
