import Link from "next/link";
import { breadcrumbJsonLd } from "./brand-info";
import { JsonLd } from "./structured-data";
import { getStorefrontOrigin } from "@/lib/storefront-origin";

/**
 * Shell for customer trust pages (/about, /contact), matching the legal
 * page layout without the "Last updated" line those policies carry.
 */
export function InfoPage({
  title,
  path,
  intro,
  children,
}: Readonly<{
  title: string;
  path: string;
  intro: React.ReactNode;
  children: React.ReactNode;
}>) {
  const origin = getStorefrontOrigin();

  return (
    <main className="flex-1 bg-background px-5 py-10 text-foreground sm:py-14">
      <JsonLd
        data={breadcrumbJsonLd(origin, [
          { name: "Home", path: "/" },
          { name: title, path },
        ])}
      />
      <article className="mx-auto max-w-2xl text-sm leading-6">
        <nav
          aria-label="Breadcrumb"
          className="hidden text-muted-foreground sm:mb-6 sm:block"
        >
          <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <li>
              <Link className="hover:text-foreground" href="/">
                Home
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="text-foreground">
              {title}
            </li>
          </ol>
        </nav>
        <header className="border-b border-border pb-6">
          <h1 className="text-3xl font-medium tracking-tight">{title}</h1>
          <div className="mt-4 grid gap-3">{intro}</div>
        </header>
        <div className="grid gap-8 py-6 [&_a]:font-medium [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_li]:mt-1 [&_ul]:list-disc [&_ul]:pl-5">
          {children}
        </div>
      </article>
    </main>
  );
}

export function InfoSection({
  title,
  children,
}: Readonly<{ title: string; children: React.ReactNode }>) {
  return (
    <section className="grid gap-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}
