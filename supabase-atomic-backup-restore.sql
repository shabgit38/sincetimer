begin;

delete from public.areas a
where lower(btrim(a.name)) = 'plan'
  and not exists (
    select 1
    from public.entries e
    where e.user_id = a.user_id
      and lower(btrim(e.area)) = lower(btrim(a.name))
  );

delete from public.categories c
where lower(btrim(c.name)) = 'goal'
  and not exists (
    select 1
    from public.entries e
    where e.user_id = c.user_id
      and lower(btrim(e.category)) = lower(btrim(c.name))
  );

drop policy if exists "Users can delete their settings" on public.settings;
create policy "Users can delete their settings"
  on public.settings for delete
  using (auth.uid() = user_id);

drop policy if exists "Users can delete their areas" on public.areas;
create policy "Users can delete their areas"
  on public.areas for delete
  using (auth.uid() = user_id);

drop policy if exists "Users can delete their categories" on public.categories;
create policy "Users can delete their categories"
  on public.categories for delete
  using (auth.uid() = user_id);

drop policy if exists "Users can delete their expense planner defaults" on public.expense_planner_defaults;
create policy "Users can delete their expense planner defaults"
  on public.expense_planner_defaults for delete
  using (auth.uid() = user_id);

drop policy if exists "Users can delete their corpus planner defaults" on public.corpus_planner_defaults;
create policy "Users can delete their corpus planner defaults"
  on public.corpus_planner_defaults for delete
  using (auth.uid() = user_id);

