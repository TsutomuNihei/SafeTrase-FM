# SafeTrase FM relay

Run `npm start` with Node 22.9+ (the version needed by `--env-file-if-exists`). Open `http://localhost:4173`, or `http://<computer-LAN-IP>:4173` on another device. `PORT` overrides the listener; it binds all IPv4 interfaces. The local server uses memory, even if Upstash variables are set. Restarting it clears pairings. Browser microphone capture generally needs HTTPS or localhost; a plain-HTTP LAN client can still choose an audio file. Use HTTPS for links outside a trusted local demo.

On Vercel, use the repository root, no framework/build command, and `public` as the output directory. `/api/fm` rewrites to the Node function in `api/handler.mjs`. Set `UPSTASH_REDIS_REST_URL` to the HTTPS REST root of an Upstash Redis database and `UPSTASH_REDIS_REST_TOKEN` to its **write-enabled** REST token. Without both, the function reports `pairing:false` and returns 503 for pairing operations; it never creates per-instance sessions. Capabilities report configuration, not upstream health. A database outage returns 503. `GROQ_API_KEY` optionally enables patient-initiated transcription; on Vercel this also needs the database. Put secrets in `.env` locally or the Vercel environment, never in `public/`.

## Wire contract
POST JSON to `/api/fm` on the same origin. Send tokens only in the JSON body. There are no accounts or cookies. A family link should carry only the family token in its URL **fragment** (never the patient token). Anyone holding the corresponding token has that role's authority until revocation or expiry.

The local server also provides `GET /api/lan` to loopback clients only. It returns `{origin:"http://<LAN-IP>:<port>"}` for the invitation QR code, or `{origin:null}` if it cannot identify a private IPv4 interface. This helper is not deployed to Vercel.

- `{op:"capabilities"}` → `{pairing,transcription}` (booleans).
- `{op:"create"}` → `{patientToken,familyToken}`. Each role gets a separate 256-bit random secret. The database stores SHA-256 digests, not usable tokens.
- `{op:"status",token}` → `{receipt:null|{day},clips:[{id,day,caption}]}`. Either role. Days are real `YYYY-MM-DD` dates. Clips are newest date first; no audio is returned. **Only when a callback is due**, this response also includes `callback:{phone}`. When off or not due the field is absent, not `null`.
- `{op:"getCallback",token}` → `{rule:null}` or `{rule:{days,phone}}`. Patient only. New and pre-existing pairings start with no rule.
- `{op:"setCallback",token,rule:{days,phone},zone:"Australia/Sydney"}` → `{ok:true}`. Patient only, on explicit opt-in. `days` is an integer 1–14; `zone` is a named IANA time zone (e.g. the patient's `Intl.DateTimeFormat().resolvedOptions().timeZone`). Omit `phone` or use `""` for a prompt without a dial target. Full local or international numbers take 7–15 digits; spaces, parentheses, periods and hyphens are stripped and international `00` becomes `+`. Short codes are rejected. Send `{op:"setCallback",token,rule:null}` to disable and erase the saved number, zone and opt-in baseline.
- `{op:"receipt",token,day}` → `{ok:true}`. Patient only. A late retry cannot move the latest receipt backwards. No diary contents are accepted into storage.
- `{op:"putClip",token,day,caption,dataUrl}` → `{ok:true,id}`. Family only. A second clip on the same day replaces it, invalidating its old ID. Captions are trimmed, max 240 UTF-16 code units.
- `{op:"clip",token,id}` → `{id,day,caption,dataUrl}`. Either role within the same pairing. IDs are opaque.
- `{op:"revoke",token}` → `{ok:true}`. Patient only. Deletes this pairing, its callback settings, all clips and the receipt; both tokens immediately cease to work for subsequent requests.
- `{op:"transcribe",token,dataUrl}` → `{text}`. Patient only, configured and explicitly requested. Streams no transcript or diary to the family. Forwards only the provided audio to Groq (`whisper-large-v3-turbo`); neither the audio nor the result is written to the relay store. The app does not control provider retention.

Errors are JSON `{error:"..."}`: 400 invalid input, 401 invalid/expired/revoked token, 403 wrong role/origin, 404 missing clip, 405 wrong method, 409 clip-date limit, 413 too large, 415 wrong request type, 422 undecodable transcription, 429 rate/quota, 502/503/504 unavailable upstream, capacity or timeout. Responses are `no-store`; the application does not log requests, tokens, audio or transcripts.

## When a callback is due
Only send the rule if the patient selects family callbacks. Private care plans, medical notes and private check-ins are not relay inputs. The server never dials, contacts anyone or schedules a notification. Opening or refreshing family status evaluates the rule; the patient does not have to open the app again.

The server counts consecutive **completed local dates** without a shared check-in receipt. The opt-in date counts once it ends; today doesn't count. For example, with a two-day rule enabled on Monday and no receipts, the prompt first appears at the start of Wednesday. A shared receipt for Wednesday clears it immediately; the earliest next prompt is Saturday. Receipt dates are the shared `day`, not the time of upload. A latest receipt ahead of the rule zone's local date suppresses the prompt until that date passes. DST and skipped dates are handled in the saved zone, never using the family device's clock or a fixed 24-hour duration.

Editing the number or threshold doesn't restart the clock. Changing zone interprets the original opt-in instant in the new zone. Disabling and then enabling starts a fresh baseline. The family never receives the rule, opt-in date, zone, threshold or a phone number before a prompt is due. New status reads see settings, receipt and clips from one consistent snapshot; disabling and revoking do not leave separate callback keys behind.

## Limits
- Fixed 30-day pairing lifetime from creation, not sliding; one clip per date, up to 31 distinct dates. At the limit an existing date can still be replaced. Receipt and clip mutations are serialized locally or run as atomic Redis scripts. All fields in a hosted pairing share a single expiring hash.
- Maximum 700 KiB **decoded** audio per upload/transcription and 960 KiB JSON per request. Audio must be a base64 `data:audio/...` URL (WebM, Ogg, MP4/M4A, WAV, MPEG/MP3, AAC or FLAC). The server limits bytes rather than guessing duration from a recording's bitrate.
- 120 incoming API requests/minute per source and 600/minute total per process/function instance. Independently, 120 authenticated operations/minute per pairing; 8 creations/source and 24 creations/project per 24 hours; 512 combined successful clip uploads/downloads/project per 24 hours. Limits use fixed windows from their first request. Shared quotas are in Redis when hosted; provider billing protections are separate from these application limits.
- 6 transcription attempts per pairing lifetime, 24/project per 24 hours, max 4 in flight per process. An attempted provider call counts even if it fails. Groq timeout 20 seconds; Redis REST timeout 6 seconds per command. Invalid tokens cannot upload audio to Redis or Groq.
- Local storage additionally caps at 128 live pairings and 64 Mi characters of encoded audio URLs. Expired sessions are swept at least once per minute and rejected on access.

Run `node --test tests/relay.test.mjs`. The portable suite covers HTTP behavior and uses a stub for Groq. To also exercise the production Lua on real Redis, set `REDIS_TEST_SERVER` and `REDIS_TEST_CLI` to local Redis executables; the test starts an isolated loopback server without persistence and never uses your configured database.
