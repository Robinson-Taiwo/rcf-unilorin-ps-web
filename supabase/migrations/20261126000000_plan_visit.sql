-- =====================================================================
-- Plan your visit: seats per booking, visits table, plan_visit()
-- Run after 20261020020000_programs_reset.sql (SQL Editor -> New query -> paste -> Run).
-- =====================================================================

-- 1. A booking can hold several seats (a party)
alter table bookings add column if not exists seats int not null default 1 check (seats between 1 and 20);

-- 2. Seats left now adds up seats, not rows
create or replace view trip_availability with (security_invoker = false) as
  select t.id, t.direction, t.departs_at, t.pickup, t.seats, t.is_open,
         t.seats - coalesce(sum(b.seats) filter (where b.status <> 'cancelled'), 0) as seats_left
    from trips t left join bookings b on b.trip_id = t.id
   group by t.id;

-- 3. Seat-aware booking. Locks the trip row so two people can't take the last seat.
-- Returns 'booked', 'already', 'full' or 'closed'.
create or replace function book_seats(p_trip_id uuid, p_name text, p_phone text, p_seats int) returns text
language plpgsql security definer set search_path = public as $$
declare t trips; taken int; existing bookings;
begin
  select * into t from trips where id = p_trip_id for update;
  if t.id is null or not t.is_open or t.departs_at < now() then return 'closed'; end if;
  select * into existing from bookings where trip_id = p_trip_id and phone = p_phone;
  if existing.id is not null and existing.status <> 'cancelled' then return 'already'; end if;
  select coalesce(sum(b.seats), 0) into taken from bookings b where b.trip_id = p_trip_id and b.status <> 'cancelled';
  if taken + p_seats > t.seats then return 'full'; end if;
  if existing.id is not null then
    update bookings set status = 'booked', rider_name = p_name, seats = p_seats, cancelled_at = null, created_at = now()
     where id = existing.id;
  else
    insert into bookings (trip_id, rider_name, phone, seats) values (p_trip_id, p_name, p_phone, p_seats);
  end if;
  return 'booked';
end;
$$;
revoke all on function book_seats(uuid, text, text, int) from public, anon, authenticated;

-- The existing public Transport page keeps working: one seat
create or replace function book_seat(p_trip_id uuid, p_name text, p_phone text) returns text
language sql security definer set search_path = public as $$
  select book_seats(p_trip_id, p_name, p_phone, 1);
$$;

-- 4. Visit plans (also the first-timers list)
create table if not exists visits (
  id uuid primary key default gen_random_uuid(),
  service_key text not null references services (key),
  visit_date date not null,
  full_name text not null,
  phone text not null check (phone ~ '^0[0-9]{10}$'),
  people int not null check (people between 1 and 20),
  first_time boolean not null default true,
  notes text,
  transport text not null default 'own' check (transport in ('own', 'bus')),
  trip_id uuid references trips (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (service_key, visit_date, phone)
);
create index if not exists visits_date_idx on visits (visit_date);

alter table visits enable row level security;
-- Visitors never write directly (plan_visit does it); Check-In admins can read
drop policy if exists "check-in admins read visits" on visits;
create policy "check-in admins read visits" on visits for select using (has_module('check-in'));

-- 5. The one call the site makes. Returns 'ok', 'invalid', 'trip_full' or 'trip_closed'.
-- If anything fails after the seat is booked, the whole call rolls back.
create or replace function plan_visit(
  p_service_key text, p_date date, p_name text, p_phone text, p_people int,
  p_first_time boolean, p_notes text default null, p_trip_id uuid default null
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Africa/Lagos')::date;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\s', '', 'g');
  v_name text := trim(coalesce(p_name, ''));
  t trips; booked text;
begin
  if v_phone !~ '^0[0-9]{10}$' or char_length(v_name) not between 2 and 100
     or coalesce(p_people, 0) not between 1 and 20
     or p_date is null or p_date < v_today or p_date > v_today + 60
     or p_first_time is null
     or not exists (select 1 from services s where s.key = p_service_key and s.active)
  then return 'invalid'; end if;

  if p_trip_id is not null then
    select * into t from trips where id = p_trip_id;
    if t.id is null or (t.departs_at at time zone 'Africa/Lagos')::date <> p_date then return 'trip_closed'; end if;
    booked := book_seats(p_trip_id, v_name, v_phone, p_people);
    if booked = 'closed' then return 'trip_closed'; end if;
    if booked = 'full' then return 'trip_full'; end if;
    -- 'booked', or 'already' (this phone already holds a seat on this trip): carry on
  end if;

  insert into visits (service_key, visit_date, full_name, phone, people, first_time, notes, transport, trip_id)
  values (p_service_key, p_date, v_name, v_phone, p_people, p_first_time,
          nullif(left(trim(coalesce(p_notes, '')), 500), ''),
          case when p_trip_id is null then 'own' else 'bus' end, p_trip_id)
  on conflict (service_key, visit_date, phone) do update
    set full_name = excluded.full_name, people = excluded.people, first_time = excluded.first_time,
        notes = excluded.notes, transport = excluded.transport, trip_id = excluded.trip_id, updated_at = now();
  return 'ok';
end;
$$;

revoke all on function plan_visit(text, date, text, text, int, boolean, text, uuid) from public;
grant execute on function plan_visit(text, date, text, text, int, boolean, text, uuid) to anon, authenticated;
