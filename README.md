<p align="center">
  <img src="public/favicon.svg" width="96" height="96" alt="Neogram icon: a white speech bubble with an N on a blue circle" />
</p>

# Neogram

A [Matrix](https://matrix.org) client for the web and Android, with a look and feel inspired by Telegram.

Neogram runs in the browser. It can start in **Demo Mode**, with sample chats and no account, or you can
sign in to any Matrix homeserver. The same code is also packaged as an Android app, which always starts
at the sign-in form.

## Features

- End-to-end encryption, recovery key and device verification
- Replies, edits, reactions, threads and pinned messages
- Photo albums, videos, video notes, voice and audio, documents
- Polls, live location, link previews
- Stickers, custom emoji and GIFs, including an import for Telegram sticker packs
- Spaces shown as chat folders, join requests, room upgrades
- Search inside chats and in the Matrix directory
- A phone layout: long press for menus, back gesture, safe areas around the notch

## Getting started

You need [Node.js](https://nodejs.org) 24 or newer.

```sh
npm ci        # install the exact dependencies from package-lock.json
npm run dev   # start the dev server, then open the address it prints
```

The app opens in Demo Mode. Use the sign-in option to connect to a real homeserver.

## Scripts

| Command                | What it does                                                  |
| ---------------------- | ------------------------------------------------------------- |
| `npm run dev`          | Starts the dev server with live reload                        |
| `npm run build`        | Type-checks and builds into `dist/`                           |
| `npm run preview`      | Serves the built app from `dist/`                             |
| `npm run lint`         | Checks the code with ESLint                                   |
| `npm test`             | Runs the tests once                                           |
| `npm run test:watch`   | Runs the tests on every change                                |
| `npm run typecheck`    | Type-checks without building                                  |
| `npm run android:sync` | Builds the app without Demo Mode and copies it into `android/` |

`VITE_DEMO_ONLY=true npm run build` builds a Demo-Mode-only version with no sign-in. That is the
version published to GitHub Pages.

## Android app

The app in `android/` is a [Capacitor](https://capacitorjs.com) project: a thin Android shell around
the web app, which runs in the phone's system WebView. It needs Android 8.0 or newer and an up-to-date
WebView. There is no Demo Mode in it.

To build a debug APK you need, besides Node.js:

- JDK 21, for example [Eclipse Temurin](https://adoptium.net)
- The Android SDK command-line tools (Android Studio is not needed), with
  `sdkmanager "platform-tools" "platforms;android-37.0" "build-tools;37.0.0"`
- `ANDROID_HOME` pointing at the SDK

```sh
npm run android:sync          # build the web app and copy it into android/
cd android
./gradlew assembleDebug       # on Windows: .\gradlew.bat assembleDebug
```

The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. Run `npm run android:sync`
again after every change in `src/`, the APK only contains the app as it was when it was built.

Every pull request and every push to `main` builds the same APK in CI, as the artifact
`neogram-android-debug` on the workflow run. There is also a nightly build from the latest `main`:
its APK is on the runs of the **Nightly** workflow under **Actions**, named
`neogram-nightly-<date>-<commit>`. GitHub Releases is left for versioned releases.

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
android/       Capacitor project for the Android app
public/        Files served as they are, such as the icon
```

The UI talks to Matrix only through the interface in `src/services/matrixAdapter.ts`. Demo Mode and
live mode are two implementations of it.

## Known issues and limitations

**Android app**

- Signing in with SSO does not work inside the app: the homeserver sends the browser back to an
  address the app cannot receive. Password and access token sign-in work.
- No push notifications yet. The app only receives messages while it is open.
- Voice and video calls are not implemented; the call button only shows a notice.
- Importing a Telegram sticker pack by link is not available (see below).
- So far tested in an Android emulator, not yet on a range of real devices.

**Everywhere**

- Importing a Telegram sticker pack by link needs the proxy that `npm run dev` and `npm run preview`
  provide for Telegram's API. A hosted build has no such proxy; importing from image files still works.
- "Generate New Recovery Key" does not ask for the account password, which most homeservers require
  before the account's encryption identity can be replaced. The new key is created, but the session can
  stay unverified. To reset the identity, use another client such as Element for now.
- Videos play inside the message with the browser's default controls, and the whole file is downloaded
  (and decrypted) before playback starts. There is no full-screen video viewer yet.
- The access token is kept in the browser's `localStorage`.
- On touch screens text in messages cannot be selected; use **Copy Text** in the long-press menu.
- Fonts are loaded from Google Fonts.

## Contributing

1. Fork the repository and clone your fork.
2. Create a branch, for example `fix/short-description` or `feat/short-description`.
3. Before you push, make sure these pass: `npm run lint`, `npm test`, `npm run build`.
4. Open a pull request into `main`. CI runs the same checks.

## License

No license has been chosen yet. Publishing the Android app on F-Droid needs an open-source license.
