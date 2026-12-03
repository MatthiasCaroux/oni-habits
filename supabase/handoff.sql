-- ONI Habits : connexion Google depuis l'app installée sur iPhone.
-- Sur iPhone, la page Google s'ouvre dans une fenêtre Safari qui ne partage pas les données
-- de l'app installée : la connexion s'y fait, mais l'app ne le sait pas.
-- Solution : la fenêtre Safari dépose ici le code de retour de Google, l'app le récupère
-- et termine elle-même la connexion. Le code seul ne sert à rien : il faut aussi une clé
-- (« code verifier ») qui n'a jamais quitté le téléphone.
-- À coller dans Supabase > SQL Editor > New query, puis Run.

create table if not exists public.auth_handoff (
  id uuid primary key,
  code text not null check (length(code) < 512),
  created_at timestamptz not null default now()
);

-- Aucune règle d'accès : la table n'est lisible et modifiable que par les deux fonctions ci-dessous.
alter table public.auth_handoff enable row level security;

-- Dépôt du code par la fenêtre Safari (on nettoie au passage les dépôts de plus de 10 minutes).
create or replace function public.put_handoff(p_id uuid, p_code text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.auth_handoff where created_at < now() - interval '10 minutes';
  insert into public.auth_handoff (id, code) values (p_id, p_code) on conflict (id) do nothing;
$$;

-- Récupération par l'app : une seule fois, puis le dépôt est effacé.
create or replace function public.take_handoff(p_id uuid)
returns text
language sql
security definer
set search_path = public
as $$
  delete from public.auth_handoff
  where id = p_id and created_at > now() - interval '10 minutes'
  returning code;
$$;

revoke all on function public.put_handoff(uuid, text) from public;
revoke all on function public.take_handoff(uuid) from public;
grant execute on function public.put_handoff(uuid, text) to anon, authenticated;
grant execute on function public.take_handoff(uuid) to anon, authenticated;
