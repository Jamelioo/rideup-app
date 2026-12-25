-- 023: new fares (Dec 2026) and no discounts.
--  * RideUp Go: $2.50 base + $1.40/mi + $0.35/min, $11 minimum (XL and Premium unchanged).
--  * Booking fee $2 (was $2.50). Drivers keep 80% of the rest (was 70%), on rides created from now on.
--  * Airport (LPIA) pickups: $5 fee (was $3) and never under $24 in total.
--  * No discounts: the WELCOME5 first-ride offer is switched off and taken off the landing page, and friend
--    referrals no longer give $5 off or $5 credit. Turn referrals back on with app_settings.referral_rewards = true.
--    Promo codes an admin creates still work, and ride credit (refunds) is still applied.
-- Must match src/lib/pricing.js. Safe to re-run.

update public.promo_codes set active = false where code = 'WELCOME5';
insert into public.app_settings (key, value) values ('landing_promo', '""'::jsonb)
  on conflict (key) do update set value = excluded.value;
insert into public.app_settings (key, value) values ('referral_rewards', 'false'::jsonb)
  on conflict (key) do nothing;

-- Drivers keep 80% of the fare (excluding the booking fee); RideUp keeps the booking fee plus 20% of the rest.
-- Must match DRIVER_SHARE in src/lib/pricing.js.
create or replace function public.set_ride_fee()
returns trigger language plpgsql as $$
begin
  if new.fare_cents is not null then
    new.platform_fee_cents := coalesce(new.booking_fee_cents, 0)
      + round((new.fare_cents - coalesce(new.booking_fee_cents, 0)) * 0.20)::int;
    new.driver_payout_cents := new.fare_cents - new.platform_fee_cents;
  end if;
  return new;
end $$;

-- Ride requests: as in 021, with the new Go rates, booking fee and airport pricing, and the referral discount
-- only when referral_rewards is on.
create or replace function public.guard_rides_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  a numeric;
  straight numeric;
  base int; per_mile int; per_min int; minimum int;
  requested_code text := nullif(upper(btrim(coalesce(new.promo_code, ''))), '');
  r public.riders;
  discount int := 0;
  credit int := 0;
  quoted_surge numeric := coalesce(new.surge_multiplier, 1.00);
  surge numeric;
  has_stop boolean := new.stop_lat is not null and new.stop_lng is not null;
  resume_at timestamptz;
  wait_min int;
