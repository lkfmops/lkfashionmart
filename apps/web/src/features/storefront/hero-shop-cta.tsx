import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

/**
 * The homepage's shopping call to action, set directly above the managed hero
 * image. Banner images are uploaded artwork of any shape and may carry no
 * button of their own; placed above them, the call to action is in the first
 * view on any screen whatever the banner's height, never covers its artwork,
 * and is not moved when the banner streams in. It also shows when no banner
 * is published.
 */
export function HeroShopCta({ siteName }: { siteName: string }) {
  return (
    <nav
      aria-label="Start shopping"
      className="border-b border-border bg-background px-5 py-3 sm:py-4"
    >
      <div className="container mx-auto flex flex-col items-center gap-2.5 sm:flex-row sm:justify-between sm:gap-6">
        <p className="text-center text-xs text-muted-foreground sm:text-left sm:text-base">
          <span className="hidden font-medium text-foreground sm:inline">
            {siteName} &middot;{" "}
          </span>
          Cash on delivery &middot; We deliver within Bangladesh
        </p>
        <div className="grid w-full grid-cols-[1fr_auto] gap-3 sm:flex sm:w-auto">
          <Link
            className={buttonVariants({
              className: "h-12 px-4 text-sm sm:min-w-52 sm:px-6 sm:text-base",
            })}
            href="/shop/new"
          >
            Shop New Arrivals
            <ArrowRight aria-hidden="true" />
          </Link>
          <Link
            className={buttonVariants({
              variant: "outline",
              className:
                "h-12 border-foreground/30 px-4 text-sm sm:px-6 sm:text-base",
            })}
            href="/shop"
          >
            Shop All
          </Link>
        </div>
      </div>
    </nav>
  );
}
