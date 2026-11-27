export interface TeamThemePalette {
  primary: string;
  secondary: string;
  accent: string;
}

export const DEFAULT_PALETTE: TeamThemePalette = {
  primary: "#2563eb",
  secondary: "#1e40af",
  accent: "#38bdf8",
};

export const TEAM_PALETTES: Record<string, TeamThemePalette> = {
  ARI: { primary: "#97233F", secondary: "#000000", accent: "#FFB612" },
  ATL: { primary: "#A71930", secondary: "#000000", accent: "#A5ACAF" },
  BAL: { primary: "#241773", secondary: "#000000", accent: "#9E7C0C" },
  BUF: { primary: "#00338D", secondary: "#C60C30", accent: "#60A5FA" },
  CAR: { primary: "#0085CA", secondary: "#101820", accent: "#BFC0BF" },
  CHI: { primary: "#C83803", secondary: "#0B162A", accent: "#F97316" },
  CIN: { primary: "#FB4F14", secondary: "#000000", accent: "#FDBA74" },
  CLE: { primary: "#FF3C00", secondary: "#311D00", accent: "#FB923C" },
  DAL: { primary: "#003594", secondary: "#041E42", accent: "#94A3B8" },
  DEN: { primary: "#FB4F14", secondary: "#002244", accent: "#60A5FA" },
  DET: { primary: "#0076B6", secondary: "#B0B7BC", accent: "#38BDF8" },
  GB: { primary: "#203731", secondary: "#FFB612", accent: "#FFB612" },
  HOU: { primary: "#A71930", secondary: "#03202F", accent: "#F87171" },
  IND: { primary: "#002C5F", secondary: "#A2AAAD", accent: "#60A5FA" },
  JAX: { primary: "#006778", secondary: "#101820", accent: "#D7A22A" },
  KC: { primary: "#E31837", secondary: "#FFB81C", accent: "#FFB81C" },
  LV: { primary: "#64748B", secondary: "#101820", accent: "#CBD5E1" },
  LAC: { primary: "#0080C6", secondary: "#FFC20E", accent: "#FFC20E" },
  LAR: { primary: "#003594", secondary: "#FFA300", accent: "#FFD100" },
  MIA: { primary: "#008E97", secondary: "#FC4C02", accent: "#2DD4BF" },
  MIN: { primary: "#4F2683", secondary: "#FFC62F", accent: "#FFC62F" },
  NE: { primary: "#C60C30", secondary: "#002244", accent: "#60A5FA" },
  NO: { primary: "#D3BC8D", secondary: "#101820", accent: "#D3BC8D" },
  NYG: { primary: "#0B2265", secondary: "#A71930", accent: "#60A5FA" },
  NYJ: { primary: "#125740", secondary: "#000000", accent: "#34D399" },
  PHI: { primary: "#004C54", secondary: "#A5ACAF", accent: "#2DD4BF" },
  PIT: { primary: "#FFB612", secondary: "#101820", accent: "#FFB612" },
  SF: { primary: "#AA0000", secondary: "#B3995D", accent: "#B3995D" },
  SEA: { primary: "#69BE28", secondary: "#002244", accent: "#69BE28" },
  TB: { primary: "#D50A0A", secondary: "#34302B", accent: "#FF7900" },
  TEN: { primary: "#4B92DB", secondary: "#0C2340", accent: "#4B92DB" },
  WSH: { primary: "#773141", secondary: "#FFB612", accent: "#FFB612" },
};

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function getContrastTextColor(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? "#090d16" : "#ffffff";
}

export function applyTeamTheme(abbr: string | null): void {
  const palette = (abbr && TEAM_PALETTES[abbr]) || DEFAULT_PALETTE;
  const [r, g, b] = hexToRgb(palette.primary);
  const root = document.documentElement;
  root.style.setProperty("--team-primary", palette.primary);
  root.style.setProperty("--team-secondary", palette.secondary);
  root.style.setProperty("--team-accent", palette.accent);
  root.style.setProperty("--team-contrast", getContrastTextColor(palette.primary));
  root.style.setProperty("--team-surface-tint", `rgba(${r}, ${g}, ${b}, 0.16)`);
}