begin
  -- Every ride is paid to the driver in cash at drop-off (card payments are off). Old card rides keep 'card'.
  new.payment_method := 'cash';

  -- These apply to everyone, including the scheduled-ride dispatcher.
  if exists (select 1 from riders where id = new.rider_id and coalesce(suspended, false)) then
    raise exception 'This account is suspended. Please contact support.' using errcode = '42501';
  end if;
  if exists (select 1 from rides
              where rider_id = new.rider_id
                and status in ('requested', 'pending_driver_response', 'accepted', 'driver_arrived', 'in_progress')) then
    raise exception 'You already have a ride in progress.' using errcode = '23505';
  end if;

  if public.is_trusted_caller() then
    return new;
  end if;

  if public.setting_enabled('require_verified_phone')
     and not exists (select 1 from auth.users where id = auth.uid() and phone_confirmed_at is not null) then
    raise exception 'Please verify your phone number before requesting a ride.' using errcode = '42501';
  end if;

  select * into r from riders where id = new.rider_id;

  -- Booking and cancelling over and over alerts drivers for nothing: after 3 cancellations in an hour, booking
  -- pauses until the oldest of them is an hour old. A search that ran out because nobody accepted doesn't count.
  select x.cancelled_at + interval '1 hour' into resume_at
    from rides x
   where x.rider_id = new.rider_id and x.status = 'cancelled' and x.cancelled_by = 'rider'
     and x.cancelled_at > now() - interval '1 hour'
     and not (x.cancel_reason = 'no_drivers' and x.cancelled_at >= x.created_at + interval '80 seconds')
   order by x.cancelled_at desc
   offset 2 limit 1;
  if resume_at is not null then
    wait_min := greatest(1, ceil(extract(epoch from resume_at - now()) / 60))::int;
    raise exception 'You''ve cancelled a few rides in the last hour. You can book again in % %.',
      wait_min, case when wait_min = 1 then 'minute' else 'minutes' end
      using errcode = '22023', hint = 'cooldown';
  end if;

  -- A mobile number for the driver to call or text at pickup, guests included. Missed pickups and late
  -- cancellations pause booking for this person and for their other accounts on the same phone or card
  -- (cash_strike), and a driver's unpaid-fare report pauses it at once; an admin can turn it back on.
  if length(coalesce(public.phone_key(r.phone), '')) < 7 then
    raise exception 'Add your mobile number so your driver can reach you.' using errcode = '22023', hint = 'phone';
  end if;
  if public.booking_paused(r.id) then
    raise exception 'Booking is paused on your account because of missed pickups or an unpaid fare. Contact RideUp support to sort it out.'
      using errcode = '22023', hint = 'blocked';
  end if;

  if new.vehicle_type = 'xl' and not public.setting_enabled('offer_xl') then
    raise exception 'RideUp XL isn''t available yet. Please choose RideUp Go.' using errcode = '22023';
  end if;

  if new.vehicle_type = 'premium' and not public.setting_enabled('offer_premium') then
    raise exception 'RideUp Premium isn''t available yet. Please choose another ride type.' using errcode = '22023';
  end if;

  if new.pickup_lat is null or new.pickup_lng is null
     or new.dropoff_lat is null or new.dropoff_lng is null then
    raise exception 'Pickup and dropoff coordinates are required' using errcode = '22023';
  end if;

  new.status := 'requested';
  new.driver_id := null;
  new.declined_by := '{}';
  new.accepted_at := null;
  new.arrived_at := null;
  new.started_at := null;
  new.completed_at := null;
  new.cancelled_at := null;
  new.cancel_reason := null;
  new.cancelled_by := null;
  new.cancel_fee_cents := 0;
  new.promo_code := null;
  new.promo_discount_cents := 0;
  new.payment_intent_id := null;
  new.payment_status := null;
  new.paid_at := null;
  new.payment_session_id := null;
  new.rider_rating := null;
  new.rider_feedback := null;
  new.rider_compliments := null;
  new.driver_rating := null;
  new.driver_feedback := null;
  new.share_token := null;
  new.tip_cents := 0;
  new.tip_payment_intent_id := null;
  new.driver_lat := null;
  new.driver_lng := null;
  new.driver_location_at := null;
  new.replaced_by_ride_id := null;
  new.booking_fee_cents := 0;
  new.airport_fee_cents := 0;
  new.credit_applied_cents := 0;
  new.surge_multiplier := 1.00;
  new.stop_reached_at := null;
  if not has_stop then
    new.stop_address := null; new.stop_lat := null; new.stop_lng := null;
  elsif nullif(btrim(coalesce(new.stop_address, '')), '') is null then
    raise exception 'The stop needs an address' using errcode = '22023';
  end if;

  if new.vehicle_type is null or new.vehicle_type not in ('standard', 'xl', 'premium') then
    new.vehicle_type := 'standard';
  end if;

  -- Never shorter than the straight line (through the stop, if there is one).
  if has_stop then
    straight := public.miles_between(new.pickup_lat, new.pickup_lng, new.stop_lat, new.stop_lng)
              + public.miles_between(new.stop_lat, new.stop_lng, new.dropoff_lat, new.dropoff_lng);
  else
    straight := public.miles_between(new.pickup_lat, new.pickup_lng, new.dropoff_lat, new.dropoff_lng);
  end if;
  new.distance_miles := round(greatest(coalesce(new.distance_miles, 0), straight), 2);
  -- Never priced faster than 30 mph on average (2 minutes per mile), plus 3 minutes for a stop.
  new.duration_minutes := round(greatest(coalesce(new.duration_minutes, 0),
                                         new.distance_miles * 2 + case when has_stop then 3 else 0 end), 2);

  -- Busy-time pricing. The rider confirmed a price; if it got busier since, ask them to confirm the new one.
  surge := public.surge_multiplier_at(new.pickup_lat, new.pickup_lng);
  if surge > quoted_surge + 0.001 then
    raise exception 'It just got busier, so prices went up a little. Check the new price and confirm again.'
      using errcode = '22023', hint = 'surge';
  end if;
  new.surge_multiplier := surge;

  -- Must match RATES in src/lib/pricing.js
  if new.vehicle_type = 'xl' then
    base := 450; per_mile := 230; per_min := 30; minimum := 1500;
  elsif new.vehicle_type = 'premium' then
    base := 700; per_mile := 320; per_min := 40; minimum := 2000;
  else
    base := 250; per_mile := 140; per_min := 35; minimum := 1100;
  end if;

  -- Upfront price = max(trip, minimum) × busy-time multiplier + booking fee (kept by RideUp).
  -- Must match calculateFare in src/lib/pricing.js.
  new.booking_fee_cents := 200;
  new.fare_cents := round(greatest(
    round(base + new.distance_miles * per_mile + new.duration_minutes * per_min)::int,
    minimum
  ) * surge)::int + new.booking_fee_cents;

  -- Airport pickup fee (LPIA), part of the fare so the driver keeps their share of it, and a $24 floor on the
  -- whole fare for airport pickups (the cheapest taxi zone from LPIA is $24).
  if public.is_airport_pickup(new.pickup_lat, new.pickup_lng) then
    new.airport_fee_cents := 500;
    new.fare_cents := greatest(new.fare_cents + new.airport_fee_cents, 2400);
  else
    new.airport_fee_cents := 0;
  end if;

  -- Discounts are paid by RideUp: the driver is still paid on the full fare. The rider always pays at least $1.
  if requested_code is not null then
    discount := public.promo_discount_for(new.rider_id, requested_code);
    new.promo_code := requested_code;
  elsif public.setting_enabled('referral_rewards')
        and r.referred_by is not null and not public.rider_has_completed_ride(new.rider_id) then
    discount := 500; -- referral: $5 off the first ride
    new.promo_code := 'REFERRAL';
  end if;
  discount := greatest(0, least(discount, new.fare_cents - 100));
  new.promo_discount_cents := discount;
  if discount = 0 then new.promo_code := null; end if;
  credit := greatest(0, least(coalesce(r.credit_cents, 0), new.fare_cents - discount - 100));
  new.credit_applied_cents := credit;
  return new;
