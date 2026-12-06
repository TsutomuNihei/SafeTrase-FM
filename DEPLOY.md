# Put SafeTrase FM online for free (HTTPS, works on any phone)

The whole app is one file: `index.html`. Any static host works. HTTPS matters: phones only allow the microphone on secure pages.

## Fastest: Netlify Drop (2 minutes)
1. Make a folder `SafeTraseFM` containing:
   - `index.html` (with your Supabase URL/key pasted in, or leave blank for on-device demo)
   - optional `voice-pack/` folder: the human-sounding host (toolbar **🎙 Make the voice human** → Make studio voice → Export voice pack, unzipped)
   - optional `demo-voice.webm` / `.m4a` / `.mp3` (Mum's real message: on Mum's phone → Record → your queued message → share icon "Export")
2. Go to **app.netlify.com/drop**, sign in with a free account (so the site doesn't expire), drag the folder in.
3. You get an address like `https://something.netlify.app`. Rename it in Site settings if you like.

Alternatives: Vercel (drag & drop in the dashboard), Cloudflare Pages (upload assets), GitHub Pages (commit the folder, enable Pages).

## The addresses you'll use
- `https://YOUR-SITE/` on a laptop: the stage view with two phones (demo).
- `https://YOUR-SITE/?phone` forces the single-phone app on a laptop.
- On a phone: the app full-screen (sign in, or pick a person in demo mode). "Add to Home Screen" makes it feel like an app.
- `https://YOUR-SITE/?try=1` (or `/#try`): the 60-second judge experience (no sign-in, nothing leaves their phone). Settings → Presenter tools → **Show QR code** draws the QR for it.

## Checklist after deploying
- Open on an iPhone and an Android phone: sound plays after the first tap; buttons are big; no sideways scrolling.
- Scan the QR with a phone that is NOT signed in to anything.
- If you added `demo-voice.*`, the try page plays Mum's real voice.
