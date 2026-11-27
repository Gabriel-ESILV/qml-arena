# La manip, étape par étape (≈ 45 min, dont 20 min où l'ordi travaille seul)

Les commandes sont pour **Windows (PowerShell)**. Sous Mac/Linux, remplace `.venv\Scripts\activate` par `source .venv/bin/activate`.

---

## 0. Prérequis (5 min, une seule fois)

- **Python 3.10 à 3.13** : https://www.python.org/downloads/. Pendant l'installation, coche « Add Python to PATH ».
- **Git** : https://git-scm.com/downloads
- Vérifie que tout est bien installé :

```powershell
python --version
git --version
```

---

## 1. qml-arena : vérifier que tout marche (5 min)

Dézippe `qml-arena.zip`, puis ouvre PowerShell dans le dossier `qml-arena` :

```powershell
python -m venv .venv
.venv\Scripts\activate
pip install -e ".[dev,ibm]"
pytest -q
```

✅ Attendu : **12 passed**. Si ce n'est pas le cas, envoie-moi la sortie complète.

---

## 2. Relancer les expériences chez toi (20 min, l'ordi travaille seul)

```powershell
python -m qarena.benchmark        # ~15 min : précision, bruit, nombre de mesures
python -m qarena.plateaus         # ~5 min : barren plateaus de 2 à 14 qubits
python -m qarena.mitigation       # ~2 min : atténuation d'erreurs ZNE
python -m qarena.plots            # régénère toutes les figures
```

Les chiffres doivent être très proches de ceux du README (même graine aléatoire).

---

## 3. 🔥 Le vrai ordinateur quantique IBM (10 min)

1. Crée un compte gratuit sur **https://quantum.cloud.ibm.com**. L'offre gratuite « Open » donne environ 10 min de calcul quantique par mois, largement assez.
2. Sur le tableau de bord, bloc **« API key » → Create** : copie la clé tout de suite (elle ne sera plus affichée). Copie aussi le **CRN** de ton instance (`crn:v1:bluemix:...`), visible dans « Instances ».
3. Dans PowerShell (venv activé) :

```powershell
python -m qarena.hardware save-token COLLE_TA_CLE_API --instance "COLLE_TON_CRN"
python -m qarena.hardware train --out modele.npz

# Répétition générale sur la réplique bruitée d'un processeur IBM (hors ligne, ~5 min) :
python -m qarena.hardware run --model modele.npz --fake torino --n 20 --zne

# Le vrai matériel (tous les circuits partent dans UN SEUL job) :
python -m qarena.hardware run --model modele.npz --ibm --n 10 --zne
```

**Crédit d'essai limité :** commence par `--n 10 --zne` (30 circuits, 1 job). Si des jobs ont déjà tourné avec l'ancienne version (un job par point), récupère leurs résultats sans rien dépenser :

```powershell
python -m qarena.hardware recover --model modele.npz
```

- La commande choisit automatiquement le processeur IBM le moins chargé.
- Il peut y avoir **une file d'attente** de quelques minutes à quelques heures. Laisse tourner.
- Le résultat est enregistré dans `hardware_ibm_xxx.json` (par exemple `hardware_ibm_torino.json`).

👉 **Envoie-moi ce fichier JSON** : j'ajouterai la comparaison simulateur / réplique / vrai processeur au README. C'est LE résultat qui rend le projet unique.

---

## 4. pqc-readiness : scanner de vrais sites (5 min)

Dézippe `pqc-readiness.zip` et ouvre PowerShell dans le dossier `pqc-readiness` :

```powershell
python -m venv .venv
.venv\Scripts\activate
pip install -e ".[dev]"
pytest -q

pqc tls --file samples/domaines.txt --out tls_report
pqc scan samples/legacy_bank_app --out rapport
pqc dashboard --code rapport.json --tls tls_report.json --out dashboard.html
start dashboard.html
```

👉 **Envoie-moi `tls_report.json`.** Je vérifierai que les vrais serveurs se comportent comme prévu.

---

## 5. Mettre sur GitHub (10 min)

Sur https://github.com/new, crée deux dépôts **publics** et **vides** (sans README) : `qml-arena` et `pqc-readiness`.

Puis, dans chaque dossier :

```powershell
git init
git add .
git commit -m "Première version"
git branch -M main
git remote add origin https://github.com/Gabriel-ESILV/NOM_DU_DEPOT.git
git push -u origin main
```

- Vérifie l'onglet **Actions** : les tests doivent passer au vert ✅ en 2 à 3 minutes.
- **Dashboard en ligne** (pqc-readiness) : copie `dashboard.html` dans un dossier `docs/` en le renommant `index.html`, puis fais `git add`, `commit` et `push`. Va ensuite dans **Settings → Pages → Branch : main / docs** : ton dashboard sera en ligne sur `https://gabriel-esilv.github.io/pqc-readiness/`.
- Sur la page d'accueil de chaque dépôt, clique sur ⚙️ à côté de « About » et ajoute une description et des topics (`quantum-computing`, `qml`, `pennylane`, `post-quantum-cryptography`…).

---

## Ce que tu m'envoies à la fin

1. `hardware_ibm_xxx.json` (étape 3)
2. `tls_report.json` (étape 4)
3. Toute erreur rencontrée : copie-colle la sortie complète.
