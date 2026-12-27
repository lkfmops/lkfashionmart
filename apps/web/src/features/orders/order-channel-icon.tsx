import { CircleHelp, Globe, Phone } from "lucide-react";
import {
  ORDER_CHANNEL_LABELS,
  type OrderChannel,
} from "@lkfashionmart/contracts";
import { cn } from "@/lib/utils";

// Official brand marks (WhatsApp, Messenger) are not in lucide-react, so
// their paths are inlined from Simple Icons (CC0-1.0, simpleicons.org).
// Website, Phone, and Other use lucide icons already in the bundle.
const BRAND_PATHS: Partial<Record<OrderChannel, string>> = {
  whatsapp:
    "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z",
  messenger:
    "M12 0C5.24 0 0 4.952 0 11.64c0 3.499 1.434 6.521 3.769 8.61a.96.96 0 0 1 .323.683l.065 2.135a.96.96 0 0 0 1.347.85l2.381-1.053a.96.96 0 0 1 .641-.046A13 13 0 0 0 12 23.28c6.76 0 12-4.952 12-11.64S18.76 0 12 0m6.806 7.44c.522-.03.971.567.63 1.094l-4.178 6.457a.707.707 0 0 1-.977.208l-3.87-2.504a.44.44 0 0 0-.49.007l-4.363 3.01c-.637.438-1.415-.317-.995-.966l4.179-6.457a.706.706 0 0 1 .977-.21l3.87 2.505c.15.097.344.094.491-.007l4.362-3.008a.7.7 0 0 1 .364-.13",
};

const LUCIDE_ICONS: Partial<Record<OrderChannel, typeof Globe>> = {
  website: Globe,
  phone: Phone,
  other: CircleHelp,
};

// Official brand colors; lucide channels inherit the surrounding text color.
const BRAND_COLORS: Partial<Record<OrderChannel, string>> = {
  whatsapp: "text-[#128c7e]",
  messenger: "text-[#006aff]",
};

export function OrderChannelIcon({
  channel,
  className,
}: {
  channel: OrderChannel;
  className?: string;
}) {
  const classes = cn("size-3.5 shrink-0", BRAND_COLORS[channel], className);
  const brandPath = BRAND_PATHS[channel];

  if (brandPath) {
    return (
      <svg
        aria-hidden="true"
        className={classes}
        fill="currentColor"
        viewBox="0 0 24 24"
      >
        <path d={brandPath} />
      </svg>
    );
  }

  const Icon = LUCIDE_ICONS[channel] ?? CircleHelp;
  return <Icon aria-hidden="true" className={classes} />;
}

export function OrderChannelLabel({ channel }: { channel: OrderChannel }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <OrderChannelIcon channel={channel} />
      {ORDER_CHANNEL_LABELS[channel]}
    </span>
  );
}