create or replace function public.restore_app_backup(
  p_mode text,
  p_data jsonb,
  p_restore_planner_defaults boolean
)
returns void
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_table text;
  v_rows jsonb;
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication is required to restore a backup.';
  end if;

  if p_mode is null or p_mode not in ('merge', 'replace') then
    raise exception using errcode = '22023', message = 'Restore mode must be merge or replace.';
  end if;

  if p_restore_planner_defaults is null or jsonb_typeof(p_data) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'Backup data is invalid.';
  end if;

  foreach v_table in array array[
    'entries',
    'entry_logs',
    'plan_sessions',
    'areas',
    'categories',
    'settings',
    'expense_planner_defaults',
    'corpus_planner_defaults'
  ]
  loop
    if jsonb_typeof(p_data -> v_table) is distinct from 'array' then
      raise exception using errcode = '22023', message = format('Backup is missing %s.', v_table);
    end if;
  end loop;

  if p_mode = 'replace' then
    delete from public.plan_sessions where user_id = v_user_id;
    delete from public.entry_logs where user_id = v_user_id;
    delete from public.settings where user_id = v_user_id;
    delete from public.entries where user_id = v_user_id;
    delete from public.areas where user_id = v_user_id;
    delete from public.categories where user_id = v_user_id;

    if p_restore_planner_defaults then
      delete from public.expense_planner_defaults where user_id = v_user_id;
      delete from public.corpus_planner_defaults where user_id = v_user_id;
    end if;
  end if;

  select coalesce(
    jsonb_agg(jsonb_set(item.value, '{user_id}', to_jsonb(v_user_id), true)),
    '[]'::jsonb
  )
  into v_rows
  from jsonb_array_elements(p_data -> 'areas') as item(value);

  insert into public.areas
  select *
  from jsonb_populate_recordset(null::public.areas, v_rows) as imported
  where not exists (
    select 1
    from public.areas as existing
    where existing.user_id = v_user_id
      and lower(existing.name) = lower(imported.name)
      and existing.id <> imported.id
  )
  on conflict (id) do update
  set user_id = excluded.user_id,
      name = excluded.name,
      created_at = excluded.created_at,
      updated_at = excluded.updated_at;

  select coalesce(
    jsonb_agg(jsonb_set(item.value, '{user_id}', to_jsonb(v_user_id), true)),
    '[]'::jsonb
  )
  into v_rows
  from jsonb_array_elements(p_data -> 'categories') as item(value);

  insert into public.categories
  select *
  from jsonb_populate_recordset(null::public.categories, v_rows) as imported
  where not exists (
    select 1
    from public.categories as existing
    where existing.user_id = v_user_id
      and lower(existing.name) = lower(imported.name)
      and existing.id <> imported.id
  )
  on conflict (id) do update
  set user_id = excluded.user_id,
      name = excluded.name,
      created_at = excluded.created_at,
      updated_at = excluded.updated_at;

  select coalesce(
    jsonb_agg(jsonb_set(item.value, '{user_id}', to_jsonb(v_user_id), true)),
    '[]'::jsonb
  )
  into v_rows
  from jsonb_array_elements(p_data -> 'entries') as item(value);

  insert into public.entries
  select *
  from jsonb_populate_recordset(null::public.entries, v_rows) as imported
  on conflict (id) do update
  set user_id = excluded.user_id,
      title = excluded.title,
      area = excluded.area,
      category = excluded.category,
      entry_date = excluded.entry_date,
      next_due_date = excluded.next_due_date,
      repeat_interval_days = excluded.repeat_interval_days,
      metadata = excluded.metadata,
      price = excluded.price,
      notes = excluded.notes,
      reminder_enabled = excluded.reminder_enabled,
      reminder_time = excluded.reminder_time,
      created_at = excluded.created_at,
      updated_at = excluded.updated_at;

  select coalesce(
    jsonb_agg(jsonb_set(item.value, '{user_id}', to_jsonb(v_user_id), true)),
    '[]'::jsonb
  )
  into v_rows
  from jsonb_array_elements(p_data -> 'entry_logs') as item(value);

  insert into public.entry_logs
  select *
  from jsonb_populate_recordset(null::public.entry_logs, v_rows) as imported
  on conflict (id) do update
  set entry_id = excluded.entry_id,
      user_id = excluded.user_id,
      logged_date = excluded.logged_date,
      notes = excluded.notes,
      price = excluded.price,
      currency = excluded.currency,
      created_at = excluded.created_at;

  select coalesce(
    jsonb_agg(jsonb_set(item.value, '{user_id}', to_jsonb(v_user_id), true)),
    '[]'::jsonb
  )
  into v_rows
  from jsonb_array_elements(p_data -> 'plan_sessions') as item(value);

  insert into public.plan_sessions
  select *
  from jsonb_populate_recordset(null::public.plan_sessions, v_rows) as imported
  on conflict (id) do update
  set entry_id = excluded.entry_id,
      user_id = excluded.user_id,
      session_date = excluded.session_date,
      session_type = excluded.session_type,
      title = excluded.title,
      status = excluded.status,
      completed_at = excluded.completed_at,
      score = excluded.score,
      notes = excluded.notes,
      metadata = excluded.metadata,
      created_at = excluded.created_at,
      updated_at = excluded.updated_at;

  select coalesce(
    jsonb_agg(jsonb_set(item.value, '{user_id}', to_jsonb(v_user_id), true)),
    '[]'::jsonb
  )
  into v_rows
  from jsonb_array_elements(p_data -> 'settings') as item(value);

  insert into public.settings
  select *
  from jsonb_populate_recordset(null::public.settings, v_rows) as imported
  on conflict (user_id, key) do update
  set value = excluded.value;

  if p_restore_planner_defaults then
    select coalesce(
      jsonb_agg(jsonb_set(item.value, '{user_id}', to_jsonb(v_user_id), true)),
      '[]'::jsonb
    )
    into v_rows
    from jsonb_array_elements(p_data -> 'expense_planner_defaults') as item(value);

    insert into public.expense_planner_defaults
    select *
    from jsonb_populate_recordset(null::public.expense_planner_defaults, v_rows) as imported
    on conflict (user_id) do update
    set expenses = excluded.expenses,
        updated_at = excluded.updated_at;

    select coalesce(
      jsonb_agg(jsonb_set(item.value, '{user_id}', to_jsonb(v_user_id), true)),
      '[]'::jsonb
    )
    into v_rows
    from jsonb_array_elements(p_data -> 'corpus_planner_defaults') as item(value);

    insert into public.corpus_planner_defaults
    select *
    from jsonb_populate_recordset(null::public.corpus_planner_defaults, v_rows) as imported
    on conflict (user_id) do update
    set planner = excluded.planner,
        updated_at = excluded.updated_at;
  end if;
end;
$function$;

revoke all on function public.restore_app_backup(text, jsonb, boolean) from public;
revoke all on function public.restore_app_backup(text, jsonb, boolean) from anon;
grant execute on function public.restore_app_backup(text, jsonb, boolean) to authenticated;

