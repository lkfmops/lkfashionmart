"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { cn } from "cn";
import { Menu, Phone, Search, Truck, UserRound } from "lucide-react";
import type {
  CatalogCategoryOption,
  PublicStorefrontSettings,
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
import { CartSheet } from "@/features/cart/cart-sheet";
import { StorefrontSearchBar } from "@/features/catalog/storefront-search-bar";

type StorefrontHeaderControlsProps = {
  categories: CatalogCategoryOption[];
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
              "col-start-1 row-start-1 size-11 justify-self-start xl:hidden",
            size: "icon",
            variant: "ghost",
          })}
        >
          <Menu aria-hidden="true" className="size-6" />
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
              {headerNavigation.map(({ href, label }, index) => (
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
                </li>
              ))}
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
                render={<a href={`tel:${supportPhone}`} />}
              >
                <Phone aria-hidden="true" className="size-4" />
                Call Us: {supportPhone}
              </SheetClose>
            )}
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <div className="col-start-3 row-start-1 flex items-center justify-self-end gap-1 lg:gap-3">
        <Link
          className={cn(
            buttonVariants({ variant: "ghost" }),
            "hidden h-11 gap-2 px-3 xl:inline-flex",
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
          className="size-11"
          onClick={() => setSearchOpen((open) => !open)}
          size="icon"
          type="button"
          variant="ghost"
        >
          <Search aria-hidden="true" className="size-7" />
        </Button>
        <Link
          aria-label="Account"
          className={buttonVariants({
            className: "size-11",
            size: "icon",
            variant: "ghost",
          })}
          href="/account"
        >
          <UserRound aria-hidden="true" className="size-7" />
        </Link>
        <CartSheet />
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
