begin;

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

notify pgrst, 'reload schema';
commit;
