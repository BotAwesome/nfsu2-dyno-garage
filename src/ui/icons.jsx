function Icon({ children }) {
  return (
    <svg viewBox="0 0 48 32" width="42" height="28" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

export const ICONS = {
  circuit: <Icon><path d="M10 8h20a8 8 0 0 1 0 16H20l-4-5-4 5h-2a8 8 0 0 1 0-16Z" /></Icon>,
  url: <Icon><path d="M12 29V4" /><path d="M12 5h24l-5 7 5 7H12" /><path d="M20 5v14M28 5v6" /></Icon>,
  drag: <Icon><path d="M16 29 21 3M32 29 27 3" /><path d="M24 6v3M24 15v4M24 25v4" /></Icon>,
  drift: <Icon><path d="M6 27c4-14 14-20 28-18" /><path d="m29 3 8 6-8 6" /><path d="M14 29c2-7 8-12 18-12" strokeDasharray="3 5" /></Icon>,
  streetx: <Icon><path d="m13 6 22 20M35 6 13 26" /></Icon>,
  ecu: <Icon><rect x="14" y="7" width="20" height="18" rx="2" /><path d="M19 2v5M29 2v5M19 25v5M29 25v5M8 12h6M8 20h6M34 12h6M34 20h6" /></Icon>,
  turbo: <Icon><circle cx="20" cy="17" r="12" /><circle cx="20" cy="17" r="3" /><path d="M32 17V5h12M20 5h12" /></Icon>,
  drivetrain: <Icon><circle cx="19" cy="18" r="8" /><circle cx="19" cy="18" r="2" /><path d="M19 6v4M19 26v4M7 18h4M27 18h4M11 10l3 3M24 23l3 3M27 10l-3 3M14 23l-3 3" /><circle cx="38" cy="8" r="4" /></Icon>,
  suspension: <Icon><path d="m8 26 4 4 28-24-4-4M12 19l9 8M18 14l9 8M24 9l9 8" /></Icon>,
  aero: <Icon><path d="M4 24v-5l8-1 8-7h12l8 7 4 2v4h-5M13 24h19" /><circle cx="10" cy="25" r="3" /><circle cx="36" cy="25" r="3" /><path d="M42 11 31 4H18m0 0 5-3m-5 3 5 3" /></Icon>,
  nitrous: <Icon><rect x="16" y="9" width="16" height="21" rx="6" /><path d="M21 9V4h6v5M27 4h7" /></Icon>,
};
