import { z } from "zod";

export const DeliveryZoneSchema = z.enum([
  "inside_dhaka",
  "suburban",
  "outside_dhaka",
]);
export type DeliveryZone = z.infer<typeof DeliveryZoneSchema>;

export const DeliveryZoneFeesSchema = z.strictObject({
  insideDhakaBdt: z.number().int().min(1).max(2_147_483_647),
  suburbanBdt: z.number().int().min(1).max(2_147_483_647),
  outsideDhakaBdt: z.number().int().min(1).max(2_147_483_647),
});
export type DeliveryZoneFees = z.infer<typeof DeliveryZoneFeesSchema>;

/** Estimated days from order confirmation to delivery for one zone. */
export const DeliveryEstimateSchema = z
  .strictObject({
    minDays: z.number().int().min(0).max(30),
    maxDays: z.number().int().min(0).max(30),
  })
  .refine(({ minDays, maxDays }) => minDays <= maxDays, {
    message: "Minimum delivery days cannot exceed maximum delivery days.",
  });
export type DeliveryEstimate = z.infer<typeof DeliveryEstimateSchema>;

/**
 * Per-zone estimates. A zone stays null until the owner confirms its
 * timeframe in admin; unpublished zones are never stated to customers.
 */
export const DeliveryZoneEstimatesSchema = z.strictObject({
  insideDhaka: DeliveryEstimateSchema.nullable(),
  suburban: DeliveryEstimateSchema.nullable(),
  outsideDhaka: DeliveryEstimateSchema.nullable(),
});
export type DeliveryZoneEstimates = z.infer<typeof DeliveryZoneEstimatesSchema>;

/** Customer-facing zone rates/estimates from the active tariff. */
export const PublicDeliveryTariffSchema = z.strictObject({
  zones: z.array(
    z.strictObject({
      zone: DeliveryZoneSchema,
      feeBdt: z.number().int().min(1).max(2_147_483_647),
      estimate: DeliveryEstimateSchema.nullable(),
    }),
  ),
});
export type PublicDeliveryTariff = z.infer<typeof PublicDeliveryTariffSchema>;

export const DeliveryAreaRuleSchema = z.strictObject({
  locationId: z.uuid(),
  level: z.enum(["district", "upazila"]),
  zone: DeliveryZoneSchema,
});
export type DeliveryAreaRule = z.infer<typeof DeliveryAreaRuleSchema>;

const DeliveryTariffPlanBaseSchema = {
  version: z.string().min(1).max(80),
  effectiveFrom: z.iso.date(),
};

export const DeliveryTariffPlanSchema = z.discriminatedUnion("pricingModel", [
  z.strictObject({
    ...DeliveryTariffPlanBaseSchema,
    geographyVersion: z.null(),
    pricingModel: z.literal("district"),
    fees: z.null(),
    estimates: z.null(),
    areaRules: z.array(DeliveryAreaRuleSchema).length(0),
  }),
  z.strictObject({
    ...DeliveryTariffPlanBaseSchema,
    geographyVersion: z.string().min(1).max(80),
    pricingModel: z.literal("zones"),
    fees: DeliveryZoneFeesSchema,
    estimates: DeliveryZoneEstimatesSchema,
    areaRules: z.array(DeliveryAreaRuleSchema),
  }),
]);
export type DeliveryTariffPlan = z.infer<typeof DeliveryTariffPlanSchema>;

export const DeliveryTariffConfigurationSchema = z.discriminatedUnion(
  "pricingModel",
  [
    z.strictObject({
      pricingModel: z.literal("district"),
      fees: z.null(),
      estimates: z.null(),
      areaRules: z.array(DeliveryAreaRuleSchema).length(0),
    }),
    z.strictObject({
      pricingModel: z.literal("zones"),
      fees: DeliveryZoneFeesSchema,
      estimates: DeliveryZoneEstimatesSchema,
      areaRules: z.array(DeliveryAreaRuleSchema),
    }),
  ],
);
export type DeliveryTariffConfiguration = z.infer<
  typeof DeliveryTariffConfigurationSchema
>;

export const DeliveryTariffManagementSchema = z.strictObject({
  current: DeliveryTariffConfigurationSchema,
  geographyVersion: z.string().min(1).max(80),
});
export type DeliveryTariffManagement = z.infer<
  typeof DeliveryTariffManagementSchema
>;

export const DeliveryTariffUpdateSchema = z
  .strictObject({
    geographyVersion: z.string().min(1).max(80),
    fees: DeliveryZoneFeesSchema,
    estimates: DeliveryZoneEstimatesSchema,
    areaRules: z.array(DeliveryAreaRuleSchema),
    reason: z.string().trim().min(3).max(500),
  })
  .superRefine((value, context) => {
    const locations = new Set<string>();
    value.areaRules.forEach((rule, index) => {
      if (locations.has(rule.locationId)) {
        context.addIssue({
          code: "custom",
          path: ["areaRules", index, "locationId"],
          message: "Each location can have one delivery zone.",
        });
      }
      locations.add(rule.locationId);
    });
  });
export type DeliveryTariffUpdate = z.infer<typeof DeliveryTariffUpdateSchema>;

export * from "./pathao.js";
