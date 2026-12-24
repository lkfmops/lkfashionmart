"use client";

import { sendContactClickEvent } from "@/features/analytics/gtm-ecommerce";

export function WhatsAppFloat({
  supportPhone,
  siteName,
}: Readonly<{ supportPhone: string | null; siteName: string }>) {
  // Number comes only from storefront settings; no number, no button.
  if (!supportPhone) return null;
  // On phones it rises above a product page's buy bar instead of covering it.
  return (
    <a
      href={`https://wa.me/${supportPhone.replace(/\D/g, "")}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Chat with ${siteName} on WhatsApp`}
      onClick={() =>
        sendContactClickEvent({ channel: "whatsapp", location: "floating" })
      }
      title="Chat on WhatsApp"
      className="fixed left-2 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 max-sm:size-10 max-sm:[body:has([data-buy-bar])_&]:bottom-[calc(5rem+env(safe-area-inset-bottom))] flex size-11 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg shadow-black/25 transition duration-200 hover:scale-105 hover:bg-[#1ebe5b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#25D366] sm:left-4 sm:bottom-[max(1.5rem,env(safe-area-inset-bottom))]"
    >
      <svg
        viewBox="0 0 32 32"
        className="size-5 sm:size-6"
        fill="currentColor"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M16.04 2.5c-7.45 0-13.5 6.04-13.5 13.49 0 2.38.62 4.71 1.8 6.76L2.5 29.5l6.9-1.8a13.45 13.45 0 0 0 6.64 1.78c7.45 0 13.5-6.04 13.5-13.49S23.49 2.5 16.04 2.5Zm0 24.68a11.2 11.2 0 0 1-5.71-1.56l-.41-.24-4.25 1.11 1.13-4.14-.27-.43a11.17 11.17 0 0 1-1.71-5.93c0-6.17 5.02-11.19 11.2-11.19 6.18 0 11.2 5.02 11.2 11.19 0 6.18-5.02 11.19-11.18 11.19Zm6.14-8.38c-.34-.17-1.99-.98-2.3-1.09-.3-.11-.53-.17-.75.17-.22.34-.87 1.09-1.06 1.31-.2.22-.39.25-.73.08-.34-.17-1.42-.52-2.7-1.67-1-.89-1.67-1.99-1.87-2.33-.19-.34-.02-.52.15-.69.15-.15.33-.39.5-.59.17-.19.22-.33.33-.55.11-.22.06-.42-.03-.59-.08-.17-.75-1.82-1.03-2.49-.27-.66-.55-.57-.75-.58h-.64c-.22 0-.59.08-.89.42-.31.34-1.17 1.14-1.17 2.79s1.2 3.24 1.37 3.46c.17.22 2.36 3.61 5.73 5.06.8.35 1.43.55 1.92.71.8.26 1.54.22 2.12.13.65-.1 1.99-.81 2.27-1.6.28-.78.28-1.45.2-1.6-.09-.14-.31-.22-.65-.39Z" />
      </svg>
    </a>
  );
}