create or replace function public.update_plan_status(
  p_entry_id uuid,
  p_status text,
  p_resume_shift_days integer default 0
)
returns void
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_metadata jsonb;
  v_category text;
  v_current_status text;
  v_paused_at timestamptz;
  v_end_date date;
  v_next_due_date timestamptz;
  v_now timestamptz := now();
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication is required to change a plan status.';
  end if;

  if p_status is null or p_status not in ('active', 'paused', 'completed') then
    raise exception using errcode = '22023', message = 'Plan status must be active, paused, or completed.';
  end if;

  if p_resume_shift_days is null or p_resume_shift_days < 0 then
    raise exception using errcode = '22023', message = 'Resume shift days must be zero or greater.';
  end if;

  select metadata, category
  into v_metadata, v_category
  from public.entries
  where id = p_entry_id and user_id = v_user_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Plan entry was not found.';
  end if;

  v_metadata := coalesce(v_metadata, '{}'::jsonb);
  if jsonb_typeof(v_metadata -> 'schedule_config') is distinct from 'object'
    and lower(btrim(v_category)) not in ('plan', 'learning', 'habit', 'practice') then
    raise exception using errcode = '22023', message = 'Plan status can only be changed for a plan entry.';
  end if;

  v_current_status := case
    when v_metadata ->> 'plan_status' in ('paused', 'completed') then v_metadata ->> 'plan_status'
    else 'active'
  end;

  if p_status = 'active' then
    if v_metadata ? 'plan_paused_at' and nullif(v_metadata ->> 'plan_paused_at', '') is not null then
      v_paused_at := (v_metadata ->> 'plan_paused_at')::timestamptz;
    end if;

    update public.plan_sessions
    set status = 'scheduled',
        metadata = metadata - 'plan_status_skipped',
        completed_at = null,
        updated_at = v_now
    where entry_id = p_entry_id
      and user_id = v_user_id
      and status = 'skipped'
      and metadata ->> 'plan_status_skipped' = 'true';

    if v_current_status = 'paused' and v_paused_at is not null and p_resume_shift_days > 0 then
      update public.plan_sessions
      set session_date = session_date + make_interval(days => p_resume_shift_days),
          updated_at = v_now
      where entry_id = p_entry_id
        and user_id = v_user_id
        and status = 'scheduled'
        and session_date >= v_paused_at;

      if nullif(v_metadata ->> 'end_date', '') is not null then
        v_end_date := (v_metadata ->> 'end_date')::date + p_resume_shift_days;
        v_metadata := jsonb_set(v_metadata, '{end_date}', to_jsonb(v_end_date::text), true);
      end if;
    end if;
  elsif p_status = 'paused' then
    if v_current_status <> 'paused' or nullif(v_metadata ->> 'plan_paused_at', '') is null then
      v_metadata := jsonb_set(v_metadata, '{plan_paused_at}', to_jsonb(v_now), true);
    end if;
  elsif p_status = 'completed' then
    update public.plan_sessions
    set status = 'skipped',
        metadata = coalesce(metadata, '{}'::jsonb) || '{"plan_status_skipped": true}'::jsonb,
        completed_at = null,
        updated_at = v_now
    where entry_id = p_entry_id
      and user_id = v_user_id
      and status = 'scheduled';
  end if;

  v_metadata := jsonb_set(v_metadata, '{plan_status}', to_jsonb(p_status), true);
  if p_status <> 'paused' then
    v_metadata := v_metadata - 'plan_paused_at';
  end if;

  if p_status = 'active' then
    select min(session_date)
    into v_next_due_date
    from public.plan_sessions
    where entry_id = p_entry_id
      and user_id = v_user_id
      and status = 'scheduled'
      and session_date >= date_trunc('day', v_now);

    if v_next_due_date is null then
      select min(session_date)
      into v_next_due_date
      from public.plan_sessions
      where entry_id = p_entry_id
        and user_id = v_user_id
        and status = 'scheduled';
    end if;
  end if;

  update public.entries
  set metadata = v_metadata,
      next_due_date = v_next_due_date,
      updated_at = v_now
  where id = p_entry_id and user_id = v_user_id;
end;
$function$;

revoke all on function public.update_plan_status(uuid, text, integer) from public;
revoke all on function public.update_plan_status(uuid, text, integer) from anon;
grant execute on function public.update_plan_status(uuid, text, integer) to authenticated;

notify pgrst, 'reload schema';
commit;