end $$;

-- Trip completed: as in 011, but the referrer's $5 credit only when referral_rewards is on.
create or replace function public.on_ride_completed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    perform set_config('app.trusted', '1', true);
    if new.driver_id is not null then
      update drivers
         set total_trips = coalesce(total_trips, 0) + 1,
             total_rides = coalesce(total_rides, 0) + 1
       where id = new.driver_id;
      -- Incentives this trip completes.
      insert into driver_quest_rewards (quest_id, driver_id, reward_cents)
      select q.id, new.driver_id, q.reward_cents
        from driver_quests q
       where q.active and new.completed_at >= q.starts_at and new.completed_at < q.ends_at
         and (select count(*) from rides r where r.driver_id = new.driver_id and r.status = 'completed'
                and r.completed_at >= q.starts_at and r.completed_at < q.ends_at) >= q.trips_required
      on conflict (quest_id, driver_id) do nothing;
    end if;
    update riders set total_rides = coalesce(total_rides, 0) + 1 where id = new.rider_id;
    -- Promo used up, ride credit spent, and the referrer rewarded after a referred rider's first trip.
    if coalesce(new.promo_discount_cents, 0) > 0 and new.promo_code is not null then
      insert into promo_redemptions (code, rider_id, ride_id, discount_cents)
      values (new.promo_code, new.rider_id, new.id, new.promo_discount_cents)
      on conflict do nothing;
      update promo_codes set uses = uses + 1 where code = new.promo_code;
    end if;
    if coalesce(new.credit_applied_cents, 0) > 0 then
      update riders set credit_cents = greatest(0, credit_cents - new.credit_applied_cents) where id = new.rider_id;
    end if;
    -- Referral rewards are off unless app_settings.referral_rewards is true. No reward if the "friend" is a
    -- returning rider on another account (same card or phone).
    if public.setting_enabled('referral_rewards') then
      update riders ref set credit_cents = ref.credit_cents + 500
        from riders me
       where me.id = new.rider_id and me.referred_by = ref.id and not me.referral_rewarded
         and ref.id not in (select public.rider_lookalikes(me.id))
         and not exists (select 1 from rides x where x.status = 'completed'
                           and x.rider_id in (select public.rider_lookalikes(me.id)));
    end if;
    update riders set referral_rewarded = true where id = new.rider_id and referred_by is not null and not referral_rewarded;
    perform set_config('app.trusted', '', true);
  end if;
  return new;
end $$;
