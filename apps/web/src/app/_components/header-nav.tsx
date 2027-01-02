"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import {
  navSubcategoryOptions,
  type CatalogPublishedCategoryOption,
  type PublicStorefrontSettings,
} from "@lkfashionmart/contracts";
import { navigationMenuTriggerStyle } from "@/components/ui/navigation-menu";

/**
 * Desktop header navigation. A nav item that links to a category with
 * stocked subcategories gets a disclosure dropdown (WAI-APG disclosure
 * navigation pattern): the label stays a plain link to the category
 * page, and a separate chevron button with aria-haspopup/aria-expanded
 * toggles the subcategory list. Hovering or focusing the item opens it,
 * Esc closes it and returns focus to the chevron, and focus leaving the
 * item closes it — so it is never hover-only. On touch, tapping the
 * label navigates and tapping the chevron toggles. Leaf items render
 * exactly as before, with no dropdown.
 */
export function HeaderNav({
  categories,
  headerNavigation,
}: {
  categories: CatalogPublishedCategoryOption[];
  headerNavigation: PublicStorefrontSettings["headerNavigation"];
}) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const chevronRefs = useRef(new Map<string, HTMLButtonElement>());
  const menuId = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  // Esc closes even when the dropdown was opened by hover and focus is
  // elsewhere on the page.
  useEffect(() => {
    if (!openKey) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenKey(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [openKey]);

  return (
    <nav
      aria-label="Main navigation"
      className="row-start-1 hidden min-w-0 xl:col-start-2 xl:flex xl:justify-center"
    >
      <ul className="flex list-none items-center gap-8">
        {headerNavigation.map(({ href, label }, index) => {
          const key = `link:${index}:${label}:${href}`;
          const subcategories = navSubcategoryOptions(categories, href);
          const open = openKey === key;
          const linkClassName = `${navigationMenuTriggerStyle()} h-auto rounded-none bg-transparent px-0 py-1.5 text-sm font-semibold text-foreground uppercase hover:bg-transparent hover:text-primary focus:bg-transparent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none`;
          const link = href.startsWith("/") ? (
            <Link
              className={linkClassName}
              href={href}
              onFocus={() => subcategories.length > 0 && setOpenKey(key)}
            >
              {label}
            </Link>
          ) : (
            <a
              className={linkClassName}
              href={href}
              rel="noopener noreferrer"
              target="_blank"
            >
              {label}
            </a>
          );
          if (subcategories.length === 0) {
            return (
              <li className="flex-none" key={key}>
                {link}
              </li>
            );
          }
          const dropdownId = `${menuId}-${index}`;
          return (
            <li
              className="relative flex-none"
              key={key}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) {
                  setOpenKey((current) => (current === key ? null : current));
                }
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape" && open) {
                  setOpenKey(null);
                  chevronRefs.current.get(key)?.focus();
                }
              }}
              onMouseEnter={() => setOpenKey(key)}
              onMouseLeave={() =>
                setOpenKey((current) => (current === key ? null : current))
              }
            >
              <span className="inline-flex items-center">
                {link}
                <button
                  aria-controls={dropdownId}
                  aria-expanded={open}
                  aria-haspopup="true"
                  aria-label={`${label} subcategories`}
                  className="inline-flex size-6 items-center justify-center rounded-md text-foreground hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  onClick={() => setOpenKey(open ? null : key)}
                  ref={(element) => {
                    if (element) chevronRefs.current.set(key, element);
                    else chevronRefs.current.delete(key);
                  }}
                  type="button"
                >
                  <ChevronDown
                    aria-hidden="true"
                    className={`size-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
                  />
                </button>
              </span>
              {open && (
                <div
                  className="absolute top-full left-1/2 z-50 w-56 -translate-x-1/2 pt-2"
                  id={dropdownId}
                >
                  <ul className="list-none rounded-lg bg-popover p-1.5 text-popover-foreground shadow ring-1 ring-foreground/10">
                    {subcategories.map((subcategory) => (
                      <li key={subcategory.id}>
                        <Link
                          className="flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm font-medium hover:bg-muted hover:text-primary focus:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                          href={`/shop/categories/${subcategory.slug}`}
                          onClick={() => setOpenKey(null)}
                        >
                          {subcategory.name}
                          <span className="text-xs font-normal text-muted-foreground">
                            {subcategory.publishedProductCount}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
