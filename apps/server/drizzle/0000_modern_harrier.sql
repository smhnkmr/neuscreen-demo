CREATE TABLE "otp_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"code" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recordings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text,
	"storage_key" text NOT NULL,
	"file_size" bigint NOT NULL,
	"duration" integer,
	"mime_type" text DEFAULT 'video/webm' NOT NULL,
	"status" text DEFAULT 'processing' NOT NULL,
	"user_id" uuid,
	"transcription_status" text,
	"summary" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recordings_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "recordings" ADD CONSTRAINT "recordings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_otp_codes_email" ON "otp_codes" USING btree ("email");--> statement-breakpoint
CREATE INDEX "idx_recordings_slug" ON "recordings" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "idx_recordings_created" ON "recordings" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_recordings_user_id" ON "recordings" USING btree ("user_id");