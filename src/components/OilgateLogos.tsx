import React from 'react';

/** Oilgate logos come from the shared brand source (oilgate-ai repo, brand/README.md). */
const BRAND = "https://oilgateai.com/brand/";

interface LogoProps {
  className?: string;
  classNameFallback?: string;
  style?: React.CSSProperties;
}

export const OilgateDropLogo: React.FC<LogoProps> = ({ className = '', style }) => (
  <img
    id="oilgate-drop-logo"
    src={`${BRAND}logos/ai-mark.png`}
    alt="Oilgate AI Logo"
    className={className}
    style={style}
    draggable={false}
    onError={(e) => console.warn('[OilgateDropLogo] Failed to load ai-mark', e)}
  />
);

export const OilgateFullLogo: React.FC<LogoProps> = ({ className = '', style }) => (
  <img
    id="oilgate-full-logo"
    src={`${BRAND}logos/ai-primary.png`}
    alt="Oilgate AI Full Logo"
    className={className}
    style={style}
    draggable={false}
    onError={(e) => console.warn('[OilgateFullLogo] Failed to load ai-primary', e)}
  />
);
