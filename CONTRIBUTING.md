# Contribuer à Jarvis

Merci de ton intérêt. Ce guide explique comment proposer une modification.

## Avant de commencer

- Pour un bug, ouvre une issue avec les étapes pour le reproduire, ce que tu attendais et ce qui s'est passé.
- Pour une nouvelle fonctionnalité, ouvre d'abord une issue pour en discuter. Cela évite de travailler sur une PR qui ne sera pas acceptée.
- Les petites corrections (typo, doc, bug évident) peuvent partir directement en PR.

## Mettre en place l'environnement

Prérequis : Windows 10 ou 11, Node.js 22 ou plus récent, et [Claude Code](https://claude.com/claude-code) connecté.

```powershell
git clone https://github.com/JeremyBonsaudo/jarvis.git
cd jarvis
copy .env.example .env
.\dev.cmd
```

Les modules optionnels (voix, Hue, téléchargeur) ne sont utiles que si tu travailles dessus. Voir [Modules optionnels](README.md#modules-optionnels).

## Proposer une modification

1. Crée une branche depuis `main` : `git checkout -b fix/agenda-fuseau`.
2. Fais une modification ciblée : une PR = un sujet.
3. Lance les vérifications (voir plus bas).
4. Ouvre une PR vers `main`. Décris ce qui change, pourquoi, et comment tu l'as testé. Ajoute une capture d'écran si l'interface change.

## Vérifications

La CI lance ces deux commandes sur chaque PR. Elles doivent passer :

```powershell
npm test
npm run typecheck
```

- `npm test` lance les tests unitaires de `test/` (`node:test`).
- Toute nouvelle logique dans `electron/` (parsing, règles, calculs) doit avoir un test. Sépare-la dans un module `.cjs` sans dépendance à Electron, comme `electron/envfile.cjs` ou `electron/intents.cjs`, pour pouvoir la tester.
- L'interface React, les widgets et la voix n'ont pas de tests automatiques. Teste-les à la main avec `npm run dev` et décris ce que tu as vérifié dans la PR.
- Si tu touches au build (`package.json` > `build`, chemins de fichiers), vérifie aussi `npm run dist` et lance `release\win-unpacked\Jarvis.exe`.

## Règles du projet

- **Les secrets restent dans le process principal.** Une clé du `.env` ne doit jamais atteindre le renderer ni un widget. Le widget demande, `main.cjs` appelle l'API avec la clé et renvoie seulement le résultat.
- **Les chemins venant du renderer sont vérifiés** dans `main.cjs` (`isInside`, `path.basename`). Garde ces gardes sur tout nouvel IPC qui touche au disque.
- **Une nouvelle variable d'environnement** va dans `.env.example`, avec un commentaire qui explique comment l'obtenir, et dans le tableau [Configuration](README.md#configuration) du README.
- **Un nouvel IPC** se déclare à trois endroits : `ipcMain.handle` dans `electron/main.cjs`, `electron/preload.cjs` et le type dans `src/global.d.ts`.
- **Un widget** est un fichier `.html` autonome dans `widgets/`. Ajoute-le au tableau [Widgets](README.md#widgets) du README.
- Pas de nouvelle dépendance npm sans en discuter dans l'issue.
- Le texte visible dans l'app est en français.
- Ne commite jamais `.env`, `whisper/`, `whisper-cuda/` ni `release/`.

## Commits

Messages courts et à l'impératif, avec un préfixe si possible : `feat:`, `fix:`, `docs:`, `ci:`, `refactor:`. Par exemple : `fix(agenda): heure décalée en heure d'été`.

## Licence

En contribuant, tu acceptes que ton code soit publié sous la [licence MIT](LICENSE) du projet.
