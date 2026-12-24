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
import { getReviewTokenContext } from "@/features/reviews/reviews-queries";

export const metadata: Metadata = {
  title: "Write a review",
  robots: { index: false, follow: false },
};

export default async function ReviewPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const context = await getReviewTokenContext(token);
  return (
    <main className="flex-1 px-5 py-10 text-foreground sm:py-16">
      <div className="mx-auto grid w-full max-w-xl gap-6">
        <header className="grid gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">
            Write a review
          </h1>
          <p className="text-sm leading-6 text-muted-foreground">
            Reviews come from verified LK Fashion Mart purchases.
          </p>
        </header>
        <Card>
          <CardHeader>
            <CardTitle>
              {context ? context.productName : "Review link unavailable"}
            </CardTitle>
            <CardDescription>
              {context
                ? `${context.color} · ${context.sizeLabel}`
                : "This review link is invalid or has expired."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!context ? (
              <p className="text-sm leading-6">
                Please contact us if you need a new link, or{" "}
                <Link className="underline underline-offset-4" href="/shop">
                  continue shopping
                </Link>
                .
              </p>
            ) : context.state === "already_reviewed" ? (
              <p className="text-sm leading-6" role="status">
                Thank you — this purchase has already been reviewed.
              </p>
            ) : (
              <ReviewSubmitForm context={context} token={token} />
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
