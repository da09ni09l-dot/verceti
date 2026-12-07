# RADA GOV for Windows

The desktop app opens the live RADA GOV website at https://radagov.vercel.app. Authentication, permissions, and application data continue to use the existing RADA GOV backend.

## Automatic updates

Packaged Windows builds check the project's GitHub Releases when the app starts and every six hours. Updates download in the background and install when the app is closed. Users do not need to download the installer again for subsequent releases.

The updater reads the `latest.yml` metadata and installer assets attached to the latest stable GitHub Release. Keep the GitHub repository and release assets public so installed clients can check for updates without extra credentials.

## Build

```powershell
npm install
npm run dist:win
```

The Windows x64 NSIS installer and update metadata are written to `release/`.

The first sign-in happens inside the desktop app. Browser cookies are not copied into Electron; users sign in once in the desktop app. Website and desktop sessions use the same RADA GOV account and backend.

The installer is currently unsigned. Windows SmartScreen may show a warning during installation.
