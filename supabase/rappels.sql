-- Rappels ONI Habits : à coller dans Supabase > SQL Editor > New query > Run.

-- Les téléphones qui ont accepté les notifications (un compte peut en avoir plusieurs).
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;

drop policy if exists "voir ses téléphones" on public.push_subscriptions;
create policy "voir ses téléphones" on public.push_subscriptions
  for select using (auth.uid() = user_id);

drop policy if exists "ajouter son téléphone" on public.push_subscriptions;
create policy "ajouter son téléphone" on public.push_subscriptions
  for insert with check (auth.uid() = user_id);

drop policy if exists "modifier son téléphone" on public.push_subscriptions;
create policy "modifier son téléphone" on public.push_subscriptions
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "retirer son téléphone" on public.push_subscriptions;
create policy "retirer son téléphone" on public.push_subscriptions
  for delete using (auth.uid() = user_id);

-- Dernier jour où le rappel a été traité, pour n'en envoyer qu'un par jour.
-- Aucune règle d'accès : seule la fonction serveur y touche.
create table if not exists public.reminder_sent (
  user_id uuid primary key references auth.users (id) on delete cascade,
  day text not null
);

alter table public.reminder_sent enable row level security;
