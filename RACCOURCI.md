# Construire le raccourci « ONI Santé » (une seule fois)

Le raccourci lit l'app Santé et envoie les chiffres à ONI Habits. Tu le construis une fois sur ton iPhone, puis tu le partages par lien iCloud : les athlètes n'auront qu'à l'ajouter.

Compte 15 à 20 minutes. Les noms d'actions sont ceux d'iOS en français ; ils peuvent varier un peu selon la version. Pour ajouter une action : touche la barre **Rechercher des actions** en bas et tape son nom.

## Ce que le raccourci envoie

Des textes avec une ligne par relevé : au format `début|fin|valeur|unité`, sauf les pas (quatre listes parallèles) :

| Champ | Donnée Santé | Regroupement |
|---|---|---|
| `steps_debut`, `steps_fin`, `steps_valeur`, `steps_source` | Nombre de pas | aucun (relevés bruts, dédoublonnés par le serveur) |
| `kcal` | Énergie alimentaire (calories mangées) | par jour |
| `water` | Eau | par jour |
| `sleep_debut`, `sleep_fin`, `sleep_valeur` | Analyse du sommeil | aucun (chaque morceau de nuit, sans boucle) |
| `weight` | Poids | aucun (chaque pesée) |
| `protein`, `carbs`, `fat` | Protéines, Glucides, Lipides totaux (appli de nutrition) | par jour |
| `active_debut`, `active_fin`, `active_valeur`, `active_source` | Énergie active | aucun (relevés bruts des **3 derniers jours**, dédoublonnés par le serveur) |

Le serveur fait tous les calculs (doublons montre + iPhone, nuit, unités) : le raccourci ne fait que recopier.

