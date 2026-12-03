# Activer les comptes ONI Habits (Supabase + Google)

Compte environ 20 minutes. Tout est gratuit. Utilise ton compte perso partout (pas celui du boulot).

## 1. Créer la base (Supabase)

1. Va sur https://supabase.com et clique sur **Start your project**. Inscris-toi avec ton GitHub perso ou ton e-mail.
2. **New project** :
   - Name : `oni-habits`
   - Database password : clique sur *Generate* et garde-le quelque part (il ne servira presque jamais).
   - Region : **West EU (Paris)** ou **Central EU (Frankfurt)**
   - Plan : Free
3. Attends 1 ou 2 minutes que le projet soit prêt.
4. Menu de gauche, **SQL Editor** → **New query**. Colle tout le contenu de `supabase/schema.sql` et clique sur **Run**. Le résultat doit être « Success. No rows returned ».

## 2. Récupérer les deux clés à me donner

**Project Settings** (roue crantée) → **Data API** et **API Keys** :
- **Project URL** : `https://xxxxxxxx.supabase.co`
- **anon public** (ou *publishable key*) : une longue clé

Ces deux valeurs sont publiques, tu peux me les envoyer. **Ne m'envoie jamais la `service_role` / *secret key*.**

## 3. Les adresses autorisées

**Authentication** → **URL Configuration** :
- **Site URL** : `https://oni-habits.vercel.app`
- **Redirect URLs**, ajoute :
  - `https://oni-habits.vercel.app/**`
  - `http://localhost:5173/**`

## 4. Couper la connexion par e-mail

L'app ne propose que Google. **Authentication** → **Sign In / Providers** → **Email** → désactive-le → **Save**.
Personne ne pourra alors créer de compte autrement que par Google.

## 5. La connexion Google

1. Va sur https://console.cloud.google.com avec ton compte Google perso. Crée un projet `ONI Habits` (sélecteur de projet en haut).
2. Menu → **APIs & Services** → **OAuth consent screen** (ou *Google Auth Platform*) → **Get started** :
   - App name : `ONI Habits`, support email : ton e-mail
   - Audience : **External**
   - Contact : ton e-mail → **Create**
3. **Audience** → **Publish app** → confirmer. Sans ça, seuls les comptes ajoutés comme « testeurs » peuvent se connecter. Pas de vérification Google nécessaire : l'app ne demande que le nom et l'e-mail.
4. **Clients** → **Create client** :
   - Application type : **Web application**, Name : `ONI Habits`
   - **Authorized JavaScript origins** : `https://oni-habits.vercel.app`
   - **Authorized redirect URIs** : l'adresse « Callback URL » affichée dans Supabase à l'étape suivante, du type `https://xxxxxxxx.supabase.co/auth/v1/callback`
   - **Create**. Google affiche un **Client ID** et un **Client secret**.
5. Dans Supabase : **Authentication** → **Sign In / Providers** → **Google** → active-le, colle le **Client ID** et le **Client secret** → **Save**.

Le Client secret reste entre Google et Supabase : pas besoin de me l'envoyer.

## 5 bis. Connexion Google depuis l'app installée (iPhone)

Sur iPhone, l'app installée ouvre Google dans une fenêtre Safari séparée, qui ne voit pas les données de l'app. Pour que la connexion revienne dans l'app :

**SQL Editor** → **New query** : colle tout `supabase/handoff.sql` → **Run**.

## Projet en pause

Sur le plan gratuit, Supabase met le projet en pause après une semaine sans activité : l'app ne peut plus se connecter ni synchroniser. Dans le tableau de bord Supabase, ouvre le projet → **Restore project**, puis attends quelques minutes.

## 7. Les rappels (notifications)

Les fichiers `supabase/secrets.local.txt` et `supabase/cron.local.sql` contiennent des clés secrètes : ils restent sur ce PC (exclus de git), ne les envoie à personne.

1. **SQL Editor** → **New query** : colle tout `supabase/rappels.sql` → **Run**.
2. **Edge Functions** → **Deploy a new function** → **Via Editor** :
   - Nom de la fonction : `rappel`
   - Remplace tout le code par le contenu de `supabase/functions/rappel/index.ts`
   - **Deploy function**
3. Dans la fonction `rappel` → **Details** (ou *Settings*) : désactive **Enforce JWT verification** (ou *Verify JWT*) → **Save**. La fonction vérifie elle-même qui l'appelle.
4. **Edge Functions** → **Secrets** : ajoute les 3 lignes de `supabase/secrets.local.txt` (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`), nom à gauche, valeur à droite → **Save**.
5. **SQL Editor** → **New query** : colle tout `supabase/cron.local.sql` → **Run**. Le rappel est alors vérifié toutes les 10 minutes.

## 8. Les données de l'app Santé (iPhone)

Le raccourci « ONI Santé » envoie les pas, le sommeil, le poids, les calories mangées et l'eau à la fonction `sante`, qui les range dans la table `health_days`. L'app les récupère ensuite toute seule. Chaque compte a sa propre clé Santé, créée depuis l'app ; Supabase n'en garde que l'empreinte.

1. **SQL Editor** → **New query** : colle tout `supabase/sante.sql` **sans rien sélectionner** → **Run**. Le tableau final doit afficher `health_days` et `health_ingest(uuid,jsonb)`.
2. **Edge Functions** → **Deploy a new function** → **Via Editor** :
   - Nom de la fonction : `sante`
   - Remplace tout le code par le contenu de `supabase/functions/sante/index.ts`
   - **Deploy function**
3. Dans la fonction `sante` → **Details** (ou *Settings*) : désactive **Enforce JWT verification** (ou *Verify JWT*) → **Save**. La fonction vérifie elle-même la clé Santé.

Aucun secret à ajouter.

### Mise à jour « Bilan du jour » (macros et énergie active)

Pour un projet déjà installé, trois gestes :

1. **SQL Editor** → **New query** : recolle tout `supabase/sante.sql` → **Run**. Rien n'est effacé ; la dernière colonne du tableau, `colonnes_bilan`, doit afficher **4**.
2. **Edge Functions** → `sante` → **Code** : remplace tout par le nouveau `supabase/functions/sante/index.ts` → **Deploy**. Le raccourci reçoit alors `"version":"macros-1"`.
3. **Edge Functions** → `rappel` → **Code** : remplace tout par le nouveau `supabase/functions/rappel/index.ts` → **Deploy** (la notification du soir ouvre maintenant le bilan).

Puis ajoute au raccourci les blocs **3 bis** et **4 bis** de `RACCOURCI.md`. Tant que ce n'est pas fait, l'app marche comme avant : les macros se saisissent à la main.

## 9. L'onglet Social

**SQL Editor** → **New query** : colle tout `supabase/social.sql` → **Run**. Le tableau final doit afficher `social_profiles`.

Chaque athlète connecté y publie son prénom, son niveau, son XP, son XP de la semaine, sa série et son bilan du jour ; tous les athlètes connectés voient toutes les lignes, personne ne peut modifier celle d'un autre. Tant que ce SQL n'est pas lancé, l'onglet affiche « Bientôt disponible ».

## 6. C'est fini

Envoie-moi le **Project URL** et la clé **anon public** : je les mets dans `app/js/config.js`, je teste et je mets en ligne.
