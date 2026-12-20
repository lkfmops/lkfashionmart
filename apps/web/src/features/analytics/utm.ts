const STORAGE_KEY = "lkfm-utm-attribution";

export type UtmAttribution = {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
};

function clean(value: string | null): string | null {
  // Campaign names may use any script or punctuation, but no control characters.
  // The last replace drops half an emoji left by the length limit.
  const trimmed =
    value
      ?.trim()
      .slice(0, 120)
      .replace(/\p{Cs}$/u, "")
      .trim() ?? "";
  return /^\P{Cc}+$/u.test(trimmed) ? trimmed : null;
}

/** First-touch UTM capture: landing parameters win for the session. */
export function captureUtmAttribution(): UtmAttribution {
  const empty: UtmAttribution = {
    utmSource: null,
    utmMedium: null,
    utmCampaign: null,
  };
  if (typeof window === "undefined") return empty;
  try {
    const stored = window.sessionStorage.getItem(STORAGE_KEY);
    if (stored) return { ...empty, ...(JSON.parse(stored) as UtmAttribution) };
    const params = new URLSearchParams(window.location.search);
    const attribution: UtmAttribution = {
      utmSource: clean(params.get("utm_source")),
      utmMedium: clean(params.get("utm_medium")),
      utmCampaign: clean(params.get("utm_campaign")),
    };
    if (
      attribution.utmSource ||
      attribution.utmMedium ||
      attribution.utmCampaign
    ) {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(attribution));
    }
    return attribution;
  } catch {
    return empty;
  }
}
