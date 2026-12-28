"use client";

import type { ReactNode } from "react";
import { sendContactClickEvent } from "./gtm-ecommerce";

export function ContactLink({
  channel,
  location,
  href,
  className,
  children,
}: {
  channel: "whatsapp" | "messenger" | "phone";
  location: string;
  href: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      className={className}
      href={href}
      onClick={() => sendContactClickEvent({ channel, location })}
    >
      {children}
    </a>
  );
}
