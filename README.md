# Team Space

A Windows chat and calls app for a small team, built with Electron and Supabase. It has channels, direct messages, voice rooms, video and screen sharing, tasks, meetings and a page for your own day.

Status is only about work: available, in a call, on a break or away.

## Try it with sample data

No account or server needed:

```
cd desktop
node tools/serve.js
```

Open http://127.0.0.1:5197/renderer/desktop.html?mock

## Run it for real

1. Make a Supabase project and run `supabase/FULL-SETUP.sql` in its SQL editor. Change `you@example.com` in that file to your own email first.
2. Copy `desktop/config.example.json` to `desktop/config.json` and fill in your project's address and anon key. Put the same two values near the top of `admin/index.html`.
3. In `desktop`, run `npm install`, then `npm start`. `npm run dist` makes the installer.

Never put the service-role key in the app or the admin page.

Made by Yuwan Kavindu with Claude Code.
