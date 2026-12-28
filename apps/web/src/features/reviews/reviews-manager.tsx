"use client";

import { useState, type SubmitEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type {
  ManagedReview,
  ManagedReviewListQuery,
  ManagedReviewPage,
  ReviewLink,
  ReviewStatus,
} from "@lkfashionmart/contracts";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/date-time";
import { ReviewStars } from "./review-stars";
import { ReviewRequestQueuePanel } from "./review-request-queue";
import {
  fetchReviewLinks,
  moderateReview,
  replyToReview,
} from "./reviews-client";

const STATUSES: ReviewStatus[] = ["pending", "approved", "rejected", "spam"];

export function ReviewsManager({
  initialPage,
  query,
}: {
  initialPage: ManagedReviewPage;
  query: ManagedReviewListQuery;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [orderId, setOrderId] = useState("");
  const [links, setLinks] = useState<ReviewLink[] | null>(null);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  async function run(id: string, action: () => Promise<void>) {
    setBusyId(id);
    setError(null);
    try {
      await action();
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function loadLinks(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    try {
      const result = await fetchReviewLinks(orderId.trim());
      setLinks(result.links);
    } catch (reason) {
      setLinks(null);
      setError(reason instanceof Error ? reason.message : "Links unavailable.");
    }
  }

  return (
    <div>
      <AdminPageHeader
        title="Reviews"
        description="Moderate verified-purchase product reviews. Approved reviews appear on the product page within a minute."
      />
      <nav aria-label="Review status" className="mt-6 flex flex-wrap gap-2">
        {STATUSES.map((status) => (
          <Button
            key={status}
            nativeButton={false}
            render={<Link href={`/admin/reviews?status=${status}`} />}
            variant={query.status === status ? "default" : "outline"}
          >
            {status[0]!.toUpperCase() + status.slice(1)}
            {status === "pending" && initialPage.pendingCount > 0
              ? ` (${initialPage.pendingCount})`
              : ""}
          </Button>
        ))}
      </nav>
      <p className="mt-3 text-sm text-muted-foreground">
        {initialPage.total} {query.status} review
        {initialPage.total === 1 ? "" : "s"}
        {query.rating !== undefined ? ` with ${query.rating} stars` : ""} ·{" "}
        {initialPage.pendingCount} pending moderation
      </p>
      <nav aria-label="Review rating" className="mt-3 flex flex-wrap gap-2">
        <Button
          nativeButton={false}
          render={<Link href={`/admin/reviews?status=${query.status}`} />}
          size="sm"
          variant={query.rating === undefined ? "default" : "outline"}
        >
          All ratings
        </Button>
        {[5, 4, 3, 2, 1].map((rating) => (
          <Button
            key={rating}
            nativeButton={false}
            render={
              <Link
                href={`/admin/reviews?status=${query.status}&rating=${rating}`}
              />
            }
            size="sm"
            variant={query.rating === rating ? "default" : "outline"}
          >
            {rating}★
          </Button>
        ))}
      </nav>
      {error && (
        <p className="mt-4 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <div className="mt-6 grid gap-4">
        {initialPage.reviews.length === 0 && (
          <Card>
            <CardContent className="py-8 text-sm text-muted-foreground">
              No {query.status} reviews.
            </CardContent>
          </Card>
        )}
        {initialPage.reviews.map((review) => (
          <ReviewCard
            busy={busyId === review.id}
            key={review.id}
            onModerate={(status, reason) =>
              run(review.id, () =>
                moderateReview(review.id, {
                  status,
                  ...(reason ? { reason } : {}),
                }),
              )
            }
            onReply={(reply) =>
              run(review.id, () => replyToReview(review.id, reply))
            }
            review={review}
          />
        ))}
      </div>
      {initialPage.hasMore && initialPage.nextOffset !== null && (
        <Button
          className="mt-6"
          nativeButton={false}
          render={
            <Link
              href={`/admin/reviews?status=${query.status}&limit=${query.limit}&offset=${initialPage.nextOffset}`}
            />
          }
          variant="outline"
        >
          Next page
        </Button>
      )}
      <ReviewRequestQueuePanel />
      <Card className="mt-10">
        <CardHeader>
          <h2 className="font-heading text-lg font-semibold">
            Review links for a delivered order
          </h2>
          <p className="text-sm text-muted-foreground">
            Enter the order reference (for example ORD-026-00366) or order ID.
            One link is generated per purchased item or combo.
          </p>
        </CardHeader>
        <CardContent>
          <form className="flex flex-wrap items-end gap-3" onSubmit={loadLinks}>
            <Field className="min-w-72 flex-1">
              <FieldLabel htmlFor="review-order-id">
                Order reference or ID
              </FieldLabel>
              <Input
                id="review-order-id"
                onChange={(event) => setOrderId(event.target.value)}
                required
                value={orderId}
              />
            </Field>
            <Button type="submit">Generate links</Button>
          </form>
          {links !== null &&
            (links.length === 0 ? (
              <p className="mt-4 text-sm text-muted-foreground">
                No delivered items are eligible for review on this order yet.
              </p>
            ) : (
              <ul className="mt-4 grid gap-2 text-sm">
                {links.map((link) => (
                  <li key={link.orderLineId}>
                    {link.productName} ({link.color} · {link.sizeLabel}) —{" "}
                    {link.alreadyReviewed ? (
                      "already reviewed"
                    ) : (
                      <>
                        <a
                          className="break-all underline underline-offset-4"
                          href={link.path}
                        >
                          {typeof window === "undefined"
                            ? link.path
                            : `${window.location.origin}${link.path}`}
                        </a>{" "}
                        <Button
                          onClick={async () => {
                            await navigator.clipboard.writeText(
                              `${window.location.origin}${link.path}`,
                            );
                            setCopiedPath(link.path);
                          }}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          {copiedPath === link.path ? "Copied" : "Copy"}
                        </Button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            ))}
        </CardContent>
      </Card>
    </div>
  );
}

function ReviewCard({
  review,
  busy,
  onModerate,
  onReply,
}: {
  review: ManagedReview;
  busy: boolean;
  onModerate: (
    status: "approved" | "rejected" | "spam",
    reason?: string,
  ) => void;
  onReply: (reply: string) => void;
}) {
  const [nowMs] = useState(() => Date.now());
  const [reply, setReply] = useState(review.merchantReply ?? "");
  const [reason, setReason] = useState(review.moderationReason ?? "");
  return (
    <Card>
      <CardContent className="grid gap-3 py-5">
        <div className="flex flex-wrap items-center gap-2">
          <ReviewStars rating={review.rating} />
          <span className="font-medium">{review.authorName}</span>
          <Badge variant="secondary">Verified purchase</Badge>
          <Badge variant="outline">{review.status}</Badge>
          <span className="text-xs text-muted-foreground">
            {formatDateTime(review.submittedAt)}
            {review.status === "pending"
              ? ` · waiting ${Math.max(0, Math.floor((nowMs - new Date(review.submittedAt).getTime()) / 3600000))}h${nowMs - new Date(review.submittedAt).getTime() > 48 * 3600000 ? " · overdue (>48h SLA)" : ""}`
              : ""}
          </span>
        </div>
        <p className="text-sm">
          <Link
            className="font-medium underline-offset-4 hover:underline"
            href={`/shop/products/${review.productSlug}`}
          >
            {review.productName}
          </Link>{" "}
          <span className="text-muted-foreground">
            ({review.color} · {review.sizeLabel}) · Order{" "}
            <Link
              className="underline underline-offset-4"
              href={`/admin/orders/${review.orderId}`}
            >
              {review.orderReference}
            </Link>
          </span>
        </p>
        <p className="text-sm leading-6 whitespace-pre-wrap">
          {review.comment}
        </p>
        {(review.fit || review.childAgeYears !== null) && (
          <p className="text-sm text-muted-foreground">
            {review.fit
              ? `Fit: ${review.fit === "true_to_size" ? "true to size" : review.fit}`
              : ""}
            {review.childAgeYears !== null
              ? ` · Child age ${review.childAgeYears}`
              : ""}
          </p>
        )}
        {review.moderationReason && (
          <p className="text-sm text-muted-foreground">
            Moderation reason: {review.moderationReason}
          </p>
        )}
        <Field>
          <FieldLabel htmlFor={`reason-${review.id}`}>
            Rejection reason (required to reject or mark spam)
          </FieldLabel>
          <Input
            id={`reason-${review.id}`}
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Spam, abuse, personal information, or not about the product"
            value={reason}
          />
        </Field>
        <div className="flex flex-wrap gap-2">
          {review.status !== "approved" && (
            <Button disabled={busy} onClick={() => onModerate("approved")}>
              Approve
            </Button>
          )}
          {review.status !== "rejected" && (
            <Button
              disabled={busy || reason.trim().length < 3}
              onClick={() => onModerate("rejected", reason.trim())}
              variant="outline"
            >
              Reject
            </Button>
          )}
          {review.status !== "spam" && (
            <Button
              disabled={busy || reason.trim().length < 3}
              onClick={() => onModerate("spam", reason.trim())}
              variant="ghost"
            >
              Spam
            </Button>
          )}
        </div>
        {review.status === "approved" && (
          <form
            className="grid gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (reply.trim()) onReply(reply.trim());
            }}
          >
            <Field>
              <FieldLabel htmlFor={`reply-${review.id}`}>
                Public reply
              </FieldLabel>
              <Textarea
                id={`reply-${review.id}`}
                maxLength={2000}
                onChange={(event) => setReply(event.target.value)}
                rows={2}
                value={reply}
              />
            </Field>
            <Button
              className="w-fit"
              disabled={busy}
              type="submit"
              variant="outline"
            >
              Save reply
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
