<p align="center">
  <img src="build/icon.png" alt="Logo Jarvis" width="140">
</p>

<h1 align="center">Jarvis</h1>

<p align="center">
  Cockpit de développement pour Windows : un terminal Claude Code, l'arborescence du repo,<br>
  une preview et des widgets HTML, pilotables à la voix.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white" alt="Electron 45">
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19">
  <img src="https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white" alt="Vite 8">
  <img src="https://img.shields.io/badge/platform-Windows%2010%2F11-0078D6?logo=windows&logoColor=white" alt="Windows 10/11">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="Licence MIT"></a>
</p>

<p align="center">
  <a href="#démarrage-rapide">Démarrage rapide</a> ·
  <a href="#widgets">Widgets</a> ·
  <a href="#compiler-un-exe">Compiler un .exe</a>
</p>

Jarvis réunit au même endroit ce qu'on garde ouvert en codant : Claude Code, le repo, la preview de l'app et des petits outils (agenda, musique, météo, commits…). On le commande au clavier ou en disant « Jarvis ».

## Sommaire

- [Fonctionnalités](#fonctionnalités)
- [Démarrage rapide](#démarrage-rapide)
- [Configuration](#configuration)
- [Modules optionnels](#modules-optionnels)
- [Widgets](#widgets)
- [Architecture](#architecture)
- [Développement](#développement)
- [Compiler un .exe](#compiler-un-exe)
- [Sécurité et données locales](#sécurité-et-données-locales)
- [Licence](#licence)

## Fonctionnalités

- **Terminal Claude Code** intégré (xterm + node-pty), ouvert sur le dernier repo utilisé.
- **Arborescence du repo** mise à jour en direct (création, suppression, renommage).
- **Preview** de l'app en cours de dev, avec gestionnaire de mots de passe local chiffré (DPAPI).
- **Commandes vocales** : mot d'activation « Jarvis » (openWakeWord), transcription locale (whisper.cpp, GPU ou CPU). Les commandes simples (musique, projet, widgets) sont exécutées sans passer par Claude.
- **Widgets HTML** autonomes, que Claude peut créer, ouvrir et fermer lui-même.
- **Secrets hors du renderer** : les appels qui demandent une clé (GitHub, eBay, Google Agenda) passent par le process principal Electron.

## Démarrage rapide

**Prérequis**

- Windows 10 ou 11
- [Node.js](https://nodejs.org) 22 ou plus récent
- [Claude Code](https://claude.com/claude-code), accessible via `claude` dans le `PATH` et connecté (lancer `claude` une fois)

**Installation**

```powershell
git clone https://github.com/JeremyBonsaudo/jarvis.git
cd jarvis
copy .env.example .env
.\dev.cmd
```

`dev.cmd` installe les dépendances si besoin, puis lance Vite et Electron. Vite écoute sur le port **5174**, qui doit être libre.

## Configuration

Les secrets vont dans `.env` (non versionné) : à la racine du repo en mode dev, dans `%APPDATA%\Jarvis\.env` pour la version installée.

**Depuis l'app** : bouton **🔐 Clés** dans la barre du haut. Il liste les variables du tableau ci-dessous avec leur aide, et indique si chacune est définie. Colle la valeur, puis **OK** ou Entrée : elle est écrite dans `.env` et prise en compte tout de suite, sans redémarrer. La ligne *Autre variable* ajoute une variable absente de la liste.

Les valeurs ne sont jamais réaffichées : pour en changer une, saisis la nouvelle. Enregistrer une valeur vide la vide.

**À la main** : copier [`.env.example`](.env.example) en `.env` et le remplir, puis relancer Jarvis.

| Variable | Utilisée par | Comment l'obtenir |
|---|---|---|
| `GITHUB_TOKEN` | Widget Commits GitHub | Token *fine-grained*, permission `Contents: read` sur les repos voulus |
| `GCAL_ICS_URL` | Widget Agenda | Google Agenda > Paramètres de l'agenda > *Adresse secrète au format iCal* |
| `EBAY_APP_ID`, `EBAY_CERT_ID` | Widget eBay | [eBay Developers](https://developer.ebay.com), clés *Production* (préfixe `SBX-` = sandbox) |

Toutes sont facultatives : un widget sans sa clé affiche une erreur, le reste fonctionne.

Réglages codés en dur, à adapter :

| Réglage | Fichier |
|---|---|
| Ville de la météo (coordonnées) | `widgets/meteo.html`, constante `URL_API` |
| URL de preview par défaut (`http://localhost:5173`) | `src/App.tsx` |
| Adresses MAC des ampoules Hue | `electron/hue.py`, constante `BULBS` |

## Modules optionnels

Ils sont hors npm. Sans eux, Jarvis démarre normalement et la fonction correspondante reste inactive.

### Commandes vocales

**1. Écoute du micro** : un venv Python, placé hors du repo (pip casse sur les chemins longs Windows).

```powershell
python -m venv $env:USERPROFILE\.jarvis\voice-env
& $env:USERPROFILE\.jarvis\voice-env\Scripts\pip install openwakeword sounddevice numpy
```

Pour choisir le micro, créer `%USERPROFILE%\.jarvis\voice.json`, par exemple `{"mic": "Tonor"}`. La valeur est une partie du nom du périphérique. Par défaut, Jarvis utilise l'entrée Windows par défaut.

Test sans micro : `python electron\voice.py --file exemple-16k-mono.wav`.

**2. Transcription** : [whisper.cpp](https://github.com/ggerganov/whisper.cpp) (build b5454), à copier à la main. Jarvis essaie dans cet ordre :

| Build | Exécutable | Modèle |
|---|---|---|
| GPU (CUDA 12.4) | `whisper-cuda\Release\whisper-server.exe` | `whisper\ggml-large-v3-turbo.bin` |
| CPU | `whisper\bin\Release\whisper-server.exe` | `whisper\ggml-small.bin` |

Le serveur écoute sur `127.0.0.1:8178`. Le build GPU demande une carte NVIDIA.

### Spotify

Passe par la session média Windows (`electron/media.ps1`), sans clé API. L'application Spotify desktop doit être ouverte.

### Ampoules Philips Hue (Bluetooth, sans pont)

```powershell
pip install bleak
```

Renseigner les adresses MAC des ampoules dans `electron/hue.py`.

### Téléchargeur vidéo / audio

Demande `yt-dlp` (`pip install yt-dlp`) et `ffmpeg` dans le `PATH`. Les fichiers vont dans le dossier Téléchargements.

## Widgets

Un widget est un fichier `.html` autonome dans `widgets/`. Il tourne dans une iframe sandbox et communique avec Jarvis par `postMessage`. Une modification du fichier recharge uniquement ce widget.

| Widget | Rôle | Configuration |
|---|---|---|
| `agenda` | Agenda Google des 7 prochains jours | `GCAL_ICS_URL` |
| `browser` | Mini-navigateur | — |
| `chronometre` | Chronomètre | — |
| `conso-claude` | Limites du plan Claude (session 5 h, semaine) | Claude Code connecté |
| `ebay` | Recherche eBay.fr, vendeurs en Europe | `EBAY_APP_ID`, `EBAY_CERT_ID` |
| `editor` | Éditeur de code (CodeMirror) | — |
| `github-commits` | Derniers commits du repo ouvert | `GITHUB_TOKEN` |
| `horloge` | Horloge | — |
| `lampes` | Ampoules Hue | module Hue |
| `lancer-projet` | Lance `npm run dev` / `start` du repo ouvert | — |
| `meteo` | Météo sur 5 jours (Open-Meteo) | ville dans le fichier |
| `pcb-dash` | Viewer 3D d'une carte électronique | — |
| `post-it` | Notes | — |
| `sp500` | Cours du S&P 500 (Cboe) | — |
| `spotify` | Lecture en cours et contrôles | Spotify desktop |
| `telechargeur` | Téléchargement vidéo / audio | `yt-dlp`, `ffmpeg` |
| `terminal-pc` | Terminal PowerShell | — |
| `viewer-3d` | Viewer de modèles 3D | — |

Les widgets qui chargent des bibliothèques par CDN (three.js, CodeMirror) demandent une connexion Internet.

**Créer un widget** : demander à Claude dans le terminal Jarvis (« crée un widget qui… »), ou déposer un fichier `.html` dans `widgets/`.

## Architecture

```
electron/        Process principal (Node)
  main.cjs         Fenêtre, IPC, terminal, secrets, appels API
  preload.cjs      API exposée au renderer (window.jarvis)
  intents.cjs      Commandes vocales traitées sans Claude
  whisper.cjs      Pilotage de whisper-server
  voice.py         Mot d'activation + découpage des phrases
  hue.py           Ampoules Hue en Bluetooth
  media.ps1        Session média Windows (Spotify)
src/             Renderer React (layout, orb, conteneur de widgets)
widgets/         Widgets HTML autonomes
test/            Tests unitaires (node:test)
```

Les widgets n'ont ni accès réseau privilégié ni secrets. Ils envoient une demande au renderer (par exemple `{ github: { repo, branch } }`), qui la transmet au process principal par IPC. Le process principal fait l'appel avec la clé du `.env` et renvoie seulement le résultat.

## Développement

| Commande | Effet |
|---|---|
| `npm run dev` | Vite + Electron avec rechargement à chaud |
| `npm test` | Tests unitaires |
| `npm run typecheck` | Vérification TypeScript |
| `npm run dist` | Build de production et installeur Windows (voir ci-dessous) |

Pour proposer une modification, voir [CONTRIBUTING.md](CONTRIBUTING.md).

## Compiler un .exe

```powershell
npm run dist
```

Produit `release\Jarvis Setup 0.2.0.exe`, un installeur NSIS d'environ 120 Mo (`release\win-unpacked\Jarvis.exe` est la version sans installation). Le premier build télécharge Electron et NSIS.

**Différences avec le mode dev.** L'app installée est en lecture seule, ses données sont donc dans `%APPDATA%\Jarvis\` :

| Élément | Mode dev | Version installée |
|---|---|---|
| `.env` | racine du repo | `%APPDATA%\Jarvis\.env` |
| Widgets | `widgets\` du repo | `%APPDATA%\Jarvis\widgets\`, copiés au premier lancement |
| whisper.cpp | `whisper\`, `whisper-cuda\` du repo | `%APPDATA%\Jarvis\whisper\`, `%APPDATA%\Jarvis\whisper-cuda\` |

Les widgets fournis ne sont copiés que si `%APPDATA%\Jarvis\widgets\` n'existe pas : une mise à jour de Jarvis n'écrase pas tes widgets. Pour récupérer les nouvelles versions, supprimer ce dossier.

L'exécutable n'est pas signé : Windows SmartScreen affiche un avertissement au premier lancement (*Informations complémentaires > Exécuter quand même*). L'icône est celle d'Electron par défaut.

## Sécurité et données locales

- Ne jamais commiter ni partager `.env`.
- Les mots de passe de la preview sont chiffrés avec `safeStorage` (DPAPI) et restent dans le process principal.
- Le widget `conso-claude` lit le jeton OAuth de Claude Code (`~/.claude/.credentials.json`) et appelle un endpoint non documenté, qui peut changer sans préavis.

Données propres à chaque machine (non copiées avec le dossier) :

- Disposition et contenu des widgets : `localStorage` d'Electron
- Dernier repo ouvert, mots de passe de la preview : `%APPDATA%\jarvis\`
- Venv voix et `voice.json` : `%USERPROFILE%\.jarvis\`

## Licence

[MIT](LICENSE) © JeremyBonsaudo
