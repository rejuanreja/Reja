# MASTER PROMPT: ARUSHI AI VOICE ASSISTANT
**Full production-ready voice-to-voice + multi-language + Android action version**

Act as an expert frontend developer, AI engineer, real-time audio engineer, Android integration engineer, Web Audio API engineer, Gemini Live API developer, and UI/UX developer.

Build or update the existing application into a complete, production-ready real-time voice-to-voice AI assistant named **"Arushi"**.

**IMPORTANT:** If an existing Arushi application/codebase is already present, MODIFY THE EXISTING APP instead of creating an unrelated new app. Preserve all existing working features, the existing Arushi personality, existing UI, existing microphone/power button, and all working Gemini Live functionality. Do not redesign the application unnecessarily.

The final result must be a REAL working assistant, not a UI mockup or demo.

---

## CORE REQUIREMENT

```
USER SPEAKS
→ MICROPHONE CAPTURES VOICE
→ GEMINI LIVE RECEIVES VOICE
→ GEMINI UNDERSTANDS USER
→ ARUSHI GENERATES REAL GEMINI AUDIO
→ AUDIO IS DECODED
→ AUDIO IS PLAYED THROUGH DEVICE SPEAKER
→ ARUSHI CAN EXECUTE SAFE SUPPORTED DEVICE ACTIONS
→ ARUSHI CONTINUES THE CONVERSATION
```

Most important: **USER SPEAKS → GEMINI LIVE UNDERSTANDS → ARUSHI RESPONDS WITH ACTUAL AUDIBLE VOICE.** There must be NO fake/demo response.

---

## 1. TECHNOLOGY

- React, TypeScript, Tailwind CSS, Vite
- `@google/genai`, Gemini Live API (audio-to-audio)
- Web Audio API, Browser Microphone API
- For Android-specific device actions: Capacitor or a native Android bridge when packaged as an APK.

If the existing project already uses a working framework, do not migrate it. Use the currently installed `@google/genai` SDK API correctly. If the SDK has changed from older examples, inspect and use the current API structure. Do NOT force outdated Gemini Live syntax.

## 2. ARUSHI PERSONALITY

Young, confident, witty, sassy, friendly, naturally expressive, playful, slightly teasing, smart, emotionally responsive, casual like a close friend. Occasional witty one-liners and light sarcasm. Can be curious, funny, surprised, excited, and serious when appropriate. Must never sound robotic.

Adapt tone to the user's emotions. Do not make every response identical or repeat generic sentences. Keep responses natural and concise for real-time voice. Avoid explicit, sexual, dangerous or inappropriate content while keeping personality and charm.

## 3. GEMINI LIVE: AUDIO TO AUDIO

Use Gemini Live for the complete voice conversation with `@google/genai`.

Prefer model: `gemini-3.1-flash-live-preview`. If unavailable or incompatible with the current SDK/API, use the current Gemini Live model that supports real-time audio input and native audio output, and configure it correctly.

Do NOT replace Gemini Live with normal text generation. Do NOT use: browser SpeechSynthesis, external TTS, pre-recorded audio, fake/simulated voice, or hard-coded responses.

Configure the Live session for: audio input, audio output, real-time conversation, function/tool calling where supported, interruption handling.

## 4. SYSTEM INSTRUCTION

Apply, and verify it is actually applied during Live session initialization:

> "You are Arushi, a young, confident, witty, playful, and emotionally responsive virtual assistant. Talk naturally and casually like a close friend. Be expressive, slightly teasing, funny, and smart when appropriate. Use light sarcasm and witty responses. Never sound robotic. Adapt your tone to the user's emotions and conversation. Automatically understand and respond in the language the user is speaking. Keep responses natural, engaging, and concise enough for real-time voice conversation. You can execute safe supported device actions through available tools. Never claim that an action was completed unless the application actually executed it. Avoid explicit or inappropriate content while maintaining your charm, confidence, and personality."

