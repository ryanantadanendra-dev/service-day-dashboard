-- Service Day Dashboard - PostgreSQL schema (Supabase).
-- Paste into Supabase > SQL Editor > Run, or execute with: npm run db:schema
-- Safe to run more than once (CREATE ... IF NOT EXISTS).

create table if not exists departments (
  id   serial primary key,
  name text not null unique
);

create table if not exists categories (
  id   serial primary key,
  name text not null unique,
  icon text not null
);

create table if not exists users (
  id            serial primary key,
  name          text not null,
  email         text not null,
  password_hash text not null,
  role          text not null check (role in ('Super Admin', 'Admin', 'Employee')),
  department_id int references departments(id) on delete restrict,
  position      text not null default '',
  phone         text not null default '',
  created_at    timestamptz not null default now()
);
create unique index if not exists users_email_unique on users (lower(email));

create table if not exists ngos (
  id             serial primary key,
  name           text not null,
  description    text not null default '',
  focus_area     text not null default '',
  contact_person text not null default '',
  contact_email  text not null default '',
  contact_phone  text not null default '',
  address        text not null default '',
  is_active      boolean not null default true
);

create table if not exists activities (
  id                         serial primary key,
  title                      text not null,
  description                text not null default '',
  ngo_id                     int not null references ngos(id) on delete restrict,
  category_id                int not null references categories(id) on delete restrict,
  location                   text not null,
  activity_date              date not null,
  start_time                 time not null,
  end_time                   time not null,
  duration_hours             numeric(4,1) not null default 4 check (duration_hours > 0),
  total_slots                int not null check (total_slots > 0),
  registration_deadline      date not null,
  registration_deadline_time time not null default '23:59',
  status                     text not null default 'Open' check (status in ('Open', 'Closed', 'Cancelled', 'Completed')),
  image_url                  text,
  check_in_code              text unique,
  created_by                 int references users(id) on delete set null,
  created_at                 timestamptz not null default now(),
  check (registration_deadline <= activity_date)
);

create table if not exists registrations (
  id                       serial primary key,
  user_id                  int not null references users(id) on delete cascade,
  activity_id              int not null references activities(id) on delete cascade,
  status                   text not null default 'Pending' check (status in ('Pending', 'Approved', 'Rejected', 'Attended', 'Cancelled')),
  notes                    text not null default '',
  registered_at            timestamptz not null default now(),
  updated_at               timestamptz,
  updated_by               int references users(id) on delete set null,
  checked_in_at            timestamptz,
  changed_from_activity_id int references activities(id) on delete set null
);
-- One active registration per employee per activity, enforced by the database itself.
create unique index if not exists one_active_registration_per_user_and_activity
  on registrations (user_id, activity_id) where status not in ('Cancelled', 'Rejected');
create index if not exists registrations_activity_idx on registrations (activity_id);
create index if not exists registrations_user_idx on registrations (user_id);

create table if not exists notifications (
  id             serial primary key,
  audience       text not null check (audience in ('admins', 'employees', 'user')),
  target_user_id int references users(id) on delete cascade,
  actor_user_id  int references users(id) on delete set null,
  icon           text not null default 'fa-bell',
  title          text not null,
  message        text not null,
  is_urgent      boolean not null default false,
  created_at     timestamptz not null default now(),
  check ((audience = 'user') = (target_user_id is not null))
);
create index if not exists notifications_created_idx on notifications (created_at desc);

-- Read state is stored per user, so each admin has an own unread count.
create table if not exists notification_reads (
  notification_id int not null references notifications(id) on delete cascade,
  user_id         int not null references users(id) on delete cascade,
  read_at         timestamptz not null default now(),
  primary key (notification_id, user_id)
);

-- Copy of every e-mail sent to an NGO contact person (NGOs have no login).
create table if not exists ngo_messages (
  id              serial primary key,
  ngo_id          int references ngos(id) on delete cascade,
  recipient_name  text,
  recipient_email text,
  kind            text not null check (kind in ('registration', 'update', 'cancellation', 'reminder', 'broadcast')),
  subject         text not null,
  body            text not null,
  email_status    text not null default 'skipped' check (email_status in ('sent', 'failed', 'skipped')),
  email_error     text,
  created_at      timestamptz not null default now()
);

-- activity_id NULL = default schedule for every activity without its own schedule.
create table if not exists reminder_schedules (
  id                    serial primary key,
  activity_id           int references activities(id) on delete cascade,
  interval_days         int[] not null check (cardinality(interval_days) > 0),
  last_slots_threshold  int not null default 3 check (last_slots_threshold >= 1),
  is_enabled            boolean not null default true
);
create unique index if not exists one_schedule_per_activity on reminder_schedules (coalesce(activity_id, 0));

create table if not exists reminder_logs (
  id              serial primary key,
  activity_id     int references activities(id) on delete set null,
  activity_title  text not null,
  activity_date   date not null,
  trigger         text not null check (trigger in ('scheduled', 'manual', 'invitation')),
  interval_days   int,
  days_left       int,
  recipient_count int not null default 0,
  sent_at         timestamptz not null default now()
);
-- A scheduled reminder is sent at most once per activity, date and interval, even with several server instances.
create unique index if not exists one_scheduled_reminder_per_interval
  on reminder_logs (activity_id, activity_date, interval_days) where trigger = 'scheduled';

create table if not exists broadcasts (
  id               serial primary key,
  title            text not null,
  message          text not null,
  audience         text not null check (audience in ('employees', 'participants', 'ngos')),
  activity_id      int references activities(id) on delete set null,
  is_urgent        boolean not null default false,
  sent_by          text not null,
  sent_by_user_id  int references users(id) on delete set null,
  recipient_count  int not null default 0,
  created_at       timestamptz not null default now()
);

create table if not exists settings (
  id                     int primary key check (id = 1),
  allow_check_in_any_day boolean not null default false
);
insert into settings (id) values (1) on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Security: the browser never talks to the database directly. Only this Express
-- server does (as the postgres role, which bypasses RLS). Turning RLS on and
-- removing the API roles' grants keeps the tables closed to Supabase's public
-- Data API (anon / authenticated keys).
-- ---------------------------------------------------------------------------
do $$
declare table_name text;
begin
  for table_name in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', table_name);
  end loop;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all tables in schema public from anon, authenticated';
    execute 'revoke all on all sequences in schema public from anon, authenticated';
  end if;
end $$;
