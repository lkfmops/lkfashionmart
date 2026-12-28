import type { Metadata } from "next";
import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ReviewSubmitForm } from "@/features/reviews/review-submit-form";
import { getReviewOrderContext } from "@/features/reviews/reviews-queries";

export const metadata: Metadata = {
  title: "Write a review",
  robots: { index: false, follow: false },
};

export default async function OrderReviewPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const context = await getReviewOrderContext(token);
  return (
    <main className="flex-1 px-5 py-10 text-foreground sm:py-16">
      <div className="mx-auto grid w-full max-w-xl gap-6">
        <header className="grid gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">
            <span lang="bn">রিভিউ দিন</span> · Write a review
          </h1>
          <p className="text-sm leading-6 text-muted-foreground">
            {context
              ? `Order ${context.orderReference}. Reviews come from verified LK Fashion Mart purchases.`
              : "Reviews come from verified LK Fashion Mart purchases."}
          </p>
        </header>
        {!context ? (
          <Card>
            <CardHeader>
              <CardTitle>Review link unavailable</CardTitle>
              <CardDescription>
                This review link is invalid or has expired.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-6">
                Please contact us if you need a new link, or{" "}
                <Link className="underline underline-offset-4" href="/shop">
                  continue shopping
                </Link>
                .
              </p>
            </CardContent>
          </Card>
        ) : (
          context.subjects.map((subject) => (
            <Card key={subject.orderLineId}>
              <CardHeader>
                <CardTitle>{subject.productName}</CardTitle>
                <CardDescription>
                  {subject.color} · {subject.sizeLabel}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {subject.alreadyReviewed ? (
                  <p className="text-sm leading-6" role="status">
                    <span lang="bn">ধন্যবাদ</span> — this purchase has already
                    been reviewed.
                  </p>
                ) : (
                  <ReviewSubmitForm
                    context={{
                      state: "valid",
                      productName: subject.productName,
                      productSlug: subject.productSlug,
                      color: subject.color,
                      sizeLabel: subject.sizeLabel,
                      audience: subject.audience,
                    }}
                    orderLineId={subject.orderLineId}
                    token={token}
                  />
                )}
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </main>
  );
}
