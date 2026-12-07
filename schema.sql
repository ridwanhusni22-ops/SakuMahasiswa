-- SakuMahasiswa: skema database (Supabase / PostgreSQL)
-- Jalankan seluruh file ini di Supabase > SQL Editor. Aman dijalankan sekali pada project baru.

create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  xp integer not null default 0,
  streak_count integer not null default 0,
  streak_last date,
  freeze integer not null default 1,
  created_at timestamptz not null default now()
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  type text not null check (type in ('in','out')),
  amount numeric(14,0) not null check (amount > 0),
  category text not null,
  note text not null default '',
  date date not null default current_date,
  created_at timestamptz not null default now()
);
create index transactions_user_date_idx on public.transactions (user_id, date desc);

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category text not null,
  monthly_limit numeric(14,0) not null check (monthly_limit >= 0),
  unique (user_id, category)
);

create table public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  target_amount numeric(14,0) not null check (target_amount > 0),
  saved_amount numeric(14,0) not null default 0,
  deadline date,
  created_at timestamptz not null default now()
);

create table public.savings_contributions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  goal_id uuid not null references public.savings_goals(id) on delete cascade,
  amount numeric(14,0) not null check (amount > 0),
  created_at timestamptz not null default now()
);

create table public.mission_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  mission_id text not null,
  claim_date date not null default current_date,
  unique (user_id, mission_id, claim_date)
);

-- Row Level Security: setiap pengguna hanya bisa mengakses datanya sendiri
alter table public.profiles enable row level security;
create policy "own profile" on public.profiles
  for all using (id = auth.uid()) with check (id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['transactions','budgets','savings_goals','savings_contributions','mission_claims'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- Profil dibuat otomatis saat pengguna mendaftar
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name) values (new.id, coalesce(new.raw_user_meta_data->>'name', ''));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
