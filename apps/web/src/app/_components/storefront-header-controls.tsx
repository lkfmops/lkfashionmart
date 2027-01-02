"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { cn } from "cn";
import {
  Menu,
  Phone,
  Search,
  ShoppingBag,
  Truck,
  UserRound,
} from "lucide-react";
import dynamic from "next/dynamic";
import {
  navSubcategoryOptions,
  type CatalogPublishedCategoryOption,
  type PublicStorefrontSettings,
} from "@lkfashionmart/contracts";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { sendContactClickEvent } from "@/features/analytics/gtm-ecommerce";
import { useCartSheet, useCartStore } from "@/features/cart/cart-provider";
import { StorefrontSearchBar } from "@/features/catalog/storefront-search-bar";

// The cart sheet (line items, quantity controls, quote links) is only
// needed once a shopper shows cart intent, so its chunk — and the cart
// fetch its mount effect triggers — stays out of every storefront page's
// initial load. The header keeps a same-size trigger (no layout shift);
// hover/focus prefetches by mounting, click opens, and AddToCart opening
// the sheet via context mounts it too.
const CartSheet = dynamic(
  () => import("@/features/cart/cart-sheet").then((mod) => mod.CartSheet),
  { ssr: false },
);

function CartTrigger() {
  const { open, setOpen } = useCartSheet();
  const cart = useCartStore((state) => state.cart);
  const [intent, setIntent] = useState(false);
  const mounted = intent || open;
  const totalQuantity =
    cart.lines.reduce((total, line) => total + line.quantity, 0) +
    cart.combos.reduce((total, combo) => total + combo.quantity, 0);

  return (
    <>
      <button
        aria-haspopup="dialog"
        aria-label={`Open cart, ${totalQuantity} ${totalQuantity === 1 ? "item" : "items"}`}
        className="relative inline-flex size-11 items-center justify-center rounded-lg text-foreground outline-none max-[359px]:size-10 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid"
        onClick={() => {
          setIntent(true);
          setOpen(true);
        }}
        onFocus={() => setIntent(true)}
        onPointerEnter={() => setIntent(true)}
        type="button"
      >
        <ShoppingBag aria-hidden="true" className="size-5" />
        {totalQuantity > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-0.5 right-0.5 inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-xs leading-4 text-primary-foreground"
          >
            {totalQuantity}
          </span>
        )}
      </button>
      {mounted ? <CartSheet showTrigger={false} /> : null}
    </>
  );
}

type StorefrontHeaderControlsProps = {
  categories: CatalogPublishedCategoryOption[];
  headerNavigation: PublicStorefrontSettings["headerNavigation"];
  siteName: string;
  supportPhone: string | null;
};

export function StorefrontHeaderControls({
  categories,
  headerNavigation,
  siteName,
  supportPhone,
}: StorefrontHeaderControlsProps) {
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    if (!searchOpen) return;
    document
      .querySelector<HTMLInputElement>(
        '#storefront-search input[type="search"]',
      )
      ?.focus();
  }, [searchOpen]);

  return (
    <>
      <Sheet>
        <SheetTrigger
          aria-label="Open navigation menu"
          className={buttonVariants({
            className:
              "col-start-1 row-start-1 -ml-2 size-11 justify-self-start xl:hidden",
            size: "icon",
            variant: "ghost",
          })}
        >
          <Menu aria-hidden="true" className="size-5" />
        </SheetTrigger>

        <SheetContent className="gap-0 overflow-y-auto" side="left">
          <SheetHeader className="border-b border-border p-6 pr-14">
            <SheetTitle>Menu</SheetTitle>
            <SheetDescription>
              Browse {siteName} and manage your account.
            </SheetDescription>
          </SheetHeader>

          <nav aria-label="Mobile main navigation" className="p-4">
            <ul className="grid gap-1">
              <li>
                <SheetClose
                  className="flex items-center gap-2 rounded-md px-3 py-3 text-sm font-medium text-foreground hover:bg-muted"
                  nativeButton={false}
                  render={<Link href="/track-order" />}
                >
                  <Truck aria-hidden="true" className="size-4" />
                  Track My Order
                </SheetClose>
              </li>
              {headerNavigation.map(({ href, label }, index) => {
                // Touch has no hover: stocked subcategories are listed
                // under their parent item in the mobile menu.
                const subcategories = navSubcategoryOptions(categories, href);
                return (
                  <li key={`${index}:${label}:${href}`}>
                    <SheetClose
                      className="block rounded-md px-3 py-3 text-sm font-medium text-foreground hover:bg-muted"
                      nativeButton={false}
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
                    </SheetClose>
                    {subcategories.length > 0 && (
                      <ul className="grid gap-1 pb-1 pl-4">
                        {subcategories.map((subcategory) => (
                          <li key={subcategory.id}>
                            <SheetClose
                              className="flex items-center justify-between gap-3 rounded-md px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                              nativeButton={false}
                              render={
                                <Link
                                  href={`/shop/categories/${subcategory.slug}`}
                                />
                              }
                            >
                              {subcategory.name}
                              <span className="text-xs">
                                {subcategory.publishedProductCount}
                              </span>
                            </SheetClose>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </nav>

          <SheetFooter className="items-start border-t border-border p-4">
            <SheetClose
              className="rounded-md px-3 py-2 text-sm font-medium text-foreground hover:bg-muted"
              nativeButton={false}
              render={<Link href="/account" />}
            >
              Log In
            </SheetClose>
            {supportPhone && (
              <SheetClose
                className="inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                nativeButton={false}
                render={
                  <a
                    href={`tel:${supportPhone}`}
                    onClick={() =>
                      sendContactClickEvent({
                        channel: "phone",
                        location: "header_menu",
                      })
                    }
                  />
                }
              >
                <Phone aria-hidden="true" className="size-4" />
                Call Us: {supportPhone}
              </SheetClose>
            )}
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* Phones: no gap, and 40px buttons under 360px, so the three icons
          never run into the centred logo (they overlapped it at 320px). */}
      <div className="col-start-3 row-start-1 -mr-2 flex items-center justify-self-end">
        <Link
          className={cn(
            buttonVariants({ variant: "ghost" }),
            "hidden h-11 gap-2 px-3 text-sm font-semibold xl:inline-flex",
          )}
          href="/track-order"
        >
          <Truck aria-hidden="true" className="size-5" />
          Track My Order
        </Link>
        <Button
          aria-controls="storefront-search"
          aria-expanded={searchOpen}
          aria-label={searchOpen ? "Close search" : "Open search"}
          className="size-11 max-[359px]:size-10"
          onClick={() => setSearchOpen((open) => !open)}
          size="icon"
          type="button"
          variant="ghost"
        >
          <Search aria-hidden="true" className="size-5" />
        </Button>
        <Link
          aria-label="Account"
          className={buttonVariants({
            className: "size-11 max-[359px]:size-10",
            size: "icon",
            variant: "ghost",
          })}
          href="/account"
        >
          <UserRound aria-hidden="true" className="size-5" />
        </Link>
        <CartTrigger />
      </div>

      <div
        className="col-span-3 row-start-2 min-w-0 pb-3"
        hidden={!searchOpen}
        id="storefront-search"
      >
        <div className="mx-auto max-w-2xl">
          <Suspense
            fallback={
              <Skeleton aria-hidden="true" className="h-12 rounded-full" />
            }
          >
            <StorefrontSearchBar categories={categories} className="w-full" />
          </Suspense>
        </div>
      </div>
    </>
  );
}
