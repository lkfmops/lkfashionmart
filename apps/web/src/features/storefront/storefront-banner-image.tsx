import Image from "next/image";
import Link from "next/link";
import type { PublicStorefrontBanners } from "@lkfashionmart/contracts";

export function StorefrontBannerImage({
  banner,
  loading = "eager",
  fetchPriority = "high",
}: {
  banner: PublicStorefrontBanners["banners"][number];
  loading?: "eager" | "lazy";
  fetchPriority?: "high" | "low" | "auto";
}) {
  const image = (
    <picture className="block aspect-[4/5] max-h-[75svh] w-full overflow-hidden bg-muted sm:aspect-[16/7] sm:max-h-[80svh]">
      {banner.mobile && (
        <source
          media="(max-width: 639px)"
          srcSet={banner.mobile.src}
          width={banner.mobile.width}
          height={banner.mobile.height}
        />
      )}
      <Image
        alt={banner.altText}
        className="block h-full w-full object-cover object-[72%_center] sm:object-center"
        fetchPriority={fetchPriority}
        height={banner.desktop.height}
        loading={loading}
        sizes="100vw"
        src={banner.desktop.src}
        unoptimized
        width={banner.desktop.width}
      />
    </picture>
  );

  // A banner without its own link opens the new arrivals, so the hero always
  // leads somewhere; the link is then named for where it goes.
  return (
    <Link
      aria-label={
        banner.href
          ? banner.altText || "View featured promotion"
          : "Shop new arrivals"
      }
      className="group relative block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      href={banner.href ?? "/shop/new"}
    >
      {image}
      <span className="absolute bottom-5 left-5 rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold uppercase tracking-wide text-background shadow-lg transition-transform duration-200 motion-safe:group-hover:scale-105 sm:bottom-8 sm:left-10">
        Shop Now
      </span>
    </Link>
  );
}
