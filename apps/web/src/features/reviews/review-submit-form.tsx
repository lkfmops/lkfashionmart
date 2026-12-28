"use client";

import { useState, type SubmitEvent } from "react";
import { LoaderCircle, Star } from "lucide-react";
import type { ReviewTokenContext } from "@lkfashionmart/contracts";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import Link from "next/link";
import { sendReviewEvent } from "@/features/analytics/gtm-ecommerce";
import { submitOrderReview, submitReview } from "./reviews-client";

export function ReviewSubmitForm({
  token,
  context,
  orderLineId,
}: {
  token: string;
  context: ReviewTokenContext;
  orderLineId?: string;
}) {
  const [rating, setRating] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (rating < 1) {
      setError("Please choose a star rating.");
      return;
    }
    const formData = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      const fitValue = String(formData.get("fit") ?? "");
      const childAgeValue = String(formData.get("childAgeYears") ?? "");
      const input = {
        rating,
        comment: String(formData.get("comment") ?? ""),
        authorName: String(formData.get("authorName") ?? ""),
        fit:
          fitValue === "small" ||
          fitValue === "true_to_size" ||
          fitValue === "large"
            ? fitValue
            : null,
        childAgeYears: childAgeValue ? Number(childAgeValue) : null,
      } as const;
      if (orderLineId) {
        await submitOrderReview(token, { ...input, orderLineId });
      } else {
        await submitReview(token, input);
      }
      sendReviewEvent("review_submit");
      setDone(true);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Your review could not be submitted. Please try again.",
      );
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <p className="text-sm leading-6" role="status">
        <span lang="bn">ধন্যবাদ!</span> Thank you! Your review will appear on
        the product page after moderation.
      </p>
    );
  }

  return (
    <form className="grid gap-5" onSubmit={handleSubmit}>
      <fieldset>
        <legend className="text-sm font-medium">
          <span lang="bn">আপনার রেটিং</span> · Your rating
        </legend>
        <div
          className="mt-2 flex gap-1"
          role="radiogroup"
          aria-label="Star rating"
        >
          {[1, 2, 3, 4, 5].map((value) => (
            <label className="cursor-pointer" key={value}>
              <input
                checked={rating === value}
                className="peer sr-only"
                name="rating"
                onChange={() => setRating(value)}
                type="radio"
                value={value}
              />
              <span className="sr-only">{value} stars</span>
              <Star
                aria-hidden="true"
                className={`size-8 peer-focus-visible:outline-2 ${
                  value <= rating
                    ? "fill-current text-amber-500"
                    : "text-muted-foreground/40"
                }`}
              />
            </label>
          ))}
        </div>
      </fieldset>
      <Field>
        <FieldLabel htmlFor="review-comment">
          <span lang="bn">আপনার রিভিউ</span> · Your review
        </FieldLabel>
        <Textarea
          id="review-comment"
          maxLength={2000}
          minLength={3}
          name="comment"
          placeholder={`How was the ${context.productName}?`}
          required
          rows={5}
        />
      </Field>
      <fieldset>
        <legend className="text-sm font-medium">
          <span lang="bn">সাইজ কেমন ছিল?</span> · How was the fit? (optional)
        </legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {[
            ["small", "ছোট · Small"],
            ["true_to_size", "ঠিকঠাক · True to size"],
            ["large", "বড় · Large"],
          ].map(([value, label]) => (
            <label
              className="cursor-pointer rounded-full border border-border px-3 py-2 text-sm has-checked:bg-primary has-checked:text-primary-foreground"
              key={value}
            >
              <input
                className="sr-only"
                name="fit"
                type="radio"
                value={value}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      {context.audience === "kids" && (
        <Field>
          <FieldLabel htmlFor="review-child-age">
            <span lang="bn">শিশুর বয়স (বছর)</span> · Child age in years
            (optional)
          </FieldLabel>
          <Input
            id="review-child-age"
            max={17}
            min={0}
            name="childAgeYears"
            type="number"
          />
          <FieldDescription>
            Size bought: {context.sizeLabel}. This helps other parents choose
            the right size.
          </FieldDescription>
        </Field>
      )}
      <Field>
        <FieldLabel htmlFor="review-author">
          <span lang="bn">নাম</span> · Display name
        </FieldLabel>
        <Input
          autoComplete="name"
          id="review-author"
          maxLength={80}
          name="authorName"
          placeholder="Your name"
          required
        />
        <FieldDescription>
          Shown publicly with your review. Please do not include a phone number.
          Your phone and order details are never shown.{" "}
          <Link className="underline underline-offset-4" href="/review-policy">
            Review policy
          </Link>
        </FieldDescription>
      </Field>
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <Button className="w-full" disabled={pending} type="submit">
        {pending && (
          <LoaderCircle aria-hidden="true" className="animate-spin" />
        )}
        <span lang="bn">রিভিউ দিন</span> · Submit review
      </Button>
    </form>
  );
}
