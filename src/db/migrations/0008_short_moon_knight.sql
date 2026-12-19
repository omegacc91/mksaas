CREATE TABLE "sms_code" (
	"id" text PRIMARY KEY NOT NULL,
	"phone_number" text NOT NULL,
	"code_hash" text NOT NULL,
	"purpose" text DEFAULT 'register' NOT NULL,
	"expires_at" timestamp NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 3 NOT NULL,
	"used_at" timestamp,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "phone_number" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "phone_number_verified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "sms_code_phone_number_idx" ON "sms_code" USING btree ("phone_number");--> statement-breakpoint
CREATE INDEX "sms_code_lookup_idx" ON "sms_code" USING btree ("phone_number","purpose","created_at");--> statement-breakpoint
CREATE INDEX "sms_code_expires_at_idx" ON "sms_code" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "user_phone_number_unique_idx" ON "user" USING btree ("phone_number");