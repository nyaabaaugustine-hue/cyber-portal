-- Cyber AI billing portal schema.
-- Idempotent: safe to run repeatedly. Additive migrations only.
-- Money is always stored as integer minor units (GH₵ pesewas). Never floats.

create extension if not exists "pgcrypto";

-- =============================================================
-- Identity, tenancy and access
-- =============================================================

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  name text not null default '',
  is_admin boolean not null default false,
  platform_role text not null default 'user'
    constraint users_platform_role_check check (platform_role in ('user','admin','super_admin')),
  email_verified_at timestamptz,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table users add column if not exists platform_role text not null default 'user';
alter table users add column if not exists email_verified_at timestamptz;
alter table users add column if not exists last_login_at timestamptz;

-- Keep the legacy is_admin flag and platform_role in step.
update users set platform_role = 'super_admin' where is_admin = true and platform_role = 'user';

create table if not exists organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  industry text not null default '',
  country text not null default '',
  billing_email text not null default '',
  status text not null default 'active'
    constraint organisations_status_check check (status in ('active','suspended','closed')),
  trial_used boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table organisations add column if not exists billing_email text not null default '';
alter table organisations add column if not exists status text not null default 'active';
alter table organisations add column if not exists trial_used boolean not null default false;

create table if not exists memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  organisation_id uuid not null references organisations(id) on delete cascade,
  role text not null default 'owner'
    constraint memberships_role_check check (role in ('owner','admin','manager','member','employee','viewer')),
  created_at timestamptz not null default now(),
  unique (user_id, organisation_id)
);

alter table memberships add column if not exists role text not null default 'owner';

do $$
begin
  alter table memberships drop constraint if exists memberships_role_check;
  alter table memberships add constraint memberships_role_check
    check (role in ('owner','admin','manager','member','employee','viewer'));
end $$;

create table if not exists workspaces (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  name text not null,
  slug text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organisation_id, slug)
);

create index if not exists workspaces_organisation_idx on workspaces(organisation_id);

create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  user_agent text not null default '',
  ip text not null default '',
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table sessions add column if not exists user_agent text not null default '';
alter table sessions add column if not exists ip text not null default '';

create index if not exists sessions_user_idx on sessions(user_id);

-- Login rate limiting. Counter rows are cleaned up by the expiry sweep.
create table if not exists auth_attempts (
  id uuid primary key default gen_random_uuid(),
  key text not null,
  attempted_at timestamptz not null default now()
);

create index if not exists auth_attempts_key_idx on auth_attempts(key, attempted_at);

-- Single-use tokens for email verification and password reset.
create table if not exists auth_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  kind text not null constraint auth_tokens_kind_check check (kind in ('email_verify','password_reset')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists auth_tokens_user_idx on auth_tokens(user_id, kind);

-- =============================================================
-- Plans, versions and entitlements
-- =============================================================

create table if not exists plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text not null default '',
  price_minor integer not null default 0,
  currency text not null default 'GHS',
  interval text not null default 'monthly'
    constraint plans_interval_check check (interval in ('monthly','yearly')),
  monthly_price_minor integer not null default 0,
  annual_price_minor integer not null default 0,
  sort_order integer not null default 0,
  support_level text not null default 'standard'
    constraint plans_support_level_check check (support_level in ('standard','priority','dedicated','custom')),
  max_employees integer not null default 3,
  max_users integer not null default 1,
  max_runs_per_month integer not null default 200,
  max_documents integer not null default 50,
  max_installations integer not null default 1,
  features jsonb not null default '[]',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table plans add column if not exists monthly_price_minor integer not null default 0;
alter table plans add column if not exists annual_price_minor integer not null default 0;
alter table plans add column if not exists sort_order integer not null default 0;
alter table plans add column if not exists support_level text not null default 'standard';

-- Immutable price snapshots so history stays correct when a plan is edited.
create table if not exists plan_versions (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references plans(id) on delete cascade,
  version integer not null,
  monthly_price_minor integer not null default 0,
  annual_price_minor integer not null default 0,
  currency text not null default 'GHS',
  trial_days integer,
  is_current boolean not null default true,
  effective_from timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (plan_id, version)
);

-- A plan's feature gates and numeric limits. limit_value -1 means unlimited; null means unset.
create table if not exists plan_entitlements (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references plans(id) on delete cascade,
  feature_key text not null,
  enabled boolean not null default false,
  limit_value integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (plan_id, feature_key)
);

create index if not exists plan_entitlements_plan_idx on plan_entitlements(plan_id);

-- =============================================================
-- Coupons and promotions
-- =============================================================

create table if not exists coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  description text not null default '',
  discount_type text not null constraint coupons_discount_type_check check (discount_type in ('percent','fixed')),
  discount_value integer not null default 0,
  currency text not null default 'GHS',
  starts_at timestamptz,
  ends_at timestamptz,
  max_redemptions integer,
  max_per_organisation integer not null default 1,
  duration_months integer,
  plan_codes jsonb not null default '[]',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references coupons(id) on delete cascade,
  organisation_id uuid not null references organisations(id) on delete cascade,
  subscription_id uuid,
  discount_minor integer not null default 0,
  redeemed_at timestamptz not null default now()
);

