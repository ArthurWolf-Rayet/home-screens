'use client';

import type { CSSProperties } from 'react';
import type { GarbageBinIcon } from '@/types/config';

interface BinGlyphProps {
  icon: GarbageBinIcon | undefined;
  color: string;
  /** Pixel size of the square icon. Defaults to 36. */
  size?: number;
  style?: CSSProperties;
}

/**
 * The three collection icons Garbage Day can show: a wheelie bin, a recycling
 * triangle and a leaf. Drawn as inline SVG so the bin's colour tints the
 * stroke. Shared by the card and the editor's icon picker.
 */
export default function BinGlyph({ icon, color, size = 36, style }: BinGlyphProps) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: color,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    style,
  };

  if (icon === 'recycle') {
    return (
      <svg {...common} strokeWidth="2" data-bin-icon="recycle" aria-hidden="true">
        <path d="M12 17l-2 2 2 2" />
        <path d="M10 19h9a2 2 0 0 0 1.75-2.75l-.55-1" />
        <path d="M8.536 11l-.732-2.732-2.732.732" />
        <path d="M7.804 8.268l-4.5 7.794a2 2 0 0 0 1.506 2.89l1.141.048" />
        <path d="M15.464 11l2.732.732.732-2.732" />
        <path d="M18.196 11.732l-4.5-7.794a2 2 0 0 0-3.256-.14l-.591.976" />
      </svg>
    );
  }

  if (icon === 'leaf') {
    return (
      <svg {...common} strokeWidth="1.5" data-bin-icon="leaf" aria-hidden="true">
        <path d="M17 8C8 10 5.9 16.17 3.82 21.34l1.89.66.95-2.3c.48.17.98.3 1.34.3C19 20 22 3 22 3c-1 2-8 2.25-13 3.25S2 11.5 2 13.5s1.75 3.75 1.75 3.75" />
      </svg>
    );
  }

  return (
    <svg {...common} strokeWidth="1.5" data-bin-icon="bin" aria-hidden="true">
      <path d="M3 6h18" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <rect x="5" y="6" width="14" height="15" rx="2" />
      <line x1="10" y1="11" x2="10" y2="17" />
      <line x1="14" y1="11" x2="14" y2="17" />
    </svg>
  );
}
