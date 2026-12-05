import type { Metadata } from "next";
import { OrderTrackingLookup } from "@/features/orders/order-tracking-lookup";

export const metadata: Metadata = {
  title: "Track My Order",
  description: "Check your LK Fashion Mart order's Pathao shipment status.",
  robots: { index: false, follow: false },
};

export default function TrackOrderPage() {
  return <OrderTrackingLookup />;
}
