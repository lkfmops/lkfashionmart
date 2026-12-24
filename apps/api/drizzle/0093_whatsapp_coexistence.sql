CREATE SCHEMA "whatsapp";--> statement-breakpoint
CREATE TABLE "whatsapp"."account" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"waba_id" text NOT NULL,
	"phone_number_id" text NOT NULL,
	"display_phone_number" text,
	"is_coexistence" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'connected' NOT NULL,
	"access_token_encrypted" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE "whatsapp"."conversation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid,
	"customer_wa_id" text NOT NULL,
	"customer_bsuid" text,
	"profile_name" text,
	"status" text DEFAULT 'open' NOT NULL,
	"ai_paused_until" timestamp with time zone,
	"window_expires_at" timestamp with time zone,
	"last_message_at" timestamp with time zone,
	"last_inbound_at" timestamp with time zone,
	"unread_count" integer DEFAULT 0 NOT NULL,
	"opt_in_status" text DEFAULT 'unknown' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE "whatsapp"."message" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"wamid" text,
	"direction" text NOT NULL,
	"source" text NOT NULL,
	"type" text DEFAULT 'text' NOT NULL,
	"body" text,
	"payload" jsonb,
	"status" text,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE "whatsapp"."webhook_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"field" text NOT NULL,
	"payload" jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	"error" text
);--> statement-breakpoint
CREATE TABLE "whatsapp"."template" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"language" text NOT NULL,
	"category" text,
	"status" text DEFAULT 'unknown' NOT NULL,
	"components" jsonb,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "whatsapp"."conversation" ADD CONSTRAINT "conversation_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "whatsapp"."account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp"."message" ADD CONSTRAINT "message_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "whatsapp"."conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_account_waba_uidx" ON "whatsapp"."account" USING btree ("waba_id");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_account_phone_uidx" ON "whatsapp"."account" USING btree ("phone_number_id");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_conversation_customer_uidx" ON "whatsapp"."conversation" USING btree ("customer_wa_id");--> statement-breakpoint
CREATE INDEX "whatsapp_conversation_last_message_idx" ON "whatsapp"."conversation" USING btree ("last_message_at");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_message_wamid_uidx" ON "whatsapp"."message" USING btree ("wamid");--> statement-breakpoint
CREATE INDEX "whatsapp_message_conversation_sent_idx" ON "whatsapp"."message" USING btree ("conversation_id","sent_at");--> statement-breakpoint
CREATE INDEX "whatsapp_webhook_event_received_idx" ON "whatsapp"."webhook_event" USING btree ("received_at");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_template_name_language_uidx" ON "whatsapp"."template" USING btree ("name","language");