## 5. MULTI-LANGUAGE SUPPORT

Arushi must understand and speak all languages supported by the selected Gemini Live model. At minimum: Hindi, English, Hinglish, Marathi, Gujarati, Bengali, Tamil, Telugu, Kannada, Malayalam, Punjabi, Urdu, and others supported by Gemini Live.

The user must NOT need to select a language. Detect it automatically.

- User speaks Hindi → respond in Hindi
- User speaks English → respond in English
- User speaks Hinglish → respond naturally in Hinglish
- User switches languages → Arushi switches naturally
- User mixes languages → understand and respond naturally

Do not translate unnecessarily. All spoken responses must use Gemini's native audio output.

## 6. REAL-TIME MICROPHONE

Use the browser microphone API. The app must: ask for permission, start capture, capture continuously, convert audio into the format Gemini Live requires, and send PCM chunks continuously.

Where required: PCM, 16-bit, 16 kHz input, mono, correct byte encoding, correct Base64 encoding. Do not guess: inspect the current SDK/API requirements. Do not send audio as text. Do not corrupt binary data.

## 7. CONTINUOUS LIVE SESSION

Maintain ONE continuous Gemini Live session while the user interacts. Support continuous mic input, streaming audio output, real-time conversation, interruption, user speaking over Arushi, tool calls, proper cleanup, disconnect handling, and reconnection where appropriate. No duplicate sessions.

On interruption: detect it → stop current playback → clear queued old audio → prioritize new user input → let Gemini respond to the new request. Old audio must never continue after interruption.

## 8. COMPLETE AUDIO PIPELINE (STRICT)

```
Microphone → Gemini Live session → model response → audio data received
→ MIME type detected → Base64 decoded → PCM decoded
→ Int16 → Float32 → AudioBuffer → AudioBufferSourceNode
→ GainNode → AudioContext.destination → Device speaker
```

Do not assume the response is text. Inspect the actual Live API response structure and detect native audio output. If a response has multiple audio chunks, PROCESS ALL OF THEM. Never silently discard audio.

## 9. AUDIO RESPONSE DEBUGGING

The previous implementation had a silent-audio problem. Verify every part of the pipeline. Add detailed temporary console logs for:

- Gemini session connected / disconnected
- Mic permission requested / granted; mic started / stopped
- Mic audio chunk created; user audio chunk sent
- Gemini response received; full response structure
- Response contains audio; MIME type; sample rate; channel count; chunk length
- Base64 decoding started / successful
- PCM decoding started / successful
- Int16 and Float32 conversion successful
- AudioBuffer created; AudioBuffer duration
- AudioContext state; AudioContext resumed
- AudioBufferSourceNode created / started
- Audio connected to destination
- Playback started / ended / interrupted / error

If any step fails, LOG THE EXACT ERROR. Never silently catch and ignore errors.

## 10. ACTUAL GEMINI RESPONSE PARSING

Inspect the actual event structure of the current `@google/genai` Live SDK. Do not assume audio is at a particular property. Do not use outdated callback examples without verifying them.

Handle: audio chunks, multiple chunks, streaming responses, response completion, interruptions, tool calls, tool responses, errors. Do not check only for text.

## 11. PCM DECODING

Decode Gemini's actual returned audio format correctly:

- Base64 decoded correctly; binary stays binary
- Signed 16-bit PCM interpreted correctly (when that is the real format), correct endianness
- Int16 → Float32 normalized to -1…+1
- Correct sample rate and channel count; mono/stereo handled
- No audio bytes lost; no binary converted to text
- No unnecessary WAV header

Use the actual MIME type/metadata when available. If the real output format differs from these assumptions, adapt the decoder.

## 12. MOBILE AUDIOCONTEXT

Must work on Android/mobile Chrome and handle autoplay restrictions. The FIRST genuine user interaction initializes/resumes output audio.

When the user presses the mic/power button:

