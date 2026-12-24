import type { Metadata } from "next";
import Link from "next/link";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { WhatsAppInbox } from "@/features/whatsapp/whatsapp-inbox";
import { getWhatsAppInbox } from "@/features/whatsapp/whatsapp-queries";

export const metadata: Metadata = {
  title: "WhatsApp",
  description:
    "LKFM WhatsApp inbox: coexistence number, customer chats, staff app replies and AI pause.",
};

export default async function AdminWhatsAppPage() {
  const result = await getWhatsAppInbox();
  return (
    <div>
      <AdminPageHeader
        title="WhatsApp"
        description="Customer chats on the LKFM WhatsApp Business number. Staff replies from the phone app appear here and pause AI automatically."
      />
      <div className="mt-6">
        {"status" in result ? (
          <WhatsAppInbox
            initialStatus={result.status}
            initialConversations={result.conversations}
            renderedAtIso={result.renderedAtIso}
          />
        ) : (
          <Card role="alert">
            <CardHeader>
              <h2 className="font-heading text-xl font-semibold">
                {result.kind === "unauthenticated"
                  ? "Sign in to continue"
                  : result.kind === "forbidden"
                    ? "WhatsApp access required"
                    : "WhatsApp unavailable"}
              </h2>
              <CardDescription>
                {result.kind === "unauthenticated"
                  ? "Sign in with an LK Fashion Mart staff account to open the WhatsApp inbox."
                  : result.kind === "forbidden"
                    ? "Your account cannot manage WhatsApp."
                    : "The WhatsApp inbox could not be loaded. Try again shortly."}
              </CardDescription>
            </CardHeader>
            {result.kind !== "unauthenticated" && (
              <CardContent>
                <Button
                  nativeButton={false}
                  render={<Link href="/admin/whatsapp" />}
                >
                  Try again
                </Button>
              </CardContent>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
