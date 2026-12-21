# YEASMIN AI — Full Android Java Starter

**Creator: Reja**  
Languages: Bengali, English and Hindi  
Package: `com.reja.yeasmin`

## Features included
- Gemini API chat with key entry inside the app
- Tap-to-talk speech recognition and Android Text-to-Speech
- Language selector for Bengali (`bn-IN`), English (`en-IN`) and Hindi (`hi-IN`)
- Typed chat
- Gallery image OCR using ML Kit, then ask Gemini about extracted text
- Current weather using Open-Meteo and last-known location (location permission required)
- Date/time response shortcut
- Installed-app launcher
- Local conversation memory (last 40 lines), view and clear
- Optional notification listener (Android notification-access setting)
- Optional accessibility service that stores visible UI text locally
- Optional floating assistant bubble (overlay permission)
- WhatsApp share intent and SMS compose intent; user reviews before sending
- GitHub Actions workflow for debug APK

## Build with GitHub Actions
1. Extract the ZIP.
2. Create a GitHub repository.
3. Upload the **contents** of this folder, including `.github`.
4. Open **Actions** → **Build YEASMIN AI APK** → **Run workflow**.
5. Download the `YEASMIN-AI-debug` artifact and install the APK.

## Gemini key
Open the app, paste your Gemini API key, and press Save API Key.
The key is stored in app-private preferences on this device. A key embedded or stored in a client APK can be extracted by a determined person; for a public release use a secure backend proxy and never publish a personal key.

## Important limits and privacy
- This is a practical starter implementation, not a finished commercial assistant. Test on a real Android device; Android versions and device vendors may restrict services.
- Speech recognition is tap-to-talk; there is no always-listening wake word.
- The female/natural voice depends on the voice packs installed in Android Text-to-Speech. This project cannot guarantee a particular gender or voice.
- The animated avatar is a simple emoji-style placeholder, not a full anime character animation.
- OCR currently reads an image selected from the gallery, not continuous live camera video.
- Weather uses the last known location and requires location permission and internet.
- Notification and accessibility access are optional and must be explicitly enabled by the device owner. They are not intended to bypass app privacy controls or read protected content.
- SMS and WhatsApp open the relevant app/compose screen; the user must review and send.
- Memory is local, limited to the last 40 conversation lines, and can be cleared.
- No hidden call recording, silent messaging, bypassing locks, or unrestricted device control is included.
- The source has not been verified by a successful GitHub Actions build in your repository. Resolve any build errors reported by Actions before installing.

## Creator
Created with love by **Reja**.