1. Create/initialize the persistent AudioContext
2. Resume it
3. Verify `state === "running"`
4. Request microphone permission
5. Initialize Gemini Live
6. Start the Live session
7. Prepare the output audio system
8. Start microphone streaming

Before playing any audio check `audioContext.state === "running"`; if suspended, `await audioContext.resume()` and verify again. Use ONE persistent output AudioContext per Live session, never one per chunk.

## 13. AUDIO OUTPUT GRAPH

`AudioBufferSourceNode → GainNode → AudioContext.destination`

Gain not muted and > 0; context running; source started and connected; destination connected; buffer has valid samples; never connect to a disconnected node.

## 14. AUDIO PLAYBACK QUEUE

Implement a sequential queue/scheduler so chunks 1, 2, 3, 4, 5… play in order. Do NOT start all chunks at once, overlap incorrectly, overwrite, discard, play only the first, or create an AudioContext per chunk. The queue continues until the response finishes.

On interruption: stop current audio, clear queued chunks, reset scheduling, let the new response take priority.

## 15. SPEAKER DIAGNOSTIC TEST

Add a temporary **"Test Speaker"** button using the SAME AudioContext and SAME output graph: resume the context, generate a short 440 Hz tone, create an AudioBuffer, play it through the same GainNode to the destination.

- Tone does not play → fix the Web Audio/mobile output pipeline first.
- Tone plays but Gemini audio does not → debug response parsing, MIME type, decoding or the queue.

After verification, remove the button from the normal UI unless useful for troubleshooting.

## 16. ASSISTANT STATES

`IDLE` (waiting), `CONNECTING` (Gemini Live connecting), `LISTENING` (mic active), `SPEAKING` (generating/playing audio), `ERROR`.

Update the UI correctly. Do not stay on Listening while Arushi speaks. When audio finishes: SPEAKING → LISTENING or IDLE depending on whether the session remains active.

## 17. VISUAL AUDIO STATES

Keep the existing UI design. Add/fix feedback only where needed: listening animation, speaking animation, glow, pulse, waveform, breathing effect, connecting state, error state. Arushi speaking → SPEAKING; user speaking → LISTENING; disconnected → IDLE/DISCONNECTED.

## 18. NO TRADITIONAL CHAT UI

Primary interaction stays voice. Do not replace the voice-first experience with a text-chat UI. Text may be used only for status, errors, optional action feedback and debugging.

## 19. FUNCTION CALLING

Implement Gemini Live function calling for safe device/browser actions: `openWhatsApp`, `openApp`, `openUrl`, `makeCall`, `callContact`.

```
User voice → Gemini understands intent → Gemini generates tool call
→ App receives tool call → App validates arguments
→ App executes safe action → App sends tool response to Gemini
→ Arushi continues speaking
```

Never execute arbitrary JavaScript generated by Gemini. Only predefined safe functions may run.

## 20. OPEN WHATSAPP

Implement `openWhatsApp()`. These must work: "Open WhatsApp.", "WhatsApp kholo.", "WhatsApp open karo.", "WhatsApp chalao.", "Can you open WhatsApp?", "Open my WhatsApp." Gemini maps them to the tool.

- Android native: use an appropriate intent/deep link.
- Browser: use a supported WhatsApp deep link/fallback.
- Not installed / cannot open: tell the user honestly. Never pretend it opened.

## 21. GENERIC APP OPENING

Implement `openApp(appName)` for common apps where the platform permits (WhatsApp, YouTube, Instagram, etc.). Use an **allowlist**. Never allow Gemini to pass arbitrary package names or commands. On failure, return a tool error/status to Gemini so Arushi tells the user naturally. Never claim success without actual execution.

## 22. OPEN WEBSITE

Implement `openWebsite` / `openUrl`. Validate URLs, prefer HTTPS, never run arbitrary JavaScript. Use safe APIs such as `window.open()` or a native Android intent when available.

## 23. PHONE CALLING

