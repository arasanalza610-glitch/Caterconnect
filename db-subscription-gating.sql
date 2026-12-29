-- 1. Trial is one month.
update app_settings set value = '1' where key = 'trial_months';

-- 2. Orders taken, per role: an agent's locked posts, an incharge's claimed jobs.
create or replace function public.orders_taken(p_user uuid, p_role text)
returns integer language sql stable security definer set search_path to 'public' as $fn$
  select case p_role
    when 'owner' then (select count(*)::int from public.customer_posts p where p.locked_by = p_user)
    when 'incharge' then (select count(*)::int from public.jobs j where j.claimed_by = p_user)
    else 0 end
$fn$;

-- 3. Whether contact is open: a plan, or the free first order.
create or replace function public.contact_ok(p_user uuid default auth.uid(), p_role text default null)
returns boolean language plpgsql stable security definer set search_path to 'public' as $fn$
declare v_role text; v_admin boolean; v_paid timestamptz; v_orders int;
begin
  if p_user is null then return false; end if;
  if not public.plans_active() then return true; end if;
  v_role := coalesce(p_role, (select role from public.profiles where id = p_user));
  if v_role is null or v_role not in ('owner','incharge') then return true; end if;
  select coalesce(is_admin,false) into v_admin from public.profiles where id = p_user;
  if coalesce(v_admin,false) then return true; end if;
  v_orders := public.orders_taken(p_user, v_role);
  if v_orders = 0 then return true; end if;
  select paid_until into v_paid from public.role_subscriptions where user_id = p_user and role = v_role;
  return v_paid is not null and v_paid > now();
end $fn$;

-- 4. An ended plan no longer locks the whole role: work stays readable.
create or replace function public.role_access_for(p_user uuid, p_role text)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $fn$
declare
  v_billed text; v_billed_arr text[]; v_admin boolean; v_sub public.role_subscriptions;
  v_months int; v_trial_end timestamptz; v_price int; v_price2 int; v_status text; v_upi text;
  v_work int; v_checking boolean; v_waiting boolean; v_plans boolean;
begin
  v_plans := public.plans_active();
  if not v_plans then
    return jsonb_build_object('role', p_role, 'billed', false, 'locked', false, 'status', 'free',
      'can_create', true, 'grace', false, 'checking', false, 'waiting', false,
      'price', 0, 'price2', 0, 'plans_on', false, 'contact_ok', true, 'orders_taken', 0);
  end if;
  select coalesce(nullif(value,''),'owner,incharge') into v_billed from app_settings where key='billed_roles';
  v_billed_arr := array(select btrim(x) from unnest(string_to_array(coalesce(nullif(v_billed,''),'owner,incharge'), ',')) as x);
  if p_role is null or not (p_role = any(v_billed_arr)) then
    return jsonb_build_object('role', p_role, 'billed', false, 'locked', false, 'status', 'free', 'can_create', true,
      'price', 0, 'plans_on', true, 'contact_ok', true, 'orders_taken', 0);
  end if;
  v_months := public.setting_int('trial_months', 1);
  v_price := public.setting_int(case p_role when 'owner' then 'price_owner' when 'incharge' then 'price_incharge' else 'price_owner' end, 0);
  v_price2 := public.plan_amount(p_role, 2);
  select coalesce(nullif(value,''),'') into v_upi from app_settings where key='upi_id';
  select * into v_sub from public.role_subscriptions where user_id = p_user and role = p_role;
  if v_sub.user_id is null then
    insert into public.role_subscriptions(user_id, role, trial_started_at) values (p_user, p_role, now()) on conflict (user_id, role) do nothing;
    select * into v_sub from public.role_subscriptions where user_id = p_user and role = p_role;
  end if;
  v_trial_end := v_sub.trial_started_at + (v_months || ' months')::interval;
  select exists (select 1 from public.payment_requests r where r.user_id = p_user and r.role = p_role and r.status = 'pending' and r.created_at < now() - interval '24 hours') into v_checking;
  select exists (select 1 from public.payment_requests r where r.user_id = p_user and r.role = p_role and r.status = 'pending' and r.created_at >= now() - interval '24 hours') into v_waiting;
  select coalesce(is_admin,false) into v_admin from public.profiles where id = p_user;
  if coalesce(v_admin,false) then
    return jsonb_build_object('role', p_role, 'billed', true, 'locked', false, 'status', 'admin', 'admin', true,
      'can_create', true, 'grace', false, 'checking', v_checking, 'waiting', v_waiting, 'plans_on', true,
      'trial_started_at', v_sub.trial_started_at, 'trial_ends_at', v_trial_end, 'paid_until', v_sub.paid_until,
      'days_left', greatest(0, ceil(extract(epoch from (v_trial_end - now())) / 86400))::int,
      'price', v_price, 'price2', v_price2, 'trial_months', v_months, 'upi_id', coalesce(v_upi,''),
      'contact_ok', true, 'orders_taken', public.orders_taken(p_user, p_role));
  end if;
  if v_sub.paid_until is not null and v_sub.paid_until > now() then v_status := 'active';
  elsif now() < v_trial_end then v_status := 'trial';
  else v_status := 'expired'; end if;
  if v_waiting and v_status in ('expired','trial') then v_status := 'waiting'; end if;
  if v_checking and v_status = 'active' then v_status := 'checking'; end if;
  select count(*) into v_work from public.jobs j
    where j.owner_id = p_user and j.status = 'open' and coalesce(j.created_by_role, 'owner') = p_role;
  return jsonb_build_object(
    'role', p_role, 'billed', true, 'status', v_status,
    -- The role is never closed. Reading work, taking work and managing it stay open;
    -- only contact waits for a plan.
    'locked', false,
    'can_create', v_status not in ('expired','waiting'),
    'grace', false, 'checking', v_checking, 'waiting', v_waiting, 'open_work', v_work, 'plans_on', true,
    'trial_started_at', v_sub.trial_started_at, 'trial_ends_at', v_trial_end, 'paid_until', v_sub.paid_until,
    'days_left', greatest(0, ceil(extract(epoch from (v_trial_end - now())) / 86400))::int,
    'price', v_price, 'price2', v_price2, 'trial_months', v_months, 'upi_id', coalesce(v_upi,''), 'admin', false,
    'contact_ok', public.contact_ok(p_user, p_role), 'orders_taken', public.orders_taken(p_user, p_role));
