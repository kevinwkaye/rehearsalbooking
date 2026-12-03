-- Allow approved band members to amend/withdraw a practice still awaiting unanimous confirmation.
-- These routines do not affect confirmed bookings.
create or replace function public.update_pending_practice(p_request uuid, p_date date, p_time time without time zone)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  r public.practice_requests%rowtype;
  v_member_count integer;
  v_band_name text;
  v_actor_name text;
begin
  if not public.is_approved() then raise exception 'PERMISSION DENIED'; end if;
  select * into r from public.practice_requests where id=p_request and status='pending' for update;
  if not found then raise exception 'Practice request is no longer pending'; end if;
  if not public.is_band_member(r.band_id) then raise exception 'PERMISSION DENIED'; end if;
  if p_date is null or p_date < (now() at time zone 'Europe/London')::date then raise exception 'Choose today or a future date'; end if;
  if p_time is null or extract(second from p_time)<>0 or extract(minute from p_time) not in (0,30) then raise exception 'Choose a time in 30-minute increments'; end if;
  if r.practice_date=p_date and r.start_time=p_time then return; end if;
  if exists(select 1 from public.bookings where practice_date=p_date and status='confirmed') then
    raise exception 'Sorry, this date is already booked'; end if;
  if exists(select 1 from public.practice_requests where band_id=r.band_id and practice_date=p_date and status='pending' and id<>p_request) then
    raise exception 'Your band already has a pending request for this date'; end if;
  select count(*) into v_member_count from public.band_memberships m join public.profiles p on p.id=m.user_id
   where m.band_id=r.band_id and p.status='approved';
  if v_member_count<1 then raise exception 'No approved band members'; end if;
  update public.practice_requests set practice_date=p_date,start_time=p_time,expected_confirmations=v_member_count
   where id=r.id;
  -- Reset all previous approvals: they applied to the previous date/time.
  delete from public.practice_confirmations where request_id=r.id;
  insert into public.practice_confirmations(request_id,user_id,member_name,decision,responded_at)
  select r.id,p.id,p.contact_name,case when p.id=auth.uid() then 'confirmed' else 'awaiting' end,
   case when p.id=auth.uid() then now() else null end
  from public.band_memberships m join public.profiles p on p.id=m.user_id
  where m.band_id=r.band_id and p.status='approved';
  select name into v_band_name from public.bands where id=r.band_id;
  select contact_name into v_actor_name from public.profiles where id=auth.uid();
  insert into public.notifications(recipient_user_id,title,body)
  select distinct m.user_id,'Practice request changed',
  coalesce(v_actor_name,'A band member')||' updated '||coalesce(v_band_name,'your band')||
  '''s request from '||to_char(r.practice_date,'Dy DD Mon')||' at '||to_char(r.start_time,'HH24:MI')||
  ' to '||to_char(p_date,'Dy DD Mon')||' at '||to_char(p_time,'HH24:MI')||
  '. Everyone needs to confirm the new request.'
  from public.band_memberships m join public.profiles p on p.id=m.user_id
  where m.band_id=r.band_id and p.status='approved';
  insert into public.audit_events(actor_id,action,details)
  values(auth.uid(),'practice.request_updated',jsonb_build_object('request_id',r.id,'old_date',r.practice_date,
  'new_date',p_date,'old_time',r.start_time,'new_time',p_time));
  -- A single-member band can be confirmed immediately.
  if v_member_count=1 then perform bunkface_private.finalize_practice_request(r.id); end if;
end $$;
revoke all on function public.update_pending_practice(uuid,date,time without time zone) from public;
grant execute on function public.update_pending_practice(uuid,date,time without time zone) to authenticated;

create or replace function public.withdraw_pending_practice(p_request uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
 r public.practice_requests%rowtype;
 v_actor_name text;
 v_band_name text;
begin
 if not public.is_approved() then raise exception 'PERMISSION DENIED'; end if;
 select * into r from public.practice_requests where id=p_request and status='pending' for update;
 if not found then raise exception 'Practice request is no longer pending'; end if;
 if not public.is_band_member(r.band_id) then raise exception 'PERMISSION DENIED'; end if;
 update public.practice_requests set status='invalidated',resolved_at=now() where id=r.id;
 select contact_name into v_actor_name from public.profiles where id=auth.uid();
 select name into v_band_name from public.bands where id=r.band_id;
 insert into public.notifications(recipient_user_id,title,body)
 select distinct m.user_id,'Practice request withdrawn',
 coalesce(v_actor_name,'A band member')||' withdrew '||coalesce(v_band_name,'your band')||
 '''s practice request for '||to_char(r.practice_date,'Dy DD Mon YYYY')||
 '. The room was not reserved.'
 from public.band_memberships m join public.profiles p on p.id=m.user_id
 where m.band_id=r.band_id and p.status='approved';
 insert into public.audit_events(actor_id,action,details)
 values(auth.uid(),'practice.request_withdrawn',jsonb_build_object('request_id',r.id,'date',r.practice_date));
end $$;
revoke all on function public.withdraw_pending_practice(uuid) from public;
grant execute on function public.withdraw_pending_practice(uuid) to authenticated;
