"use client";

import "client-only";
import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { GoogleTagManager } from "@next/third-parties/google";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  applyConsentChoice,
  CONSENT_CHANGED_EVENT,
  CONSENT_OPEN_EVENT,
  CONSENT_STORAGE_KEY,
  DENIED_CONSENT,
  parseConsentChoice,
  readConsentChoice,
  storeConsentChoice,
  type ConsentChoice,
} from "./consent";

function subscribeConsent(onChange: () => void) {
  window.addEventListener(CONSENT_CHANGED_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CONSENT_CHANGED_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function consentSnapshot(): string | null {
  try {
    return window.localStorage.getItem(CONSENT_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Consent banner + GTM gate (P1-6, basic Consent Mode).
 *
 * GTM (GA4, Meta Pixel/CAPI, Clarity) loads only after the visitor
 * grants analytics or ads; before that, and after a rejection, no
 * tracking tag can fire. Checkout, cart and sign-in never depend on
 * this. The choice is stored locally and can be changed any time from
 * the footer's Cookie settings button.
 */
export function ConsentManager({
  gtmId,
  nonce,
}: {
  gtmId?: string;
  nonce?: string;
}) {
  const rawChoice = useSyncExternalStore(
    subscribeConsent,
    consentSnapshot,
    () => "server",
  );
  const hydrated = rawChoice !== "server";
  const choice = hydrated ? parseConsentChoice(rawChoice) : null;
  const [openOverride, setOpenOverride] = useState<boolean | null>(null);
  const [customizing, setCustomizing] = useState(false);
  const [draft, setDraft] = useState<ConsentChoice>(DENIED_CONSENT);
  const open = openOverride ?? (hydrated && choice === null);

  useEffect(() => {
    const reopen = () => {
      setDraft(readConsentChoice() ?? DENIED_CONSENT);
      setCustomizing(true);
      setOpenOverride(true);
    };
    window.addEventListener(CONSENT_OPEN_EVENT, reopen);
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, reopen);
  }, []);

  function save(next: ConsentChoice) {
    storeConsentChoice(next);
    applyConsentChoice(next);
    setDraft(next);
    setOpenOverride(false);
    setCustomizing(false);
  }

  const trackingGranted = Boolean(choice?.analytics || choice?.ads);

  return (
    <>
      {gtmId && hydrated && trackingGranted ? (
        <GoogleTagManager gtmId={gtmId} nonce={nonce} />
      ) : null}
      {hydrated && open ? (
        <section
          aria-label="Cookie consent"
          className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-background p-4 shadow-lg sm:p-6"
        >
          <div className="container mx-auto grid gap-4">
            <div>
              <h2 className="font-semibold">Your privacy choices</h2>
              <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
                We use essential cookies for cart, checkout and sign-in.
                Analytics and advertising cookies (Google Analytics, Meta,
                Microsoft Clarity) stay off unless you allow them. See our{" "}
                <Link className="underline" href="/cookie-policy">
                  Cookie Policy
                </Link>{" "}
                and{" "}
                <Link className="underline" href="/privacy-policy">
                  Privacy Policy
                </Link>
                .
              </p>
            </div>
            {customizing ? (
              <div className="grid gap-3 text-sm">
                <label className="flex items-center gap-3">
                  <Switch
                    checked={draft.analytics}
                    onCheckedChange={(analytics) =>
                      setDraft({ ...draft, analytics })
                    }
                    aria-label="Analytics cookies"
                  />
                  Analytics — understand how the shop is used
                </label>
                <label className="flex items-center gap-3">
                  <Switch
                    checked={draft.ads}
                    onCheckedChange={(ads) => setDraft({ ...draft, ads })}
                    aria-label="Advertising cookies"
                  />
                  Advertising — measure and personalise ads
                </label>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => save({ analytics: true, ads: true })}>
                Accept all
              </Button>
              <Button
                variant="outline"
                onClick={() => save({ analytics: false, ads: false })}
              >
                Reject non-essential
              </Button>
              {customizing ? (
                <Button variant="secondary" onClick={() => save(draft)}>
                  Save choices
                </Button>
              ) : (
                <Button variant="ghost" onClick={() => setCustomizing(true)}>
                  Customise
                </Button>
              )}
            </div>
          </div>
        </section>
      ) : null}
    </>
  );
}

/** Footer entry point to revisit the choice. */
export function CookieSettingsButton() {
  return (
    <button
      type="button"
      className="text-foreground underline underline-offset-4"
      onClick={() => window.dispatchEvent(new Event(CONSENT_OPEN_EVENT))}
    >
      Cookie settings
    </button>
  );
}
