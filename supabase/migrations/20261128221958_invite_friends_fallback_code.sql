-- invite_friends, fix 2 (28 Nov 2026, PM review of PR 564): an invite must survive the email link opening in another browser.
-- redeem_invite now falls back to the code stored in the account's own sign-up data (sent with the magic link) when no code is passed.
-- Every other check is unchanged.
do $wrapinv4$
begin
  if to_regprocedure('public.redeem_invite(text)') is null then
    raise notice 'redeem_invite not present, skipping';
    return;
  end if;
  execute $f$
create or replace function public.redeem_invite(p_code text) returns jsonb
language plpgsql security definer set search_path = public as
$b$
declare uid uuid := auth.uid(); c text; ic public.invite_codes; b public.check_balances;
  made timestamptz; had integer; give integer;
begin
  if uid is null then return jsonb_build_object('status', 'sign_in'); end if;
  -- no code from this browser (the email link opened in another one): fall back to the code the account was created with
  c := upper(btrim(coalesce(nullif(btrim(p_code), ''), (select raw_user_meta_data->>'code' from auth.users where id = uid), '')));
  if c !~ '^[A-Z0-9]{4,12}$' then return jsonb_build_object('status', 'bad_code'); end if;
  select * into ic from invite_codes where code = c for update;
  if not found then return jsonb_build_object('status', 'bad_code'); end if;
  if ic.user_id = uid then return jsonb_build_object('status', 'self'); end if;
  if exists (select 1 from invites where friend_id = uid) then return jsonb_build_object('status', 'already'); end if;
  select created_at into made from auth.users where id = uid;
  if made is null or made < now() - interval '48 hours' then return jsonb_build_object('status', 'not_new'); end if;
  insert into check_balances(user_id, free_left) values (uid, 0) on conflict (user_id) do nothing;
  select * into b from check_balances where user_id = uid for update;
  if exists (select 1 from check_events where balance_id = b.id and kind <> 'grant_signup') or exists (select 1 from credit_log where balance_id = b.id)
     or b.paid_left > 0 or b.plan is not null or b.stripe_customer_id is not null then
    return jsonb_build_object('status', 'not_new');
  end if;
  if (select count(*) from invites where inviter_id = ic.user_id) >= 5 + ic.extra then return jsonb_build_object('status', 'full'); end if;

  insert into invites(inviter_id, friend_id) values (ic.user_id, uid);
  had := coalesce((select sum(amount) from check_events where balance_id = b.id and kind = 'grant_signup'), 0);
  give := 50 - had;
  update check_balances set free_left = free_left + give, signup_bonus_given = true, updated_at = now() where id = b.id;
  insert into credit_log(balance_id, kind, amount, free_part, paid_part, note)
    values (b.id, 'invite_friend', 50, 50, 0, 'Invited by a friend: 50 credits in place of the ' || had || ' sign-up credits');

  insert into check_balances(user_id, free_left) values (ic.user_id, 0) on conflict (user_id) do nothing;
  select * into b from check_balances where user_id = ic.user_id for update;
  update check_balances set free_left = free_left + 50, updated_at = now() where id = b.id;
  insert into credit_log(balance_id, kind, amount, free_part, paid_part, note)
    values (b.id, 'invite_inviter', 50, 50, 0, 'A friend you invited signed up');
  return jsonb_build_object('status', 'ok', 'credits', 50);
end $b$$f$;
  execute 'revoke all on function public.redeem_invite(text) from public, anon';
  execute 'grant execute on function public.redeem_invite(text) to authenticated';
end $wrapinv4$;
