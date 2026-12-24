import {
  StorefrontHeaderNavigationItemSchema,
  type StorefrontOpeningHours,
  StorefrontFooterLinkGroupsSchema,
  StorefrontSettingsUpdateSchema,
  type StorefrontSettings,
  type StorefrontSettingsUpdate,
  type StorefrontAnnouncementMode,
  type StorefrontAnnouncementTheme,
  type StorefrontSocialLinks,
} from "@lkfashionmart/contracts";
import { z } from "zod";

export const socialFields = [
  ["instagram", "Instagram URL"],
  ["facebook", "Facebook URL"],
  ["tiktok", "TikTok URL"],
  ["youtube", "YouTube URL"],
  ["x", "X URL"],
  ["linkedin", "LinkedIn URL"],
] as const satisfies ReadonlyArray<
  readonly [keyof StorefrontSocialLinks, string]
>;

const WEEK_DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;
type WeekDay = (typeof WEEK_DAYS)[number];

/**
 * Opening hours are edited as one line per schedule, e.g.
 * "Saturday-Thursday 10:00-21:00" or "Friday,Saturday 10:00-14:00".
 * Stored structured so JSON-LD and trust pages share one source.
 */
export function parseOpeningHoursText(
  text: string,
): StorefrontOpeningHours | null {
  const lines = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const result: StorefrontOpeningHours = [];
  for (const line of lines) {
    const match = line.match(
      /^(.+?)\s+([0-9]{2}:[0-9]{2})-([0-9]{2}:[0-9]{2})$/,
    );
    if (!match) return null;
    const [, daysText, opens, closes] = match;
    if (!daysText || !opens || !closes) return null;
    const days: WeekDay[] = [];
    for (const part of daysText.split(",").map((part) => part.trim())) {
      const range = part.split("-").map((part) => part.trim());
      if (range.length === 1 && WEEK_DAYS.includes(range[0] as WeekDay)) {
        days.push(range[0] as WeekDay);
      } else if (
        range.length === 2 &&
        WEEK_DAYS.includes(range[0] as WeekDay) &&
        WEEK_DAYS.includes(range[1] as WeekDay)
      ) {
        let index = WEEK_DAYS.indexOf(range[0] as WeekDay);
        for (;;) {
          const day = WEEK_DAYS[index];
          if (!day) return null;
          days.push(day);
          if (day === range[1]) break;
          index = (index + 1) % WEEK_DAYS.length;
        }
      } else {
        return null;
      }
    }
    result.push({
      dayOfWeek: [...new Set(days)],
      opens,
      closes,
    });
  }
  return result;
}

export function formatOpeningHoursText(
  openingHours: StorefrontOpeningHours,
): string {
  return openingHours
    .map(
      ({ dayOfWeek, opens, closes }) =>
        `${dayOfWeek.join(",")} ${opens}-${closes}`,
    )
    .join("\n");
}

