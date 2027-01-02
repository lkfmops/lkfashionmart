"use client";

import Image from "next/image";
import { Banknote, Minus, Plus } from "lucide-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CURRENCY,
  MAX_CART_QUANTITY_PER_VARIANT,
  type AuthoritativeQuote,
  type Cart,
  CheckoutAddressInputSchema,
  type CreateOrderInput,
  type OrderCreated,
} from "@lkfashionmart/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Textarea } from "@/components/ui/textarea";
import { CartQuote } from "@/features/cart/cart-quote";
import { useCartStore } from "@/features/cart/cart-provider";
import { CheckoutPageSkeleton } from "./order-page-skeleton";
import { formatBdtPrice } from "@/lib/currency";
import {
  cartItem,
  cartValue,
  sendEcommerceEvent,
  variantEcommerceItem,
} from "@/features/analytics/gtm-ecommerce";
import { claimPurchaseReport } from "@/features/analytics/purchase-ledger";
import { captureUtmAttribution } from "@/features/analytics/utm";
import {
  restoreTestEventCodeInUrl,
  withTestEventCode,
} from "@/features/analytics/test-event-code";
import {
  REFUND_POLICY_HREF,
  RETURN_REQUEST_WINDOW_DAYS,
} from "@/features/legal/store-policy";
import {
  createCodOrder,
  OrderRequestError,
  resumeCodOrder,
  saveCheckoutDraft,
} from "./orders-client";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";

const checkoutFormSchema = CheckoutAddressInputSchema.pick({
  recipientName: true,
  phone: true,
  doorstepDetails: true,
});

type CheckoutFormDraft = z.input<typeof checkoutFormSchema>;
type CheckoutFormValues = z.output<typeof checkoutFormSchema>;
const checkoutPurchaseSnapshotSchema = z.object({
  currency: z.literal(CURRENCY),
  value: z.number().int().nonnegative(),
  shipping: z.number().int().nonnegative(),
  // No tax is charged at checkout; GA4 still expects an explicit tax.
  tax: z.number().int().nonnegative().default(0),
  items: z
    .array(
      z.object({
        // Canonical catalog id (variant SKU; combo product id). Optional
        // only for snapshots stored before SKU was carried on quote lines.
        item_id: z.string().min(1).optional(),
        item_name: z.string().min(1),
        item_variant: z.string().optional(),
        price: z.number().int().nonnegative(),
        quantity: z.number().int().positive(),
      }),
    )
    .min(1),
});

type CheckoutPurchaseSnapshot = z.infer<typeof checkoutPurchaseSnapshotSchema>;

const initialForm: CheckoutFormDraft = {
  recipientName: "",
  phone: "",
  doorstepDetails: "",
};

export function CheckoutPage({ quoteId }: { quoteId: string | null }) {
  return <SinglePageCheckout initialQuoteId={quoteId} />;
}

