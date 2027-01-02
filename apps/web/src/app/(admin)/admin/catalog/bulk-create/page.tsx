import type { Metadata } from "next";
import Link from "next/link";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { BulkCreateManager } from "@/features/catalog/bulk-create-manager";
import { getManagedCategoryOptions } from "@/features/catalog/catalog-queries";

export const metadata: Metadata = {
  title: "Bulk create",
  description: "Create colour-wise products in bulk from a designs matrix.",
};

export default async function BulkCreatePage() {
  const categoriesResult = await getManagedCategoryOptions();
  if ("kind" in categoriesResult) {
    return (
      <div>
        <AdminPageHeader
          title="Bulk create"
          description="Create colour-wise products in bulk from a designs matrix."
        />
        <p
          className="mt-4 rounded-xl border border-warning/30 bg-warning/10 p-5 text-warning"
          role="alert"
        >
          {categoriesResult.kind === "unauthenticated"
            ? "Sign in with an LK Fashion Mart staff account to bulk create products."
            : categoriesResult.kind === "forbidden"
              ? "Your account does not have permission to manage the catalog."
              : "Bulk create could not be loaded. Please try again."}
        </p>
        <Link
          className="mt-5 inline-flex text-primary underline"
          href="/admin/catalog"
        >
          Back to products
        </Link>
      </div>
    );
  }
  return <BulkCreateManager categoryOptions={categoriesResult.categories} />;
}