create index if not exists coupon_redemptions_coupon_idx on coupon_redemptions(coupon_id);
create index if not exists coupon_redemptions_org_idx on coupon_redemptions(organisation_id);

-- =============================================================
-- Subscriptions
-- =============================================================

create table if not exists subscriptions (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  plan_id uuid not null references plans(id),
  plan_version_id uuid references plan_versions(id),
  status text not null default 'pending'
    constraint subscriptions_status_check check (status in (
      'trialing','pending','active','past_due','grace_period','suspended','cancelled','expired','refunded','revoked'
    )),
  billing_interval text not null default 'monthly'
    constraint subscriptions_interval_check check (billing_interval in ('monthly','annual')),
  amount_minor integer not null default 0,
  discount_minor integer not null default 0,
  coupon_id uuid references coupons(id) on delete set null,
  current_period_start timestamptz,
  current_period_end timestamptz,
  trial_ends_at timestamptz,
  grace_until timestamptz,
  cancel_at_period_end boolean not null default false,
  cancelled_at timestamptz,
  cancel_reason text not null default '',
  provider text not null default 'paystack',
  provider_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table subscriptions add column if not exists plan_version_id uuid;
alter table subscriptions add column if not exists billing_interval text not null default 'monthly';
alter table subscriptions add column if not exists amount_minor integer not null default 0;
alter table subscriptions add column if not exists discount_minor integer not null default 0;
alter table subscriptions add column if not exists coupon_id uuid;
alter table subscriptions add column if not exists trial_ends_at timestamptz;
alter table subscriptions add column if not exists cancelled_at timestamptz;
alter table subscriptions add column if not exists cancel_reason text not null default '';

do $$
begin
  alter table subscriptions drop constraint if exists subscriptions_status_check;
  alter table subscriptions add constraint subscriptions_status_check
    check (status in ('trialing','pending','active','past_due','grace_period','suspended','cancelled','expired','refunded','revoked'));
  alter table subscriptions drop constraint if exists subscriptions_interval_check;
  alter table subscriptions add constraint subscriptions_interval_check
    check (billing_interval in ('monthly','annual'));
end $$;

create index if not exists subscriptions_organisation_idx on subscriptions(organisation_id);
create index if not exists subscriptions_status_idx on subscriptions(status);

create table if not exists subscription_events (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references subscriptions(id) on delete cascade,
  organisation_id uuid not null references organisations(id) on delete cascade,
  event_type text not null,
  from_status text,
  to_status text,
  actor_id uuid references users(id) on delete set null,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists subscription_events_subscription_idx on subscription_events(subscription_id, created_at);

-- =============================================================
-- Payments, invoices and receipts
-- =============================================================

create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  subscription_id uuid references subscriptions(id) on delete set null,
  plan_id uuid references plans(id),
  plan_version_id uuid references plan_versions(id),
  invoice_id uuid,
  provider text not null default 'paystack',
  provider_reference text not null unique,
  amount_minor integer not null,
  currency text not null,
  status text not null default 'initiated'
    constraint payments_status_check check (status in (
      'initiated','pending','successful','success','failed','abandoned','reversed','refunded'
    )),
  method text not null default '',
  channel text not null default '',
  gateway_response text not null default '',
  authorization_code text not null default '',
  refunded_amount_minor integer not null default 0,
  paid_at timestamptz,
  raw jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table payments add column if not exists plan_version_id uuid;
alter table payments add column if not exists invoice_id uuid;
alter table payments add column if not exists method text not null default '';
alter table payments add column if not exists channel text not null default '';
alter table payments add column if not exists gateway_response text not null default '';
alter table payments add column if not exists authorization_code text not null default '';
alter table payments add column if not exists refunded_amount_minor integer not null default 0;

do $$
begin
  alter table payments drop constraint if exists payments_status_check;
  alter table payments add constraint payments_status_check
    check (status in ('initiated','pending','successful','success','failed','abandoned','reversed','refunded'));
end $$;

create index if not exists payments_organisation_idx on payments(organisation_id, created_at);
create index if not exists payments_status_idx on payments(status);

create table if not exists payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'paystack',
  event_key text not null unique,
  event_type text not null,
  payload jsonb not null default '{}',
  processed_at timestamptz,
  received_at timestamptz not null default now()
);

alter table payment_events add column if not exists payload jsonb not null default '{}';
alter table payment_events add column if not exists processed_at timestamptz;

create table if not exists invoices (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  subscription_id uuid references subscriptions(id) on delete set null,
  number text not null unique,
  currency text not null default 'GHS',
  subtotal_minor integer not null default 0,
  discount_minor integer not null default 0,
  total_minor integer not null default 0,
  status text not null default 'open'
    constraint invoices_status_check check (status in ('draft','open','paid','void','refunded')),
  line_items jsonb not null default '[]',
  issued_at timestamptz not null default now(),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists invoices_organisation_idx on invoices(organisation_id, created_at);

create table if not exists receipts (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  payment_id uuid references payments(id) on delete set null,
  invoice_id uuid references invoices(id) on delete set null,
  number text not null unique,
  amount_minor integer not null default 0,
  currency text not null default 'GHS',
  issued_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists receipts_organisation_idx on receipts(organisation_id, created_at);

-- Human-facing invoice/receipt numbers come from these sequences.
create sequence if not exists invoice_number_seq start 1;
create sequence if not exists receipt_number_seq start 1;

-- =============================================================
-- Licensing
-- =============================================================

create table if not exists licenses (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  subscription_id uuid not null references subscriptions(id) on delete cascade,
  key_prefix text not null,
  key_hash text not null unique,
  key_encrypted text not null,
  status text not null default 'pending'
    constraint licenses_status_check check (status in ('pending','active','expired','suspended','revoked')),
  issued_at timestamptz not null default now(),
  expires_at timestamptz,
  max_installations integer not null default 1,
  last_validation_at timestamptz,
  revoked_at timestamptz,
  revocation_reason text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table licenses add column if not exists last_validation_at timestamptz;
alter table licenses add column if not exists revoked_at timestamptz;
alter table licenses add column if not exists revocation_reason text not null default '';

create index if not exists licenses_organisation_idx on licenses(organisation_id);

create table if not exists installations (
  id uuid primary key default gen_random_uuid(),
  license_id uuid not null references licenses(id) on delete cascade,
  installation_id text not null unique,
  label text not null default '',
  activated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table if not exists refresh_tokens (
  id uuid primary key default gen_random_uuid(),
  installation_id uuid not null references installations(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists licence_validation_events (
  id uuid primary key default gen_random_uuid(),
  license_id uuid not null references licenses(id) on delete cascade,
  installation_id text not null default '',
  result text not null,
  reason text not null default '',
  ip text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists licence_validation_events_license_idx on licence_validation_events(license_id, created_at);

-- =============================================================
-- Add-on services
-- =============================================================

create table if not exists add_ons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text not null default '',
  price_minor integer not null default 0,
  price_max_minor integer,
  currency text not null default 'GHS',
  billing_frequency text not null default 'one_time'
    constraint add_ons_frequency_check check (billing_frequency in ('one_time','monthly','annual')),
  taxable boolean not null default false,
  plan_codes jsonb not null default '[]',
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists customer_add_ons (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  add_on_id uuid not null references add_ons(id) on delete restrict,
  status text not null default 'active'
    constraint customer_add_ons_status_check check (status in ('pending','active','cancelled','expired')),
  quantity integer not null default 1,
  price_minor integer not null default 0,
  started_at timestamptz not null default now(),
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists customer_add_ons_org_idx on customer_add_ons(organisation_id);

-- =============================================================
-- AI employees, tasks and integrations
-- =============================================================

create table if not exists ai_employees (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  code text not null,
  name text not null,
  role text not null default '',
  active boolean not null default false,
  instructions text not null default '',
  settings jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organisation_id, code)
);

create index if not exists ai_employees_org_idx on ai_employees(organisation_id);

create table if not exists tasks (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  workspace_id uuid references workspaces(id) on delete set null,
  employee_code text not null default '',
  title text not null default '',
  status text not null default 'pending',
  requires_approval boolean not null default false,
  approved_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tasks_organisation_idx on tasks(organisation_id, created_at);

create table if not exists integrations (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  provider_key text not null,
  status text not null default 'disconnected',
  config jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organisation_id, provider_key)
);

create index if not exists integrations_org_idx on integrations(organisation_id);

-- =============================================================
-- AI usage and cost accounting
-- =============================================================

create table if not exists usage_records (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  workspace_id uuid references workspaces(id) on delete set null,
  employee_code text not null default '',
  user_id uuid references users(id) on delete set null,
  task_id uuid references tasks(id) on delete set null,
  usage_type text not null,
  quantity numeric not null default 0,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  provider text not null default '',
  model text not null default '',
  tool_calls integer not null default 0,
  api_calls integer not null default 0,
  duration_ms integer not null default 0,
  estimated_cost_minor integer not null default 0,
  actual_cost_minor integer,
  currency text not null default 'GHS',
  recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists usage_records_org_time_idx on usage_records(organisation_id, recorded_at);
create index if not exists usage_records_type_idx on usage_records(organisation_id, usage_type, recorded_at);

create table if not exists usage_summaries (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  period_start date not null,
  period_end date not null,
  usage_type text not null,
  quantity numeric not null default 0,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  estimated_cost_minor integer not null default 0,
  actual_cost_minor integer not null default 0,
  updated_at timestamptz not null default now(),
  unique (organisation_id, period_start, usage_type)
);

create index if not exists usage_summaries_org_idx on usage_summaries(organisation_id, period_start);

create table if not exists ai_cost_records (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  usage_record_id uuid references usage_records(id) on delete set null,
  provider text not null default '',
  model text not null default '',
  amount_minor integer not null default 0,
  currency text not null default 'USD',
  source text not null default 'estimated'
    constraint ai_cost_records_source_check check (source in ('estimated','provider_reported','external_api','infrastructure')),
  recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists ai_cost_records_org_idx on ai_cost_records(organisation_id, recorded_at);

-- =============================================================
-- Notifications, support, audit and settings
-- =============================================================

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid references organisations(id) on delete cascade,
  user_id uuid references users(id) on delete cascade,
  kind text not null,
  title text not null default '',
  body text not null default '',
  channel text not null default 'email'
    constraint notifications_channel_check check (channel in ('email','in_app','sms')),
  status text not null default 'queued'
    constraint notifications_status_check check (status in ('queued','sent','failed')),
  sent_at timestamptz,
  error text not null default '',
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists notifications_org_idx on notifications(organisation_id, created_at);

create table if not exists support_requests (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid references organisations(id) on delete set null,
  user_id uuid references users(id) on delete set null,
  subject text not null default '',
  body text not null default '',
  status text not null default 'open'
    constraint support_requests_status_check check (status in ('open','pending','resolved','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists audit_logs (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid references organisations(id) on delete set null,
  actor_id uuid references users(id) on delete set null,
  action text not null,
  target text not null default '',
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_created_idx on audit_logs(created_at);

create table if not exists system_settings (
  key text primary key,
  value jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

-- =============================================================
-- Seed: launch plans (Ghana, GH₵). Editable from Super Admin.
-- =============================================================

insert into plans (
  code, name, description, price_minor, currency, interval,
  monthly_price_minor, annual_price_minor, sort_order, support_level,
  max_employees, max_users, max_runs_per_month, max_documents, max_installations, features
)
values
  ('starter', 'Starter', 'For solo entrepreneurs and micro-businesses.', 14900, 'GHS', 'monthly', 14900, 149000, 1, 'standard',
   2, 1, 0, 0, 1, '["2 active AI employees","1 business workspace","Basic task assignment and delegation","Basic business knowledge base","1 connected channel","Basic activity reports","Standard email support"]'),
  ('professional', 'Professional', 'For growing SMEs and small teams.', 39900, 'GHS', 'monthly', 39900, 399000, 2, 'priority',
   5, 5, 0, 0, 2, '["5 active AI employees","Employee collaboration and delegation","CRM and sales assistance","Social media content assistance","Up to 2 connected channels","Scheduled tasks and basic automation","Human approval centre","Usage and performance reports","Priority email support"]'),
  ('business', 'Business', 'For established SMEs needing a coordinated AI workforce.', 89900, 'GHS', 'monthly', 89900, 899000, 3, 'priority',
   10, 20, 0, 0, 5, '["All 10 AI employees","Advanced employee coordination","CRM and sales pipeline","Social media command centre","Finance and reporting assistance","HR and operations support","Procurement and research assistance","Advanced automation workflows","Up to 5 connected channels","Team roles and permissions","Advanced reports and audit history","Priority support"]'),
  ('business_plus', 'Business Plus', 'For multi-team businesses and heavier workloads.', 179900, 'GHS', 'monthly', 179900, 1799000, 4, 'priority',
   10, 50, 0, 0, 10, '["All 10 AI employees","Up to 3 business workspaces","Higher AI usage allowance","Advanced integrations","API access","Increased automation limits","Multiple team members","Advanced access permissions","Custom reporting","Extended task history","Priority technical support"]'),
  ('enterprise', 'Enterprise', 'Custom workforce, integrations and deployment.', 0, 'GHS', 'monthly', 0, 0, 5, 'custom',
   50, 200, 0, 0, 20, '["Configurable AI workforce","Multiple organisations and workspaces","Custom AI employee configurations","Custom integrations","Private deployment options where supported","Dedicated onboarding","Custom security and access policies","Negotiated usage allowances","Custom service-level agreements","Dedicated support"]')
on conflict (code) do update set
  name = excluded.name,
  description = excluded.description,
  price_minor = excluded.price_minor,
  currency = excluded.currency,
  interval = excluded.interval,
  monthly_price_minor = excluded.monthly_price_minor,
  annual_price_minor = excluded.annual_price_minor,
  sort_order = excluded.sort_order,
  support_level = excluded.support_level,
  max_employees = excluded.max_employees,
  max_users = excluded.max_users,
  max_installations = excluded.max_installations,
  features = excluded.features,
  updated_at = now();

-- One immutable current price version per plan.
insert into plan_versions (plan_id, version, monthly_price_minor, annual_price_minor, currency, trial_days, is_current)
select p.id, 1, p.monthly_price_minor, p.annual_price_minor, p.currency, 14, true
  from plans p
on conflict (plan_id, version) do nothing;

-- Feature entitlements. limit_value: -1 = unlimited, null = not applicable/unset.
insert into plan_entitlements (plan_id, feature_key, enabled, limit_value)
select p.id, e.feature_key, e.enabled, e.limit_value
  from plans p
  join (values
    ('starter', 'ai_workforce', true, 2), ('starter', 'workspaces', true, 1),
    ('starter', 'team_members', true, 1), ('starter', 'channels', true, 1),
    ('starter', 'knowledge_base', true, null), ('starter', 'activity_reports', true, null),
    ('starter', 'crm', false, null), ('starter', 'social_media', false, null),
    ('starter', 'finance_assistant', false, null), ('starter', 'hr_assistant', false, null),
    ('starter', 'automation_builder', false, null), ('starter', 'advanced_reports', false, null),
    ('starter', 'api_access', false, null), ('starter', 'multi_workspace', false, null),
    ('starter', 'advanced_integrations', false, null), ('starter', 'custom_employees', false, null),
    ('starter', 'priority_support', false, null),

    ('professional', 'ai_workforce', true, 5), ('professional', 'workspaces', true, 1),
    ('professional', 'team_members', true, 5), ('professional', 'channels', true, 2),
    ('professional', 'knowledge_base', true, null), ('professional', 'activity_reports', true, null),
    ('professional', 'crm', true, null), ('professional', 'social_media', true, null),
    ('professional', 'finance_assistant', false, null), ('professional', 'hr_assistant', false, null),
    ('professional', 'automation_builder', true, null), ('professional', 'advanced_reports', true, null),
    ('professional', 'api_access', false, null), ('professional', 'multi_workspace', false, null),
    ('professional', 'advanced_integrations', false, null), ('professional', 'custom_employees', false, null),
    ('professional', 'priority_support', true, null),

    ('business', 'ai_workforce', true, 10), ('business', 'workspaces', true, 1),
    ('business', 'team_members', true, -1), ('business', 'channels', true, 5),
    ('business', 'knowledge_base', true, null), ('business', 'activity_reports', true, null),
    ('business', 'crm', true, null), ('business', 'social_media', true, null),
    ('business', 'finance_assistant', true, null), ('business', 'hr_assistant', true, null),
    ('business', 'automation_builder', true, null), ('business', 'advanced_reports', true, null),
    ('business', 'api_access', false, null), ('business', 'multi_workspace', false, null),
    ('business', 'advanced_integrations', false, null), ('business', 'custom_employees', false, null),
    ('business', 'priority_support', true, null),

    ('business_plus', 'ai_workforce', true, 10), ('business_plus', 'workspaces', true, 3),
    ('business_plus', 'team_members', true, -1), ('business_plus', 'channels', true, 10),
    ('business_plus', 'knowledge_base', true, null), ('business_plus', 'activity_reports', true, null),
    ('business_plus', 'crm', true, null), ('business_plus', 'social_media', true, null),
    ('business_plus', 'finance_assistant', true, null), ('business_plus', 'hr_assistant', true, null),
    ('business_plus', 'automation_builder', true, null), ('business_plus', 'advanced_reports', true, null),
    ('business_plus', 'api_access', true, null), ('business_plus', 'multi_workspace', true, 3),
    ('business_plus', 'advanced_integrations', true, null), ('business_plus', 'custom_employees', false, null),
    ('business_plus', 'priority_support', true, null),

    ('enterprise', 'ai_workforce', true, -1), ('enterprise', 'workspaces', true, -1),
    ('enterprise', 'team_members', true, -1), ('enterprise', 'channels', true, -1),
    ('enterprise', 'knowledge_base', true, null), ('enterprise', 'activity_reports', true, null),
    ('enterprise', 'crm', true, null), ('enterprise', 'social_media', true, null),
    ('enterprise', 'finance_assistant', true, null), ('enterprise', 'hr_assistant', true, null),
    ('enterprise', 'automation_builder', true, null), ('enterprise', 'advanced_reports', true, null),
    ('enterprise', 'api_access', true, null), ('enterprise', 'multi_workspace', true, -1),
    ('enterprise', 'advanced_integrations', true, null), ('enterprise', 'custom_employees', true, null),
    ('enterprise', 'priority_support', true, null)
  ) as e(plan_code, feature_key, enabled, limit_value) on e.plan_code = p.code
on conflict (plan_id, feature_key) do nothing;

-- Monthly AI usage allowances per plan. Values stay null until Super Admin
-- configures real numbers (the spec forbids inventing allowances). -1 = unlimited.
insert into plan_entitlements (plan_id, feature_key, enabled, limit_value)
select p.id, e.feature_key, e.enabled, e.limit_value
  from plans p
  join (values
    ('starter', 'ai_tokens_monthly', true, null::integer),
    ('starter', 'ai_credits_monthly', true, null::integer),
    ('professional', 'ai_tokens_monthly', true, null::integer),
    ('professional', 'ai_credits_monthly', true, null::integer),
    ('business', 'ai_tokens_monthly', true, null::integer),
    ('business', 'ai_credits_monthly', true, null::integer),
    ('business_plus', 'ai_tokens_monthly', true, null::integer),
    ('business_plus', 'ai_credits_monthly', true, null::integer),
    ('enterprise', 'ai_tokens_monthly', true, null::integer),
    ('enterprise', 'ai_credits_monthly', true, null::integer)
  ) as e(plan_code, feature_key, enabled, limit_value) on e.plan_code = p.code
on conflict (plan_id, feature_key) do nothing;

-- Add-on services (starting prices; Super Admin can edit).
insert into add_ons (code, name, description, price_minor, price_max_minor, billing_frequency, sort_order)
values
  ('onboarding', 'Initial business onboarding', 'Guided setup of your workspace and AI employees.', 30000, 100000, 'one_time', 1),
  ('custom_workflow', 'Custom workflow development', 'Bespoke automation workflow built for your process.', 50000, null, 'one_time', 2),
  ('extra_workspace', 'Additional workspace', 'An extra business workspace on your account.', 10000, 25000, 'monthly', 3),
  ('custom_integration', 'Custom integration', 'Connect Cyber AI to a system you use.', 0, null, 'one_time', 4),
  ('dedicated_deployment', 'Dedicated deployment', 'Private or dedicated deployment where supported.', 0, null, 'one_time', 5)
on conflict (code) do nothing;

-- Platform settings (all configurable).
insert into system_settings (key, value) values
  ('brand', '{"productName":"Cyber AI","brandName":"cyber-ai","supportEmail":"nyaaba@tgnesolutions.com","currency":"GHS","billingPortalUrl":"https://cyber-al-billing.vercel.app"}'::jsonb),
  ('subscription_rules', '{"trialDays":14,"gracePeriodDays":7,"oneTrialPerOrganisation":true,"collectPaymentDuringTrial":false}'::jsonb),
  ('usage_thresholds', '{"warn":70,"high":85,"critical":100,"overageEnabled":false}'::jsonb),
  ('usage_limits', '{"dailyTokens":null,"maxTaskExecutionSeconds":null,"maxConcurrentJobs":null,"maxToolCallsPerTask":null,"integrationLimit":null}'::jsonb),
  ('ai_prices', '{"models":[]}'::jsonb)
on conflict (key) do nothing;

-- =============================================================
-- Internal customer notes (Super Admin, spec §11.B)
-- =============================================================

create table if not exists organisation_notes (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  author_id uuid references users(id) on delete set null,
  body text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists organisation_notes_org_idx on organisation_notes(organisation_id, created_at);
