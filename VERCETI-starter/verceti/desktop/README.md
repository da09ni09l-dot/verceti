# RADA GOV for Windows

The Windows NSIS installer is a complete desktop application package: it includes the Electron runtime, application shell, uninstaller, Start Menu entry, and optional desktop shortcut. Downloading the installer from the public GitHub Release does not require signing in to GitHub. After installation, the app opens https://radagov.vercel.app; signing in to RADA GOV itself still uses the user's normal portal account. Authentication, permissions, and application data continue to use the existing RADA GOV backend.

## Automatic updates

Packaged Windows builds check the project's GitHub Releases when the app starts and every six hours. Updates download in the background and install when the app is closed. Users do not need to download the installer again for subsequent releases.

The updater reads the `latest.yml` metadata and installer assets attached to the latest stable GitHub Release. Keep the GitHub repository and release assets public so installed clients can check for updates without extra credentials.

## Build

```powershell
npm install
npm run dist:win
```

The Windows x64 NSIS installer and update metadata are written to `release/`.

The first sign-in happens inside the desktop app using the user's RADA GOV account. No GitHub account is needed to download, install, update, or use the public installer. Website and desktop sessions use the same RADA GOV account and backend.

The installer is currently unsigned. Windows SmartScreen may show a warning during installation.