Toutes les recherches prennent **les 15 derniers jours**, sauf l'énergie active (**3 derniers jours** : la montre en enregistre beaucoup). C'est une fenêtre glissante : le jour le plus ancien n'arrive qu'en partie, alors le serveur ne garde que les 14 jours les plus récents (aujourd'hui compris).

---

## 0. Réglage iOS (chaque athlète, une fois)

Le raccourci envoie des centaines de relevés de pas. Par défaut iOS bloque (« cette action tente de partager N éléments santé, ce qui n'est pas autorisé »). À activer une fois :

**Réglages** → **Apps** → **Raccourcis** → **Avancé** → **Autoriser le partage de grandes quantités de données**.

## 1. Créer le raccourci

1. App **Raccourcis** → onglet **Raccourcis** → **+** en haut à droite.
2. Touche le nom en haut → **Renommer** → `ONI Santé` (exactement, avec l'accent : l'app ONI le lance par ce nom).
3. Touche l'icône **ⓘ** (ou la flèche à côté du nom) → **Détails** : rien à cocher. Ferme.

## 2. La clé ONI (envoyée par l'app au premier lancement)

**Prérequis : iCloud Drive activé** (Réglages → ton nom → iCloud → iCloud Drive). La clé est rangée dans le dossier iCloud Drive → Raccourcis ; sans iCloud Drive, ce dossier n'existe pas et le raccourci s'arrête sur « l'emplacement sélectionné n'existe pas ».

L'app ONI lance le raccourci en lui passant ta clé Santé. Le raccourci la range dans un petit fichier pour ses lancements suivants (automatisations comprises).

1. « Recevoir » n'est pas une action à chercher : c'est un réglage du raccourci. Touche **ⓘ** en bas de l'éditeur (ou le nom du raccourci en haut → **Détails**) → active **Afficher dans la feuille de partage** → **OK**. Un bloc « **Recevoir** [Images et 18 de plus] **en entrée de** [Feuille de partage] » apparaît tout en haut.
   - Touche « Images et 18 de plus » → **Effacer** → coche seulement **Texte**.
   - Touche **Si aucune entrée** (sous le bloc) → **Continuer**.
   - Le raccourci apparaîtra dans le menu Partager quand on partage du texte : c'est sans effet, et nécessaire pour qu'il reçoive la clé.
2. Ajoute **Si** : « Si [Entrée du raccourci] **a une valeur** ».
3. Dans le bloc *Si*, ajoute **Enregistrer le fichier** :
   - fichier : **Entrée du raccourci**
   - déplie les options (flèche) : **Demander où enregistrer** désactivé, **Sous-chemin** : `oni-cle.txt`, **Remplacer** activé.
4. Supprime le bloc **Sinon** s'il gêne (il peut rester vide).
5. Après **Fin de si**, ajoute **Obtenir le fichier** :
   - dossier : **Raccourcis**, chemin : `oni-cle.txt`, **Erreur si introuvable** activé.
6. Ajoute **Définir la variable** : nom `Clé`, valeur : **Fichier** (le résultat de l'action précédente).

## 3. Les pas (relevés bruts, sans boucle)

Les pas sont comptés à la fois par l'iPhone et par la montre (et parfois une app). Santé dédoublonne, mais « Regrouper par Jour » de Raccourcis additionne tout (pas comptés deux fois). On envoie donc les relevés bruts avec leur source, et le serveur dédoublonne comme Santé (montre d'abord, puis iPhone). Il y a des centaines de relevés : pas de boucle (trop lente), on prend chaque propriété de toute la liste d'un coup.

1. **Rechercher des échantillons Santé** :
   - **Type** : Nombre de pas (Steps)
   - **Date de début** est **dans les 15 derniers jours**
   - **Regrouper par** : Aucun · **Limite** : désactivée
2. Quatre fois, une par propriété : **Combiner le texte** puis **Définir la variable**.
   - Dans **Combiner**, touche le texte → **Sélectionner une variable** → touche la recherche des pas (**Échantillons de Santé**), puis touche la bulle et choisis la propriété. Séparateur : **Nouvelles lignes**.
   - Pour les deux dates, dans le même panneau : **Format de date** ISO 8601 avec l'heure.

   | Combiner (propriété de *Échantillons de Santé*) | Définir la variable |
   |---|---|
   | Date de début | `PasDebut` |
   | Date de fin | `PasFin` |
   | Valeur | `PasValeur` |
   | Source | `PasSource` |

   Les quatre listes sont dans le même ordre : le serveur les lit ligne à ligne ensemble.

## 3 bis. L'énergie active (comme les pas, sur 3 jours)

La montre et l'iPhone l'enregistrent tous les deux : on envoie les relevés bruts avec leur source, le serveur dédoublonne (montre d'abord). Ils sont très nombreux, d'où la fenêtre courte : le bilan n'a besoin que d'aujourd'hui et d'hier.

1. **Rechercher des échantillons Santé** :
   - **Type** : Énergie active (Active Energy) en **kcal**
   - **Date de début** est **dans les 3 derniers jours**
   - **Regrouper par** : Aucun · **Limite** : désactivée
2. Comme pour les pas, quatre fois **Combiner le texte** (Nouvelles lignes) puis **Définir la variable** :

   | Combiner (propriété de *Échantillons de Santé*) | Définir la variable |
   |---|---|
   | Date de début (ISO 8601 avec l'heure) | `ActifDebut` |
   | Date de fin (ISO 8601 avec l'heure) | `ActifFin` |
   | Valeur | `ActifValeur` |
   | Source | `ActifSource` |

   Astuce : duplique les huit actions des pas (appui long → **Dupliquer**) puis change le type, la période et les noms de variables.

## 4. Calories et eau (bloc avec boucle)

Une seule app les enregistre : pas de doublons, on peut les regrouper par jour.

1. **Rechercher des échantillons Santé** :
   - **Type** : Énergie alimentaire (Dietary Calories) en **kcal** / Eau (Water) en **L**
   - **Date de début** est **dans les 15 derniers jours**
   - **Regrouper par** : Jour · **Fichier manquant** (remplir les jours manquants) : **désactivé**
   - **Trier par** : Date de début · **Limite** : désactivée
2. **Répéter avec chaque élément** dans les **Échantillons de Santé** de cette recherche.
3. Dans la boucle, **Formater** : **Élément de répétition → Date de début**, ISO 8601 avec l'heure.
4. Dans la boucle, **Texte** : **Date formatée** `||` **Élément de répétition** (Valeur) `|` **Unité** (deux barres après la date, une seule avant l'unité).
5. Après **Fin de la récurrence** : **Combiner** *Résultats de la répétition* avec **Nouvelles lignes** → **Définir la variable** `Calories` / `Eau` sur **Texte combiné**.

## 4 bis. Les macros (même bloc que les calories, trois fois)

Ton appli de nutrition (MyFitnessPal, Yazio, Lifesum…) doit écrire dans Santé : dans ses réglages, active la connexion à Santé pour les protéines, glucides et lipides.

Duplique le bloc des calories (de **Rechercher** jusqu'à **Définir la variable**) trois fois et change seulement :

| Type (en **g**) | Définir la variable |
|---|---|
| Protéines | `Proteines` |
| Glucides | `Glucides` |
| Lipides totaux | `Lipides` |

## 5. Le sommeil (sans boucle)

Une appli comme **Sleep Cycle** découpe chaque nuit en centaines de morceaux (endormi, éveillé…) : une boucle « Répéter » mettrait des minutes et iOS arrêterait le raccourci. On fait donc comme pour les pas : trois listes prises d'un coup, le serveur assemble les nuits.

1. **Rechercher des échantillons Santé** :
   - **Type** : Sommeil (Analyse du sommeil)
   - **Date de début** est **dans les 15 derniers jours**
   - **Trier par** : Date de début, **Plus récent d'abord**
   - **Regrouper par** : Aucun · **Limite** : désactivée
2. Trois fois **Combiner le texte** (Nouvelles lignes) puis **Définir la variable** :

   | Combiner (propriété de *Échantillons de Santé*) | Définir la variable |
   |---|---|
   | Date de début (ISO 8601 avec l'heure) | `SommeilDebut` |
   | Date de fin (ISO 8601 avec l'heure) | `SommeilFin` |
   | Échantillons de Santé (tels quels) | `SommeilValeur` |

   Astuce : duplique les actions des pas, puis branche-les sur la recherche du sommeil.

Dans le corps de la requête (étape 7), la clé `sleep` est remplacée par trois clés : `sleep_debut`, `sleep_fin`, `sleep_valeur`. L'ancien format (`sleep`, une ligne `début|fin|valeur|` par morceau) reste accepté.

## 6. Le poids

1. **Rechercher des échantillons Santé** : **Type** Poids (en **kg**), **Date de début** dans les **15 derniers jours**, **Regrouper par** Aucun, **Limite** désactivée.
2. **Répéter avec chaque élément** : **Formater la date** (Date de début, ISO 8601 avec l'heure), puis **Texte** :
   **Date formatée** `||` **Élément de répétition** (Valeur) `|` **Unité**
3. Après **Fin de la récurrence** : **Combiner le texte** (Nouvelles lignes) → **Définir la variable** `Poids`.

## 7. L'envoi

1. Ajoute **Obtenir le contenu de l'URL** :
   - URL : `https://irsakotcfnetvrvkmlaz.supabase.co/functions/v1/sante`
   - déplie : **Méthode** POST
   - **En-têtes** → **Ajouter un nouvel en-tête** : clé `x-oni-key`, valeur variable **Clé**
   - **Corps de requête** : JSON, puis **Ajouter un nouveau champ** → **Texte** pour chaque ligne :

     | Clé | Valeur (variable) |
     |---|---|
     | `steps_debut` | PasDebut |
     | `steps_fin` | PasFin |
     | `steps_valeur` | PasValeur |
     | `steps_source` | PasSource |
     | `kcal` | Calories |
     | `water` | Eau |
     | `sleep_debut` | SommeilDebut |
     | `sleep_fin` | SommeilFin |
     | `sleep_valeur` | SommeilValeur |
     | `weight` | Poids |
     | `protein` | Proteines |
     | `carbs` | Glucides |
     | `fat` | Lipides |
     | `active_debut` | ActifDebut |
     | `active_fin` | ActifFin |
     | `active_valeur` | ActifValeur |
     | `active_source` | ActifSource |
2. **Pour les essais seulement**, ajoute à la fin **Afficher le résultat** (Contenu de l'URL). On l'enlèvera avant de partager.

## 8. Premier essai

1. Ouvre ONI Habits (version v11 : le bandeau « Mettre à jour » si besoin) → **Profil** → **App Santé** → **Connecter l'app Santé**.
2. Raccourcis s'ouvre et lance « ONI Santé ». La première fois, iOS demande l'accès à Santé : **autorise tout** (pas, énergie alimentaire, eau, sommeil, poids, protéines, glucides, lipides, énergie active). iOS peut aussi demander d'autoriser l'accès au fichier et à `irsakotcfnetvrvkmlaz.supabase.co` : **Toujours autoriser**.
3. Le résultat doit ressembler à `{"ok":true,"days":[…],"ignored":0,"outOfRange":0}`. Fais-en une capture et envoie-la-moi.
4. Reviens dans ONI Habits : les chiffres arrivent dans la saisie avec le badge **SANTÉ** (en quelques secondes).

Si une erreur s'affiche, envoie-moi la capture : le message dit précisément ce qui coince.

## 9. Partager le raccourci aux athlètes

Quand tout marche : enlève **Afficher le résultat**, puis dans le raccourci → **ⓘ** → **Partager** → **Copier le lien iCloud**. Envoie-moi ce lien : je le mets dans l'app (bouton « 1. Installer le raccourci »).

Le fichier de clé n'est pas partagé : chaque athlète aura sa propre clé en appuyant sur « Connecter l'app Santé ».

## 10. Automatisation (chaque athlète, 1 minute)

Les automatisations ne se partagent pas : chacun la crée sur son iPhone.

1. App **Raccourcis** → onglet **Automatisation** → **+** → **Alarme** → **Est arrêtée** (n'importe quelle alarme) → **Exécuter immédiatement** → désactive **M'avertir lors de l'exécution** → **Suivant** → choisis **ONI Santé**.
2. Recommence avec **Heure de la journée** → **21:00**, **Quotidiennement**, **Exécuter immédiatement**, sans notification → **ONI Santé**.

À vérifier ensemble : si l'iPhone est verrouillé au moment de l'automatisation, iOS peut refuser l'accès à Santé. Dans ce cas l'envoi est vide et rien n'est écrasé ; le bouton **Synchroniser** de l'app reste la voie sûre.
