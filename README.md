# Neogram

A [Matrix](https://matrix.org) client for the web, with a look and feel inspired by Telegram.

Neogram runs in the browser. It can start in **Demo Mode**, with sample chats and no account, or you can
sign in to any Matrix homeserver.

## Features

- End-to-end encryption, recovery key and device verification
- Replies, edits, reactions, threads and pinned messages
- Photo albums, videos, video notes, voice and audio, documents
- Polls, live location, link previews
- Stickers, custom emoji and GIFs, including an import for Telegram sticker packs
- Spaces shown as chat folders, join requests, room upgrades
- Search inside chats and in the Matrix directory

## Getting started

You need [Node.js](https://nodejs.org) 24 or newer.

```sh
npm ci        # install the exact dependencies from package-lock.json
npm run dev   # start the dev server, then open the address it prints
```

The app opens in Demo Mode. Use the sign-in option to connect to a real homeserver.

## Scripts

| Command             | What it does                            |
| ------------------- | --------------------------------------- |
| `npm run dev`       | Starts the dev server with live reload  |
| `npm run build`     | Type-checks and builds into `dist/`     |
| `npm run preview`   | Serves the built app from `dist/`       |
| `npm run lint`      | Checks the code with ESLint             |
| `npm test`          | Runs the tests once                     |
| `npm run test:watch`| Runs the tests on every change          |
| `npm run typecheck` | Type-checks without building            |

`VITE_DEMO_ONLY=true npm run build` builds a Demo-Mode-only version with no sign-in. That is the
version published to GitHub Pages.

## Project structure

```
src/
  components/  UI: chat list, messages, composer, dialogs
  services/    Matrix connection (matrixJsSdkAdapter.ts), Demo Mode (mockMatrixAdapter.ts)
  store/       App state (useChatStore.ts)
  hooks/       Shared React hooks
  utils/       Helpers: formatting, search, grouping, emoji
  styles/      Global styles and design tokens
  types/       Matrix types used across the app
```

The UI talks to Matrix only through the interface in `src/services/matrixAdapter.ts`. Demo Mode and
live mode are two implementations of it.

## Contributing

1. Fork the repository and clone your fork.
2. Create a branch, for example `fix/short-description` or `feat/short-description`.
3. Before you push, make sure these pass: `npm run lint`, `npm test`, `npm run build`.
4. Open a pull request into `main`. CI runs the same checks.

## License

No license has been chosen yet.
