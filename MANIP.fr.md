# Tout relancer soi-même, étape par étape

🇬🇧 [English version](MANIP.md)

Tout qml-arena tourne sur un ordinateur portable ordinaire, sauf l'étape 5, qui utilise un vrai processeur quantique IBM via un compte gratuit. Les commandes sont pour **Windows (PowerShell)**. Sous macOS ou Linux, remplacez `.venv\Scripts\activate` par `source .venv/bin/activate`.

---

## 1. Prérequis (5 min, une seule fois)

- **Python 3.10 à 3.13** : https://www.python.org/downloads/. Sous Windows, cochez « Add Python to PATH » pendant l'installation.
- **Git** : https://git-scm.com/downloads
- **Node.js** (facultatif) : seulement pour les tests qui vérifient les simulations JavaScript du site contre Python.

```powershell
python --version
git --version
```

---

## 2. Installer et vérifier que tout marche (5 min)

```powershell
git clone https://github.com/Gabriel-ESILV/qml-arena.git
cd qml-arena
python -m venv .venv
.venv\Scripts\activate
pip install -e ".[dev,ibm]"
pytest -q
```

✅ Attendu : tous les tests passent. Sans Node.js, les vérifications JavaScript sont ignorées, pas en échec.

---

## 3. Reproduire les résultats (l'ordinateur travaille seul)

Chaque commande écrit ses chiffres dans `results/`. Ils doivent être très proches de ceux du site : les graines aléatoires sont fixées.

```powershell
python -m qarena.benchmark                # figures 1 à 4 : précision, bruit, nombre de mesures (--quick pour tester l'installation)
python -m qarena.plateaus                 # barren plateaus de 2 à 14 qubits
python -m qarena.mitigation               # atténuation d'erreurs ZNE à budget de mesures égal
python -m qarena.noisy_plateaus           # plateaux induits par le bruit (simulation en matrice densité)
python -m qarena.kernel_study             # concentration du noyau, de 4 à 12 qubits
python -m qarena.kernel_study --curve     # figures 10 et 11 : courbes d'apprentissage (le plus long)
python -m qarena.kernel_study --curve --local   # figure 12 : l'expérience de contrôle sur la localité
python -m qarena.plots                    # régénère les figures
```

---

## 4. QML-Bench : évaluer un modèle, ou soumettre le vôtre

```powershell
python -m qarena.bench check                               # importe chaque soumission, sans entraînement
python -m qarena.bench evaluate submissions/rbf-svm-tuned  # protocole v1.1 : 5 × 5 plis, les mêmes pour tous
python -m qarena.bench leaderboard                         # reconstruit LEADERBOARD.md et le tableau du site
```

Pour soumettre un modèle : copiez `submissions/_template` vers `submissions/<votre-modele>`, remplissez `META` et `make_model()`, puis ouvrez une pull request. Les règles sont dans [submissions/README.md](submissions/README.md).

---

## 5. Un vrai processeur quantique IBM (10 min, plus la file d'attente)

1. Créez un compte gratuit sur **https://quantum.cloud.ibm.com**. L'offre gratuite « Open » donne environ 10 minutes de calcul quantique par mois, largement assez.
2. Sur le tableau de bord, dans **API key → Create**, copiez la clé tout de suite (elle n'est affichée qu'une fois). Copiez aussi le **CRN** de votre instance (`crn:v1:bluemix:...`), dans « Instances ».
3. 🔒 **La clé API est un mot de passe.** Collez-la uniquement dans la commande ci-dessous, sur votre propre machine. Jamais dans un fichier du dépôt, un commit, une issue ou une conversation. Si elle fuit, révoquez-la sur le tableau de bord IBM et créez-en une nouvelle.
4. Dans PowerShell, environnement virtuel activé :

```powershell
python -m qarena.hardware save-token COLLEZ_VOTRE_CLE_API --instance "COLLEZ_VOTRE_CRN"
python -m qarena.hardware train --out model.npz

# Répétition générale sur la réplique bruitée d'un processeur IBM (hors ligne, quelques minutes) :
python -m qarena.hardware run --model model.npz --fake torino --n 20 --zne

# Le vrai matériel (tous les circuits partent dans UN SEUL job) :
python -m qarena.hardware run --model model.npz --ibm --n 10 --zne
```

- La commande choisit automatiquement le processeur IBM le moins chargé.
- Il peut y avoir **une file d'attente** de quelques minutes à quelques heures : laissez tourner.
- Le résultat est enregistré dans `hardware_ibm_<processeur>.json` (par exemple `hardware_ibm_kingston.json`). Il ne contient que des mesures, jamais la clé : il peut aller dans `results/`.
- Les jobs lancés avec une ancienne version du script (un job par point) se récupèrent sans rien dépenser :

```powershell
python -m qarena.hardware recover --model model.npz
```

---

### 5b. Le plateau dû au bruit sur le vrai matériel (le jumeau de la figure 9)

Environ 2 à 2,5 minutes de calcul quantique (400 circuits × 1 000 mesures), vérifiées à l'avance : la commande refuse d'envoyer quoi que ce soit au-delà de `--max-minutes`.

```powershell
python -m qarena.hardware_plateaus estimate --ibm                 # d'abord le prix : compile, n'envoie rien
python -m qarena.hardware_plateaus run --ibm --max-minutes 4      # la vraie mesure
```

L'identifiant du job est enregistré dans `results/hardware_plateaus_<processeur>_pending.json` dès l'envoi, avec la commande exacte pour récupérer les résultats plus tard si la file d'attente est longue. Les résultats vont dans `results/hardware_plateaus_<processeur>.json`. Une répétition générale sur la réplique d'un processeur Heron tourne hors ligne en moins d'une minute : `python -m qarena.hardware_plateaus run --fake fez`.

**Ou depuis GitHub, sans votre machine :** ajoutez une fois deux secrets au dépôt, dans *Settings → Secrets and variables → Actions* : `IBM_QUANTUM_TOKEN` (la clé API) et `IBM_QUANTUM_INSTANCE` (le CRN). Puis *Actions → IBM hardware run → Run workflow*, d'abord avec `estimate`, puis avec `run`. Les secrets n'apparaissent jamais dans les journaux et les forks ne les reçoivent jamais.

---

## 6. Ouvrir le site en local

```powershell
python -m http.server 8000 -d docs
```

Puis ouvrez http://localhost:8000 (anglais) ou http://localhost:8000/fr/ (français). Toutes les démos tournent dans le navigateur ; rien n'est envoyé nulle part.

---

En cas d'erreur, copiez la sortie complète de la commande : les dernières lignes disent généralement exactement ce qui manque.
