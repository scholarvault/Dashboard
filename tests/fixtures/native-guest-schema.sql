create role anon; create role authenticated; create role service_role bypassrls;
create table public.conference_editions(
"id" uuid default gen_random_uuid() not null,
"series_id" uuid not null,
"organization_id" uuid not null,
"name" text not null,
"short_name" text,
"slug" text not null,
"year" int4,
"description" text,
"website_url" text,
"venue_name" text,
"city" text,
"country" text,
"timezone" text default 'Asia/Kolkata'::text not null,
"delivery_mode" text default 'hybrid'::text not null,
"starts_at" timestamptz,
"ends_at" timestamptz,
"submission_opens_at" timestamptz,
"submission_closes_at" timestamptz,
"registration_opens_at" timestamptz,
"registration_closes_at" timestamptz,
"status" text default 'draft'::text not null,
"currency" text default 'INR'::text not null,
"allowed_embed_origins" text[] default '{}'::text[] not null,
"settings" jsonb default '{}'::jsonb not null,
"brand_config" jsonb default '{}'::jsonb not null,
"created_by" text not null,
"created_at" timestamptz default now() not null,
"updated_at" timestamptz default now() not null,
"lifecycle_status" text default 'draft'::text not null,
"stage_provider" text default 'livekit'::text not null
);
create table public.conference_email_outbox(
"id" uuid default gen_random_uuid() not null,
"conference_edition_id" uuid,
"event_key" text not null,
"idempotency_key" text not null,
"recipient_email" text not null,
"recipient_user_id" text,
"template_key" text not null,
"template_data" jsonb default '{}'::jsonb not null,
"status" text default 'pending'::text not null,
"provider_message_id" text,
"attempts" int4 default 0 not null,
"next_attempt_at" timestamptz,
"last_error" text,
"sent_at" timestamptz,
"created_at" timestamptz default now() not null
);
create table public.conference_guest_access_tokens(
"id" uuid default gen_random_uuid() not null,
"submission_id" uuid not null,
"purpose" text not null,
"token_hash" text not null,
"expires_at" timestamptz not null,
"consumed_at" timestamptz,
"revoked_at" timestamptz,
"created_at" timestamptz default now() not null
);
create table public.conference_guest_authors(
"id" uuid default gen_random_uuid() not null,
"email" text not null,
"email_normalized" text generated always as (lower(btrim(email))) stored,
"full_name" text not null,
"institution" text,
"country" text,
"email_verified_at" timestamptz,
"claimed_user_id" text,
"created_at" timestamptz default now() not null,
"updated_at" timestamptz default now() not null
);
create table public.conference_guest_sessions(
"id" uuid default gen_random_uuid() not null,
"submission_id" uuid not null,
"session_hash" text not null,
"expires_at" timestamptz not null,
"revoked_at" timestamptz,
"created_at" timestamptz default now() not null
);
create table public.conference_participants(
"id" uuid default gen_random_uuid() not null,
"conference_edition_id" uuid not null,
"registration_id" uuid,
"user_id" text,
"participation_status" text default 'registered'::text not null,
"checked_in_at" timestamptz,
"attended_at" timestamptz,
"presented_at" timestamptz,
"confirmed_by" text,
"updated_at" timestamptz default now() not null,
"created_at" timestamptz default now() not null,
"person_id" uuid
);
create table public.conference_payments(
"id" uuid default gen_random_uuid() not null,
"registration_id" uuid not null,
"provider" text not null,
"provider_payment_id" text,
"provider_checkout_id" text,
"amount" numeric not null,
"currency" text not null,
"status" text default 'pending'::text not null,
"metadata" jsonb default '{}'::jsonb not null,
"paid_at" timestamptz,
"created_at" timestamptz default now() not null,
"updated_at" timestamptz default now() not null
);
create table public.conference_registration_categories(
"id" uuid default gen_random_uuid() not null,
"conference_edition_id" uuid not null,
"name" text not null,
"code" text not null,
"participant_type" text not null,
"participation_mode" text default 'hybrid'::text not null,
"amount" numeric default 0 not null,
"currency" text default 'INR'::text not null,
"opens_at" timestamptz,
"closes_at" timestamptz,
"eligibility_rules" jsonb default '{}'::jsonb not null,
"payment_config" jsonb default '{}'::jsonb not null,
"is_active" bool default true not null
);
create table public.conference_registrations(
"id" uuid default gen_random_uuid() not null,
"conference_edition_id" uuid not null,
"category_id" uuid,
"submission_id" uuid,
"user_id" text not null,
"registration_number" text not null,
"participant_type" text not null,
"participation_mode" text not null,
"attendee_snapshot" jsonb default '{}'::jsonb not null,
"custom_answers" jsonb default '{}'::jsonb not null,
"payment_status" text default 'not_started'::text not null,
"registration_status" text default 'pending'::text not null,
"amount_due" numeric default 0 not null,
"currency" text default 'INR'::text not null,
"confirmed_at" timestamptz,
"created_at" timestamptz default now() not null,
"updated_at" timestamptz default now() not null
);
create table public.conference_submission_authors(
"id" uuid default gen_random_uuid() not null,
"submission_id" uuid not null,
"user_id" text,
"name" text not null,
"email" text not null,
"institution" text,
"country" text,
"orcid_id" text,
"author_order" int4 default 1 not null,
"is_corresponding" bool default false not null,
"is_presenting" bool default false not null,
"created_at" timestamptz default now() not null
);
create table public.conference_submission_events(
"id" uuid default gen_random_uuid() not null,
"submission_id" uuid not null,
"event_type" text not null,
"previous_state" jsonb,
"new_state" jsonb,
"reason" text,
"actor_user_id" text,
"visible_to_author" bool default true not null,
"created_at" timestamptz default now() not null,
"actor_guest_id" uuid
);
create table public.conference_submission_versions(
"id" uuid default gen_random_uuid() not null,
"submission_id" uuid not null,
"version_number" int4 not null,
"version_type" text default 'original'::text not null,
"storage_bucket" text not null,
"storage_path" text not null,
"original_filename" text not null,
"mime_type" text not null,
"file_size" int8 not null,
"checksum" text,
"response_note" text,
"uploaded_by" text,
"created_at" timestamptz default now() not null,
"uploaded_by_guest_id" uuid
);
create table public.conference_submissions(
"id" uuid default gen_random_uuid() not null,
"conference_edition_id" uuid not null,
"track_id" uuid,
"owner_user_id" text,
"submission_number" text not null,
"submission_type" text default 'abstract'::text not null,
"title" text not null,
"abstract" text,
"keywords" text[] default '{}'::text[] not null,
"custom_answers" jsonb default '{}'::jsonb not null,
"submission_status" text default 'submitted'::text not null,
"screening_status" text default 'pending'::text not null,
"review_status" text default 'unassigned'::text not null,
"decision_status" text default 'pending'::text not null,
"submitted_at" timestamptz,
"withdrawn_at" timestamptz,
"created_at" timestamptz default now() not null,
"updated_at" timestamptz default now() not null,
"guest_author_id" uuid,
"email_verification_status" text default 'legacy'::text not null,
"screening_started_at" timestamptz,
"revision_due_at" timestamptz
);
create table public.conference_tracks(
"id" uuid default gen_random_uuid() not null,
"conference_edition_id" uuid not null,
"name" text not null,
"code" text,
"description" text,
"sort_order" int4 default 0 not null,
"is_active" bool default true not null,
"created_at" timestamptz default now() not null
);
alter table public.conference_editions add constraint "conference_editions_delivery_mode_check" CHECK ((delivery_mode = ANY (ARRAY['physical'::text, 'virtual'::text, 'hybrid'::text])));
alter table public.conference_editions add constraint "conference_editions_lifecycle_status_check" CHECK ((lifecycle_status = ANY (ARRAY['draft'::text, 'connecting'::text, 'ready'::text, 'live'::text, 'closing'::text, 'completed'::text])));
alter table public.conference_editions add constraint "conference_editions_pkey" PRIMARY KEY (id);
alter table public.conference_editions add constraint "conference_editions_slug_key" UNIQUE (slug);
alter table public.conference_editions add constraint "conference_editions_stage_provider_check" CHECK ((stage_provider = ANY (ARRAY['livekit'::text, 'realtimekit'::text])));
alter table public.conference_editions add constraint "conference_editions_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'published'::text, 'submission_open'::text, 'review'::text, 'registration_open'::text, 'live'::text, 'completed'::text, 'archived'::text])));
alter table public.conference_email_outbox add constraint "conference_email_outbox_idempotency_key_key" UNIQUE (idempotency_key);
alter table public.conference_email_outbox add constraint "conference_email_outbox_pkey" PRIMARY KEY (id);
alter table public.conference_email_outbox add constraint "conference_email_outbox_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'processing'::text, 'sent'::text, 'failed'::text, 'cancelled'::text])));
alter table public.conference_guest_access_tokens add constraint "conference_guest_access_tokens_pkey" PRIMARY KEY (id);
alter table public.conference_guest_access_tokens add constraint "conference_guest_access_tokens_purpose_check" CHECK ((purpose = ANY (ARRAY['email_confirmation'::text, 'tracker_access'::text])));
alter table public.conference_guest_access_tokens add constraint "conference_guest_access_tokens_token_hash_key" UNIQUE (token_hash);
alter table public.conference_guest_authors add constraint "conference_guest_authors_pkey" PRIMARY KEY (id);
alter table public.conference_guest_sessions add constraint "conference_guest_sessions_pkey" PRIMARY KEY (id);
alter table public.conference_guest_sessions add constraint "conference_guest_sessions_session_hash_key" UNIQUE (session_hash);
alter table public.conference_participants add constraint "conference_participants_identity_check" CHECK (((person_id IS NOT NULL) OR (registration_id IS NOT NULL)));
alter table public.conference_participants add constraint "conference_participants_participation_status_check" CHECK ((participation_status = ANY (ARRAY['registered'::text, 'checked_in'::text, 'attended'::text, 'presented'::text, 'no_show'::text])));
alter table public.conference_participants add constraint "conference_participants_pkey" PRIMARY KEY (id);
alter table public.conference_participants add constraint "conference_participants_registration_id_key" UNIQUE (registration_id);
alter table public.conference_payments add constraint "conference_payments_pkey" PRIMARY KEY (id);
alter table public.conference_payments add constraint "conference_payments_provider_provider_payment_id_key" UNIQUE (provider, provider_payment_id);
alter table public.conference_payments add constraint "conference_payments_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'paid'::text, 'failed'::text, 'cancelled'::text, 'refund_pending'::text, 'refunded'::text, 'partially_refunded'::text])));
alter table public.conference_registration_categories add constraint "conference_registration_categori_conference_edition_id_code_key" UNIQUE (conference_edition_id, code);
alter table public.conference_registration_categories add constraint "conference_registration_categories_participant_type_check" CHECK ((participant_type = ANY (ARRAY['presenter'::text, 'co_author'::text, 'delegate'::text, 'listener'::text, 'speaker'::text, 'committee'::text, 'guest'::text])));
alter table public.conference_registration_categories add constraint "conference_registration_categories_participation_mode_check" CHECK ((participation_mode = ANY (ARRAY['physical'::text, 'virtual'::text, 'hybrid'::text])));
alter table public.conference_registration_categories add constraint "conference_registration_categories_pkey" PRIMARY KEY (id);
alter table public.conference_registrations add constraint "conference_registrations_participation_mode_check" CHECK ((participation_mode = ANY (ARRAY['physical'::text, 'virtual'::text])));
alter table public.conference_registrations add constraint "conference_registrations_payment_status_check" CHECK ((payment_status = ANY (ARRAY['not_started'::text, 'awaiting_payment'::text, 'paid'::text, 'waived'::text, 'failed'::text, 'cancelled'::text, 'refund_pending'::text, 'refunded'::text])));
alter table public.conference_registrations add constraint "conference_registrations_pkey" PRIMARY KEY (id);
alter table public.conference_registrations add constraint "conference_registrations_registration_number_key" UNIQUE (registration_number);
alter table public.conference_registrations add constraint "conference_registrations_registration_status_check" CHECK ((registration_status = ANY (ARRAY['pending'::text, 'confirmed'::text, 'cancelled'::text])));
alter table public.conference_submission_authors add constraint "conference_submission_authors_pkey" PRIMARY KEY (id);
alter table public.conference_submission_authors add constraint "conference_submission_authors_submission_id_email_key" UNIQUE (submission_id, email);
alter table public.conference_submission_events add constraint "conference_submission_events_actor" CHECK (((actor_user_id IS NOT NULL) OR (actor_guest_id IS NOT NULL)));
alter table public.conference_submission_events add constraint "conference_submission_events_pkey" PRIMARY KEY (id);
alter table public.conference_submission_versions add constraint "conference_submission_versions_actor" CHECK (((uploaded_by IS NOT NULL) OR (uploaded_by_guest_id IS NOT NULL)));
alter table public.conference_submission_versions add constraint "conference_submission_versions_pkey" PRIMARY KEY (id);
alter table public.conference_submission_versions add constraint "conference_submission_versions_submission_id_version_number_key" UNIQUE (submission_id, version_number);
alter table public.conference_submission_versions add constraint "conference_submission_versions_version_type_check" CHECK ((version_type = ANY (ARRAY['original'::text, 'revision'::text, 'camera_ready'::text, 'supplementary'::text])));
alter table public.conference_submissions add constraint "conference_submissions_decision_status_check" CHECK ((decision_status = ANY (ARRAY['pending'::text, 'accepted'::text, 'minor_revision'::text, 'major_revision'::text, 'rejected'::text])));
alter table public.conference_submissions add constraint "conference_submissions_email_verification_status_check" CHECK ((email_verification_status = ANY (ARRAY['legacy'::text, 'pending'::text, 'verified'::text])));
alter table public.conference_submissions add constraint "conference_submissions_owner_or_guest" CHECK (((owner_user_id IS NOT NULL) OR (guest_author_id IS NOT NULL)));
alter table public.conference_submissions add constraint "conference_submissions_pkey" PRIMARY KEY (id);
alter table public.conference_submissions add constraint "conference_submissions_review_status_check" CHECK ((review_status = ANY (ARRAY['unassigned'::text, 'assigned'::text, 'in_progress'::text, 'completed'::text])));
alter table public.conference_submissions add constraint "conference_submissions_screening_status_check" CHECK ((screening_status = ANY (ARRAY['pending'::text, 'passed'::text, 'revision_required'::text, 'failed'::text])));
alter table public.conference_submissions add constraint "conference_submissions_submission_number_key" UNIQUE (submission_number);
alter table public.conference_submissions add constraint "conference_submissions_submission_status_check" CHECK ((submission_status = ANY (ARRAY['draft'::text, 'submitted'::text, 'withdrawn'::text])));
alter table public.conference_submissions add constraint "conference_submissions_submission_type_check" CHECK ((submission_type = ANY (ARRAY['abstract'::text, 'full_paper'::text, 'poster'::text, 'proposal'::text])));
alter table public.conference_tracks add constraint "conference_tracks_conference_edition_id_name_key" UNIQUE (conference_edition_id, name);
alter table public.conference_tracks add constraint "conference_tracks_pkey" PRIMARY KEY (id);
CREATE UNIQUE INDEX conference_guest_authors_email_unique ON public.conference_guest_authors USING btree (email_normalized);
grant all on all tables in schema public to service_role;
