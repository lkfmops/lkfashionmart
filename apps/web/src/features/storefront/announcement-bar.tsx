import type {
  StorefrontAnnouncementMode,
  StorefrontAnnouncementTheme,
} from "@lkfashionmart/contracts";

export interface AnnouncementBarProps {
  text: string;
  ctaLabel: string | null;
  ctaUrl: string | null;
  theme: StorefrontAnnouncementTheme;
  mode: StorefrontAnnouncementMode;
}

const themeClasses: Record<StorefrontAnnouncementTheme, string> = {
  black: "bg-black text-white",
  burgundy: "bg-[#7b2220] text-white",
  white: "border-b border-border bg-white text-black",
};

function Segment({
  text,
  ctaLabel,
  ctaUrl,
  duplicate = false,
}: AnnouncementBarProps & { duplicate?: boolean }) {
  return (
    <span
      aria-hidden={duplicate || undefined}
      // Duplicate marquee segments are visual only: inert keeps their
      // CTA out of the tab order and accessibility tree entirely.
      inert={duplicate || undefined}
      className={`flex shrink-0 items-center gap-3 px-6 ${
        duplicate ? "motion-reduce:hidden" : ""
      }`}
    >
      <span>{text}</span>
      <span aria-hidden="true">✦</span>
      {ctaLabel && ctaUrl ? (
        <a
          href={ctaUrl}
          tabIndex={duplicate ? -1 : undefined}
          className="font-semibold underline underline-offset-4"
        >
          {ctaLabel}
        </a>
      ) : null}
    </span>
  );
}

export function AnnouncementBar(props: AnnouncementBarProps) {
  const base = `relative flex min-h-10 items-center overflow-hidden text-[13px] font-medium tracking-[0.08em] uppercase ${themeClasses[props.theme]}`;

  if (props.mode === "static") {
    return (
      <aside aria-label="Store announcement" className={base}>
        <p className="mx-auto flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-2 text-center">
          <span>{props.text}</span>
          {props.ctaLabel && props.ctaUrl ? (
            <a
              href={props.ctaUrl}
              className="font-semibold underline underline-offset-4"
            >
              {props.ctaLabel}
            </a>
          ) : null}
        </p>
      </aside>
    );
  }

  const half = (duplicateHalf: boolean) => (
    <div
      aria-hidden={duplicateHalf || undefined}
      inert={duplicateHalf || undefined}
      className={`flex shrink-0 items-center ${
        duplicateHalf ? "motion-reduce:hidden" : ""
      }`}
    >
      {[0, 1, 2, 3].map((index) => (
        <Segment
          key={index}
          {...props}
          duplicate={duplicateHalf || index > 0}
        />
      ))}
    </div>
  );

  return (
    <aside aria-label="Store announcement" className={`${base} group`}>
      <div className="announcement-marquee-track flex w-max items-center py-2 group-hover:[animation-play-state:paused] group-focus-within:[animation-play-state:paused] motion-reduce:w-full motion-reduce:justify-center">
        {half(false)}
        {half(true)}
      </div>
    </aside>
  );
}
