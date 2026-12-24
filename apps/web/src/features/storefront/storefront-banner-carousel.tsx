"use client";

import { useEffect, useRef, useState } from "react";
import type { PublicStorefrontBanners } from "@lkfashionmart/contracts";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from "@/components/ui/carousel";
import { StorefrontBannerImage } from "./storefront-banner-image";

const carouselOptions = { align: "start", loop: true } as const;

export function StorefrontBannerCarousel({
  slides,
}: {
  slides: PublicStorefrontBanners["banners"];
}) {
  const [api, setApi] = useState<CarouselApi>();
  const [currentSlide, setCurrentSlide] = useState(0);
  const pausedRef = useRef(false);

  // Embla autoplay: swipe/drag native, advance every 5s, pause on
  // hover/focus/touch and for reduced-motion users. No extra plugin.
  useEffect(() => {
    if (!api || slides.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      if (!pausedRef.current && !document.hidden) api.scrollNext();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [api, slides.length]);

  useEffect(() => {
    if (!api) return;

    const updateCurrentSlide = () => setCurrentSlide(api.selectedScrollSnap());
    updateCurrentSlide();
    api.on("select", updateCurrentSlide);

    return () => {
      api.off("select", updateCurrentSlide);
    };
  }, [api]);

  return (
    <div
      className="w-full"
      onBlur={() => {
        pausedRef.current = false;
      }}
      onFocus={() => {
        pausedRef.current = true;
      }}
      onMouseEnter={() => {
        pausedRef.current = true;
      }}
      onMouseLeave={() => {
        pausedRef.current = false;
      }}
      onTouchEnd={() => {
        pausedRef.current = false;
      }}
      onTouchStart={() => {
        pausedRef.current = true;
      }}
    >
      <Carousel
        className="relative"
        aria-label="Featured promotions"
        opts={carouselOptions}
        setApi={setApi}
      >
        <CarouselContent className="-ml-0">
          {slides.map((banner, index) => (
            <CarouselItem
              aria-label={`Slide ${index + 1} of ${slides.length}`}
              className="pl-0"
              key={`${banner.desktop.id}-${index}`}
            >
              <StorefrontBannerImage
                banner={banner}
                fetchPriority={index === 0 ? "high" : "auto"}
                loading={index === 0 ? "eager" : "lazy"}
              />
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselPrevious
          aria-label="Previous promotion"
          className="left-4 border-0 bg-background/85 text-foreground shadow hover:bg-background"
        />
        <CarouselNext
          aria-label="Next promotion"
          className="right-4 border-0 bg-background/85 text-foreground shadow hover:bg-background"
        />
        <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-2">
          {slides.map((banner, index) => (
            <button
              aria-label={`Go to slide ${index + 1}`}
              className={`size-2 rounded-full transition-colors ${
                index === currentSlide ? "bg-white" : "bg-white/50"
              }`}
              key={`dot-${banner.desktop.id}-${index}`}
              onClick={() => api?.scrollTo(index)}
              type="button"
            />
          ))}
        </div>
        <span aria-atomic="true" aria-live="polite" className="sr-only">
          Slide {currentSlide + 1} of {slides.length}
        </span>
      </Carousel>
    </div>
  );
}
