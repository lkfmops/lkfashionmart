"use client";

import { useState, type SubmitEvent } from "react";
import { LoaderCircle, Star } from "lucide-react";
import type { ReviewTokenContext } from "@lkfashionmart/contracts";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { submitReview } from "./reviews-client";

export function ReviewSubmitForm({
  token,
  context,
}: {
  token: string;
  context: ReviewTokenContext;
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
      await submitReview(token, {
        rating,
        comment: String(formData.get("comment") ?? ""),
        authorName: String(formData.get("authorName") ?? ""),
      });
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
        Thank you! Your review will appear on the product page after moderation.
      </p>
    );
  }

  return (
    <form className="grid gap-5" onSubmit={handleSubmit}>
      <fieldset>
        <legend className="text-sm font-medium">Your rating</legend>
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
        <FieldLabel htmlFor="review-comment">Your review</FieldLabel>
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
      <Field>
        <FieldLabel htmlFor="review-author">Display name</FieldLabel>
        <Input
          autoComplete="name"
          id="review-author"
          maxLength={80}
          name="authorName"
          placeholder="Your name"
          required
        />
        <FieldDescription>
          Shown publicly with your review. Your phone and order details are
          never shown.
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
        Submit review
      </Button>
    </form>
  );
}