end $fn$;

-- 5. The customer's number leaves the database only when contact is open.
create or replace view public.customer_posts_visible as
 SELECT p.id, p.customer_id, p.event, p.district_id, p.area, p.people_needed, p.rate_per_person,
    p.total_amount, p.days_up, p.note, p.status, p.created_at, p.expires_at, p.food_details, p.guests,
    p.event_date, p.locked_by, p.locked_at,
        CASE
            WHEN (p.customer_id = auth.uid()) THEN p.contact_phone
            WHEN ((p.locked_by IS NULL) AND (active_role() = 'owner'::text) AND public.contact_ok(auth.uid(), 'owner'::text)) THEN p.contact_phone
            WHEN (p.locked_by = auth.uid()) THEN p.contact_phone
            ELSE NULL::text
        END AS contact_phone,
    pr.full_name AS customer_name,
    lp.full_name AS locked_by_name,
    p.address_text, p.address_door, p.address_landmark, p.lat, p.lng,
    (p.post_no)::bigint AS post_no, p.time_slot, p.created_role
   FROM ((customer_posts p
     LEFT JOIN profiles pr ON ((pr.id = p.customer_id)))
     LEFT JOIN profiles lp ON ((lp.id = p.locked_by)))
  WHERE ((p.customer_id = auth.uid()) OR (EXISTS ( SELECT 1
           FROM profiles me
          WHERE ((me.id = auth.uid()) AND (me.role = ANY (ARRAY['owner'::text, 'customer'::text]))))));

-- 6. A billed role with no contact cannot start a thread either.
create or replace function public.shares_thread(me uuid, other uuid)
returns boolean language sql stable security definer set search_path to 'public' as $fn$
 select me is not null and other is not null
   and public.contact_ok(me) and public.contact_ok(other)
   and (
   me = other
   or exists (select 1 from public.profiles hp where hp.help_center and hp.removed_at is null and hp.id in (me, other))
   or exists (select 1 from group_members a join group_members b on a.group_id = b.group_id where a.member_id = me and b.member_id = other)
   or exists (select 1 from jobs j join job_applications ap on ap.job_id = j.id where (j.owner_id = me or j.claimed_by = me) and ap.worker_id = other)
   or exists (select 1 from jobs j join job_applications ap on ap.job_id = j.id where (j.owner_id = other or j.claimed_by = other) and ap.worker_id = me)
   or exists (select 1 from agent_keys k where (k.customer_id = me and k.agent_id = other) or (k.customer_id = other and k.agent_id = me))
   or exists (select 1 from customer_posts p where (p.customer_id = me and p.locked_by = other) or (p.customer_id = other and p.locked_by = me))
   or exists (select 1 from job_keys k where (k.agent_id = me and k.incharge_id = other) or (k.agent_id = other and k.incharge_id = me))
   or exists (select 1 from jobs j where (j.owner_id = me and j.claimed_by = other) or (j.owner_id = other and j.claimed_by = me))
   or exists (
     select 1 from profile_roles a join profile_roles b on b.user_id = other
      where a.user_id = me and (
        (a.role = 'customer' and b.role = 'owner') or (a.role = 'owner' and b.role = 'customer') or
        (a.role = 'owner' and b.role = 'incharge') or (a.role = 'incharge' and b.role = 'owner') or
        (a.role = 'incharge' and b.role = 'worker') or (a.role = 'worker' and b.role = 'incharge')
      ))
 )
$fn$;