/** Schedule inputs are Asia/Dhaka wall time (UTC+6, no DST). */
export function dhakaLocalToIso(value: string): string | null {
  if (!value) return null;
  const withSeconds = value.length === 16 ? `${value}:00` : value;
  const date = new Date(`${withSeconds}+06:00`);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

export function isoToDhakaLocal(value: string | null): string {
  if (!value) return "";
  return new Date(Date.parse(value) + 6 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 16);
}

const storefrontSettingsDraftSchema = z.strictObject({
  siteName: z.string(),
  brandShortName: z.string(),
  brandTagline: z.string(),
  openingHoursText: z.string(),
  brandColor: z.string(),
  backgroundColor: z.string(),
  seoTitle: z.string(),
  seoDescription: z.string(),
  socialImageAlt: z.string(),
  announcementEnabled: z.boolean(),
  announcementText: z.string(),
  announcementCtaLabel: z.string(),
  announcementCtaUrl: z.string(),
  announcementTheme: z.enum(["black", "burgundy", "white"]),
  announcementMode: z.enum(["static", "marquee"]),
  announcementStartsAt: z.string(),
  announcementEndsAt: z.string(),
  supportPhone: z.string(),
  supportEmail: z.string(),
  businessAddress: z.string(),
  socialLinks: z.strictObject({
    instagram: z.string(),
    facebook: z.string(),
    tiktok: z.string(),
    youtube: z.string(),
    x: z.string(),
    linkedin: z.string(),
  }),
  footerDescription: z.string(),
  footerLinkGroups: z.strictObject({
    about: z.array(z.strictObject({ label: z.string(), href: z.string() })),
    policies: z.array(z.strictObject({ label: z.string(), href: z.string() })),
  }),
  footerCategoryIds: z.array(z.uuid()),
  homepageCategoriesEnabled: z.boolean(),
  homepageCategoryIds: z.array(z.uuid()),
  headerNavigation: StorefrontHeaderNavigationItemSchema.array(),
  expectedVersion: z.number().int().positive(),
});

export type StorefrontSettingsDraft = z.input<
  typeof storefrontSettingsDraftSchema
>;

function toStorefrontSettingsUpdate(
  values: StorefrontSettingsDraft,
): StorefrontSettingsUpdate {
  const socialLinks = Object.fromEntries(
    socialFields.map(([key]) => [key, values.socialLinks[key].trim() || null]),
  ) as StorefrontSocialLinks;

  const footerLinkGroups = StorefrontFooterLinkGroupsSchema.parse({
    about: values.footerLinkGroups.about.map(({ label, href }) => ({
      label: label.trim(),
      href: href.trim(),
    })),
    policies: values.footerLinkGroups.policies.map(({ label, href }) => ({
      label: label.trim(),
      href: href.trim(),
    })),
  });

  return {
    siteName: values.siteName,
    brandShortName: values.brandShortName.trim() || null,
    brandTagline: values.brandTagline.trim() || null,
    // Invalid lines are reported by the form schema below; never save [] silently.
    openingHours: parseOpeningHoursText(values.openingHoursText) ?? [],

    brandColor: values.brandColor.trim(),
    backgroundColor: values.backgroundColor.trim(),
    seoTitle: values.seoTitle.trim() || null,
    seoDescription: values.seoDescription.trim() || null,
    announcementEnabled: values.announcementEnabled,
    announcementText: values.announcementText.trim() || null,
    announcementCtaLabel: values.announcementCtaLabel.trim() || null,
    announcementCtaUrl: values.announcementCtaUrl.trim() || null,
    announcementTheme: values.announcementTheme as StorefrontAnnouncementTheme,
    announcementMode: values.announcementMode as StorefrontAnnouncementMode,
    announcementStartsAt: dhakaLocalToIso(values.announcementStartsAt),
    announcementEndsAt: dhakaLocalToIso(values.announcementEndsAt),
    supportPhone: values.supportPhone.trim() || null,
    supportEmail: values.supportEmail.trim() || null,
    businessAddress: values.businessAddress.trim() || null,
    socialImageAlt: values.socialImageAlt.trim() || null,
    socialLinks,
    headerNavigation: values.headerNavigation,
    footerDescription: values.footerDescription.trim() || null,
    footerLinkGroups,
    footerCategoryIds: values.footerCategoryIds,
    homepageCategoriesEnabled: values.homepageCategoriesEnabled,
    homepageCategoryIds: values.homepageCategoryIds,
    expectedVersion: values.expectedVersion,
  };
}

export const storefrontSettingsFormSchema = storefrontSettingsDraftSchema
  .superRefine((values, context) => {
    if (parseOpeningHoursText(values.openingHoursText) === null) {
      context.addIssue({
        code: "custom",
        path: ["openingHoursText"],
        message:
          "Use one line per schedule, e.g. Saturday-Thursday 10:00-21:00.",
      });
      return;
    }
    const validation = StorefrontSettingsUpdateSchema.safeParse(
      toStorefrontSettingsUpdate(values),
    );
    if (validation.success) return;

    for (const issue of validation.error.issues) {
      context.addIssue({
        code: "custom",
        path: issue.path,
        message: issue.message,
      });
    }
  })
  .transform(toStorefrontSettingsUpdate);

export type StorefrontSettingsFormValues = z.output<
  typeof storefrontSettingsFormSchema
>;

export function toStorefrontSettingsDraft(
  settings: StorefrontSettings,
): StorefrontSettingsDraft {
  return {
    siteName: settings.siteName,
    brandShortName: settings.brandShortName ?? "",
    brandTagline: settings.brandTagline ?? "",
    openingHoursText: formatOpeningHoursText(settings.openingHours),
    brandColor: settings.brandColor,
    backgroundColor: settings.backgroundColor,
    seoTitle: settings.seoTitle ?? "",
    seoDescription: settings.seoDescription ?? "",
    socialImageAlt: settings.socialImageAlt ?? "",
    announcementEnabled: settings.announcementEnabled,
    announcementText: settings.announcementText ?? "",
    announcementCtaLabel: settings.announcementCtaLabel ?? "",
    announcementCtaUrl: settings.announcementCtaUrl ?? "",
    announcementTheme: settings.announcementTheme,
    announcementMode: settings.announcementMode,
    announcementStartsAt: isoToDhakaLocal(settings.announcementStartsAt),
    announcementEndsAt: isoToDhakaLocal(settings.announcementEndsAt),
    supportPhone: settings.supportPhone ?? "",
    supportEmail: settings.supportEmail ?? "",
    businessAddress: settings.businessAddress ?? "",
    socialLinks: {
      instagram: settings.socialLinks.instagram ?? "",
      facebook: settings.socialLinks.facebook ?? "",
      tiktok: settings.socialLinks.tiktok ?? "",
      youtube: settings.socialLinks.youtube ?? "",
      x: settings.socialLinks.x ?? "",
      linkedin: settings.socialLinks.linkedin ?? "",
    },
    footerDescription: settings.footerDescription ?? "",
    footerLinkGroups: settings.footerLinkGroups,
    footerCategoryIds: settings.footerCategoryIds,
    homepageCategoriesEnabled: settings.homepageCategoriesEnabled,
    homepageCategoryIds: settings.homepageCategoryIds,
    headerNavigation: settings.headerNavigation,
    expectedVersion: settings.version,
  };
}
