# Jarvis

Cockpit de dev Electron + React (Vite) pour Windows : terminal Claude Code, arborescence du repo, preview, commandes vocales et widgets HTML perso.

## Installation sur un nouveau PC

Prérequis :

- Windows 10/11 (PowerShell 5.1, Windows Media Session, `taskkill` sont utilisés directement).
- Node.js + npm.
- [Claude Code](https://claude.com/claude-code) installé et accessible via la commande `claude` dans le PATH, puis connecté (`claude` une fois, login).

Lancement :

```
dev.cmd
```

ou `npm install` puis `npm run dev`. Vite écoute sur le port **5174** (doit être libre).

Tests : `npm test`. Typecheck : `npm run typecheck`.

## Variables d'environnement

Les secrets sont dans `.env` à la racine de Jarvis (non versionné). Copier `.env.example` en `.env` et remplir :

| Variable | Widget |
|---|---|
| `GCAL_ICS_URL` | Agenda (adresse iCal privée Google) |
| `EBAY_APP_ID`, `EBAY_CERT_ID` | eBay |
| `GITHUB_TOKEN` | Commits GitHub |

Ils sont lus par `electron/main.cjs` et ne sont jamais envoyés aux widgets. Jarvis transmet aussi l'environnement du shell (`process.env`) aux processus qu'il lance :

| Variable | Où | Rôle |
|---|---|---|
| `PATH` | terminal Claude, terminal PC, lancement de projet | Doit contenir `claude`, `npm`, `node`, `powershell.exe`. |
| `PYTHONIOENCODING` | `electron/main.cjs` (forcée à `utf-8`) | Posée automatiquement pour `voice.py`, rien à configurer. |

`.env` ne doit jamais être commité ni partagé (déjà dans `.gitignore`).

## Fonctionnalités qui demandent une configuration

### 1. Terminal Claude Code (widget `terminal`)

- Nécessite `claude` dans le PATH et un compte connecté sur ce PC.
- Le dernier repo ouvert est mémorisé dans `%APPDATA%\jarvis\last-repo.txt` (userData Electron). Ignoré si le dossier n'existe plus.

### 2. Conso Claude (`widgets/conso-claude.html`)

- Lit le jeton OAuth dans `~/.claude/.credentials.json` (créé par le login Claude Code) et appelle `https://api.anthropic.com/api/oauth/usage`.
- Rien à configurer si Claude Code est connecté. Endpoint non documenté : peut casser sans prévenir.

### 3. Commandes vocales (orb Jarvis)

Deux morceaux, tous deux hors npm.

**a. Écoute micro : venv Python**

- Emplacement attendu (fixe) : `%USERPROFILE%\.jarvis\voice-env\Scripts\python.exe`. Hors du repo car pip casse sur les chemins longs Windows.
- Paquets : `openwakeword`, `sounddevice`, `numpy`.

```
python -m venv %USERPROFILE%\.jarvis\voice-env
%USERPROFILE%\.jarvis\voice-env\Scripts\pip install openwakeword sounddevice numpy
```

- Micro (optionnel) : `%USERPROFILE%\.jarvis\voice.json`, par ex. `{"mic": "Tonor"}`. La valeur est une sous-chaîne du nom du périphérique. Sans ce fichier, ou si le micro n'est pas trouvé, Jarvis prend l'entrée Windows par défaut.
- Test sans micro : `python electron\voice.py --file un-wav-16k-mono.wav`.

**b. Transcription : whisper.cpp (build b5454)**

Fichiers binaires à copier à la main (non versionnés, lourds). Jarvis essaie dans cet ordre :

| Build | Exécutable | Modèle |
|---|---|---|
| GPU (CUDA 12.4) | `whisper-cuda\Release\whisper-server.exe` | `whisper\ggml-large-v3-turbo.bin` |
| CPU (secours) | `whisper\bin\Release\whisper-server.exe` | `whisper\ggml-small.bin` |

- Le build CUDA demande une carte NVIDIA et CUDA 12.4. Sans GPU, seul le build CPU suffit.
- Le serveur écoute sur `127.0.0.1:8178` (port à garder libre).
- Sans aucun build, la voix ne fait rien (pas d'erreur bloquante).

### 4. Spotify (`widgets/spotify.html` + commandes vocales musique)

- Passe par la session média Windows (`electron/media.ps1`). Il faut l'app Spotify desktop ouverte. Aucune clé API.
- PowerShell doit pouvoir lancer le script (`-ExecutionPolicy Bypass` est déjà passé).

### 5. Commits GitHub (`widgets/github-commits.html`)

- Le jeton est lu dans `GITHUB_TOKEN` du `.env` ; l'appel GitHub passe par `main.cjs`.
- Sur un autre PC : créer un fine-grained token GitHub (lecture `Contents` sur les repos voulus) et le mettre dans `GITHUB_TOKEN`.
- Le repo affiché vient du remote `origin` du repo ouvert (doit être sur github.com).

> **Ne jamais donner ton `.env`.** Il contient ton jeton GitHub, tes clés eBay et ton agenda privé.

### 6. Météo (`widgets/meteo.html`)

- Coordonnées codées en dur dans `URL_API` (`latitude=48.8566&longitude=2.3522`, `Europe/Paris`). À changer pour une autre ville. API Open-Meteo, sans clé.

### 7. Preview

- URL par défaut `http://localhost:5173` (`src/App.tsx`). Modifiable dans le widget. Adapter si les projets tournent sur un autre port.

### 8. Lancer le projet (`widgets/lancer-projet.html`)

- Lance `npm run dev` (ou `start`) à la racine du repo ouvert, sinon dans chaque sous-dossier direct qui en a un. Rien à configurer, mais `npm` doit être dans le PATH.

### Sans configuration

Horloge, chronomètre, post-it, S&P 500 (Cboe, sans clé), navigateur, terminal PC, viewers 3D (three.js via CDN, donc Internet requis).

## Données locales par machine

Non transférées en copiant le dossier :

- Disposition, widgets ouverts/réduits, contenu des widgets (post-it…) : `localStorage` d'Electron.
- `%APPDATA%\jarvis\last-repo.txt`.
- `%USERPROFILE%\.jarvis\` (venv voix, `voice.json`).
- `~/.claude/` (login Claude Code).

## Checklist pour donner Jarvis

1. Ne pas copier `.env` (le destinataire part de `.env.example`).
2. Ne pas copier `node_modules` (refait par `dev.cmd`).
3. Copier `whisper/` et `whisper-cuda/` si la voix doit marcher (ou les retélécharger).
4. Vérifier que `.env` n'est pas dans le lot.
5. Côté destinataire : Node, Claude Code connecté, venv voix, météo et `.env` à ses valeurs.
