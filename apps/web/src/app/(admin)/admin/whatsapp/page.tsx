import type { Metadata } from "next";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { WhatsAppInbox } from "@/features/whatsapp/whatsapp-inbox";

export const metadata: Metadata = {
  title: "WhatsApp",
  description:
    "LKFM WhatsApp inbox: coexistence number, customer chats, staff app replies and AI pause.",
};

export default function AdminWhatsAppPage() {
  return (
    <div>
      <AdminPageHeader
        title="WhatsApp"
        description="Customer chats on the LKFM WhatsApp Business number. Staff replies from the phone app appear here and pause AI automatically."
      />
      <div className="mt-6">
        <WhatsAppInbox />
      </div>
    </div>
  );
}
