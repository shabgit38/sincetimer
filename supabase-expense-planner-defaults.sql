create table if not exists public.expense_planner_defaults (
  user_id uuid primary key references auth.users(id) on delete cascade,
  expenses jsonb not null default '[]'::jsonb check (jsonb_typeof(expenses) = 'array'),
  updated_at timestamptz not null default now()
);

alter table public.expense_planner_defaults enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'expense_planner_defaults'
      and policyname = 'Users can read their expense planner defaults'
  ) then
    create policy "Users can read their expense planner defaults"
      on public.expense_planner_defaults for select
      using (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'expense_planner_defaults'
      and policyname = 'Users can insert their expense planner defaults'
  ) then
    create policy "Users can insert their expense planner defaults"
      on public.expense_planner_defaults for insert
      with check (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'expense_planner_defaults'
      and policyname = 'Users can update their expense planner defaults'
  ) then
    create policy "Users can update their expense planner defaults"
      on public.expense_planner_defaults for update
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;
end $$;
