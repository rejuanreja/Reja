# YEASMIN AI — Reja Edition v4

Java Android source project.

## Implemented in this source
- Bengali / English / Hindi language selector for Gemini prompt and speech recognition.
- Gemini chat (API key entered in app; do not commit keys to GitHub).
- Tap-to-talk speech recognition and Android TextToSpeech.
- Gallery image OCR using ML Kit.
- Local conversation memory with view/clear.
- Date/time display.
- Installed-app launcher.
- Floating assistant bubble after user grants overlay permission.
- Opt-in notification listener stores the latest notification text locally.
- Opt-in Accessibility service stores visible UI text locally.
- WhatsApp share intent and SMS composer; user must review and send.
- GitHub Actions debug APK workflow.

## Not complete / honest limitations
- The 3D avatar view is only a placeholder preview; this is NOT a finished 3D anime character, model, lip-sync, blinking or gesture system.
- No always-on "Hey Yeasmin" wake word. Speech recognition is tap-to-talk.
- Weather is not live yet; date/time works.
- Camera capture is not wired; gallery OCR is implemented.
- Accessibility reads visible UI text locally only; it does not control other apps or bypass secure screens.
- Notification listener stores latest notification locally; notification permission must be enabled by user.
- Self-correction is not an autonomous code-rewriting system; Gemini can suggest fixes through chat.
- Build has not been run on a physical phone. GitHub Actions must be used to verify compilation.
- Android permission prompts/settings are required. Some OEM battery controls may prevent background services.

## Build
Upload all files (including hidden .github folder) to a GitHub repository. Open Actions → Build YEASMIN AI APK → Run workflow. Download the YEASMIN-AI-debug artifact.

## Security
Client-side API keys can be extracted from APKs. For public distribution, use a backend proxy. Only enable microphone, notification, accessibility and overlay permissions if you understand them.
