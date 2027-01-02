/**
 * Consent state for analytics/ads (audit 2027-01-02 P1-6).
 *
 * Denied by default: no analytics or advertising storage until the
 * visitor grants it in the banner. This is Google Consent Mode v2
 * "basic" mode — GTM itself only loads after a grant (see
 * ConsentManager), so GA4, Meta Pixel/CAPI (which originates from the
 * browser GTM client) and Clarity cannot fire for a visitor who has
 * not chosen or who rejected. Functionality/security storage (cart,
 * checkout, sign-in) is always granted; it is not tracking.
 *
 * Every app event also carries top-level `consent_analytics` /
 * `consent_ads` booleans so GTM tags can gate granularly (e.g. the
 * server Meta CAPI tag must require consent_ads = true) when only one
 * category was granted. See docs/analytics/gtm-production-checklist.md.
 */
export type ConsentChoice = {
  analytics: boolean;
  ads: boolean;
};

export const CONSENT_STORAGE_KEY = "lkfashionmart.consent.v1";
export const CONSENT_OPEN_EVENT = "lkfashionmart:open-consent";
export const CONSENT_CHANGED_EVENT = "lkfashionmart:consent-changed";

export const DENIED_CONSENT: ConsentChoice = { analytics: false, ads: false };

export function parseConsentChoice(raw: string | null): ConsentChoice | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ConsentChoice>;
    if (
      typeof parsed.analytics !== "boolean" ||
      typeof parsed.ads !== "boolean"
    ) {
      return null;
    }
    return { analytics: parsed.analytics, ads: parsed.ads };
  } catch {
    return null;
  }
}

export function readConsentChoice(): ConsentChoice | null {
  if (typeof window === "undefined") return null;
  try {
    return parseConsentChoice(window.localStorage.getItem(CONSENT_STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Effective choice for event flags: no stored choice means denied. */
export function effectiveConsent(): ConsentChoice {
  return readConsentChoice() ?? DENIED_CONSENT;
}

export function storeConsentChoice(choice: ConsentChoice): void {
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(choice));
  } catch {
    // Storage blocked: the choice applies to this page view only.
  }
  window.dispatchEvent(new Event(CONSENT_CHANGED_EVENT));
}

const granted = (value: boolean) => (value ? "granted" : "denied");

/** Google Consent Mode v2 state for gtag('consent', default|update, …). */
export function googleConsentState(choice: ConsentChoice) {
  return {
    ad_storage: granted(choice.ads),
    ad_user_data: granted(choice.ads),
    ad_personalization: granted(choice.ads),
    analytics_storage: granted(choice.analytics),
    functionality_storage: "granted",
    security_storage: "granted",
    personalization_storage: granted(choice.analytics),
  } as const;
}

/** Microsoft Clarity Consent API v2 state (capital S keys are required). */
export function clarityConsentState(choice: ConsentChoice) {
  return {
    ad_Storage: granted(choice.ads),
    analytics_Storage: granted(choice.analytics),
  } as const;
}

type ConsentWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
};

/**
 * Apply a choice everywhere: Consent Mode update, Clarity consentv2,
 * and a dataLayer consent_update event carrying the granular flags GTM
 * tags gate on (including the server Meta tag).
 */
export function applyConsentChoice(choice: ConsentChoice): void {
  if (typeof window === "undefined") return;
  const consentWindow = window as ConsentWindow;
  consentWindow.dataLayer = consentWindow.dataLayer ?? [];
  consentWindow.gtag =
    consentWindow.gtag ??
    function gtag(...args: unknown[]) {
      consentWindow.dataLayer?.push(args);
    };
  consentWindow.gtag("consent", "update", googleConsentState(choice));
  consentWindow.clarity =
    consentWindow.clarity ??
    Object.assign(
      (...args: unknown[]) => {
        (consentWindow.clarity!.q = consentWindow.clarity!.q ?? []).push(args);
      },
      { q: [] as unknown[] },
    );
  consentWindow.clarity("consentv2", clarityConsentState(choice));
  consentWindow.dataLayer.push({
    event: "consent_update",
    consent_analytics: choice.analytics,
    consent_ads: choice.ads,
  });
}

/**
 * Inline bootstrap pushed before GTM can load: Consent Mode defaults
 * (denied unless a stored choice grants) and the Clarity queue with a
 * denied-by-default consentv2 signal. Static string, no interpolation
 * of request data; rendered with the CSP nonce in the storefront layout.
 */
export const CONSENT_BOOTSTRAP_SCRIPT = `
window.dataLayer = window.dataLayer || [];
function gtag(){window.dataLayer.push(arguments);}
(function(){
  var choice = null;
  try { choice = JSON.parse(window.localStorage.getItem(${JSON.stringify(CONSENT_STORAGE_KEY)}) || "null"); } catch (e) {}
  var analytics = !!(choice && choice.analytics === true);
  var ads = !!(choice && choice.ads === true);
  gtag('consent', 'default', {
    ad_storage: ads ? 'granted' : 'denied',
    ad_user_data: ads ? 'granted' : 'denied',
    ad_personalization: ads ? 'granted' : 'denied',
    analytics_storage: analytics ? 'granted' : 'denied',
    functionality_storage: 'granted',
    security_storage: 'granted',
    personalization_storage: analytics ? 'granted' : 'denied',
    wait_for_update: 500
  });
  window.clarity = window.clarity || function(){(window.clarity.q = window.clarity.q || []).push(arguments);};
  window.clarity('consentv2', {
    ad_Storage: ads ? 'granted' : 'denied',
    analytics_Storage: analytics ? 'granted' : 'denied'
  });
  window.dataLayer.push({event: 'consent_default', consent_analytics: analytics, consent_ads: ads});
})();
`.trim();
