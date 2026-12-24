"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ImageIcon } from "lucide-react";
import type { CatalogPublishedCategoryOption } from "@lkfashionmart/contracts";

function CategoryImage({
  category,
}: {
  category: CatalogPublishedCategoryOption;
}) {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <span className="flex size-18 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-muted-foreground sm:size-24">
      {category.image && !imageFailed ? (
        <Image
          alt={`${category.name} category`}
          className="h-full w-full object-contain p-2 mix-blend-multiply transition-transform duration-200 motion-reduce:transition-none motion-safe:group-hover:scale-105"
          height={category.image.height}
          onError={() => setImageFailed(true)}
          src={category.image.src}
          unoptimized
          width={category.image.width}
        />
      ) : (
        <ImageIcon aria-hidden="true" className="size-7" />
      )}
    </span>
  );
}

function productCountLabel(count: number): string {
  return `${count} ${count === 1 ? "product" : "products"}`;
}

export function HomepageCategoryGrid({
  categories,
}: {
  categories: CatalogPublishedCategoryOption[];
}) {
  return (
    // Phones get one swipeable row so products show on the first screen;
    // wider screens keep the wrapped cards.
    <ul className="-mx-5 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden py-1 sm:mx-0 sm:flex-wrap sm:justify-center sm:gap-4 sm:overflow-visible sm:px-0 sm:py-0">
      {categories.map((category) => (
        <li
          className="w-22 shrink-0 snap-start sm:w-[calc((100%_-_2rem)/3)] sm:max-w-[12.5rem] lg:w-[calc((100%_-_3rem)/4)] xl:w-[calc((100%_-_5rem)/6)]"
          key={category.id}
        >
          <Link
            className="group flex h-full flex-col items-center gap-2 rounded-xl text-center transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transition-none sm:min-h-56 sm:justify-center sm:gap-3 sm:border sm:border-border sm:bg-card sm:px-4 sm:py-4 sm:hover:-translate-y-0.5 sm:hover:border-primary/35 sm:hover:bg-muted/30 sm:hover:shadow-sm"
            href={`/shop/categories/${category.slug}`}
          >
            <CategoryImage category={category} />
            <span className="flex min-w-0 flex-col gap-1">
              <span className="line-clamp-2 text-sm font-semibold leading-5 text-foreground sm:text-base">
                {category.name}
              </span>
              <span className="hidden text-sm text-muted-foreground sm:block">
                {productCountLabel(category.publishedProductCount)}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
