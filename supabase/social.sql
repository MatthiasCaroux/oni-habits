-- ONI Habits : onglet Social (profils visibles par les autres athlètes).
-- À coller dans Supabase > SQL Editor > New query, sans rien sélectionner, puis Run.
-- Relancer ce fichier ne casse rien.
--
-- Chaque app publie une seule ligne, la sienne : prénom, niveau, XP, XP de la semaine,
-- série et carte « Daily Lock In » du jour. Tout athlète connecté voit toutes les lignes ;
-- personne ne peut modifier celle d'un autre. Le reste des données (user_state) reste privé.

create table if not exists public.social_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  level integer not null default 1 check (level between 1 and 1000),
  xp integer not null default 0 check (xp between 0 and 10000000),
  week_key date,                       -- lundi de la semaine de week_xp
  week_xp integer not null default 0 check (week_xp between 0 and 100000),
  streak integer not null default 0 check (streak between 0 and 100000),
  card jsonb check (card is null or pg_column_size(card) < 8000), -- bilan du jour (même forme que l'écran)
  card_day date,
  updated_at timestamptz not null default now()
);

create index if not exists social_profiles_xp on public.social_profiles (xp desc);

alter table public.social_profiles enable row level security;

drop policy if exists "voir les profils" on public.social_profiles;
create policy "voir les profils" on public.social_profiles
  for select to authenticated using (true);

drop policy if exists "créer son profil" on public.social_profiles;
create policy "créer son profil" on public.social_profiles
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "modifier son profil" on public.social_profiles;
create policy "modifier son profil" on public.social_profiles
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "supprimer son profil" on public.social_profiles;
create policy "supprimer son profil" on public.social_profiles
  for delete to authenticated using (auth.uid() = user_id);

-- Sans compte (anon) : rien du tout.
revoke all on table public.social_profiles from anon;
grant select, insert, update, delete on table public.social_profiles to authenticated;

notify pgrst, 'reload schema';

-- Vérification : doit afficher social_profiles.
select to_regclass('public.social_profiles') as table_social;
