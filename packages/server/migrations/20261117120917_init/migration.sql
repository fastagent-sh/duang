-- Where the tables live: `teams` holds who people are and what a team owns, which is small and
-- cannot be lost; `calls` holds the record of every call, which is most of the rows.
CREATE SCHEMA "teams";
--> statement-breakpoint
CREATE SCHEMA "calls";
--> statement-breakpoint
CREATE TABLE "calls"."call_attempts" (
	"call_id" text,
	"position" integer,
	"provider" text NOT NULL,
	"operation" text,
	"credential" jsonb NOT NULL,
	"hold" bigint NOT NULL,
	"ignored_filters" jsonb,
	"started_at" timestamp with time zone NOT NULL,
	"end" jsonb,
	"settlement" jsonb,
	"delivered_at" timestamp with time zone,
	CONSTRAINT "call_attempts_pkey" PRIMARY KEY("call_id","position"),
	CONSTRAINT "call_attempts_hold_check" CHECK ("hold" >= 0)
);
--> statement-breakpoint
CREATE TABLE "calls"."calls" (
	"id" text PRIMARY KEY,
	"team_id" text NOT NULL,
	"key_id" text NOT NULL,
	"surface" text NOT NULL,
	"target" jsonb NOT NULL,
	"metadata" jsonb NOT NULL,
	"idempotency_key" text,
	"idempotency_fingerprint" text,
	"max_cost" bigint NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"status" jsonb NOT NULL,
	"status_kind" text NOT NULL,
	"revision" integer NOT NULL,
	CONSTRAINT "calls_idempotency_check" CHECK (("idempotency_key" is null) = ("idempotency_fingerprint" is null)),
	CONSTRAINT "calls_revision_check" CHECK ("revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "teams"."connection_approvals" (
	"id" text PRIMARY KEY,
	"state_hash" text NOT NULL UNIQUE,
	"link_id" text NOT NULL,
	"team_id" text NOT NULL,
	"provider" text NOT NULL,
	"user_id" text NOT NULL,
	"code_verifier" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "teams"."connection_links" (
	"id" text PRIMARY KEY,
	"token" text NOT NULL UNIQUE,
	"team_id" text NOT NULL,
	"provider" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"connection_id" text,
	"repairs" text,
	CONSTRAINT "connection_links_closed_check" CHECK (("closed_at" is null) = ("connection_id" is null))
);
--> statement-breakpoint
CREATE TABLE "teams"."connection_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "teams"."connection_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"team_id" text NOT NULL,
	"provider" text NOT NULL,
	"connection_id" text NOT NULL,
	"kind" text NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_id" text,
	"default_id" text,
	"revision" integer NOT NULL,
	"reason" text,
	"happened_at" timestamp with time zone NOT NULL,
	CONSTRAINT "connection_events_team_id_provider_revision_key" UNIQUE("team_id","provider","revision"),
	CONSTRAINT "connection_events_kind_check" CHECK ("kind" in ('added', 'renamed', 'authorized', 'deleted', 'default_changed', 'authorization_failed')),
	CONSTRAINT "connection_events_actor_check" CHECK (("actor_kind" = 'member') = ("actor_id" is not null) and "actor_kind" in ('member', 'provider'))
);
--> statement-breakpoint
CREATE TABLE "teams"."connection_sets" (
	"team_id" text,
	"provider" text,
	"default_id" text NOT NULL,
	"revision" integer NOT NULL,
	CONSTRAINT "connection_sets_pkey" PRIMARY KEY("team_id","provider"),
	CONSTRAINT "connection_sets_revision_check" CHECK ("revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "teams"."connections" (
	"id" text PRIMARY KEY,
	"team_id" text NOT NULL,
	"provider" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"secret_ref" text NOT NULL,
	"expires_at" timestamp with time zone,
	"account_subject" text,
	"account_label" text,
	"scopes" text[],
	"state" text NOT NULL,
	"state_reason" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "connections_kind_check" CHECK ("kind" in ('api_key', 'oauth')),
	CONSTRAINT "connections_state_check" CHECK ("state" in ('active', 'needs_authorization', 'deleted')),
	CONSTRAINT "connections_state_reason_check" CHECK (("state" = 'needs_authorization') = ("state_reason" is not null)),
	CONSTRAINT "connections_account_check" CHECK (("account_subject" is null) = ("account_label" is null)),
	CONSTRAINT "connections_oauth_check" CHECK (("kind" = 'oauth') = ("scopes" is not null))
);
--> statement-breakpoint
CREATE TABLE "teams"."secrets" (
	"ref" text PRIMARY KEY,
	"team_id" text NOT NULL,
	"provider" text NOT NULL,
	"scope" text NOT NULL,
	"iv" bytea NOT NULL,
	"ciphertext" bytea NOT NULL,
	"access_expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teams"."team_data_keys" (
	"team_id" text PRIMARY KEY,
	"key_id" text NOT NULL,
	"wrapped" bytea NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teams"."custom_providers" (
	"team_id" text,
	"name" text,
	"base_url" text NOT NULL,
	"fields" jsonb,
	"inject" jsonb NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"operations" jsonb,
	"operations_id" text,
	"operations_imported_at" timestamp with time zone,
	CONSTRAINT "custom_providers_pkey" PRIMARY KEY("team_id","name"),
	CONSTRAINT "custom_providers_operations_check" CHECK (("operations" is null) = ("operations_id" is null) and ("operations" is null) = ("operations_imported_at" is null))
);
--> statement-breakpoint
CREATE TABLE "teams"."device_keys" (
	"key_id" text PRIMARY KEY,
	"team_id" text NOT NULL,
	"user_id" text NOT NULL,
	"device_label" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teams"."mcp_grant_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "teams"."mcp_grant_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"team_id" text NOT NULL,
	"grant_id" text NOT NULL,
	"user_id" text NOT NULL,
	"client_id" text NOT NULL,
	"client_name" text NOT NULL,
	"actor_id" text,
	"action" text NOT NULL,
	"happened_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mcp_grant_events_action_check" CHECK ("action" in ('approved', 'revoked', 'left'))
);
--> statement-breakpoint
CREATE TABLE "teams"."team_key_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "teams"."team_key_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"team_id" text NOT NULL,
	"key_id" text NOT NULL,
	"key_name" text NOT NULL,
	"actor_id" text NOT NULL,
	"action" text NOT NULL,
	"happened_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "team_key_events_action_check" CHECK ("action" in ('created', 'revoked'))
);
--> statement-breakpoint
CREATE TABLE "teams"."account" (
	"id" text PRIMARY KEY,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teams"."apikey" (
	"id" text PRIMARY KEY,
	"config_id" text NOT NULL,
	"name" text,
	"start" text,
	"reference_id" text NOT NULL,
	"prefix" text,
	"key" text NOT NULL,
	"refill_interval" integer,
	"refill_amount" integer,
	"last_refill_at" timestamp with time zone,
	"enabled" boolean DEFAULT true,
	"rate_limit_enabled" boolean DEFAULT false,
	"rate_limit_time_window" integer,
	"rate_limit_max" integer,
	"request_count" integer DEFAULT 0,
	"remaining" integer,
	"last_request" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"permissions" text,
	"metadata" text
);
--> statement-breakpoint
CREATE TABLE "teams"."device_code" (
	"id" text PRIMARY KEY,
	"device_code" text NOT NULL,
	"user_code" text NOT NULL,
	"user_id" text,
	"expires_at" timestamp with time zone NOT NULL,
	"status" text NOT NULL,
	"last_polled_at" timestamp with time zone,
	"polling_interval" integer,
	"client_id" text,
	"scope" text,
	"team_id" text,
	"device_label" text,
	CONSTRAINT "device_code_status_check" CHECK ("status" in ('pending', 'approved', 'denied')),
	CONSTRAINT "device_code_approved_names_team_check" CHECK ("status" <> 'approved' or "team_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "teams"."invitation" (
	"id" text PRIMARY KEY,
	"organization_id" text NOT NULL,
	"email" text NOT NULL,
	"role" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"inviter_id" text NOT NULL,
	CONSTRAINT "invitation_role_check" CHECK ("role" in ('owner', 'member'))
);
--> statement-breakpoint
CREATE TABLE "teams"."member" (
	"id" text PRIMARY KEY,
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text DEFAULT 'member' NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "member_organization_id_user_id_key" UNIQUE("organization_id","user_id"),
	CONSTRAINT "member_role_check" CHECK ("role" in ('owner', 'member'))
);
--> statement-breakpoint
CREATE TABLE "teams"."oauth_access_token" (
	"id" text PRIMARY KEY,
	"token" text NOT NULL UNIQUE,
	"client_id" text NOT NULL,
	"session_id" text,
	"user_id" text,
	"reference_id" text,
	"authorization_code_id" text,
	"resources" text[],
	"requested_user_info_claims" text[],
	"refresh_id" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"revoked" timestamp with time zone,
	"confirmation" jsonb,
	"scopes" text[] NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teams"."oauth_client" (
	"id" text PRIMARY KEY,
	"client_id" text NOT NULL UNIQUE,
	"client_secret" text,
	"client_discovery_id" text,
	"disabled" boolean DEFAULT false,
	"skip_consent" boolean,
	"enable_end_session" boolean,
	"subject_type" text,
	"scopes" text[],
	"client_credentials_scopes" text[] DEFAULT '{}'::text[],
	"user_id" text,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	"name" text,
	"uri" text,
	"icon" text,
	"contacts" text[],
	"tos" text,
	"policy" text,
	"software_id" text,
	"software_version" text,
	"software_statement" text,
	"redirect_uris" text[] NOT NULL,
	"post_logout_redirect_uris" text[],
	"backchannel_logout_uri" text,
	"backchannel_logout_session_required" boolean,
	"token_endpoint_auth_method" text,
	"application_type" text,
	"jwks" text,
	"jwks_uri" text,
	"grant_types" text[],
	"response_types" text[],
	"require_pkce" boolean,
	"dpop_bound_access_tokens" boolean DEFAULT false,
	"reference_id" text,
	"metadata" jsonb
);
--> statement-breakpoint
CREATE TABLE "teams"."oauth_client_assertion" (
	"id" text PRIMARY KEY,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teams"."oauth_client_resource" (
	"id" text PRIMARY KEY,
	"client_id" text NOT NULL,
	"resource_id" text NOT NULL,
	"metadata" jsonb,
	"created_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "teams"."oauth_consent" (
	"id" text PRIMARY KEY,
	"client_id" text NOT NULL,
	"user_id" text,
	"reference_id" text,
	"resources" text[],
	"requested_user_info_claims" text[],
	"scopes" text[] NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teams"."oauth_refresh_token" (
	"id" text PRIMARY KEY,
	"token" text NOT NULL UNIQUE,
	"client_id" text NOT NULL,
	"session_id" text,
	"user_id" text NOT NULL,
	"reference_id" text,
	"authorization_code_id" text,
	"resources" text[],
	"requested_user_info_claims" text[],
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"revoked" timestamp with time zone,
	"rotated_at" timestamp with time zone,
	"rotation_replay_response" text,
	"rotation_replay_expires_at" timestamp with time zone,
	"auth_time" timestamp with time zone,
	"confirmation" jsonb,
	"scopes" text[] NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teams"."oauth_resource" (
	"id" text PRIMARY KEY,
	"identifier" text NOT NULL UNIQUE,
	"name" text NOT NULL,
	"access_token_ttl" integer,
	"refresh_token_ttl" integer,
	"signing_algorithm" text,
	"signing_key_id" text,
	"allowed_scopes" text[],
	"custom_claims" jsonb,
	"dpop_bound_access_tokens_required" boolean DEFAULT false,
	"disabled" boolean DEFAULT false,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	"policy_version" integer DEFAULT 1,
	"metadata" jsonb
);
--> statement-breakpoint
CREATE TABLE "teams"."organization" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"slug" text NOT NULL UNIQUE,
	"logo" text,
	"created_at" timestamp with time zone NOT NULL,
	"metadata" text
);
--> statement-breakpoint
CREATE TABLE "teams"."rate_limit" (
	"id" text PRIMARY KEY,
	"key" text NOT NULL UNIQUE,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teams"."session" (
	"id" text PRIMARY KEY,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL UNIQUE,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	"active_organization_id" text,
	"impersonated_by" text
);
--> statement-breakpoint
CREATE TABLE "teams"."user" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"email" text NOT NULL UNIQUE,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"role" text,
	"banned" boolean DEFAULT false,
	"ban_reason" text,
	"ban_expires" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "teams"."verification" (
	"id" text PRIMARY KEY,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "call_attempts_undelivered_idx" ON "calls"."call_attempts" ("call_id","position") WHERE "delivered_at" is null and "credential"->>'kind' = 'duang' and "settlement"->>'kind' = 'settled';--> statement-breakpoint
CREATE UNIQUE INDEX "calls_idempotency_key" ON "calls"."calls" ("team_id","idempotency_key") WHERE "idempotency_key" is not null;--> statement-breakpoint
CREATE INDEX "calls_team_id_received_at_idx" ON "calls"."calls" ("team_id","received_at");--> statement-breakpoint
CREATE INDEX "calls_status_kind_idx" ON "calls"."calls" ("status_kind","received_at");--> statement-breakpoint
CREATE INDEX "connection_approvals_link_id_idx" ON "teams"."connection_approvals" ("link_id");--> statement-breakpoint
CREATE UNIQUE INDEX "connection_links_pending_key" ON "teams"."connection_links" ("team_id","provider",coalesce("repairs", '')) WHERE "closed_at" is null;--> statement-breakpoint
CREATE INDEX "connection_events_connection_id_idx" ON "teams"."connection_events" ("connection_id");--> statement-breakpoint
CREATE INDEX "connections_team_id_provider_idx" ON "teams"."connections" ("team_id","provider");--> statement-breakpoint
CREATE INDEX "secrets_team_id_idx" ON "teams"."secrets" ("team_id");--> statement-breakpoint
CREATE INDEX "device_keys_member_idx" ON "teams"."device_keys" ("team_id","user_id");--> statement-breakpoint
CREATE INDEX "mcp_grant_events_grant_id_idx" ON "teams"."mcp_grant_events" ("grant_id");--> statement-breakpoint
CREATE INDEX "mcp_grant_events_team_id_idx" ON "teams"."mcp_grant_events" ("team_id");--> statement-breakpoint
CREATE INDEX "team_key_events_key_id_idx" ON "teams"."team_key_events" ("key_id");--> statement-breakpoint
CREATE INDEX "account_user_id_idx" ON "teams"."account" ("user_id");--> statement-breakpoint
CREATE INDEX "apikey_config_id_idx" ON "teams"."apikey" ("config_id");--> statement-breakpoint
CREATE INDEX "apikey_reference_id_idx" ON "teams"."apikey" ("reference_id");--> statement-breakpoint
CREATE INDEX "apikey_key_idx" ON "teams"."apikey" ("key");--> statement-breakpoint
CREATE UNIQUE INDEX "device_code_device_code_idx" ON "teams"."device_code" ("device_code");--> statement-breakpoint
CREATE UNIQUE INDEX "device_code_user_code_idx" ON "teams"."device_code" ("user_code");--> statement-breakpoint
CREATE INDEX "device_code_user_id_idx" ON "teams"."device_code" ("user_id");--> statement-breakpoint
CREATE INDEX "device_code_team_id_idx" ON "teams"."device_code" ("team_id");--> statement-breakpoint
CREATE INDEX "invitation_organization_id_idx" ON "teams"."invitation" ("organization_id");--> statement-breakpoint
CREATE INDEX "invitation_email_idx" ON "teams"."invitation" ("email");--> statement-breakpoint
CREATE INDEX "member_user_id_idx" ON "teams"."member" ("user_id");--> statement-breakpoint
CREATE INDEX "oauth_access_token_client_id_idx" ON "teams"."oauth_access_token" ("client_id");--> statement-breakpoint
CREATE INDEX "oauth_access_token_session_id_idx" ON "teams"."oauth_access_token" ("session_id");--> statement-breakpoint
CREATE INDEX "oauth_access_token_user_id_idx" ON "teams"."oauth_access_token" ("user_id");--> statement-breakpoint
CREATE INDEX "oauth_access_token_reference_id_idx" ON "teams"."oauth_access_token" ("reference_id");--> statement-breakpoint
CREATE INDEX "oauth_access_token_authorization_code_id_idx" ON "teams"."oauth_access_token" ("authorization_code_id");--> statement-breakpoint
CREATE INDEX "oauth_access_token_refresh_id_idx" ON "teams"."oauth_access_token" ("refresh_id");--> statement-breakpoint
CREATE INDEX "oauth_client_user_id_idx" ON "teams"."oauth_client" ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "oauth_client_resource_client_id_resource_id_uidx" ON "teams"."oauth_client_resource" ("client_id","resource_id");--> statement-breakpoint
CREATE INDEX "oauth_client_resource_client_id_idx" ON "teams"."oauth_client_resource" ("client_id");--> statement-breakpoint
CREATE INDEX "oauth_client_resource_resource_id_idx" ON "teams"."oauth_client_resource" ("resource_id");--> statement-breakpoint
CREATE INDEX "oauth_consent_client_id_idx" ON "teams"."oauth_consent" ("client_id");--> statement-breakpoint
CREATE INDEX "oauth_consent_user_id_idx" ON "teams"."oauth_consent" ("user_id");--> statement-breakpoint
CREATE INDEX "oauth_consent_reference_id_idx" ON "teams"."oauth_consent" ("reference_id");--> statement-breakpoint
CREATE INDEX "oauth_refresh_token_client_id_idx" ON "teams"."oauth_refresh_token" ("client_id");--> statement-breakpoint
CREATE INDEX "oauth_refresh_token_session_id_idx" ON "teams"."oauth_refresh_token" ("session_id");--> statement-breakpoint
CREATE INDEX "oauth_refresh_token_user_id_idx" ON "teams"."oauth_refresh_token" ("user_id");--> statement-breakpoint
CREATE INDEX "oauth_refresh_token_reference_id_idx" ON "teams"."oauth_refresh_token" ("reference_id");--> statement-breakpoint
CREATE INDEX "oauth_refresh_token_authorization_code_id_idx" ON "teams"."oauth_refresh_token" ("authorization_code_id");--> statement-breakpoint
CREATE INDEX "session_user_id_idx" ON "teams"."session" ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "teams"."verification" ("identifier");--> statement-breakpoint
ALTER TABLE "calls"."call_attempts" ADD CONSTRAINT "call_attempts_call_id_calls_id_fkey" FOREIGN KEY ("call_id") REFERENCES "calls"."calls"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "calls"."calls" ADD CONSTRAINT "calls_team_id_organization_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"."organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."connection_approvals" ADD CONSTRAINT "connection_approvals_link_id_connection_links_id_fkey" FOREIGN KEY ("link_id") REFERENCES "teams"."connection_links"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."connection_approvals" ADD CONSTRAINT "connection_approvals_team_id_organization_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"."organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."connection_approvals" ADD CONSTRAINT "connection_approvals_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "teams"."user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."connection_links" ADD CONSTRAINT "connection_links_team_id_organization_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"."organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."connection_sets" ADD CONSTRAINT "connection_sets_team_id_organization_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"."organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."connections" ADD CONSTRAINT "connections_qHcHqXEBzciq_fkey" FOREIGN KEY ("team_id","provider") REFERENCES "teams"."connection_sets"("team_id","provider") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."secrets" ADD CONSTRAINT "secrets_team_id_organization_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"."organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."team_data_keys" ADD CONSTRAINT "team_data_keys_team_id_organization_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"."organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."custom_providers" ADD CONSTRAINT "custom_providers_team_id_organization_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"."organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."device_keys" ADD CONSTRAINT "device_keys_key_id_apikey_id_fkey" FOREIGN KEY ("key_id") REFERENCES "teams"."apikey"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."account" ADD CONSTRAINT "account_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "teams"."user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."apikey" ADD CONSTRAINT "apikey_reference_id_organization_id_fkey" FOREIGN KEY ("reference_id") REFERENCES "teams"."organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."device_code" ADD CONSTRAINT "device_code_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "teams"."user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."device_code" ADD CONSTRAINT "device_code_team_id_organization_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"."organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."invitation" ADD CONSTRAINT "invitation_organization_id_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "teams"."organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."invitation" ADD CONSTRAINT "invitation_inviter_id_user_id_fkey" FOREIGN KEY ("inviter_id") REFERENCES "teams"."user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."member" ADD CONSTRAINT "member_organization_id_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "teams"."organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."member" ADD CONSTRAINT "member_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "teams"."user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."oauth_access_token" ADD CONSTRAINT "oauth_access_token_client_id_oauth_client_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "teams"."oauth_client"("client_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."oauth_access_token" ADD CONSTRAINT "oauth_access_token_session_id_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "teams"."session"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "teams"."oauth_access_token" ADD CONSTRAINT "oauth_access_token_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "teams"."user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."oauth_access_token" ADD CONSTRAINT "oauth_access_token_reference_id_organization_id_fkey" FOREIGN KEY ("reference_id") REFERENCES "teams"."organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."oauth_access_token" ADD CONSTRAINT "oauth_access_token_refresh_id_oauth_refresh_token_id_fkey" FOREIGN KEY ("refresh_id") REFERENCES "teams"."oauth_refresh_token"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."oauth_client" ADD CONSTRAINT "oauth_client_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "teams"."user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."oauth_client_resource" ADD CONSTRAINT "oauth_client_resource_client_id_oauth_client_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "teams"."oauth_client"("client_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."oauth_client_resource" ADD CONSTRAINT "oauth_client_resource_dn2L1gs9Dolm_fkey" FOREIGN KEY ("resource_id") REFERENCES "teams"."oauth_resource"("identifier") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."oauth_consent" ADD CONSTRAINT "oauth_consent_client_id_oauth_client_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "teams"."oauth_client"("client_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."oauth_consent" ADD CONSTRAINT "oauth_consent_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "teams"."user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."oauth_consent" ADD CONSTRAINT "oauth_consent_reference_id_organization_id_fkey" FOREIGN KEY ("reference_id") REFERENCES "teams"."organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."oauth_refresh_token" ADD CONSTRAINT "oauth_refresh_token_client_id_oauth_client_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "teams"."oauth_client"("client_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."oauth_refresh_token" ADD CONSTRAINT "oauth_refresh_token_session_id_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "teams"."session"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "teams"."oauth_refresh_token" ADD CONSTRAINT "oauth_refresh_token_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "teams"."user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."oauth_refresh_token" ADD CONSTRAINT "oauth_refresh_token_reference_id_organization_id_fkey" FOREIGN KEY ("reference_id") REFERENCES "teams"."organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams"."session" ADD CONSTRAINT "session_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "teams"."user"("id") ON DELETE CASCADE;
--> statement-breakpoint

-- Rules the database keeps for every writer are below. Drizzle does not know them, so they are
-- written here rather than generated. Their functions are in `teams` with the tables they
-- guard, and name those tables with their schema.

-- Rules the database keeps for every writer, not only the server. Drizzle does not know them, so
-- they live here rather than in the generated migration.

-- A team always has an owner. Checking this before writing is not enough when two owners leave
-- at the same moment, so the database checks it when the transaction commits, one team at a
-- time. Deleting the team itself is allowed to remove all its members.
CREATE FUNCTION "teams".require_team_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(OLD.organization_id, 719284104));
  IF EXISTS (SELECT 1 FROM "teams".organization WHERE id = OLD.organization_id)
    AND NOT EXISTS (
      SELECT 1 FROM "teams".member WHERE organization_id = OLD.organization_id AND role = 'owner'
    ) THEN
    RAISE EXCEPTION 'A team must retain an owner'
      USING ERRCODE = '23514', CONSTRAINT = 'team_requires_owner';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER require_team_owner
AFTER UPDATE OF role, organization_id OR DELETE ON "teams".member
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "teams".require_team_owner();
--> statement-breakpoint

-- An invitation lends its inviter's authority to someone else, so it ends when the inviter stops
-- being an owner of the team: removed, or demoted. Better Auth only checks the inviter when an
-- invitation is read, never when it is accepted.
CREATE FUNCTION "teams".cancel_invitations_of_former_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "teams".invitation SET status = 'canceled'
  WHERE organization_id = OLD.organization_id
    AND inviter_id = OLD.user_id
    AND status = 'pending';
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER cancel_invitations_of_removed_member
AFTER DELETE ON "teams".member
FOR EACH ROW EXECUTE FUNCTION "teams".cancel_invitations_of_former_owner();
--> statement-breakpoint
CREATE TRIGGER cancel_invitations_of_demoted_owner
AFTER UPDATE OF role ON "teams".member
FOR EACH ROW WHEN (OLD.role = 'owner' AND NEW.role <> 'owner')
EXECUTE FUNCTION "teams".cancel_invitations_of_former_owner();
--> statement-breakpoint

-- The record of who created and who revoked a team's keys is only worth anything if it cannot be
-- edited, by the application or by anyone else who can write to the database.
CREATE FUNCTION "teams".refuse_key_event_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'team_key_events is append-only' USING ERRCODE = '23001';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER team_key_events_append_only
BEFORE UPDATE OR DELETE ON "teams".team_key_events
FOR EACH ROW EXECUTE FUNCTION "teams".refuse_key_event_change();
--> statement-breakpoint
CREATE TRIGGER team_key_events_no_truncate
BEFORE TRUNCATE ON "teams".team_key_events
FOR EACH STATEMENT EXECUTE FUNCTION "teams".refuse_key_event_change();
--> statement-breakpoint

-- Who changed a team's connections is only worth anything if it cannot be edited, by the
-- application or by anyone else who can write to the database.
CREATE FUNCTION "teams".refuse_connection_event_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'connection_events is append-only' USING ERRCODE = '23001';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER connection_events_append_only
BEFORE UPDATE OR DELETE ON "teams".connection_events
FOR EACH ROW EXECUTE FUNCTION "teams".refuse_connection_event_change();
--> statement-breakpoint
CREATE TRIGGER connection_events_no_truncate
BEFORE TRUNCATE ON "teams".connection_events
FOR EACH STATEMENT EXECUTE FUNCTION "teams".refuse_connection_event_change();
--> statement-breakpoint

-- Rules the database keeps for every writer, not only the server: an approval an MCP client holds
-- is a person's, for a team they are in, and ends with their place in it.

-- An approval, and what a client is given under it, is for a person who is in the team it names.
-- Checking this before writing is not enough when the person is removed at the same moment, so
-- the write takes a share of their membership, which removing them needs whole: whichever comes
-- second sees the other.
CREATE FUNCTION "teams".require_member_for_grant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.reference_id IS NULL THEN
    RETURN NEW;
  END IF;
  PERFORM 1 FROM "teams".member
    WHERE organization_id = NEW.reference_id AND user_id = NEW.user_id
    FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'An approval is for a member of the team'
      USING ERRCODE = '23514', CONSTRAINT = 'grant_requires_member';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER require_member_for_consent
BEFORE INSERT ON "teams".oauth_consent
FOR EACH ROW EXECUTE FUNCTION "teams".require_member_for_grant();
--> statement-breakpoint

-- What a client is given stands on the approval, which is withdrawn by deleting it: a token or a
-- refresh that was already under way cannot be issued after that, or the withdrawal would not end
-- it. Sharing the approval's row is what makes the two meet.
CREATE FUNCTION "teams".require_consent_for_token() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.reference_id IS NULL THEN
    RETURN NEW;
  END IF;
  PERFORM 1 FROM "teams".oauth_consent
    WHERE client_id = NEW.client_id
      AND user_id = NEW.user_id
      AND reference_id = NEW.reference_id
    FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A token is given under an approval that stands'
      USING ERRCODE = '23514', CONSTRAINT = 'grant_requires_approval';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER require_consent_for_access_token
BEFORE INSERT ON "teams".oauth_access_token
FOR EACH ROW EXECUTE FUNCTION "teams".require_consent_for_token();
--> statement-breakpoint
CREATE TRIGGER require_consent_for_refresh_token
BEFORE INSERT ON "teams".oauth_refresh_token
FOR EACH ROW EXECUTE FUNCTION "teams".require_consent_for_token();
--> statement-breakpoint

-- Leaving a team, or being removed from it, ends what the person approved for it, with the same
-- commit: the approval, the tokens given under it, and the refresh tokens that would have made
-- more. Approvals for other teams are not touched.
CREATE FUNCTION "teams".end_grants_of_former_member() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "teams".mcp_grant_events (team_id, grant_id, user_id, client_id, client_name, action)
    SELECT c.reference_id, c.id, c.user_id, c.client_id, COALESCE(k.name, ''), 'left'
    FROM "teams".oauth_consent c
    LEFT JOIN "teams".oauth_client k ON k.client_id = c.client_id
    WHERE c.reference_id = OLD.organization_id AND c.user_id = OLD.user_id;
  DELETE FROM "teams".oauth_access_token
    WHERE reference_id = OLD.organization_id AND user_id = OLD.user_id;
  DELETE FROM "teams".oauth_refresh_token
    WHERE reference_id = OLD.organization_id AND user_id = OLD.user_id;
  DELETE FROM "teams".oauth_consent
    WHERE reference_id = OLD.organization_id AND user_id = OLD.user_id;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER end_grants_of_removed_member
AFTER DELETE ON "teams".member
FOR EACH ROW EXECUTE FUNCTION "teams".end_grants_of_former_member();
--> statement-breakpoint

-- When an approval was given, so that what was done under it can be told, after it has ended, from
-- whose it was.
CREATE FUNCTION "teams".record_grant_approved() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "teams".mcp_grant_events (team_id, grant_id, user_id, client_id, client_name, action)
    VALUES (
      NEW.reference_id,
      NEW.id,
      NEW.user_id,
      NEW.client_id,
      COALESCE((SELECT name FROM "teams".oauth_client WHERE client_id = NEW.client_id), ''),
      'approved'
    );
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER record_grant_approved
AFTER INSERT ON "teams".oauth_consent
FOR EACH ROW WHEN (NEW.reference_id IS NOT NULL AND NEW.user_id IS NOT NULL)
EXECUTE FUNCTION "teams".record_grant_approved();
--> statement-breakpoint

-- The record of approvals is only worth anything if it cannot be edited, by the application or by
-- anyone else who can write to the database.
CREATE FUNCTION "teams".refuse_grant_event_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'mcp_grant_events is append-only' USING ERRCODE = '23001';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER mcp_grant_events_append_only
BEFORE UPDATE OR DELETE ON "teams".mcp_grant_events
FOR EACH ROW EXECUTE FUNCTION "teams".refuse_grant_event_change();
--> statement-breakpoint
CREATE TRIGGER mcp_grant_events_no_truncate
BEFORE TRUNCATE ON "teams".mcp_grant_events
FOR EACH STATEMENT EXECUTE FUNCTION "teams".refuse_grant_event_change();
--> statement-breakpoint

-- Rules the database keeps for every writer, not only the server: a device key is a person's, for
-- a team they are in, and ends with their place in it.

-- A device key is for a person who is in the team it names. Checking this before writing is not
-- enough when the person is removed at the same moment, so the write takes a share of their
-- membership, which removing them needs whole: whichever comes second sees the other.
CREATE FUNCTION "teams".require_member_for_device_key() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM "teams".member
    WHERE organization_id = NEW.team_id AND user_id = NEW.user_id
    FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A device key is for a member of the team'
      USING ERRCODE = '23514', CONSTRAINT = 'device_key_requires_member';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER require_member_for_device_key
BEFORE INSERT ON "teams".device_keys
FOR EACH ROW EXECUTE FUNCTION "teams".require_member_for_device_key();
--> statement-breakpoint

-- Leaving a team, or being removed from it, ends what the person's devices were given for it, with
-- the same commit: their keys, and the approvals that no device has redeemed yet. Keys and
-- approvals for other teams are not touched, and neither are the team's own keys.
CREATE FUNCTION "teams".end_devices_of_former_member() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "teams".team_key_events (team_id, key_id, key_name, actor_id, action)
    SELECT d.team_id, d.key_id, COALESCE(k.name, ''), OLD.user_id, 'revoked'
    FROM "teams".device_keys d
    JOIN "teams".apikey k ON k.id = d.key_id
    WHERE d.team_id = OLD.organization_id AND d.user_id = OLD.user_id;
  DELETE FROM "teams".apikey
    WHERE id IN (
      SELECT key_id FROM "teams".device_keys
      WHERE team_id = OLD.organization_id AND user_id = OLD.user_id
    );
  UPDATE "teams".device_code SET status = 'denied'
    WHERE team_id = OLD.organization_id AND user_id = OLD.user_id AND status = 'approved';
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER end_devices_of_removed_member
AFTER DELETE ON "teams".member
FOR EACH ROW EXECUTE FUNCTION "teams".end_devices_of_former_member();
