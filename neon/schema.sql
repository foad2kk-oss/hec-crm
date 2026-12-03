-- ============================================================================
-- HEC AI Business Development CRM — Neon (plain Postgres) schema
-- Apply once to a fresh Neon database:  npm run db:apply
--
-- Differences from the old Supabase schema (supabase/schema.sql):
--   * No auth.users / RLS / policies — authentication and authorization are
--     handled by the Next.js API routes (see lib/auth/*).
--   * `profiles` is now the users table (it owns the bcrypt password hash).
--   * File bytes live in the `files` table (bytea) instead of Supabase Storage.
-- ============================================================================

create extension if not exists "pgcrypto";
create extension if not exists "pg_trgm"; -- fuzzy company-name matching (discovery dedupe)

-- ----------------------------------------------------------------------------
-- ENUMS
-- ----------------------------------------------------------------------------
create type user_role as enum ('admin', 'manager', 'sales_engineer');

create type pipeline_stage as enum (
  'new_lead', 'qualified', 'contacted', 'meeting_scheduled',
  'proposal_requested', 'proposal_sent', 'negotiation',
  'won', 'lost', 'delayed'
);

create type lead_priority as enum ('hot', 'warm', 'cold');
create type discovery_status as enum ('new', 'reviewed', 'converted', 'dismissed');
create type task_priority as enum ('low', 'medium', 'high', 'urgent');
create type task_status as enum ('todo', 'in_progress', 'done');

create type document_type as enum (
  'company_profile', 'brochure', 'technical_proposal', 'financial_proposal',
  'contract', 'meeting_minutes', 'presentation', 'other'
);

create type notification_type as enum (
  'follow_up', 'meeting_reminder', 'hot_lead', 'task_assigned', 'task_due', 'system'
);

-- ----------------------------------------------------------------------------
-- PROFILES  (users)
-- ----------------------------------------------------------------------------
create table profiles (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null unique,
  password_hash text not null,
  role user_role not null default 'sales_engineer',
  department text,
  avatar_url text,
  google_connected boolean not null default false,
  created_at timestamptz not null default now()
);

create function set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- ----------------------------------------------------------------------------
-- FILES  (replaces Supabase Storage; capped at ~4 MB per file by the API)
-- ----------------------------------------------------------------------------
create table files (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  mime_type text,
  size_bytes bigint not null,
  data bytea not null,
  uploaded_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- CLIENTS  (Module 1)
-- ----------------------------------------------------------------------------
create table clients (
  id uuid primary key default gen_random_uuid(),
  company_name text not null,
  contact_person text,
  position text,
  mobile text,
  email text,
  website text,
  commercial_registration text,
  industry text,
  factory_type text,
  city text,
  industrial_city text,
  project_status text,
  expected_construction_date date,
  estimated_budget numeric,
  estimated_area numeric,
  owner_name text,
  consultant text,
  contractor text,
  lead_source text,
  lead_score int not null default 0 check (lead_score between 0 and 100),
  priority lead_priority not null default 'cold',
  probability int check (probability between 0 and 100),
  expected_revenue numeric,
  current_stage pipeline_stage not null default 'new_lead',
  last_contact timestamptz,
  next_followup timestamptz,
  assigned_engineer_id uuid references profiles(id) on delete set null,
  notes text,
  tags text[] not null default '{}',
  source_discovered_lead_id uuid,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index clients_stage_idx on clients(current_stage);
create index clients_assigned_idx on clients(assigned_engineer_id);
create index clients_company_trgm_idx on clients using gin (company_name gin_trgm_ops);
create index clients_tags_idx on clients using gin (tags);

create trigger clients_set_updated_at before update on clients
  for each row execute procedure set_updated_at();

-- ----------------------------------------------------------------------------
-- ATTACHMENTS (files attached to a client)
-- ----------------------------------------------------------------------------
create table attachments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  file_id uuid not null references files(id) on delete cascade,
  file_name text not null,
  mime_type text,
  size_bytes bigint,
  uploaded_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index attachments_client_idx on attachments(client_id);

-- ----------------------------------------------------------------------------
-- DISCOVERED_LEADS  (Module 2)
-- ----------------------------------------------------------------------------
create table discovered_leads (
  id uuid primary key default gen_random_uuid(),
  company text not null,
  project text,
  location text,
  source_link text,
  date_found timestamptz not null default now(),
  estimated_project_size text,
  industry text,
  investment_value numeric,
  status discovery_status not null default 'new',
  confidence_score int check (confidence_score between 0 and 100),
  ai_summary text,
  suggested_action text,
  search_query text,
  raw_result jsonb,
  converted_client_id uuid references clients(id) on delete set null,
  created_at timestamptz not null default now()
);

create index discovered_leads_status_idx on discovered_leads(status);
create index discovered_leads_company_trgm_idx on discovered_leads using gin (company gin_trgm_ops);

-- ----------------------------------------------------------------------------
-- LEAD_SCORES  (Module 3 — history log)
-- ----------------------------------------------------------------------------
create table lead_scores (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  score int not null check (score between 0 and 100),
  priority lead_priority not null,
  factors jsonb,
  recommended_action text,
  model text,
  scored_at timestamptz not null default now()
);

create index lead_scores_client_idx on lead_scores(client_id, scored_at desc);

-- ----------------------------------------------------------------------------
-- MEETINGS  (Module 5)
-- ----------------------------------------------------------------------------
create table meetings (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references clients(id) on delete cascade,
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  location text,
  google_event_id text,
  agenda text,
  minutes text,
  attendees jsonb not null default '[]',
  assigned_engineer_id uuid references profiles(id) on delete set null,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index meetings_client_idx on meetings(client_id);
create index meetings_starts_at_idx on meetings(starts_at);

create trigger meetings_set_updated_at before update on meetings
  for each row execute procedure set_updated_at();

create table meeting_action_items (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references meetings(id) on delete cascade,
  description text not null,
  assigned_to uuid references profiles(id) on delete set null,
  due_date date,
  done boolean not null default false,
  created_at timestamptz not null default now()
);

create index meeting_action_items_meeting_idx on meeting_action_items(meeting_id);

-- ----------------------------------------------------------------------------
-- TASKS  (Module 6)
-- ----------------------------------------------------------------------------
create table tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  assigned_to uuid references profiles(id) on delete set null,
  client_id uuid references clients(id) on delete set null,
  due_date date,
  priority task_priority not null default 'medium',
  status task_status not null default 'todo',
  progress int not null default 0 check (progress between 0 and 100),
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tasks_assigned_idx on tasks(assigned_to);
create index tasks_status_idx on tasks(status);

create trigger tasks_set_updated_at before update on tasks
  for each row execute procedure set_updated_at();

-- ----------------------------------------------------------------------------
-- NOTIFICATIONS  (Module 11)
-- ----------------------------------------------------------------------------
create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  type notification_type not null,
  title text not null,
  body text,
  link text,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create index notifications_user_idx on notifications(user_id, read, created_at desc);

-- ----------------------------------------------------------------------------
-- DOCUMENTS  (Module 8)
-- ----------------------------------------------------------------------------
create table documents (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references clients(id) on delete cascade,
  name text not null,
  type document_type not null default 'other',
  file_id uuid not null references files(id) on delete cascade,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index documents_client_idx on documents(client_id);

-- ----------------------------------------------------------------------------
-- ACTIVITY_LOG
-- ----------------------------------------------------------------------------
create table activity_log (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id uuid not null,
  action text not null,
  actor_id uuid references profiles(id) on delete set null,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index activity_log_entity_idx on activity_log(entity_type, entity_id, created_at desc);

-- ----------------------------------------------------------------------------
-- GOOGLE_TOKENS  (Calendar + Gmail integration; only ever read by server code)
-- ----------------------------------------------------------------------------
create table google_tokens (
  user_id uuid primary key references profiles(id) on delete cascade,
  refresh_token text not null,
  access_token text,
  access_token_expires_at timestamptz,
  scope text,
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- DASHBOARD / REPORTING VIEWS  (Module 9 + Module 12)
-- ============================================================================

create view v_pipeline_funnel as
  select current_stage, count(*)::int as count
  from clients
  group by current_stage;

create view v_leads_by_source as
  select coalesce(lead_source, 'Unknown') as lead_source, count(*)::int as count
  from clients
  group by lead_source;

create view v_leads_by_city as
  select coalesce(city, 'Unknown') as city, count(*)::int as count
  from clients
  group by city
  order by count(*) desc;

create view v_leads_by_industry as
  select coalesce(industry, 'Unknown') as industry, count(*)::int as count
  from clients
  group by industry;

create view v_engineer_performance as
  select
    p.id as engineer_id,
    p.full_name,
    count(c.id) filter (where c.id is not null)::int as total_assigned,
    count(c.id) filter (where c.current_stage = 'won')::int as won_count,
    coalesce(sum(c.expected_revenue) filter (where c.current_stage = 'won'), 0) as won_revenue,
    round(
      100.0 * count(c.id) filter (where c.current_stage = 'won')
      / nullif(count(c.id) filter (where c.current_stage in ('won','lost')), 0), 1
    ) as win_rate_pct
  from profiles p
  left join clients c on c.assigned_engineer_id = p.id
  group by p.id, p.full_name;

create view v_dashboard_kpis as
  select
    (select count(*) from clients) as total_leads,
    (select count(*) from clients where created_at >= now() - interval '7 days') as new_leads_this_week,
    (select count(*) from meetings where starts_at between date_trunc('week', now()) and date_trunc('week', now()) + interval '7 days') as meetings_this_week,
    (select count(*) from clients where current_stage = 'won') as projects_won,
    round(100.0 * (select count(*) from clients where current_stage = 'won')
      / nullif((select count(*) from clients where current_stage in ('won','lost')), 0), 1) as conversion_rate_pct,
    round(100.0 * (select count(*) from clients where current_stage = 'won')
      / nullif((select count(*) from clients where current_stage in ('proposal_sent','negotiation','won','lost')), 0), 1) as proposal_success_rate_pct,
    (select coalesce(sum(expected_revenue), 0) from clients where current_stage not in ('won','lost')) as expected_revenue,
    (select coalesce(sum(expected_revenue), 0) from clients where current_stage = 'won') as revenue_won;
