import type { ProductReviews } from "@lkfashionmart/contracts";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/date-time";
import { ReviewStars } from "./review-stars";

export function ProductReviewSummary({
  reviews,
}: {
  reviews: ProductReviews | null;
}) {
  if (!reviews || reviews.summary.reviewCount === 0) return null;
  const { averageRating, reviewCount } = reviews.summary;
  return (
    <a
      className="mt-2 inline-flex items-center gap-2 text-sm text-muted-foreground underline-offset-4 hover:underline"
      href="#reviews"
    >
      <ReviewStars rating={averageRating} />
      <span>
        {averageRating.toFixed(1)} · {reviewCount}{" "}
        {reviewCount === 1 ? "review" : "reviews"}
      </span>
    </a>
  );
}

export function ProductReviewsSection({
  reviews,
  siteName,
}: {
  reviews: ProductReviews | null;
  siteName: string;
}) {
  if (!reviews || reviews.summary.reviewCount === 0) {
    return (
      <section
        aria-labelledby="reviews-heading"
        className="border-t border-border pt-8"
        id="reviews"
      >
        <h2 className="text-xl font-semibold" id="reviews-heading">
          Customer reviews
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          No verified reviews yet for this product. Reviews here come only from
          customers after delivery — no paid or copied reviews.{" "}
          <Link className="underline underline-offset-4" href="/review-policy">
            Review policy
          </Link>
        </p>
        <p className="mt-1 text-sm text-muted-foreground" lang="bn">
          এখনো কোনো যাচাই করা রিভিউ নেই। ডেলিভারির পর ক্রেতাদের রিভিউই এখানে
          প্রকাশ করা হয়।
        </p>
      </section>
    );
  }
  const { summary } = reviews;
  return (
    <section
      aria-labelledby="reviews-heading"
      className="border-t border-border pt-8"
      id="reviews"
    >
      <h2 className="text-xl font-semibold" id="reviews-heading">
        Customer reviews
      </h2>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <span className="text-3xl font-semibold">
          {summary.averageRating.toFixed(1)}
        </span>
        <ReviewStars className="size-5" rating={summary.averageRating} />
        <span className="text-sm text-muted-foreground">
          {summary.reviewCount}{" "}
          {summary.reviewCount === 1 ? "verified review" : "verified reviews"}
        </span>
      </div>
      {summary.reviewCount >= 5 && (
        <dl className="mt-4 max-w-sm space-y-1">
          {([5, 4, 3, 2, 1] as const).map((stars) => {
            const value = summary.distribution[String(stars) as "1"];
            return (
              <div className="flex items-center gap-2 text-xs" key={stars}>
                <dt className="w-8">{stars}★</dt>
                <dd className="h-2 flex-1 overflow-hidden rounded bg-muted">
                  <span
                    className="block h-full bg-amber-500"
                    style={{
                      width: `${summary.reviewCount ? (value / summary.reviewCount) * 100 : 0}%`,
                    }}
                  />
                </dd>
                <dd className="w-8 text-right text-muted-foreground">
                  {value}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      {summary.fitSummary && (
        <p className="mt-3 text-sm text-muted-foreground">
          Fit from {summary.fitSummary.total} verified buyers:{" "}
          {summary.fitSummary.trueToSize} true to size,{" "}
          {summary.fitSummary.small} small, {summary.fitSummary.large} large.
        </p>
      )}
      <ul className="mt-6 space-y-6">
        {reviews.reviews.map((review) => (
          <li className="border-b border-border pb-6" key={review.id}>
            <div className="flex flex-wrap items-center gap-2">
              <ReviewStars rating={review.rating} />
              <span className="text-sm font-medium">{review.authorName}</span>
              <Badge variant="secondary">Verified purchase</Badge>
              <span className="text-xs text-muted-foreground">
                {review.color} · {review.sizeLabel}
                {review.fit
                  ? ` · Fit: ${review.fit === "true_to_size" ? "true to size" : review.fit}`
                  : ""}
                {review.childAgeYears !== null
                  ? ` · Child age ${review.childAgeYears}`
                  : ""}{" "}
                · {formatDateTime(review.publishedAt)}
              </span>
            </div>
            <p className="mt-2 text-sm leading-6 whitespace-pre-wrap">
              {review.comment}
            </p>
            {review.merchantReply && (
              <div className="mt-3 rounded-lg bg-muted/60 p-3 text-sm">
                <p className="font-medium">{siteName} replied</p>
                <p className="mt-1 leading-6 whitespace-pre-wrap text-muted-foreground">
                  {review.merchantReply}
                </p>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