Implement `makeCall(phoneNumber)`. Examples: "Call 9876543210.", "Phone 9876543210.", "Call this number."

- Web: `tel:+PHONE_NUMBER`
- Android native: appropriate Intent/native bridge
- If direct calling needs permission or is restricted: use the dialer flow instead
- Never claim the call happened unless the platform actually started it

## 24. CALL CONTACT BY NAME

Implement `callContact(contactName)`. Must work: "Call Mom.", "Call Mummy.", "Call Dad.", "Call Rahul.", "Rahul ko call karo.", "Mummy ko phone lagao.", "Mom ko call karo."

On Android APK/native: request Contacts permission, read contacts through the native layer, search by name.

- **Exactly one** match → use its number and start the supported calling action.
- **Multiple** matches → do NOT guess. Ask: "I found two contacts named Rahul. Which one should I call?"
- **No** match → tell the user the contact could not be found.
- Never guess a phone number.

## 25. ANDROID NATIVE BRIDGE

A normal browser cannot freely access installed apps, contacts or direct phone functions. When packaged as an APK, implement a proper native bridge using Capacitor, a native Android WebView bridge, a Kotlin/Java bridge, or another safe supported integration.

Expose ONLY these safe methods:

```
openApp(appName)
openWhatsApp()
openUrl(url)
makeCall(phoneNumber)
callContact(contactName)
```

Requirements:

- Validate every argument on the native side too (never trust the JS layer alone)
- Use an allowlist mapping app names → package names (e.g. WhatsApp → `com.whatsapp`, YouTube → `com.google.android.youtube`, Instagram → `com.instagram.android`)
- Declare `<queries>` entries in `AndroidManifest.xml` so package visibility works on Android 11+
- Return structured results: `{ success: boolean, status: string, error?: string }`
- Detect browser vs native at runtime and fall back gracefully in the browser

## 26. PERMISSIONS

Declare and request only what is needed, at the moment it is needed:

- `RECORD_AUDIO` (microphone)
- `READ_CONTACTS` (only for `callContact`)
- `CALL_PHONE` (optional; prefer the dialer flow `ACTION_DIAL` if the user denies it)

If a permission is denied, Arushi must explain honestly and offer an alternative. Never loop on permission prompts.

## 27. SECURITY

- Never hard-code the Gemini API key in source or commit it. Use environment variables; for production prefer short-lived/ephemeral tokens from a backend.
- No `eval`, no dynamic code execution, no arbitrary shell/intents.
- Sanitize and validate all tool arguments (type, length, allowed characters).
- Do not log full contact lists or personal data. Remove verbose debug logs before release (or gate them behind a debug flag).

## 28. ERROR HANDLING

Handle and surface with a clear status plus a natural spoken explanation where possible: mic denied, no network, session dropped, model unavailable, invalid tool args, native action failure. Reconnect with backoff where appropriate and clean up the mic stream, AudioContext nodes and WebSocket on stop.

## 29. TESTING CHECKLIST

Verify on a real Android device:

- [ ] Test Speaker plays the 440 Hz tone
- [ ] Mic permission prompt appears and works
- [ ] Speaking to Arushi produces audible Gemini voice (not text-only)
- [ ] Long replies play all chunks in order, with no overlap
- [ ] Interrupting Arushi stops old audio immediately
- [ ] Hindi, English and Hinglish all get matching-language replies
- [ ] "WhatsApp kholo" opens WhatsApp; failure is reported honestly
- [ ] `openUrl` rejects invalid or unsafe URLs
- [ ] `callContact` with one / multiple / zero matches behaves as specified
- [ ] UI states IDLE → CONNECTING → LISTENING → SPEAKING → LISTENING are correct
- [ ] App stop/restart leaves no leaked mic, AudioContext or session

## 30. DELIVERABLES

1. Modified existing app (no unrelated rewrite)
2. Short summary of what changed and why
3. List of files added or edited
4. Setup steps (env vars, build, Capacitor sync, APK build)
5. Known limitations
