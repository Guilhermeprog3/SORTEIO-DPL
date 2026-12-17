import React from 'react';

export default function Logo({ height = 38 }) {
  return (
    <svg viewBox="0 0 230 120" style={{ height, width: 'auto' }} role="img" aria-label="DPL Construções">
      <rect x="2" y="4" width="196" height="92" rx="12" fill="#1e8db5" />
      <text x="16" y="64" fontFamily="Montserrat,Arial" fontWeight="900" fontSize="62" fill="#fff" letterSpacing="-2">DPL</text>
      <text x="18" y="86" fontFamily="Montserrat,Arial" fontWeight="700" fontSize="17" fill="#fff">Construções</text>
      <path d="M60 118 L150 92 L112 92 L228 70 L136 100 L170 100 Z" fill="#f7941d" />
    </svg>
  );
}
