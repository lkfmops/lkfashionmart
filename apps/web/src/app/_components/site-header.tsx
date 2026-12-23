import Link from "next/link";
import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  navigationMenuTriggerStyle,
} from "@/components/ui/navigation-menu";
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

  return (
    <>
      {settings.announcementEnabled && settings.announcementText && (
        <aside
          aria-label="Store announcement"
          className="bg-foreground px-4 py-3 text-center text-xs font-bold text-white uppercase"
        >
          {settings.announcementText}
        </aside>
      )}
      {/* From 640px: the page content's 20px gutter + container, so the logo
          and icons line up with the content edges (they sat 44-64px inside
          them from 1280px). */}
      <header className="bg-card sm:px-5">
        <div className="container mx-auto grid grid-cols-3 items-center px-4 sm:px-0 xl:grid-cols-[1fr_auto_1fr] xl:gap-8">
          <StorefrontHeaderControls
            categories={productFilters?.categories ?? []}
            headerNavigation={headerNavigation}
            siteName={settings.siteName}
            supportPhone={settings.supportPhone}
          />

          {headerNavigation.length > 0 && (
            <nav
              aria-label="Main navigation"
              className="row-start-1 hidden min-w-0 xl:col-start-2 xl:flex xl:justify-center"
            >
              <NavigationMenu className="max-w-none flex-none">
                <NavigationMenuList className="flex-none gap-9">
                  {headerNavigation.map(({ href, label }, index) => (
                    <NavigationMenuItem
                      className="flex-none"
                      key={`link:${index}:${label}:${href}`}
                    >
                      <NavigationMenuLink
                        className={`${navigationMenuTriggerStyle()} h-auto rounded-none bg-transparent px-0 py-2 text-base font-semibold text-foreground uppercase hover:bg-transparent hover:text-primary focus:bg-transparent data-active:bg-transparent`}
                        render={
                          href.startsWith("/") ? (
                            <Link href={href} />
                          ) : (
                            <a
                              href={href}
                              rel="noopener noreferrer"
                              target="_blank"
                            />
                          )
                        }
                      >
                        {label}
                      </NavigationMenuLink>
                    </NavigationMenuItem>
                  ))}
                </NavigationMenuList>
              </NavigationMenu>
            </nav>
          )}

          {/* Only as wide as the logo: a full-width cell sat on top of the
              search button on small phones and took its taps. */}
          <div className="col-start-2 row-start-1 flex h-16 items-center justify-center justify-self-center xl:col-start-1 xl:h-20 xl:justify-start xl:justify-self-start">
            <StorefrontBrandLogo
              imageClassName="h-10 max-w-44 xl:h-12 xl:max-w-56"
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
