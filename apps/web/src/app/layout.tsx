import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { Bricolage_Grotesque, Geist_Mono } from "next/font/google";
import "./globals.css";
import { getStorefrontMetadataDefaults } from "@/features/storefront/storefront-metadata";
import { getStorefrontOrigin } from "@/lib/storefront-origin";

const bricolageGrotesque = Bricolage_Grotesque({
  variable: "--font-bricolage-grotesque",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

// Mono is only used by admin tables and the cookie policy, so it must
// not preload (and compete with the LCP image) on storefront pages.
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});

export async function generateViewport(): Promise<Viewport> {
  const { settings } = await getStorefrontMetadataDefaults();
  return { themeColor: settings.backgroundColor };
}

export async function generateMetadata(): Promise<Metadata> {
  const { settings, title, description, keywords, image } =
    await getStorefrontMetadataDefaults();
  return {
    metadataBase: new URL(getStorefrontOrigin()),
    title: {
      default: title,
      template: `${settings.siteName} | %s`,
    },
    description,
    keywords,
    robots: {
      // No explicit index/follow: that is the default, and stating it
      // here emitted a conflicting "index, follow" meta beside the
      // automatic noindex on 404 pages. Allow large image previews in
      // Google Images / Discover instead of the default thumbnail size.
      // Pages that set their own robots (admin, cart, checkout,
      // filtered listings) still override this.
      googleBot: { "max-image-preview": "large" },
    },
    openGraph: {
      type: "website",
      siteName: settings.siteName,
      title,
      description,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await connection();

  return (
    <html
      lang="en"
      className={`${bricolageGrotesque.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-background text-foreground">
        {children}
      </body>
    </html>
  );
}
