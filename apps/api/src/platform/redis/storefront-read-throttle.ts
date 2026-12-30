import { Throttle, minutes } from "@nestjs/throttler";

export const STOREFRONT_READ_LIMIT_PER_MINUTE = 600;

/**
 * Limit for the reads behind storefront pages, where many shoppers share one
 * address: the web server's cached data reads all come from its own address,
 * and mobile carriers put many browsers loading images behind one.
 */
export const StorefrontReadThrottle = () =>
  Throttle({
    default: { limit: STOREFRONT_READ_LIMIT_PER_MINUTE, ttl: minutes(1) },
  });
