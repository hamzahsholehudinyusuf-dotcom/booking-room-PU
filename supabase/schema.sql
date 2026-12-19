-- President University Room Booking System — Supabase schema
create extension if not exists btree_gist;

create table if not exists public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 email text not null unique,
 full_name text,
 role text not null default 'student' check(role in ('student','admin')),
 created_at timestamptz not null default now(),
 constraint campus_email_only check(lower(email) like '%@president.ac.id')
);
create table if not exists public.rooms (
 id uuid primary key default gen_random_uuid(), name text not null unique,
 building text not null default 'Main Campus', floor text,
 capacity integer not null check(capacity>0), room_type text not null default 'Classroom',
 purpose_tags text[] not null default '{}', facilities text[] not null default '{}',
 is_active boolean not null default true, created_at timestamptz not null default now()
);
create table if not exists public.booking_requests (
 id uuid primary key default gen_random_uuid(), requester_id uuid not null references public.profiles(id),
 room_id uuid not null references public.rooms(id), starts_at timestamptz not null, ends_at timestamptz not null,
 attendees integer not null check(attendees>0), purpose text not null,
 status text not null default 'pending' check(status in ('pending','approved','rejected','cancelled','checked_in','completed')),
 checked_in_at timestamptz, decision_by uuid references public.profiles(id), decision_at timestamptz,
 cancellation_reason text, created_at timestamptz not null default now(),
 constraint valid_booking_time check(ends_at>starts_at),
 constraint no_room_overlap exclude using gist(room_id with =,tstzrange(starts_at,ends_at,'[)') with &&)
 where(status in ('pending','approved','checked_in'))
);
create index if not exists booking_starts_idx on public.booking_requests(starts_at);
create index if not exists booking_requester_idx on public.booking_requests(requester_id);

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if lower(new.email) not like '%@president.ac.id' then raise exception 'Only @president.ac.id accounts are permitted'; end if;
 insert into public.profiles(id,email,full_name,role) values(new.id,lower(new.email),coalesce(new.raw_user_meta_data->>'full_name','Campus User'),'student')
 on conflict(id) do update set email=excluded.email;
 return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role='admin');
$$;

-- This calendar view deliberately excludes requester identity.
create or replace view public.booking_calendar as
select b.id,b.room_id,r.name as room_name,b.starts_at,b.ends_at,b.attendees,b.purpose,b.status
from public.booking_requests b join public.rooms r on r.id=b.room_id;
grant select on public.booking_calendar to authenticated;

-- Method C: collect every request; match the smallest available room that fits capacity and purpose.
create or replace function public.method_c_create_booking(p_starts_at timestamptz,p_ends_at timestamptz,p_attendees integer,p_purpose text,p_preferred_room_id uuid default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare candidate record; new_id uuid; purpose_key text:=lower(coalesce(p_purpose,''));
begin
 if auth.uid() is null then raise exception 'Please sign in first'; end if;
 if p_starts_at<=now() or p_ends_at<=p_starts_at then raise exception 'Invalid booking date or time'; end if;
 if p_attendees<1 then raise exception 'Attendee count must be at least 1'; end if;
 if not exists(select 1 from public.profiles where id=auth.uid()) then raise exception 'Campus profile not found'; end if;
 for candidate in
  select r.* from public.rooms r where r.is_active and r.capacity>=p_attendees
   and (cardinality(r.purpose_tags)=0 or exists(select 1 from unnest(r.purpose_tags) t where purpose_key like '%'||lower(t)||'%' or lower(t) like '%'||purpose_key||'%'))
  order by case when r.id=p_preferred_room_id then 0 else 1 end,r.capacity asc
 loop
  perform pg_advisory_xact_lock(hashtextextended(candidate.id::text,0));
  if not exists(select 1 from public.booking_requests b where b.room_id=candidate.id and b.status in ('pending','approved','checked_in') and tstzrange(b.starts_at,b.ends_at,'[)') && tstzrange(p_starts_at,p_ends_at,'[)')) then
   insert into public.booking_requests(requester_id,room_id,starts_at,ends_at,attendees,purpose,status)
   values(auth.uid(),candidate.id,p_starts_at,p_ends_at,p_attendees,p_purpose,'pending') returning id into new_id;
   return jsonb_build_object('booking_id',new_id,'room_id',candidate.id,'room_name',candidate.name,'status','pending','message','Request submitted. Suggested room: '||candidate.name);
  end if;
 end loop;
 raise exception 'No suitable room is available for the selected time, capacity, and purpose';
end; $$;

create or replace function public.admin_decide_booking(p_booking_id uuid,p_decision text) returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.is_admin() then raise exception 'Administrator access required'; end if;
 if p_decision not in ('approved','rejected') then raise exception 'Decision must be approved or rejected'; end if;
 update public.booking_requests set status=p_decision,decision_by=auth.uid(),decision_at=now() where id=p_booking_id and status='pending';
 if not found then raise exception 'Booking is not pending or no longer exists'; end if;
end; $$;

create or replace function public.check_in_booking(p_booking_id uuid) returns void language plpgsql security definer set search_path=public as $$
declare b public.booking_requests;
begin
 select * into b from public.booking_requests where id=p_booking_id for update;
 if not found or b.requester_id<>auth.uid() then raise exception 'Booking not found'; end if;
 if b.status<>'approved' then raise exception 'Only approved bookings can check in'; end if;
 if now()<b.starts_at-interval '15 minutes' then raise exception 'Check-in opens 15 minutes before the booking'; end if;
 if now()>=b.starts_at-interval '1 minute' then raise exception 'Check-in window has closed'; end if;
 update public.booking_requests set status='checked_in',checked_in_at=now() where id=p_booking_id;
end; $$;

create or replace function public.cancel_unchecked_bookings() returns integer language plpgsql security definer set search_path=public as $$
declare affected integer;
begin
 update public.booking_requests set status='cancelled',cancellation_reason='Automatic cancellation: check-in was not completed before the 1-minute cutoff'
 where status='approved' and checked_in_at is null and now()>=starts_at-interval '1 minute';
 get diagnostics affected=row_count; return affected;
end; $$;

alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.booking_requests enable row level security;
create policy "profile owner or admin reads profile" on public.profiles for select to authenticated using(id=auth.uid() or public.is_admin());
create policy "admins update profiles" on public.profiles for update to authenticated using(public.is_admin()) with check(public.is_admin());
create policy "authenticated read active rooms" on public.rooms for select to authenticated using(is_active or public.is_admin());
create policy "admins manage rooms" on public.rooms for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy "requesters and admins read bookings" on public.booking_requests for select to authenticated using(requester_id=auth.uid() or public.is_admin());
create policy "admins update bookings" on public.booking_requests for update to authenticated using(public.is_admin()) with check(public.is_admin());
grant execute on function public.method_c_create_booking(timestamptz,timestamptz,integer,text,uuid) to authenticated;
grant execute on function public.admin_decide_booking(uuid,text) to authenticated;
grant execute on function public.check_in_booking(uuid) to authenticated;
grant execute on function public.cancel_unchecked_bookings() to service_role;

-- Add booking_requests and rooms to supabase_realtime publication in Supabase Dashboard.
-- Enable pg_cron, then schedule:
-- select cron.schedule('cancel-unchecked-room-bookings','* * * * *','select public.cancel_unchecked_bookings();');
-- Promote a verified campus admin account manually:
-- update public.profiles set role='admin' where email='admin@president.ac.id';
