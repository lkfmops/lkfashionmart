import type { CatalogPublishedCategoryOption } from "@lkfashionmart/contracts";
import { Heading } from "@/components/ui/heading";
import { HomepageCategoryGrid } from "./homepage-category-grid";

export function HomepageCategorySection({
  categories,
}: {
  categories: CatalogPublishedCategoryOption[];
}) {
  if (categories.length === 0) return null;

  return (
    <section
      aria-labelledby="homepage-categories-title"
      className="pb-8 sm:pb-12"
    >
      <Heading
        as="h2"
        className="mb-4 sm:mb-8"
        id="homepage-categories-title"
        variant="section"
      >
        Shop by Category
      </Heading>
      <HomepageCategoryGrid categories={categories} />
    </section>
  );
}
