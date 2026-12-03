// Connexion au compte (Supabase). Les deux valeurs sont publiques : elles sont faites
// pour être dans l'app, la base est protégée par les règles d'accès (chacun ne voit que ses données).
// Laisser vide = l'app marche sans compte, tout reste sur le téléphone.
export const SUPABASE_URL = 'https://irsakotcfnetvrvkmlaz.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_7upnoLUbyznbq8xPltsPDA_Ahzi64rx';
// Raccourci iPhone qui envoie les données de l'app Santé (nom exact dans l'app Raccourcis).
export const HEALTH_SHORTCUT_NAME = 'ONI Santé';
// Lien de partage iCloud du raccourci.
export const HEALTH_SHORTCUT_URL = 'https://www.icloud.com/shortcuts/fedaf3e59b7b4a03bed9daacc31ee85a';
// Clé publique des notifications (la clé privée est seulement dans Supabase).
export const VAPID_PUBLIC_KEY = 'BOX_XApRbVS97DBeNb6WY4FyJEuJuuvGK2ZwloVvR4XjFZBN5-PvCqO42Ezhho3sRHxSR0pvXY5RSvfps9PkrGs';
