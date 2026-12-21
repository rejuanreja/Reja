# Arushi: Gemini Live Voice Assistant (Android)

Real-time voice-to-voice assistant for Android using the **Gemini Live API**.
Native Kotlin shell + WebView UI. Arushi can open WhatsApp and other allowlisted apps, open links, open the dialer, and call contacts by name.

## Features
- Continuous voice conversation (mic → Gemini Live → spoken reply)
- Auto language detection (Hindi, English, Hinglish and more)
- Interruption handling and sequential audio queue
- Safe native bridge: `openWhatsApp`, `openApp` (allowlist), `openUrl`, `makeCall`, `callContact`
- Built-in **Test Speaker** (440 Hz) for audio debugging

## Get the APK from GitHub
1. Push this project to a GitHub repository.
2. Open the **Actions** tab → **Build APK** → open the latest run.
3. Download **Arushi-debug-apk** from *Artifacts*, unzip, install the `.apk`.

## Build locally
Open the folder in Android Studio (JDK 17) and press Run.

## First run
1. Tap the gear icon, paste your Gemini API key, Save.
2. Tap **Test Speaker** (you must hear a tone).
3. Tap the orb and start talking.

If the default model is unavailable for your key, set the model to
`gemini-2.5-flash-native-audio-preview-12-2025` in Settings.

## Security
- The API key is stored only on the phone. **Never commit your API key.**
- Calls open the dialer; the user presses the call button.

## Docs
The full build prompt is in [`docs/MASTER_PROMPT.md`](docs/MASTER_PROMPT.md).

## Screen control and background (v2)
- **Accessibility service**: Arushi can read the screen text, scroll, tap by text, type into the open field, and press back/home. Enable it in Android Settings → Accessibility → Arushi. Password fields are never read or typed.
- **SMS**: `sendSms` always reads the message back and needs a spoken "yes" (confirmed=true). Max 3 messages per minute.
- **Background**: a foreground service (microphone) keeps the voice session alive when you switch apps. Set battery to *Unrestricted*.

## v3
- `openApp` opens **any installed app** by name (needs `QUERY_ALL_PACKAGES`).
- `whatsappMessage`: opens the chat with the message typed and taps Send (spoken confirmation first).
- `playYoutube`: finds the first video for a search and opens it in the YouTube app.
- `getPhoneStatus`, `wait`, optional Google web search, and a Setup section in Settings (permissions, accessibility, overlay, battery).

## v4
- `setFlashlight`, `setWifi`, `setBluetooth` (via Settings + screen control on Android 10+), `setVolume`.

## v5
- **Memory**: Arushi remembers facts you tell her (saved on the phone, editable in Settings). Never stores passwords/OTP/card numbers.
- **Stays connected**: no longer stops when the internet drops; reconnects automatically. A keep-alive service keeps Arushi running.
- **Floating bubble**: cute animated Arushi face over other apps (tap to open, drag to move). Needs *Display over other apps*.
- **Premium UI**: glass settings sheet, aurora background, animated face, live waveform.
- **"Hey Arushi"** wake word (uses Android speech recognition while Arushi is idle). Sleeps after 90 s of quiet.
- Identity: calls the user **Boss**; says **Reja** created her.
- Optional: `adb shell pm grant com.arushi.assistant android.permission.WRITE_SECURE_SETTINGS` lets Arushi re-enable her own screen-control service if Android switches it off.

## v6
- `askAI`: say what you want in Bengali; Arushi writes an English prompt, types it into ChatGPT/Claude/Gemini, taps Send, waits for the answer and tells it back to you.

## v7
- Cartoon animated Arushi (blinks, laughs, lip-syncs, sleeps), `searchInApp` (search inside any app), auto model fallback, volume check.

## v8
- Anime-style Arushi, wake word OFF by default (it can fight with the mic), self-test button (speaker / mic / Gemini voice).


## Neo UI refresh (2026-12)
- Reworked the WebView theme into a midnight navy / violet / electric-blue glass interface.
- Improved contrast, control surfaces, navigation dock, voice orb, settings sheet, and compact-screen sizing.
- Existing assistant logic, Android permissions, voice pipeline, and native bridge are intentionally preserved.
