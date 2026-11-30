export function formatGameDateTime(dateUtc: string, lang: string): string {
  if (!dateUtc) return "";
  const date = new Date(dateUtc);
  if (Number.isNaN(date.getTime())) return dateUtc;

  const locale = lang.toLowerCase().startsWith("pt") ? "pt-BR" : "en-US";
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: locale === "en-US",
    timeZoneName: "short",
  }).format(date);
}

export function formatDayGroupHeader(dateUtc: string, lang: string): string {
  if (!dateUtc) return "";
  const date = new Date(dateUtc);
  if (Number.isNaN(date.getTime())) return dateUtc;

  const locale = lang.toLowerCase().startsWith("pt") ? "pt-BR" : "en-US";
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "2-digit",
    month: "long",
  }).format(date);
}

export function getLocalDayKey(dateUtc: string): string {
  const date = new Date(dateUtc);
  if (Number.isNaN(date.getTime())) return "unknown";
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatRelativeDate(dateIso: string, lang: string): string {
  if (!dateIso) return "";
  const date = new Date(dateIso);
  if (Number.isNaN(date.getTime())) return "";
  const locale = lang.toLowerCase().startsWith("pt") ? "pt-BR" : "en-US";
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: locale === "en-US",
  }).format(date);
}

export function formatCalendarDate(dateStr: string, lang: string): string {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const [y, m, d] = parts.map(Number);
  if (!y || !m || !d) return dateStr;
  const date = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const locale = lang.toLowerCase().startsWith("pt") ? "pt-BR" : "en-US";
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function formatWeekLabel(label: string, lang: string): string {
  if (!label) return "";
  const isPt = lang.toLowerCase().startsWith("pt");
  if (!isPt) return label;
  return label
    .replace(/^Preseason Week\s+/i, "Pré-temporada Semana ")
    .replace(/^Week\s+/i, "Semana ")
    .replace(/^Wild Cards?$/i, "Wild Card (Repescagem)")
    .replace(/^Divisional Rounds?$/i, "Semifinais de Conferência")
    .replace(/^Conference Championships?$/i, "Finais de Conferência");
}

export function formatNflPct(pct: number): string {
  if (pct >= 1) return "1.000";
  if (pct <= 0) return ".000";
  return pct.toFixed(3).replace(/^0/, "");
}

export function formatStandingSummary(summary: string | null | undefined, lang: string): string {
  if (!summary) return "";
  if (!lang.toLowerCase().startsWith("pt")) return summary;

  const toPtOrdinal = (numStr: string) => `${numStr}º`;
  const tiedMatch = summary.match(/^Tied for\s+(\d+)(?:st|nd|rd|th)\s+in\s+(.+)$/i);
  if (tiedMatch) {
    return `Empatado em ${toPtOrdinal(tiedMatch[1])} na ${tiedMatch[2]}`;
  }
  const posMatch = summary.match(/^(\d+)(?:st|nd|rd|th)\s+in\s+(.+)$/i);
  if (posMatch) {
    return `${toPtOrdinal(posMatch[1])} na ${posMatch[2]}`;
  }
  return summary;
}

export function formatOrdinalRank(rank: string | null | undefined, lang: string): string {
  if (!rank) return "";
  if (!lang.toLowerCase().startsWith("pt")) return rank;
  const tiedMatch = rank.match(/^T-(\d+)(?:st|nd|rd|th)$/i);
  if (tiedMatch) return `E-${tiedMatch[1]}º`;
  const ordMatch = rank.match(/^(\d+)(?:st|nd|rd|th)$/i);
  if (ordMatch) return `${ordMatch[1]}º`;
  return rank;
}

const STAT_LABELS_PT: Record<string, string> = {
  completionPct: "% de Passes Completos",
  completions: "Passes Completos",
  interceptionPct: "% de Interceptações",
  interceptions: "Interceptações",
  longPassing: "Passe Mais Longo",
  netPassingYards: "Jardas Aéreas Líquidas",
  netPassingYardsPerGame: "Jardas Aéreas / Jogo",
  passingAttempts: "Tentativas de Passe",
  passingTouchdownPct: "% de Touchdowns Aéreos",
  passingTouchdowns: "Touchdowns de Passe",
  QBRating: "Passer Rating",
  sacks: "Sacks Totais",
  totalPointsPerGame: "Pontos / Jogo",
  totalYardsPerGame: "Jardas Totais / Jogo",
  yardsPerGame: "Jardas / Jogo",
  rushingYardsPerGame: "Jardas Terrestres / Jogo",
  thirdDownConvPct: "% Conversão 3ª Descida",
  redzoneScoringPct: "% Pontuação na Red Zone",
  turnovers: "Turnovers",
  fumblesLost: "Fumbles Perdidos",
  totalYards: "Jardas Totais",
  netPassingYardsAllowed: "Jardas Aéreas Cedidas",
  passingYards: "Jardas de Passe",
  rushingYards: "Jardas Terrestres",
  firstDowns: "Primeiras Descidas",
  thirdDownEff: "Eficiência 3ª Descida",
  fourthDownEff: "Eficiência 4ª Descida",
  totalPenaltiesYards: "Faltas - Jardas",
  possessionTime: "Tempo de Posse",
  completionAttempts: "Completos / Tentados",
  yardsPerPass: "Jardas por Passe",
  yardsPerRushAttempt: "Jardas por Corrida",
  rushingAttempts: "Tentativas de Corrida",
  redZoneAttempts: "Red Zone (TD-Tent.)",
  defensiveSacksYards: "Sacks - Jardas",
};

export function translateStatLabel(
  key: string,
  fallback: string,
  lang: string
): string {
  if (!lang.toLowerCase().startsWith("pt")) return fallback;
  return STAT_LABELS_PT[key] ?? fallback;
}
