import type { PublicStorefrontSettings } from "@lkfashionmart/contracts";

/**
 * Schedule check kept outside the layout component so rendering stays pure
 * (react-hooks/purity forbids Date.now() during render).
 */
export function isAnnouncementVisible(
  settings: Pick<
    PublicStorefrontSettings,
    | "announcementEnabled"
    | "announcementText"
    | "announcementStartsAt"
    | "announcementEndsAt"
  >,
  now: number = Date.now(),
): boolean {
  return Boolean(
    settings.announcementEnabled &&
    settings.announcementText &&
    (!settings.announcementStartsAt ||
      Date.parse(settings.announcementStartsAt) <= now) &&
    (!settings.announcementEndsAt ||
      Date.parse(settings.announcementEndsAt) > now),
  );
}