function SinglePageCheckout({
  initialQuoteId,
}: {
  initialQuoteId: string | null;
}) {
  const router = useRouter();
  const cart = useCartStore((state) => state.cart);
  const ready = useCartStore((state) => state.isReady);
  const cartLoading = useCartStore((state) => state.isLoading);
  const cartError = useCartStore((state) => state.error);
  const refreshCart = useCartStore((state) => state.refresh);
  const [quote, setQuote] = useState<AuthoritativeQuote | null>(null);
  const [quotePending, setQuotePending] = useState(Boolean(initialQuoteId));
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [placedOrder, setPlacedOrder] = useState<Pick<
    OrderCreated,
    "id" | "reference"
  > | null>(null);
  const checkoutEventSent = useRef(false);
  const quotedEventIds = useRef(new Set<string>());
  const checkoutAttempt = useRef<{ quoteId: string; key: string } | null>(null);
  const draftVersion = useRef<number | null>(null);
  const draftSaveChain = useRef<Promise<void>>(Promise.resolve());
  const lastDraftSaveAt = useRef(0);
  const captureStopped = useRef(false);
  const draftPayload = useRef<{
    recipientName: string;
    phone: string;
    doorstepDetails: string;
    quoteId: string | null;
  } | null>(null);
  const {
    clearErrors,
    control,
    register,
    setError,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CheckoutFormDraft, unknown, CheckoutFormValues>({
    resolver: zodResolver(checkoutFormSchema),
    defaultValues: initialForm,
  });
  const draftFields = useWatch({ control });

  // Direct load/reload: cart store starts not-ready and nothing else on
  // this page fetches it, so without this the skeleton never resolves.
  useEffect(() => {
    if (!ready) void refreshCart();
  }, [ready, refreshCart]);

  // An SPA link into checkout drops ?test_event_code; restore the session
  // code into the URL so GTM's URL variable resolves at purchase time.
  useEffect(() => {
    restoreTestEventCodeInUrl();
  }, []);

  useEffect(() => {
    const phone = draftFields.phone?.trim() ?? "";
    if (
      captureStopped.current ||
      !ready ||
      (cart.lines.length === 0 && cart.combos.length === 0) ||
      !/^01[3-9]\d{8}$/.test(phone)
    ) {
      draftPayload.current = null;
      return;
    }
    const payload = {
      recipientName: draftFields.recipientName ?? "",
      phone,
      doorstepDetails: draftFields.doorstepDetails ?? "",
      quoteId: quote?.id ?? null,
      utm: captureUtmAttribution(),
    };
    draftPayload.current = payload;
    const delay = Math.max(
      1_500,
      10_000 - (Date.now() - lastDraftSaveAt.current),
    );
    const timer = window.setTimeout(() => {
      draftSaveChain.current = draftSaveChain.current.then(async () => {
        if (captureStopped.current) return;
        lastDraftSaveAt.current = Date.now();
        try {
          const result = await saveCheckoutDraft({
            ...payload,
            expectedVersion: draftVersion.current,
          });
          if (result)
            draftVersion.current = Math.max(
              draftVersion.current ?? 0,
              result.version,
            );
        } catch {
          // Draft capture is best effort; it never blocks checkout.
        }
      });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [
    draftFields.recipientName,
    draftFields.phone,
    draftFields.doorstepDetails,
    quote?.id,
    ready,
    cart.revision,
    cart.lines.length,
    cart.combos.length,
  ]);

  useEffect(() => {
    const flush = () => {
      if (
        document.visibilityState !== "hidden" ||
        captureStopped.current ||
        !draftPayload.current
      )
        return;
      void saveCheckoutDraft(
        { ...draftPayload.current, expectedVersion: draftVersion.current },
        { keepalive: true },
      )
        .then((result) => {
          if (result)
            draftVersion.current = Math.max(
              draftVersion.current ?? 0,
              result.version,
            );
        })
        .catch(() => undefined);
    };
    document.addEventListener("visibilitychange", flush);
    return () => document.removeEventListener("visibilitychange", flush);
  }, []);

  useEffect(() => {
    if (
      !ready ||
      (cart.lines.length === 0 && cart.combos.length === 0) ||
      checkoutEventSent.current
    ) {
      return;
    }
    const sent = sendEcommerceEvent("begin_checkout", {
      currency: cart.currency,
      value:
        cartValue(cart.lines) +
        cart.combos.reduce(
          (total, combo) => total + combo.unitPriceBdt * combo.quantity,
          0,
        ),
      items: [
        ...cart.lines.map((line) => cartItem(line)),
        ...cart.combos.map((combo) => ({
          item_id: combo.productId,
          item_name: combo.name,
          item_variant: combo.selections
            .map(({ color, sizeLabel }) => `${color} / ${sizeLabel}`)
            .join(", "),
          price: combo.unitPriceBdt,
          quantity: combo.quantity,
        })),
      ],
    });
    if (sent) checkoutEventSent.current = true;
  }, [cart, ready]);

  // A quote means the customer chose a delivery location and the COD
  // payment step is shown with its total: report both once per quote.
  // Changing district creates a new quote and reports the update.
  useEffect(() => {
    if (!quote || quotedEventIds.current.has(quote.id)) return;
    const snapshot = createCheckoutPurchaseSnapshot(quote);
    const sentShipping = sendEcommerceEvent("add_shipping_info", {
      currency: quote.currency,
      value: snapshot.value,
      shipping_tier: quote.delivery.zone ?? "delivery",
      items: snapshot.items,
    });
    const sentPayment = sendEcommerceEvent("add_payment_info", {
      currency: quote.currency,
      value: snapshot.value,
      payment_type: "cash_on_delivery",
      items: snapshot.items,
    });
    if (sentShipping && sentPayment) quotedEventIds.current.add(quote.id);
  }, [quote]);

  const receiveCurrentQuote = useCallback((next: AuthoritativeQuote | null) => {
    setQuote(next);
    if (!next || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("quote") === next.id) return;
    url.searchParams.set("quote", next.id);
    window.history.replaceState(window.history.state, "", url.toString());
  }, []);

  const goToPlacedOrder = useCallback(
    (order: Pick<OrderCreated, "id" | "reference">) => {
      setPlacedOrder(order);
      // Preserve the session test code through confirmation: purchase tags
      // firing after this redirect must still resolve it, or the browser
      // Purchase is missing from Meta Test Events (server copy only).
      router.replace(withTestEventCode(`/orders/${order.id}`));
      void refreshCart().catch(() => undefined);
    },
    [refreshCart, router],
  );

  useEffect(() => {
    if (!initialQuoteId) return;
    let active = true;
    const storageKey = `lkfashionmart.checkout.idempotency:${initialQuoteId}`;
    try {
      const key = window.sessionStorage.getItem(storageKey);
      if (!key) return;
      void resumeCodOrder(key)
        .then(async (order) => {
          if (!active) return;
          captureStopped.current = true;
          const snapshot = readCheckoutPurchaseSnapshot(initialQuoteId);
          if (snapshot) {
            trackCreatedOrderPurchase(order, initialQuoteId, snapshot);
          }
          if (active) goToPlacedOrder(order);
        })
        .catch((reason: unknown) => {
          if (!active) return;
          if (
            reason instanceof OrderRequestError &&
            ["CHECKOUT_NOT_FOUND", "ORDER_NOT_FOUND"].includes(
              reason.errorCode ?? "",
            )
          ) {
            return;
          }
          setCheckoutError(
            reason instanceof Error
              ? reason.message
              : "The previous order attempt could not be checked.",
          );
        });
    } catch {
      return;
    }
    return () => {
      active = false;
    };
  }, [goToPlacedOrder, initialQuoteId]);

  async function submit(values: CheckoutFormValues) {
    if (!quote) {
      setCheckoutError("Choose a delivery location to confirm the total.");
      return;
    }
    const key = getOrCreateIdempotencyKey(quote.id, checkoutAttempt.current);
    if (!key) {
      setCheckoutError(
        "We couldn’t safely continue checkout because browser storage is unavailable. Enable site storage, then reload before trying again.",
      );
      return;
    }
    checkoutAttempt.current = { quoteId: quote.id, key };
    setCheckoutError(null);
    clearErrors("phone");
    const input: CreateOrderInput = {
      quoteId: quote.id,
      utm: captureUtmAttribution(),
      address: {
        ...values,
        phone: `+88${values.phone}`,
        geographyVersion: quote.destination.geographyVersion,
        divisionId: quote.destination.divisionId,
        districtId: quote.destination.districtId,
        ...(quote.destination.upazilaId
          ? { upazilaId: quote.destination.upazilaId }
          : {}),
      },
    };
    const purchaseSnapshot = createCheckoutPurchaseSnapshot(quote);
    storeCheckoutPurchaseSnapshot(quote.id, purchaseSnapshot);
    try {
      const order = await createCodOrder(input, key);
      captureStopped.current = true;
      trackCreatedOrderPurchase(order, quote.id, purchaseSnapshot);
      goToPlacedOrder(order);
    } catch (reason) {
      if (
        reason instanceof OrderRequestError &&
        reason.errorCode === "ORDER_CART_ALREADY_CHECKED_OUT"
      ) {
        await refreshCart();
        setCheckoutError(reason.message);
        return;
      }
      if (
        reason instanceof OrderRequestError &&
        [
          "IDEMPOTENCY_KEY_REUSED",
          "ORDER_CHECKOUT_CONFLICT",
          "ORDER_CART_CLEANUP_PENDING",
        ].includes(reason.errorCode ?? "")
      ) {
        try {
          const existing = await resumeCodOrder(key);
          captureStopped.current = true;
          trackCreatedOrderPurchase(existing, quote.id, purchaseSnapshot);
          goToPlacedOrder(existing);
          return;
        } catch (resumeError) {
          if (
            resumeError instanceof OrderRequestError &&
            resumeError.errorCode === "ORDER_ACCESS_UNAVAILABLE"
          ) {
            setCheckoutError(resumeError.message);
            return;
          }
        }
      }
      if (
        reason instanceof OrderRequestError &&
        reason.errorCode === "ORDER_PHONE_INVALID"
      ) {
        setError(
          "phone",
          { type: "server", message: reason.message },
          { shouldFocus: true },
        );
        return;
      }
      if (
        reason instanceof OrderRequestError &&
        reason.errorCode === "ORDER_ITEM_STOCK_UNAVAILABLE"
      ) {
        await refreshCart();
        setCheckoutError(
          "Stock out. Review your cart and remove the item before trying again.",
        );
        return;
      }
      setCheckoutError(
        reason instanceof OrderRequestError || reason instanceof Error
          ? reason.message
          : "The Order could not be placed. Retry with the same details.",
      );
    }
  }

  const isCartEmpty = cart.lines.length === 0 && cart.combos.length === 0;

  if (!ready && !cartError) return <CheckoutPageSkeleton />;

  return (
    <main className="bg-background px-5 py-8 text-foreground sm:py-12">
      <div className="mx-auto max-w-6xl">
        <div className="flex items-baseline justify-between gap-4">
          <h1 className="text-3xl font-semibold tracking-tight">Checkout</h1>
          <Link className="text-sm text-primary hover:underline" href="/shop">
            Continue shopping
          </Link>
        </div>

        {cartError && (
          <div
            className="mt-6 flex flex-wrap items-center justify-between gap-3 border-y border-destructive/30 py-4 text-sm"
            role="alert"
          >
            <p className="text-destructive">{cartError}</p>
            <Button
              disabled={cartLoading}
              onClick={() => void refreshCart()}
              variant="outline"
            >
              {cartLoading ? "Loading…" : "Retry"}
            </Button>
          </div>
        )}

        {placedOrder && (
          <section className="mt-8 border-t border-border py-6" role="status">
            <h2 className="font-semibold">Order placed</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Order {placedOrder.reference} — opening your order…
            </p>
          </section>
        )}

        {!placedOrder && ready && isCartEmpty && (
          <section className="mt-8 border-t border-border py-6">
            <h2 className="font-semibold">Your cart is empty</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Add an item to continue to checkout.
            </p>
            <Link
              className={buttonVariants({ className: "mt-5", size: "lg" })}
              href="/shop"
            >
              Browse products
            </Link>
          </section>
        )}

        {!placedOrder && ready && !isCartEmpty && (
          <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.8fr)] lg:gap-12">
            <div className="grid content-start gap-10">
              {/* Clarity masking: name/phone/address must never be recorded. */}
              <form
                data-clarity-mask="true"
                aria-labelledby="checkout-contact-heading"
                className="grid content-start gap-5"
                id="checkout-address-form"
                noValidate
                onSubmit={(event) => {
                  void handleSubmit(submit)(event);
                }}
              >
                {checkoutError && (
                  <p
                    className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
                    role="alert"
                  >
                    {checkoutError}
                  </p>
                )}
                <CheckoutStepHeading id="checkout-contact-heading" step={1}>
                  Contact
                </CheckoutStepHeading>
                <Field>
                  <FieldLabel htmlFor="checkout-recipient-name">
                    Full name
                    <span aria-hidden="true" className="text-muted-foreground">
                      {" "}
                      *
                    </span>
                  </FieldLabel>
                  <Input
                    id="checkout-recipient-name"
                    autoComplete="name"
                    maxLength={120}
                    required
                    aria-invalid={Boolean(errors.recipientName)}
                    aria-describedby={
                      errors.recipientName
                        ? "checkout-recipient-name-error"
                        : undefined
                    }
                    {...register("recipientName")}
                  />
                  {errors.recipientName?.message && (
                    <FieldError id="checkout-recipient-name-error">
                      {errors.recipientName.message}
                    </FieldError>
                  )}
                </Field>
                <Field>
                  <FieldLabel htmlFor="checkout-phone">
                    Mobile number
                    <span aria-hidden="true" className="text-muted-foreground">
                      {" "}
                      *
                    </span>
                  </FieldLabel>
                  <InputGroup>
                    <InputGroupAddon className="h-full border-r border-input px-3 py-0">
                      <InputGroupText className="font-medium text-foreground">
                        +88
                      </InputGroupText>
                    </InputGroupAddon>
                    <InputGroupInput
                      id="checkout-phone"
                      type="tel"
                      autoComplete="tel-national"
                      inputMode="tel"
                      placeholder="01XXXXXXXXX"
                      maxLength={32}
                      required
                      aria-invalid={Boolean(errors.phone)}
                      aria-describedby={
                        errors.phone ? "checkout-phone-error" : undefined
                      }
                      {...register("phone", {
                        onChange: () => clearErrors("phone"),
                      })}
                    />
                  </InputGroup>
                  {errors.phone?.message && (
                    <FieldError id="checkout-phone-error">
                      {errors.phone.message}
                    </FieldError>
                  )}
                </Field>
              </form>
              {/* The location picker is its own form, so the address field
                  joins the checkout form through its form attribute. */}
              <section
                data-clarity-mask="true"
                aria-labelledby="checkout-delivery-heading"
                className="grid content-start gap-5"
              >
                <CheckoutStepHeading id="checkout-delivery-heading" step={2}>
                  Delivery
                </CheckoutStepHeading>
                <CartQuote
                  cart={cart}
                  initialQuoteId={initialQuoteId}
                  mode="checkout"
                  onCurrentQuoteChange={receiveCurrentQuote}
                  onQuotePendingChange={setQuotePending}
                />
                <Field>
                  <FieldLabel htmlFor="checkout-doorstep-details">
                    Delivery address
                    <span aria-hidden="true" className="text-muted-foreground">
                      {" "}
                      *
                    </span>
                  </FieldLabel>
                  <Textarea
                    form="checkout-address-form"
                    id="checkout-doorstep-details"
                    autoComplete="street-address"
                    maxLength={400}
                    placeholder="Area, house/street, nearby landmark"
                    required
                    aria-invalid={Boolean(errors.doorstepDetails)}
                    aria-describedby={
                      errors.doorstepDetails
                        ? "checkout-doorstep-details-error"
                        : undefined
                    }
                    {...register("doorstepDetails")}
                  />
                  {errors.doorstepDetails?.message && (
                    <FieldError id="checkout-doorstep-details-error">
                      {errors.doorstepDetails.message}
                    </FieldError>
                  )}
                </Field>
              </section>
              <section
                aria-labelledby="checkout-payment-heading"
                className="grid content-start gap-5"
              >
                <CheckoutStepHeading id="checkout-payment-heading" step={3}>
                  Payment
                </CheckoutStepHeading>
                <div className="flex items-center gap-3 rounded-lg border border-border p-4">
                  <Banknote
                    aria-hidden="true"
                    className="size-5 shrink-0 text-primary"
                  />
                  <div>
                    <p className="text-sm font-medium">Cash on delivery</p>
                    <p className="text-sm text-muted-foreground">
                      Pay in cash when you receive your order.
                    </p>
                  </div>
                </div>
              </section>
            </div>
            <CheckoutOrderSummary
              cart={cart}
              isSubmitting={isSubmitting}
              quotePending={quotePending}
              quote={quote}
            />
          </div>
        )}
      </div>
    </main>
  );
}

function CheckoutOrderSummary({
  cart,
  isSubmitting,
  quotePending,
  quote,
}: {
  cart: Cart;
  isSubmitting: boolean;
  quotePending: boolean;
  quote: AuthoritativeQuote | null;
}) {
  const isCartMutating = useCartStore((state) => state.isMutating);
  const setCartLine = useCartStore((state) => state.setLine);
  const removeCartLine = useCartStore((state) => state.removeLine);
  const setCartComboQuantity = useCartStore((state) => state.setComboQuantity);
  const removeCartCombo = useCartStore((state) => state.removeCombo);
  const hasUnavailableLines =
    cart.lines.some((line) => line.availability !== "available") ||
    cart.combos.some((combo) => combo.availability !== "available");
  // A disabled button must say why it cannot be used yet.
  const submitBlockedReason = isSubmitting
    ? null
    : hasUnavailableLines
      ? "Remove unavailable items to place your order."
      : !quote && !quotePending
        ? "Choose your district to see the total and place your order."
        : null;
  // Known before delivery is quoted; the quote's figure replaces it once ready.
  const subtotalBdt =
    quote?.merchandiseGrossBdt ??
    cart.lines.reduce(
      (total, line) => total + line.product.unitPriceBdt * line.quantity,
      0,
    ) +
      cart.combos.reduce(
        (total, combo) => total + combo.unitPriceBdt * combo.quantity,
        0,
      );
  return (
    <aside
      aria-label="Order summary"
      className="border-t border-border pt-6 lg:sticky lg:top-6 lg:self-start lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0"
    >
      <h2 className="text-xl font-semibold">Order summary</h2>
      <ul className="mt-4 divide-y divide-border">
        {cart.lines.map((line) => {
          const quotedLine = quote?.lines.find(
            ({ variantId }) => variantId === line.variantId,
          );
          const productName = quotedLine?.productName ?? line.product.name;
          const color = quotedLine?.color ?? line.product.color;
          const sizeLabel = quotedLine?.sizeLabel ?? line.product.sizeLabel;
          const lineAmountBdt =
            quotedLine?.grossAmountBdt ??
            line.product.unitPriceBdt * line.quantity;
          const itemLabel = `${productName}, ${color}, ${sizeLabel}`;

          return (
            <li className="flex gap-3 py-4" key={line.variantId}>
              {line.image && (
                <Image
                  alt={line.image.altText}
                  className="size-16 shrink-0 rounded-md object-cover"
                  height={line.image.height}
                  sizes="4rem"
                  src={line.image.src}
                  unoptimized
                  width={line.image.width}
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium">{productName}</p>
                  <div className="shrink-0 text-right tabular-nums">
                    <p className="font-medium whitespace-nowrap">
                      {formatBdtPrice({ amountBdt: lineAmountBdt })}
                    </p>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">
                  {describeVariant(productName, color, sizeLabel)}
                </p>
                {line.availability === "out_of_stock" && (
                  <p className="mt-1 text-sm text-destructive">Stock out</p>
                )}
                {line.availability === "unavailable" && (
                  <p className="mt-1 text-sm text-destructive">
                    No longer available
                  </p>
                )}
                <div className="mt-2 flex items-center gap-4">
                  <QuantityStepper
                    canDecrease={
                      line.availability === "available" && line.quantity > 1
                    }
                    canIncrease={
                      line.availability === "available" &&
                      line.quantity < MAX_CART_QUANTITY_PER_VARIANT
                    }
                    disabled={isCartMutating || isSubmitting}
                    label={itemLabel}
                    onChange={(quantity) =>
                      void setCartLine(line.variantId, quantity)
                    }
                    quantity={line.quantity}
                  />
                  <RemoveButton
                    disabled={isCartMutating || isSubmitting}
                    label={`Remove ${itemLabel}`}
                    onClick={() => void removeCartLine(line.variantId)}
                  />
                </div>
              </div>
            </li>
          );
        })}
        {cart.combos.map((combo) => {
          const quotedCombo = quote?.comboGroups.find(
            ({ groupId }) => groupId === combo.lineId,
          );
          const selections = quotedCombo?.selections ?? combo.selections;
          const unitPriceBdt = quotedCombo?.unitPriceBdt ?? combo.unitPriceBdt;
          return (
            <li className="py-4" key={combo.lineId}>
              <div className="flex items-start justify-between gap-3">
                <p className="font-medium">{combo.name}</p>
                <p className="shrink-0 font-medium whitespace-nowrap tabular-nums">
                  {formatBdtPrice({ amountBdt: unitPriceBdt * combo.quantity })}
                </p>
              </div>
              <ul className="mt-1 space-y-0.5 text-sm text-muted-foreground">
                {selections.map((selection) => (
                  <li key={selection.selectionIndex ?? selection.componentId}>
                    {selection.productName} ·{" "}
                    {describeVariant(
                      selection.productName,
                      selection.color,
                      selection.sizeLabel,
                    )}
                  </li>
                ))}
              </ul>
              {combo.availability !== "available" && (
                <p className="mt-1 text-sm text-destructive">
                  This combo is unavailable. Remove it before checkout.
                </p>
              )}
              <div className="mt-2 flex items-center gap-4">
                <QuantityStepper
                  canDecrease={
                    combo.availability === "available" && combo.quantity > 1
                  }
                  canIncrease={
                    combo.availability === "available" &&
                    combo.quantity < MAX_CART_QUANTITY_PER_VARIANT
                  }
                  disabled={isCartMutating || isSubmitting}
                  label={`${combo.name} combo`}
                  onChange={(quantity) =>
                    void setCartComboQuantity(combo.lineId, quantity)
                  }
                  quantity={combo.quantity}
                />
                <RemoveButton
                  disabled={isCartMutating || isSubmitting}
                  label={`Remove ${combo.name} combo`}
                  onClick={() => void removeCartCombo(combo.lineId)}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <dl className="grid gap-3 border-t border-border pt-4 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Subtotal</dt>
          <dd className="tabular-nums">
            {formatBdtPrice({ amountBdt: subtotalBdt })}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Delivery</dt>
          <dd className="tabular-nums">
            {quote ? (
              formatBdtPrice({ amountBdt: quote.delivery.grossAmountBdt })
            ) : (
              <span className="text-muted-foreground">
                {quotePending ? "Calculating…" : "Choose your district"}
              </span>
            )}
          </dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-border pt-4 text-base font-semibold">
          <dt>Total</dt>
          <dd aria-live="polite" className="tabular-nums">
            {quote
              ? formatBdtPrice({ amountBdt: quote.totalBdt })
              : quotePending
                ? "Calculating…"
                : "—"}
          </dd>
        </div>
      </dl>
      <Button
        aria-describedby={
          submitBlockedReason ? "checkout-submit-reason" : undefined
        }
        className="mt-5 w-full"
        disabled={
          !quote || isSubmitting || isCartMutating || hasUnavailableLines
        }
        form="checkout-address-form"
        size="lg"
        type="submit"
      >
        {isSubmitting
          ? "Placing order…"
          : quote
            ? `Place order · ${formatBdtPrice({ amountBdt: quote.totalBdt })}`
            : "Place order"}
      </Button>
      {submitBlockedReason && (
        <p
          className="mt-2 text-sm text-muted-foreground"
          id="checkout-submit-reason"
        >
          {submitBlockedReason}
        </p>
      )}
      <p className="mt-4 text-xs leading-5 text-muted-foreground">
        We call to confirm before dispatch. Returns/exchanges within{" "}
        {RETURN_REQUEST_WINDOW_DAYS} days of delivery.{" "}
        <Link
          className="underline underline-offset-4 hover:text-foreground"
          href={REFUND_POLICY_HREF}
        >
          Refund Policy
        </Link>
      </p>
    </aside>
  );
}

function CheckoutStepHeading({
  children,
  id,
  step,
}: {
  children: ReactNode;
  id: string;
  step: number;
}) {
  return (
    <h2 className="flex items-center gap-3 text-xl font-semibold" id={id}>
      <span
        aria-hidden="true"
        className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm text-primary-foreground"
      >
        {step}
      </span>
      {children}
    </h2>
  );
}

function QuantityStepper({
  canDecrease,
  canIncrease,
  disabled,
  label,
  onChange,
  quantity,
}: {
  canDecrease: boolean;
  canIncrease: boolean;
  disabled: boolean;
  label: string;
  onChange: (quantity: number) => void;
  quantity: number;
}) {
  return (
    <div
      aria-label={`Quantity for ${label}`}
      className="inline-flex h-8 items-center rounded-lg border border-input px-0.5"
      role="group"
    >
      <Button
        aria-label={`Decrease quantity for ${label}`}
        disabled={disabled || !canDecrease}
        onClick={() => onChange(quantity - 1)}
        size="icon-xs"
        type="button"
        variant="ghost"
      >
        <Minus aria-hidden="true" />
      </Button>
      <span
        aria-live="polite"
        className="min-w-7 text-center text-sm tabular-nums"
      >
        {quantity}
      </span>
      <Button
        aria-label={`Increase quantity for ${label}`}
        disabled={disabled || !canIncrease}
        onClick={() => onChange(quantity + 1)}
        size="icon-xs"
        type="button"
        variant="ghost"
      >
        <Plus aria-hidden="true" />
      </Button>
    </div>
  );
}

function RemoveButton({
  disabled,
  label,
  onClick,
}: {
  disabled: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-label={label}
      className="text-sm text-muted-foreground underline-offset-4 hover:text-destructive hover:underline disabled:pointer-events-none disabled:opacity-50"
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      Remove
    </button>
  );
}

/**
 * The color and size shown after a product name ("Ash · XXL"), leaving out
 * the color when the name already ends with it ("Full-Zip Jacket - Ash").
 */
function describeVariant(name: string, color: string, sizeLabel: string) {
  const escaped = color.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const nameHasColor =
    escaped.length > 0 && new RegExp(`\\b${escaped}$`, "i").test(name.trim());
  return [nameHasColor ? null : color, sizeLabel].filter(Boolean).join(" · ");
}

/**
 * Reports the order once per browser (see claimPurchaseReport). Success,
 * a conflict that resumes the same order, and resuming it when checkout is
 * opened again all lead here; only the first report is sent.
 */
function trackCreatedOrderPurchase(
  order: Pick<OrderCreated, "id" | "reference" | "isTest">,
  quoteId: string,
  snapshot: CheckoutPurchaseSnapshot,
) {
  try {
    // Test orders never report Purchase (P1-5): a staff verification
    // order must not enter GA4/Meta as revenue.
    if (order.isTest) {
      removeCheckoutPurchaseSnapshot(quoteId);
      return;
    }
    if (!claimPurchaseReport(order.id)) return;
    sendEcommerceEvent(
      "purchase",
      {
        transaction_id: order.reference,
        ...snapshot,
      },
      order.id,
    );
    // The snapshot only exists to report this purchase; drop it once sent.
    removeCheckoutPurchaseSnapshot(quoteId);
  } catch {
    // Analytics must not block checkout completion or order navigation.
  }
}

function createCheckoutPurchaseSnapshot(
  quote: AuthoritativeQuote,
): CheckoutPurchaseSnapshot {
  return checkoutPurchaseSnapshotSchema.parse({
    currency: quote.currency,
    value: quote.merchandiseGrossBdt,
    shipping: quote.delivery.grossAmountBdt,
    tax: 0,
    items: [
      ...quote.lines
        .filter((line) => line.comboGroupId === null)
        .map((line) =>
          variantEcommerceItem({
            sku: line.sku,
            itemName: line.productName,
            color: line.color,
            sizeLabel: line.sizeLabel,
            price: line.unitPriceBdt,
            quantity: line.quantity,
          }),
        ),
      ...quote.comboGroups.map((combo) => ({
        item_id: combo.productId,
        item_name: combo.comboName,
        item_variant: combo.selections
          .map(({ color, sizeLabel }) => `${color} / ${sizeLabel}`)
          .join(", "),
        price: combo.unitPriceBdt,
        quantity: combo.quantity,
      })),
    ],
  });
}

function storeCheckoutPurchaseSnapshot(
  quoteId: string,
  snapshot: CheckoutPurchaseSnapshot,
): void {
  try {
    window.sessionStorage.setItem(
      `lkfashionmart.checkout.purchase:${quoteId}`,
      JSON.stringify(snapshot),
    );
  } catch {
    // Checkout can proceed when browser storage is unavailable.
  }
}

function removeCheckoutPurchaseSnapshot(quoteId: string): void {
  try {
    window.sessionStorage.removeItem(
      `lkfashionmart.checkout.purchase:${quoteId}`,
    );
  } catch {
    // Nothing to clean up when storage is unavailable.
  }
}

function readCheckoutPurchaseSnapshot(
  quoteId: string,
): CheckoutPurchaseSnapshot | null {
  try {
    const stored = window.sessionStorage.getItem(
      `lkfashionmart.checkout.purchase:${quoteId}`,
    );
    if (!stored) return null;
    const parsed: unknown = JSON.parse(stored);
    const result = checkoutPurchaseSnapshotSchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

function getOrCreateIdempotencyKey(
  quoteId: string,
  currentAttempt: { quoteId: string; key: string } | null,
): string | null {
  if (currentAttempt?.quoteId === quoteId) return currentAttempt.key;

  const storageKey = `lkfashionmart.checkout.idempotency:${quoteId}`;
  try {
    const storedKey = window.sessionStorage.getItem(storageKey);
    if (storedKey && /^[0-9a-f-]{36}$/i.test(storedKey)) return storedKey;
    const key = crypto.randomUUID();
    window.sessionStorage.setItem(storageKey, key);
    return window.sessionStorage.getItem(storageKey) === key ? key : null;
  } catch {
    // A new key could turn an uncertain retry into a second Order.
    return null;
  }
}
