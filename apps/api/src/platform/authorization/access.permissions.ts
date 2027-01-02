import {
  PermissionSchema,
  RoleSchema,
  type Permission,
  type Role,
} from "@lkfashionmart/contracts";

// Explicit grants, with no role hierarchy or wildcard administrator bypass.
export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  superadmin: [
    "access.read_self",
    "access.read",
    "access.manage",
    "audit.read",
    "catalog.manage",
    "catalog.categories.manage",
    "inventory.manage",
    "orders.manage",
    "reviews.manage",
    "whatsapp.manage",
    "checkout_drafts.manage",
    "delivery.tariff.manage",
    "storefront.settings.manage",
  ],
  admin: [
    "access.read_self",
    "access.read",
    "catalog.manage",
    "catalog.categories.manage",
    "inventory.manage",
    "orders.manage",
    "reviews.manage",
    "whatsapp.manage",
    "checkout_drafts.manage",
    "delivery.tariff.manage",
    "storefront.settings.manage",
  ],
  staff: [
    "access.read_self",
    "catalog.manage",
    "inventory.manage",
    "orders.manage",
    "reviews.manage",
    "whatsapp.manage",
    "checkout_drafts.manage",
  ],
  catalog_editor: [
    "access.read_self",
    "catalog.manage",
    "inventory.manage",
    "reviews.manage",
  ],
  order_operator: [
    "access.read_self",
    "orders.manage",
    "reviews.manage",
    "whatsapp.manage",
    "checkout_drafts.manage",
  ],
  moderator: ["access.read_self", "reviews.manage"],
  customer: ["access.read_self"],
};

export function permissionsForRoles(roles: readonly Role[]): Permission[] {
  return PermissionSchema.options.filter((permission) =>
    roles.some((role) => ROLE_PERMISSIONS[role]?.includes(permission)),
  );
}

export function accessCatalog() {
  return RoleSchema.options.map((role) => ({
    role,
    permissions: [...ROLE_PERMISSIONS[role]],
  }));
}
