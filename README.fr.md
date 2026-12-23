# qml-arena ⚛️ vs 🧠

[English](README.md) · **Français**

🔗 **[Voir le site du projet](https://gabriel-esilv.github.io/qml-arena/fr/)**. Tout tourne en direct dans le navigateur, sur des simulateurs exacts écrits en JavaScript et validés contre PennyLane :
- **Dessinez vos données, lancez le combat** : peignez deux classes, ou importez votre propre CSV (deux colonnes numériques et une colonne de classe, lu dans la page), et regardez sept modèles (3 classiques, 4 quantiques, dont le noyau projeté) s'entraîner côte à côte. Le combat se joue sur dix découpages au hasard, le premier en direct, et un gagnant n'est déclaré que si l'écart dépasse ce qu'un changement de découpage peut expliquer ; sinon, c'est trop proche pour trancher. Plus de 500 000 circuits quantiques simulés en direct.
- **Survolez le paysage** : le paysage de perte exact d'un circuit aléatoire, de 2 à 18 qubits (262 144 amplitudes), en 3D. Ajoutez des qubits et regardez les vallées s'aplatir en barren plateau ; lâchez une bille et regardez-la se perdre.
- **Entraînez un réseau de neurones quantique** avec bruit, mesures finies et sphère de Bloch 3D.

**Les classifieurs quantiques battent-ils vraiment le machine learning classique ?**
On teste trois modèles quantiques contre trois modèles classiques, à budget de paramètres égal, sur 5 jeux de données. On mesure ensuite ce que le bruit d'un vrai processeur fait aux modèles quantiques, on le corrige par atténuation d'erreurs (ZNE), et on exécute le meilleur **sur un vrai ordinateur quantique IBM (ibm_kingston, 156 qubits)**. Enfin, on mesure jusqu'à 16 qubits **le mur qui bloque le passage à l'échelle** : les barren plateaus.

👉 **Pour tout relancer sur votre machine : [MANIP.fr.md](MANIP.fr.md)** (guide pas à pas)

![Précision](figures/1_precision.png)

## 🏆 QML-Bench : le classement ouvert

Votre modèle quantique bat les références classiques ? Soumettez-le par une pull request : la CI l'évalue avec le même protocole et les mêmes plis que tout le monde, et un robot le publie dans le [classement](https://gabriel-esilv.github.io/qml-arena/fr/#bench) ([LEADERBOARD.md](LEADERBOARD.md)). Règles (en anglais) : [submissions/README.md](submissions/README.md). Feuille de route du projet : [ROADMAP.md](ROADMAP.md).

## Résultats en 30 secondes

| Constat | Chiffres |
|---|---|
| **Sur des données réelles, le classique gagne ou fait jeu égal** | breast_cancer : 0,95 (logistique) contre 0,93 au mieux en quantique ; moons : 0,96 (MLP) contre 0,90 ; égalité sur circles et iris |
| **Le quantique gagne nettement… sur des données générées par un circuit quantique** | quantum_teacher : **0,77** (noyau quantique) contre 0,60 au mieux en classique |
| **Même là, tous les modèles quantiques ne gagnent pas** | VQC et re-uploading restent à 0,56 sur quantum_teacher : c'est le *biais inductif* du noyau qui fait la différence, pas le simple fait d'être quantique |
| **🆕 …mais il coûte un nombre exponentiel d'exemples** | Mêmes données quantiques régénérées de 4 à 12 qubits : le noyau quantique atteint 0,94 à 4 qubits (RBF 0,75) mais il lui faut ≥ 16× plus d'exemples pour atteindre 70 % à 6 qubits, et il reste proche du hasard à 8–10 qubits avec 1 600 exemples. Cause : la concentration du noyau (variance ÷ 4 à 12 tous les deux qubits jusqu'à 12 qubits) |
| **🆕 Le mur mesuré jusqu'à 24 qubits** | Vecteurs d'état exacts jusqu'à 2²⁴ amplitudes (`python -m qarena.wall`) : la valeur moyenne du noyau de fidélité chute vite jusqu'à 12 qubits, puis lentement : 5,9 × 10⁻⁴ à 24 qubits, 43× au-dessus de la tendance de 4 à 12 et ~10 000× au-dessus d'états aléatoires (1/2ⁿ). Cause : la phase IQP ne dépend de chaque état de base que par un seul nombre, Σ x_j s_j ; le même circuit avec des phases aléatoires suit bien 1/2ⁿ, tout comme le même encodage avec un poids indépendant par paire (6,1 × 10⁻⁸ à 24 qubits, pour 6,0 × 10⁻⁸). Une pente, pas une falaise, pour l'encodage du site ; une falaise pour un encodage plus expressif. Sur un processeur (figure 10c) : mesures par case du noyau pour que le bruit de mesure égale l'écart entre les valeurs, environ 1 000 à 12 qubits et 30 000 à 24 pour l'encodage du site, 25 millions à 24 avec des poids indépendants (vérifié par tirage) |
| **🆕 Les noyaux projetés échangent un problème contre un autre** | Les noyaux projetés de Huang et al. (matrices densité réduites à 1 et 2 qubits) sont bien plus économes à 4 qubits (0,89 avec 100 exemples contre 0,765) mais décrochent dès 6 qubits (0,53 / 0,63 contre 0,70 avec 1 600 exemples) : une vue locale échappe à la concentration mais rate la mesure globale dont viennent les étiquettes |
| **🆕 La localité décide (expérience de contrôle)** | Avec une étiquette qui dépend d'un état réduit à 2 qubits, le noyau projeté à 2 qubits garde 0,98 → 0,92 de 4 à 10 qubits, tandis que le noyau de fidélité tombe à 0,57. |
| **Le bruit tue le signal de façon exponentielle** | Le signal ⟨Z⟩ est divisé par environ 10 entre p = 0 et p = 0,2 |
| **Le vrai seuil, c'est le signal face au nombre de mesures** | La précision s'effondre quand \|⟨Z⟩\| passe sous 1/√N (≈ 0,03 pour 1 000 mesures). Le VQC lâche dès p = 0,1, le re-uploading tient jusqu'à p = 0,2 car sa marge est plus grande |
| **🔥 Sur le vrai processeur IBM Kingston (Heron r2, 156 qubits)** | 20 patients : précision **0,90, identique au simulateur parfait**, 20 signes sur 20 corrects, corrélation **0,9992** avec le simulateur ; signal mesuré = **0,85 × l'idéal** |
| **La réplique bruitée est pessimiste** | FakeTorino atténue le signal à 0,79 × l'idéal, contre 0,85 sur le vrai Kingston (un processeur de génération plus récente) |
| **L'atténuation d'erreurs ZNE aide, à budget de mesures égal** | VQC à p = 0,1 : précision 0,84 → **0,88** ; écart au résultat idéal divisé par 1,8. Sur la réplique Torino : écart divisé par **1,9** (0,21 → 0,11) |
| **Barren plateaus : le gradient disparaît de façon exponentielle** | Avec un coût global, la variance du gradient est divisée par **3,9 à chaque qubit ajouté**, soit 160 millions de fois plus petite entre 2 et 16 qubits. Théorie : ÷4 (2⁻²ⁿ, McClean 2018) |
| **🆕 Le bruit fabrique son propre plateau** | Avec un coût local (pas de plateau sans bruit), chaque couche bruitée divise la variance du gradient par ≈ **(1 − 4p/3)⁻⁶** : 1,080 mesuré contre 1,084 à p = 1 %, 1,164 contre 1,176 à 2 %. Mêmes facteurs sur 6 qubits : c'est la profondeur qui compte, pas la taille. À p = 5 %, 40 couches rendent le gradient **400 000 fois plus petit** |
| **…mais ce n'est pas une fatalité** | Avec un coût local et un circuit peu profond, ou une initialisation en petits angles, la variance reste **stable** jusqu'à 16 qubits (Cerezo 2021) |

**Conclusion honnête :** à cette échelle (2 à 4 qubits), rien ne justifie d'utiliser un modèle quantique sur des données classiques. L'avantage n'apparaît que lorsque la structure des données correspond à ce que le circuit sait représenter. C'est exactement ce que dit la littérature sérieuse (Schuld & Killoran, *PRX Quantum* 2022 ; Bowles et al., *Better than classical? The subtle art of benchmarking QML*, 2024).

## Les modèles

| Modèle | Famille | Idée |
|---|---|---|
| Régression logistique | classique | Référence linéaire |
| SVM RBF | classique | Référence non linéaire forte |
| MLP à 1 couche cachée | classique | **Même nombre de paramètres** que le re-uploading (25 pour 2 qubits, 49 pour 4). Optimiseur et activation choisis par validation croisée interne |
| VQC | quantique | Encodage d'angles, puis 3 couches `StronglyEntanglingLayers` (Schuld et al. 2020) |
| Re-uploading | quantique | Données ré-injectées à chaque couche avec une échelle apprise : série de Fourier plus riche (Pérez-Salinas et al. 2020) |
| Noyau quantique | quantique | Noyau de fidélité \|⟨φ(x')\|φ(x)⟩\|² avec encodage IQP, puis SVM (Havlíček et al., *Nature* 2019) |

## Les jeux de données

Toutes les variables sont mises à l'échelle dans [0, π], avec un qubit par variable.
- `moons`, `circles` (2 qubits) : formes non linéaires classiques.
- `iris_hard` (4 qubits) : versicolor contre virginica, la paire d'Iris non séparable.
- `breast_cancer` (4 qubits) : diagnostic de tumeur, 30 variables compressées en 4 par ACP.
- `quantum_teacher` (4 qubits) : étiquettes produites par un circuit IQP aléatoire. C'est le **témoin** : le seul cas où un avantage quantique est attendu.

## Bruit et mesures

![Signal](figures/3_bruit_signal.png)

Le bruit dépolarisant ne change pas le *signe* de ⟨Z⟩, il l'écrase vers 0. Avec un simulateur parfait (espérance exacte), la précision semble donc insensible au bruit. Sur une vraie machine, en revanche, ⟨Z⟩ est **estimé** avec N mesures, ce qui ajoute une erreur d'environ 1/√N. Dès que le signal passe sous cette erreur, les prédictions deviennent aléatoires. En pratique, le nombre de mesures nécessaire croît comme **1/signal²**, donc exponentiellement avec la profondeur du circuit et le taux d'erreur.

![Robustesse](figures/2_bruit_precision.png)
![Shots](figures/4_shots.png)
![Frontières](figures/5_frontieres.png)

## 🔥 Résultat sur un vrai ordinateur quantique

![IBM Kingston](figures/8_ibm_kingston.png)

Le 27/11/2026, le modèle re-uploading (4 qubits, 3 couches, entraîné en simulation) a classé 20 patients du jeu breast_cancer sur **ibm_kingston**, un processeur IBM Heron r2 de 156 qubits, avec 1 000 mesures par patient. Les identifiants des jobs sont dans `results/hardware_ibm_kingston.json`.

| | Simulateur parfait | Réplique FakeTorino | **Vrai ibm_kingston** |
|---|---|---|---|
| Précision | 0,90 | 0,90 | **0,90** |
| Signal moyen \|⟨Z⟩\| | 0,764 | 0,61 | **0,649** |
| Facteur d'atténuation | 1 | 0,79 | **0,85** |
| Écart moyen à l'idéal | 0 | 0,16 | **0,115** |

**Ce que ça montre :**
- **Le bruit agit presque comme un simple facteur d'échelle.** La corrélation de 0,9992 indique que le matériel « rétrécit » toutes les sorties d'environ 15 % sans les déformer, exactement comme le prédit le modèle de bruit dépolarisant de l'étude en simulation.
- **Ce facteur ne change aucune décision** : le signe de ⟨Z⟩ est conservé pour les 20 patients. Il devient en revanche critique quand le signal est faible. Le patient 20 (⟨Z⟩ idéal = 0,15, mesuré 0,11) est le plus proche du seuil.
- **Corriger ce facteur réduit l'écart de 0,115 à 0,025.** Mais l'estimer ici demande de connaître le résultat idéal, ce qui n'est pas possible en vrai. C'est précisément ce que la ZNE fait sans tricher : sur la réplique Torino, elle divise l'écart par 2 (0,16 → 0,08).

## Atténuation d'erreurs (ZNE)

![ZNE](figures/7_zne.png)

**Principe (Temme et al., PRL 2017) :** on ne sait pas réduire le bruit d'un processeur, mais on sait **l'augmenter** volontairement. En simulation, on multiplie p par 1, 2 et 3 ; sur le matériel, on « plie » le circuit (U → U U† U), ce qui triple le bruit sans changer le calcul. On regarde ensuite comment le résultat se dégrade, puis on **extrapole jusqu'à un bruit nul**.

**Comparaison honnête :** la ZNE utilise 3 × 1 000 mesures. On la compare donc au résultat brut obtenu avec 3 000 mesures, pas avec 1 000.
- **Richardson** donne le meilleur compromis : à p = 0,1, l'écart au résultat idéal passe de 0,31 à 0,17 (VQC) et de 0,48 à 0,18 (re-uploading).
- **L'extrapolation exponentielle** est la plus précise quand le signal est fort, mais elle **explose** quand il est noyé dans le bruit de mesure : on a observé des valeurs > 100 avant de borner le résultat à [−1, 1].
- **Au-delà de p ≈ 0,3**, aucune méthode ne récupère rien : on ne peut pas extrapoler un signal qu'on ne mesure plus.

Sur le matériel : `python -m qarena.hardware run --fake torino --zne` (ou `--ibm --zne`).

## Barren plateaus : le mur du passage à l'échelle

![Barren plateaus](figures/6_barren_plateaus.png)

**Protocole (McClean et al., *Nature Comm.* 2018) :**
- circuit « hardware-efficient » : RY·RZ sur chaque qubit, puis une échelle de CZ ;
- 200 initialisations aléatoires par point ;
- gradient **exact** par la règle du décalage de paramètre, vérifié contre la différentiation automatique dans les tests ;
- on mesure Var[∂C/∂θ₁] de 2 à 16 qubits.

| Configuration | Évolution de la variance | Interprétation |
|---|---|---|
| Coût **global**, circuit profond (L = n), init aléatoire | **÷3,9 par qubit** | Barren plateau : à 16 qubits, il faudrait environ 5 milliards de mesures pour estimer un seul gradient |
| Coût **local**, circuit profond, init aléatoire | ÷1,2 par qubit | Plateau plus doux, dû à la profondeur |
| Coût **local**, circuit **peu profond** (L = 2) | stable | Pas de plateau : le cône de lumière reste borné (Cerezo et al., *Nature Comm.* 2021) |
| Coût global, init **petits angles** (σ = 0,1) | stable | Le circuit démarre près de l'identité, hors de la zone « aléatoire » |

**À retenir :** un circuit quantique profond, aléatoire et mesuré globalement est **impossible à entraîner** au-delà de quelques dizaines de qubits, quelle que soit la puissance du processeur. Les solutions passent par l'architecture : coûts locaux, circuits peu profonds, initialisation intelligente. C'est aujourd'hui l'un des sujets de recherche les plus actifs du domaine.

## 🆕 Barren plateaus induits par le bruit

![Barren plateaus induits par le bruit](figures/9_noisy_plateaus.png)

**Question (Wang et al., *Nature Comm.* 2021) :** un coût local échappe au plateau de McClean. Résiste-t-il au bruit du matériel ?

**Protocole :** même circuit que ci-dessus, coût local ⟨Z₀⟩, canal dépolarisant d'intensité p sur chaque qubit après chaque couche, simulation exacte en matrices densité (NumPy vectorisé, validé contre PennyLane `default.mixed`), 400 circuits aléatoires par point, profondeur 1 à 40.

| Bruit p | Variance divisée par, par couche (4 qubits) | Loi (1 − 4p/3)⁻⁶ | 6 qubits |
|---|---|---|---|
| 0,5 % | 1,040 | 1,041 | |
| 1 % | 1,080 | 1,084 | 1,086 |
| 2 % | 1,164 | 1,176 | 1,163 |
| 5 % | 1,416 | 1,513 | |

*(Facteurs après retrait de la tendance sans bruit, ajustés à partir de 4 couches.)*

**À retenir :**
- Le bruit crée un plateau là où il n'y en avait pas : à p = 5 % et 40 couches, la variance du gradient est 400 000 fois plus petite que sans bruit.
- La décroissance dépend de **la profondeur et du bruit**, pas du nombre de qubits : 4 et 6 qubits donnent le même facteur par couche. Tout se passe comme si le bruit frappait environ trois qubits par couche (constat empirique, pas une démonstration).
- Notre passage sur Kingston (15 % de signal perdu en 3 couches) correspond à au plus ≈ 1,3 % de bruit effectif par qubit et par couche. À ce niveau, 40 couches coûtent déjà plusieurs dizaines de fois plus de mesures par gradient.

`python -m qarena.noisy_plateaus --qubits 4 --max-depth 40 --samples 400` (≈ 1,5 min)
python -m qarena.kernel_study       # noyaux quantiques vs classiques, 4 à 12 qubits (--curve, --local)
python -m qarena.wall               # ≈ 12 min : le mur, états exacts jusqu'à 24 qubits (8 min pour 24 seul)
python -m qarena.bench evaluate submissions/mon-modele   # QML-Bench : protocole 5 × 5 plis

## Utilisation

```bash
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
pytest -q

python -m qarena.benchmark          # ≈ 15 min : validation croisée, bruit, shots -> results/*.csv
python -m qarena.benchmark --quick  # version rapide
python -m qarena.plateaus           # ≈ 5 min jusqu'à 14 qubits (--max-qubits 16 : ≈ 20 min)
python -m qarena.mitigation         # ≈ 2 min : ZNE
python -m qarena.noisy_plateaus     # ≈ 1,5 min : barren plateaus induits par le bruit
python -m qarena.plots              # -> figures/*.png (français) et figures/en/*.png (anglais)
```

### Sur un processeur IBM

```bash
pip install -e ".[ibm]"
python -m qarena.hardware train --out modele.npz

# Réplique hors ligne d'un processeur IBM (modèle de bruit issu des calibrations réelles) :
python -m qarena.hardware run --model modele.npz --fake torino --n 30 --zne

# Vrai matériel : crée un compte gratuit sur quantum.cloud.ibm.com, copie ta clé API, puis :
python -m qarena.hardware save-token <TA_CLE_API>
python -m qarena.hardware run --model modele.npz --ibm --n 10 --zne
python -m qarena.hardware recover --model modele.npz   # récupère des jobs déjà terminés
```

Tous les circuits (points × niveaux de ZNE) sont compilés pour le processeur puis envoyés dans **un seul job EstimatorV2** : une seule attente en file, et le coût fixe par job n'est payé qu'une fois. Le crédit d'essai est petit, alors garde `--n` modeste. Note aussi que la réplique est lente (environ 10 s par point), car elle simule le bruit d'un processeur de 133 qubits.

## Limites (à lire avant de citer un chiffre)

- **Petite échelle** : 2 à 4 qubits, 100 à 250 points. Tout cela se simule exactement sur un portable. Aucune conclusion sur un éventuel avantage à grande échelle n'est possible ici.
- **Hyperparamètres** : les modèles quantiques ne sont pas réglés (3 couches, lr 0,1, 100 pas d'Adam). Seul l'optimiseur du MLP l'est, pour éviter qu'il reste bloqué : cela corrige un échec d'optimisation, pas sa capacité.
- **Modèle de bruit** : la simulation utilise un bruit dépolarisant local simple. La réplique IBM, elle, utilise un vrai modèle de bruit (erreurs de portes, de lecture, T1/T2).
- **Temps de calcul** : les temps d'entraînement mesurés sont des temps de *simulation*. Ils ne disent rien de la vitesse d'un vrai processeur.

## Pistes ambitieuses

- [x] **Lancer sur le vrai IBM** et comparer le résultat à la réplique
- [x] **Barren plateaus** de 2 à 16 qubits, avec 4 configurations
- [x] **Atténuation d'erreurs ZNE** en simulation et sur le matériel
- [x] Barren plateaus **avec bruit** (« noise-induced barren plateaus », Wang et al. 2021)
- [x] Arène dans le navigateur sur des données dessinées, paysage de perte 3D jusqu'à 18 qubits
- [ ] Entraîner directement sur le matériel, avec des gradients mesurés sur le processeur
- [ ] Datasets plus grands avec réduction de dimension apprise (auto-encodeur + couche quantique).

## Licence

MIT
