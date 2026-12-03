-- ONI Habits : données de l'app Santé (iPhone), envoyées par le raccourci « ONI Santé ».
-- À coller dans Supabase > SQL Editor > New query, sans rien sélectionner, puis Run.
--
-- Le circuit : raccourci iPhone -> fonction « sante » (clé perso) -> table health_days
-- -> l'app lit ses lignes et les range dans ses journées.
-- Le serveur n'écrit jamais dans user_state : c'est l'app qui fusionne, sans conflit.

create extension if not exists pgcrypto with schema extensions;

-- ---------- Clé Santé : une par compte ----------
-- On ne garde que l'empreinte (SHA-256) : la clé elle-même n'est stockée que sur le téléphone.
-- Aucune règle d'accès : seules les fonctions ci-dessous y touchent.

create table if not exists public.health_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

alter table public.health_tokens enable row level security;

-- Crée (ou remplace) la clé du compte connecté. Elle n'est rendue qu'une fois, ici.
create or replace function public.health_new_key()
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  k text;
begin
  if auth.uid() is null then
    raise exception 'non connecté';
  end if;
  k := 'oni_' || encode(gen_random_bytes(24), 'hex');
  insert into public.health_tokens (user_id, token_hash)
  values (auth.uid(), encode(digest(k, 'sha256'), 'hex'))
  on conflict (user_id) do update
    set token_hash = excluded.token_hash, created_at = now(), last_used_at = null;
  return k;
end;
$$;

-- Coupe la synchro Santé du compte connecté (l'ancien raccourci ne pourra plus rien envoyer).
create or replace function public.health_revoke_key()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.health_tokens where user_id = auth.uid();
$$;

-- État de la clé, pour l'app (jamais l'empreinte).
create or replace function public.health_key_status()
returns table (created_at timestamptz, last_used_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select t.created_at, t.last_used_at from public.health_tokens t where t.user_id = auth.uid();
$$;

-- ---------- Chiffres Santé : une ligne par jour ----------

create table if not exists public.health_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  steps integer check (steps between 0 and 100000),
  kcal integer check (kcal between 0 and 15000),         -- calories mangées
  water numeric(5, 2) check (water between 0 and 15),     -- litres
  sleep_h numeric(4, 2) check (sleep_h between 0 and 16), -- heures dormies, nuit qui finit ce jour-là
  weight numeric(5, 2) check (weight between 20 and 400), -- kg, dernière pesée du jour
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

-- Ajout du bilan du jour : macros et énergie active (relancer ce fichier suffit, rien n'est effacé).
alter table public.health_days add column if not exists protein numeric(6, 1) check (protein between 0 and 1000);         -- g
alter table public.health_days add column if not exists carbs numeric(6, 1) check (carbs between 0 and 2000);             -- g
alter table public.health_days add column if not exists fat numeric(6, 1) check (fat between 0 and 1000);                 -- g
alter table public.health_days add column if not exists active_kcal integer check (active_kcal between 0 and 10000);      -- énergie active

create index if not exists health_days_user_updated on public.health_days (user_id, updated_at);

alter table public.health_days enable row level security;

-- L'app lit ses propres lignes. Personne n'écrit directement : seule la fonction « sante » le fait.
drop policy if exists "lire ses données Santé" on public.health_days;
create policy "lire ses données Santé" on public.health_days
  for select using (auth.uid() = user_id);

-- Rangement des jours calculés par la fonction « sante ».
-- Une valeur absente de l'envoi ne remplace pas celle déjà reçue.
create or replace function public.health_ingest(p_user uuid, p_days jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r jsonb;
  n integer := 0;
begin
  for r in select value from jsonb_array_elements(p_days) loop
    insert into public.health_days as h (user_id, day, steps, kcal, water, sleep_h, weight, protein, carbs, fat, active_kcal)
    values (
      p_user,
      (r ->> 'day')::date,
      (r ->> 'steps')::integer,
      (r ->> 'kcal')::integer,
      (r ->> 'water')::numeric,
      (r ->> 'sleep_h')::numeric,
      (r ->> 'weight')::numeric,
      (r ->> 'protein')::numeric,
      (r ->> 'carbs')::numeric,
      (r ->> 'fat')::numeric,
      (r ->> 'active_kcal')::integer
    )
    on conflict (user_id, day) do update set
      steps = coalesce(excluded.steps, h.steps),
      kcal = coalesce(excluded.kcal, h.kcal),
      water = coalesce(excluded.water, h.water),
      sleep_h = coalesce(excluded.sleep_h, h.sleep_h),
      weight = coalesce(excluded.weight, h.weight),
      protein = coalesce(excluded.protein, h.protein),
      carbs = coalesce(excluded.carbs, h.carbs),
      fat = coalesce(excluded.fat, h.fat),
      active_kcal = coalesce(excluded.active_kcal, h.active_kcal),
      updated_at = now();
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- ---------- Droits ----------

-- Supabase donne par défaut le droit d'appel à « anon » : on le retire explicitement.
revoke all on function public.health_new_key() from public, anon;
revoke all on function public.health_revoke_key() from public, anon;
revoke all on function public.health_key_status() from public, anon;
revoke all on function public.health_ingest(uuid, jsonb) from public, anon, authenticated;

grant execute on function public.health_new_key() to authenticated;
grant execute on function public.health_revoke_key() to authenticated;
grant execute on function public.health_key_status() to authenticated;
grant execute on function public.health_ingest(uuid, jsonb) to service_role;

notify pgrst, 'reload schema';

-- Vérification : les trois colonnes doivent être remplies.
select to_regclass('public.health_days') as table_sante,
       to_regprocedure('public.health_ingest(uuid, jsonb)') as fonction_sante,
       (select count(*) from information_schema.columns
         where table_schema = 'public' and table_name = 'health_days'
           and column_name in ('protein', 'carbs', 'fat', 'active_kcal')) as colonnes_bilan; -- 4 attendu
