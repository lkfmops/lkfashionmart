import { Star } from "lucide-react";

export function ReviewStars({
  rating,
  className = "size-4",
}: {
  rating: number;
  className?: string;
}) {
  return (
    <span
      aria-label={`Rated ${rating} out of 5`}
      className="inline-flex items-center gap-0.5"
      role="img"
    >
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          aria-hidden="true"
          className={`${className} ${
            value <= Math.round(rating)
              ? "fill-current text-amber-500"
              : "text-muted-foreground/40"
          }`}
          key={value}
        />
      ))}
    </span>
  );
}
