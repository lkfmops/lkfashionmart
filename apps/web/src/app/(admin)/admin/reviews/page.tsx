import type { Metadata } from "next";
import Link from "next/link";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { ReviewsManager } from "@/features/reviews/reviews-manager";
import {
  getManagedReviews,
  parseReviewsPageQuery,
  type ReviewsPageSearchParams,
} from "@/features/reviews/reviews-queries";

export const metadata: Metadata = {
  title: "Reviews",
  description: "Moderate verified-purchase product reviews.",
};

export default async function AdminReviewsPage({
  searchParams,
}: {
  searchParams: Promise<ReviewsPageSearchParams>;
}) {
  const query = parseReviewsPageQuery(await searchParams);
  const result = await getManagedReviews(query);
  if (!("page" in result)) {
    const title =
      result.kind === "unauthenticated"
        ? "Sign in to continue"
        : result.kind === "forbidden"
          ? "Review access required"
          : "Reviews unavailable";
    return (
      <div>
        <AdminPageHeader
          title="Reviews"
          description="Moderate verified-purchase product reviews."
        />
        <Card className="mt-6" role="alert">
          <CardHeader>
            <h2 className="font-heading text-xl font-semibold">{title}</h2>
            <CardDescription>
              {result.kind === "unauthenticated"
                ? "Sign in with an LK Fashion Mart staff account to moderate reviews."
                : result.kind === "forbidden"
                  ? "Your account cannot moderate reviews."
                  : "Reviews could not be loaded. Try again shortly."}
            </CardDescription>
          </CardHeader>
          {result.kind !== "unauthenticated" && (
            <CardContent>
              <Button
                nativeButton={false}
                render={<Link href="/admin/reviews" />}
              >
                Try again
              </Button>
            </CardContent>
          )}
        </Card>
      </div>
    );
  }
  return <ReviewsManager initialPage={result.page} query={query} />;
}
