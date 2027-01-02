import { HeaderNav } from "./header-nav";
import { StorefrontHeaderControls } from "./storefront-header-controls";
import { getPublishedProductFilterOptions } from "@/features/catalog/catalog-queries";
import { StorefrontBrandLogo } from "@/features/storefront/storefront-brand-logo";
import { getPublicStorefrontSettings } from "@/features/storefront/storefront-settings";

export async function SiteHeader() {
  const [settings, productFilters] = await Promise.all([
    getPublicStorefrontSettings(),
    getPublishedProductFilterOptions(),
  ]);
  const headerNavigation = settings.headerNavigation;
  const categories = productFilters?.categories ?? [];

  return (
    <>
      {/* From 640px: the page content's 20px gutter + container, so the logo
          and icons line up with the content edges (they sat 44-64px inside
          them from 1280px). */}
      <header className="border-b border-border/60 bg-card sm:px-5">
        <div className="container mx-auto grid grid-cols-3 items-center px-4 sm:px-0 xl:grid-cols-[1fr_auto_1fr] xl:gap-8">
          <StorefrontHeaderControls
            categories={categories}
            headerNavigation={headerNavigation}
            siteName={settings.siteName}
            supportPhone={settings.supportPhone}
          />

          {headerNavigation.length > 0 && (
            <HeaderNav
              categories={categories}
              headerNavigation={headerNavigation}
            />
          )}

          {/* Only as wide as the logo: a full-width cell sat on top of the
              search button on small phones and took its taps. */}
          <div className="col-start-2 row-start-1 flex h-14 items-center justify-center justify-self-center xl:col-start-1 xl:h-16 xl:justify-start xl:justify-self-start">
            <StorefrontBrandLogo
              imageClassName="h-10 max-w-40 xl:h-11 xl:max-w-48"
              logo={settings.logo}
              loading="eager"
              siteName={settings.siteName}
            />
          </div>
        </div>
      </header>
    </>
  );
}
