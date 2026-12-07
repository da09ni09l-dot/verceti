# RADA GOV for Windows

This is a desktop shell around the live RADA GOV website. It loads https://radagov.vercel.app directly; authentication, permissions, and application data remain provided by the same production web application and Supabase backend. The desktop app does not maintain a separate user database.

## Local build

```powershell
npm install
npm run dist:win
```

The Windows x64 NSIS installer is written to `release/`.

The first sign-in happens inside the desktop app. Existing browser cookies are not copied into Electron; users sign in once in the desktop app. Website and desktop sessions then use the same RADA GOV account and backend.
