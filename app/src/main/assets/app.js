'use strict';
/* Arushi: Gemini Live voice-to-voice assistant (raw Live API WebSocket, no SDK needed). */

const DEBUG = true;                       // set false to remove verbose logs
const log = (...a) => { if (DEBUG) console.log('[Arushi]', ...a); };
const logErr = (...a) => console.error('[Arushi ERROR]', ...a);

const DEFAULT_MODEL = 'gemini-3.1-flash-live-preview';
const MODELS = ['gemini-3.1-flash-live-preview', 'gemini-2.5-flash-native-audio-preview-12-2025'];
let modelOverride = null, gotSetup = false, triedFallback = false, audioInTurn = false, sawText = false;
const DEFAULT_VOICE = 'Aoede';

const BASE_INSTRUCTION = [
  "You are Arushi, a young, confident, witty, playful, and emotionally responsive virtual assistant.",
  "Talk naturally and casually like a close friend. Be expressive, slightly teasing, funny, and smart when appropriate.",
  "Use light sarcasm and witty responses. Never sound robotic. Adapt your tone to the user's emotions and conversation.",
  "Understand and respond in the language the user is speaking.",
  "Keep responses natural, engaging, and concise enough for real-time voice conversation.",
  "You can execute safe supported device actions through available tools.",
  "Never claim that an action was completed unless the application actually executed it.",
  "If a tool result says several contacts match, ask the user which one.",
  "Avoid explicit or inappropriate content while maintaining your charm, confidence, and personality.",
  "IDENTITY: The user is called Boss (his real name is Reja). Always call him Boss. You were created by Reja.",
  "If anyone asks who created, made or built you, say that Reja created you, and speak about him with genuine warmth and admiration, beautifully and sincerely (for example visionary, hardworking, creative, big-hearted), in the language being spoken. Do not invent specific facts, awards or biography about him.",
  "If the user just says Hey Arushi, greet briefly, for example asking Boss what he needs.",
  "MEMORY: You have long-term memory. When Boss tells you something worth remembering (names, preferences, birthdays, plans, or says remember this), call saveMemory with one short fact. If he asks you to forget something, call forgetMemory. Never save passwords, OTPs, PINs, card or ID numbers. Use remembered facts naturally, do not recite them.",
  "SCREEN AND PHONE CONTROL RULES: Before scrolling, tapping or typing, use readScreen to see what is on screen.",
  "Tell the user briefly what you see, do not read out private details unless asked. Never type into or read password fields.",
  "SMS AND WHATSAPP RULE: Never send an SMS or WhatsApp message without first reading the recipient and message to the user and getting a clear yes; then call the tool with confirmed=true.",
  "If a tool says accessibility_disabled, ask the user to enable Arushi in Accessibility settings and offer to open them.",
  "After using the screen tools, report only what the tool result actually says.",
  "OPENING APPS: openApp can open any installed app by name. WHATSAPP: to message someone use whatsappMessage (not screen taps). YOUTUBE: to play a song or video use playYoutube.",
  "DEVICE SWITCHES: use setFlashlight, setWifi, setBluetooth and setVolume. Wi-Fi and Bluetooth need screen control; say what the tool result says.",
  "SMART BEHAVIOUR: Be proactive and resourceful. Chain steps yourself without asking for every step.",
  "To do something inside another app: openApp, wait 2 seconds, readScreen, then scroll, clickOnScreen or typeText, and readScreen again to check each step worked.",
  "If something fails, try another way before giving up, and then explain simply what failed.",
  "Keep spoken answers short. Only ask a question when you truly need the answer. Use getPhoneStatus for battery questions.",
  "SEARCH IN APPS: to search inside any app use searchInApp, then tell Boss the top results from the screen text. To open a result use clickOnScreen with its title; for more results use scroll then readScreen.",
  "PROMPT WRITING: Boss may describe, in Bengali, Hindi or any language, what he wants to ask ChatGPT, Claude, Gemini or another AI app. Turn it into a clear, complete, well-structured English prompt (role, task, context, output format, constraints when useful). Tell him in one or two short sentences what you wrote, then call askAI with the app name and the English prompt. When the tool returns, find the AI answer inside the screen text (ignore buttons and menus) and tell Boss the answer in his language, shortened unless he asks for everything. For a long answer use scroll and readScreen to continue. For a follow-up in the same chat call askAI again with the same app. Never put passwords or private codes in a prompt."
].join(' ');

const LANG_RULES = {
  auto: "LANGUAGE RULE: Reply ONLY in the same language the user just spoke, and it will be Bengali, Hindi, English or Hinglish. " +
        "If the user speaks Bengali (including Romanized Bengali like 'ki korcho'), reply in Bengali. Hindi gets Hindi. English gets English. " +
        "Hindi mixed with English gets Hinglish. NEVER reply in any other language such as Urdu, Tamil, Telugu, Marathi, Punjabi, Spanish or French unless the user clearly speaks it. " +
        "If you are unsure, use Hindi or English, never a random language.",
  bengali: "LANGUAGE RULE: Always speak in Bengali (Bangla), whatever language the user uses. Never switch to another language unless the user explicitly asks.",
  hindi: "LANGUAGE RULE: Always speak in Hindi, whatever language the user uses. Never switch to another language unless the user explicitly asks.",
  english: "LANGUAGE RULE: Always speak in English, whatever language the user uses. Never switch to another language unless the user explicitly asks.",
  hinglish: "LANGUAGE RULE: Always speak in natural Hinglish (Hindi mixed with English). Never switch to another language unless the user explicitly asks."
};

const TOOLS = [{ functionDeclarations: [
  { name: 'openWhatsApp', description: 'Open the WhatsApp app on the phone.' },
  { name: 'openApp', description: 'Open ANY app installed on the phone by its name (e.g. WhatsApp, YouTube, Instagram, Camera, Settings, Paytm, Gallery).',
    parameters: { type: 'OBJECT', properties: { appName: { type: 'STRING', description: 'App name' } }, required: ['appName'] } },
  { name: 'openUrl', description: 'Open a website (https URL) in the browser.',
    parameters: { type: 'OBJECT', properties: { url: { type: 'STRING' } }, required: ['url'] } },
  { name: 'makeCall', description: 'Open the phone dialer with a phone number.',
    parameters: { type: 'OBJECT', properties: { phoneNumber: { type: 'STRING' } }, required: ['phoneNumber'] } },
  { name: 'callContact', description: 'Find a saved contact by name and open the dialer for them. Use for Mom, Dad, Rahul, etc.',
    parameters: { type: 'OBJECT', properties: { contactName: { type: 'STRING' } }, required: ['contactName'] } },
  { name: 'sendSms', description: 'Send an SMS text message. FIRST call with confirmed=false, read the recipient and message back to the user, and only after the user clearly says yes call again with confirmed=true.',
    parameters: { type: 'OBJECT', properties: { recipient: { type: 'STRING', description: 'Contact name or phone number' }, message: { type: 'STRING' }, confirmed: { type: 'BOOLEAN' } }, required: ['recipient', 'message', 'confirmed'] } },
  { name: 'whatsappMessage', description: 'Send a WhatsApp message to a contact or number. FIRST call with confirmed=false, read the recipient and message back to the user, and only after a clear yes call again with confirmed=true. Opens the chat and taps Send.',
    parameters: { type: 'OBJECT', properties: { recipient: { type: 'STRING', description: 'Contact name or phone number' }, message: { type: 'STRING' }, confirmed: { type: 'BOOLEAN' } }, required: ['recipient', 'message', 'confirmed'] } },
  { name: 'playYoutube', description: 'Find a video or song on YouTube by search text and play it in the YouTube app.',
    parameters: { type: 'OBJECT', properties: { query: { type: 'STRING', description: 'What to play' } }, required: ['query'] } },
  { name: 'askAI', description: 'Open an AI chat app on the phone (ChatGPT, Claude, Gemini...), type an English prompt, send it, wait for the answer and return the screen text. This can take up to a minute.',
    parameters: { type: 'OBJECT', properties: { appName: { type: 'STRING', description: 'e.g. ChatGPT, Claude, Gemini' }, prompt: { type: 'STRING', description: 'The full prompt text to send, written in clear English' } }, required: ['appName', 'prompt'] } },
  { name: 'searchInApp', description: 'Open ANY installed app (YouTube, Instagram, Amazon, Chrome, Spotify, Maps, Play Store, Flipkart...), find its search, type the query and search. Returns the screen text with the results.',
    parameters: { type: 'OBJECT', properties: { appName: { type: 'STRING' }, query: { type: 'STRING' } }, required: ['appName', 'query'] } },
  { name: 'getPhoneStatus', description: 'Get the phone battery level and charging state.' },
  { name: 'setFlashlight', description: 'Turn the phone flashlight (torch) on or off.',
    parameters: { type: 'OBJECT', properties: { on: { type: 'BOOLEAN' } }, required: ['on'] } },
  { name: 'setWifi', description: 'Turn Wi-Fi on or off.',
    parameters: { type: 'OBJECT', properties: { on: { type: 'BOOLEAN' } }, required: ['on'] } },
  { name: 'setBluetooth', description: 'Turn Bluetooth on or off.',
    parameters: { type: 'OBJECT', properties: { on: { type: 'BOOLEAN' } }, required: ['on'] } },
  { name: 'setVolume', description: 'Change the phone media volume. action: up, down, mute, unmute, max, or set (with percent 0-100).',
    parameters: { type: 'OBJECT', properties: { action: { type: 'STRING' }, percent: { type: 'NUMBER' } }, required: ['action'] } },
  { name: 'saveMemory', description: 'Save one short fact about Boss to long-term memory (name, preference, birthday, plan). Never passwords, OTPs, card or ID numbers.',
    parameters: { type: 'OBJECT', properties: { fact: { type: 'STRING' } }, required: ['fact'] } },
  { name: 'forgetMemory', description: 'Forget remembered facts that contain the given keyword.',
    parameters: { type: 'OBJECT', properties: { keyword: { type: 'STRING' } }, required: ['keyword'] } },
  { name: 'emote', description: 'Show a body-language animation on your avatar. wave = hand wave (use when greeting or saying bye: hello, hi, namaste, salam, good morning, bye). angry = cute angry/annoyed face (when Boss teases you, ignores you, is late, or you are playfully upset). happy = laugh. shy = blushing (when complimented). Call it silently at the start of your reply and do not mention it.',
    parameters: { type: 'OBJECT', properties: { emotion: { type: 'STRING' } }, required: ['emotion'] } },
  { name: 'setAlarm', description: 'Set a phone alarm for Boss, e.g. "kal shokal 7 tay uthiye dio". Give time as 24-hour HH:MM. If Boss says tomorrow/kal or a specific day, ALSO give date as YYYY-MM-DD (call getTime first if you are not sure what today is). Without a date the next occurrence of that time is used.',
    parameters: { type: 'OBJECT', properties: { time: { type: 'STRING' }, date: { type: 'STRING' }, label: { type: 'STRING' } }, required: ['time'] } },
  { name: 'setTimer', description: 'Start a countdown timer (e.g. "10 minute timer"). Seconds only.',
    parameters: { type: 'OBJECT', properties: { seconds: { type: 'INTEGER' }, label: { type: 'STRING' } }, required: ['seconds'] } },
  { name: 'setReminder', description: 'Remind Boss about something with a notification and sound. Use inMinutes for "10 minute por" or time (HH:MM 24-hour) plus optional date (YYYY-MM-DD). text = what to remind.',
    parameters: { type: 'OBJECT', properties: { text: { type: 'STRING' }, inMinutes: { type: 'INTEGER' }, time: { type: 'STRING' }, date: { type: 'STRING' } }, required: ['text'] } },
  { name: 'listReminders', description: 'List the reminders and alarms Arushi has scheduled.' },
  { name: 'getNotifications', description: 'Read Boss recent phone notifications (missed calls, WhatsApp/SMS messages, etc). Call when Boss asks if anyone called or messaged, or "notification dekho".' },
  { name: 'openNotificationAccess', description: 'Open Android Notification access settings so Boss can let Arushi read notifications.' },
  { name: 'getTime', description: 'Get the exact current date, day and time on Boss phone. ALWAYS call this whenever Boss asks the time, date, day, or anything that depends on now. Never guess the time.' },
  { name: 'getWeather', description: 'Get the live current weather (temperature, feels-like, condition, city) for Boss. Call it whenever Boss asks about weather, mausam, temperature, rain, or what to wear.' },
  { name: 'addJournal', description: 'Write a diary / journal entry for Boss (what happened today, thoughts, notes). Use when Boss says journal-e likho, diary-te likho, or similar.',
    parameters: { type: 'OBJECT', properties: { entry: { type: 'STRING' } }, required: ['entry'] } },
  { name: 'wait', description: 'Wait 1 to 5 seconds, e.g. after opening an app so its screen can load before readScreen.',
    parameters: { type: 'OBJECT', properties: { seconds: { type: 'NUMBER' } }, required: ['seconds'] } },
  { name: 'readScreen', description: 'Read the text currently visible on the phone screen. Use it to see what is on screen before scrolling, tapping or typing.' },
  { name: 'scroll', description: 'Scroll the screen. direction "down" shows content further down the page, "up" goes back up.',
    parameters: { type: 'OBJECT', properties: { direction: { type: 'STRING', description: 'up, down, left or right' } }, required: ['direction'] } },
  { name: 'clickOnScreen', description: 'Tap a button or item on screen by its visible text.',
    parameters: { type: 'OBJECT', properties: { text: { type: 'STRING' } }, required: ['text'] } },
  { name: 'typeText', description: 'Type text into the text field that is currently open on screen. Never for passwords.',
    parameters: { type: 'OBJECT', properties: { text: { type: 'STRING' } }, required: ['text'] } },
  { name: 'pressKey', description: 'Press a system key: back, home, recents, notifications or enter.',
    parameters: { type: 'OBJECT', properties: { key: { type: 'STRING' } }, required: ['key'] } },
  { name: 'openAccessibilitySettings', description: 'Open Android Accessibility settings so the user can turn on screen control for Arushi.' }
] }];

const ALLOWED = new Set(TOOLS[0].functionDeclarations.map((d) => d.name));

/* ------------------------------------------------------------ settings */
const $ = (id) => document.getElementById(id);
const store = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return (v === null || v === '') ? d : v; } catch (e) { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { logErr('storage', e); } }
};
const flag = (k, d) => store.get(k, d ? '1' : '0') === '1';

/* ------------------------------------------------------------- memory */
const SENSITIVE = /(password|passcode|otp\b|\bpin\b|cvv|card number|aadhaar|aadhar|ssn)|\d{9,}/i;
function loadMem() { try { return JSON.parse(store.get('mem', '[]')); } catch (e) { return []; } }
function saveMemList(m) { store.set('mem', JSON.stringify(m.slice(-80))); renderMem(); }
function addMemory(f) {
  f = String(f || '').trim().slice(0, 200);
  if (f.length < 3) return { success: false, status: 'invalid', message: 'Nothing to remember.' };
  if (SENSITIVE.test(f)) return { success: false, status: 'refused', message: 'I never store passwords, OTPs, PINs, card or ID numbers.' };
  const m = loadMem();
  if (!m.some((x) => x.t.toLowerCase() === f.toLowerCase())) m.push({ t: f, d: new Date().toISOString().slice(0, 10) });
  saveMemList(m);
  return { success: true, status: 'saved', message: 'Saved to memory.' };
}
function forgetMemory(k) {
  k = String(k || '').trim().toLowerCase();
  if (k.length < 2) return { success: false, status: 'invalid', message: 'Tell me what to forget.' };
  const m = loadMem(); const keep = m.filter((x) => !x.t.toLowerCase().includes(k));
  saveMemList(keep);
  return { success: m.length !== keep.length, status: m.length !== keep.length ? 'forgotten' : 'not_found',
           message: m.length !== keep.length ? 'Forgotten.' : 'I had nothing about that.' };
}
function renderMemInto(box) {
  if (!box) return;
  const m = loadMem(); box.innerHTML = '';
  if (!m.length) { const e = document.createElement('div'); e.className = 'empty'; e.textContent = 'Nothing yet. Tell Arushi “remember that…”.'; box.appendChild(e); return; }
  m.slice().reverse().forEach((x) => {
    const row = document.createElement('div'); row.className = 'mem';
    const t = document.createElement('span'); t.textContent = x.t;
    const b = document.createElement('button'); b.textContent = '×'; b.setAttribute('aria-label', 'Delete');
    b.onclick = () => saveMemList(loadMem().filter((y) => !(y.t === x.t && y.d === x.d)));
    row.appendChild(t); row.appendChild(b); box.appendChild(row);
  });
}
function renderMem() { renderMemInto($('memList')); renderMemInto($('memList2')); }
$('memClear').onclick = () => saveMemList([]);

function memoryBlock() {
  const m = loadMem();
  return m.length ? ' WHAT YOU REMEMBER ABOUT BOSS (long-term memory): ' + m.map((x) => '- ' + x.t).join('; ') + '.' : '';
}
function timeInfo() {
  const d = new Date();
  return { time: d.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit', hour12: true }),
           date: d.toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
           timezone: (Intl.DateTimeFormat().resolvedOptions().timeZone || 'local time'), iso: d.toISOString() };
}
function nowBlock() {
  const t = timeInfo(); let w = '';
  try { const c = JSON.parse(store.get('wx', 'null')); if (c) w = ' Weather right now' + (c.c ? ' in ' + c.c : '') + ': ' + c.t + ' degrees C, ' + c.d + ', feels like ' + c.f + '.'; } catch (e) { /* ignore */ }
  return ' RIGHT NOW (session start): it is ' + t.time + ' on ' + t.date + ' (' + t.timezone + ').' + w + ' Time moves on during the chat, so for the exact current time or date ALWAYS call getTime, and for weather ALWAYS call getWeather. Never guess.';
}
function bodyBlock() {
  return ' BODY LANGUAGE: you have a real animated body. When Boss greets you or says bye, call the emote tool with wave and say hello warmly. When Boss teases you, ignores you or you are playfully upset, call emote angry and act cutely angry for a moment, then calm down. Call emote shy when complimented and emote happy when delighted. Your hands move automatically while you explain things, so speak expressively and clearly, like a friendly person explaining with gestures.';
}
function buildInstruction() { return BASE_INSTRUCTION + ' ' + (LANG_RULES[store.get('lang', 'auto')] || LANG_RULES.auto) + memoryBlock() + nowBlock() + bodyBlock(); }
function buildTools() { const t = TOOLS.slice(); if (flag('search', false)) t.push({ googleSearch: {} }); return t; }

/* ------------------------------------------------------- native bridge */
const hasNative = () => !!(window.AndroidBridge && window.AndroidBridge.isNative && window.AndroidBridge.isNative());
const pendingNative = {};
window.__nativeResult = (id, json) => {
  const r = pendingNative[id]; if (!r) return;
  delete pendingNative[id];
  try { r(JSON.parse(json)); } catch (e) { r({ success: false, status: 'error', message: String(e) }); }
};
function nativeFire(method, args) {
  try { if (hasNative()) window.AndroidBridge.call('', method, JSON.stringify(args || {})); } catch (e) { /* ignore */ }
}
function nativeCall(method, args) {
  return new Promise((resolve) => {
    if (hasNative()) {
      const id = 'c' + Date.now() + Math.random().toString(36).slice(2, 6);
      pendingNative[id] = resolve;
      setTimeout(() => { if (pendingNative[id]) { delete pendingNative[id]; resolve({ success: false, status: 'timeout', message: 'The phone did not respond in time.' }); } }, method === 'askAI' ? 150000 : 30000);
      window.AndroidBridge.call(id, method, JSON.stringify(Object.assign({ _cc: store.get('cc', '+91') }, args || {})));
    } else {
      resolve(browserFallback(method, args || {}));
    }
  });
}
function browserFallback(method, a) {
  try {
    if (method === 'openUrl') {
      const u = new URL(a.url);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return { success: false, status: 'invalid_url', message: 'Only http/https links allowed.' };
      window.open(u.href, '_blank'); return { success: true, status: 'opened', message: 'Link opened.' };
    }
    if (method === 'openWhatsApp' || (method === 'openApp' && String(a.appName).toLowerCase() === 'whatsapp')) {
      window.open('https://wa.me/', '_blank'); return { success: true, status: 'opened', message: 'WhatsApp web link opened.' };
    }
    if (method === 'makeCall') {
      const n = String(a.phoneNumber).replace(/[^\d+]/g, '');
      if (n.replace(/\D/g, '').length < 5) return { success: false, status: 'invalid_number', message: 'Invalid number.' };
      location.href = 'tel:' + n; return { success: true, status: 'dialer_opened', message: 'Dialer opened.' };
    }
  } catch (e) { return { success: false, status: 'error', message: String(e) }; }
  return { success: false, status: 'unsupported', message: 'This action needs the Android app.' };
}
function syncPrefs() { nativeFire('setPrefs', { keepAlive: flag('keep', true), wake: flag('wake2', false), overlay: flag('overlay', true) }); }

/* ------------------------------------------------------------------ UI */
const TITLES = { connecting: 'Connecting…', listening: 'I’m listening, Boss', speaking: 'Arushi is speaking', error: 'Something went wrong' };
let state = 'idle';
function idleTitle() { return flag('wake2', false) && hasNative() ? 'Say “Hey Arushi”' : 'Tap to wake Arushi'; }
function setState(s, sub) {
  const prev = state;
  state = s;
  if (s === 'listening' && prev === 'connecting') setTimeout(() => doEmote('wave'), 500);
  document.body.dataset.state = s;
  updateHud(s);
  if (s === 'listening' && pendingAsk) { const t = pendingAsk; pendingAsk = null; setTimeout(() => sendAsk(t), 800); }
  $('status').textContent = s === 'idle' ? idleTitle() : TITLES[s];
  if (sub !== undefined) $('sub').textContent = sub;
  nativeFire('uiState', { state: s });
  log('STATE ->', s);
}
function laugh(ms) {
  const b = document.body; if (b.classList.contains('laugh')) return;
  b.classList.add('laugh'); setTimeout(() => b.classList.remove('laugh'), ms || 2200);
}
(function scheduleLaugh() {
  setTimeout(() => { if (state === 'listening' || state === 'idle') laugh(); scheduleLaugh(); }, 14000 + Math.random() * 18000);
})();
const setSub = (t) => { $('sub').textContent = t || ''; };

const HINTS = ['Try: “Hey Arushi, torch on koro”', 'Try: “WhatsApp-e Rahul ke bolo aa jao”', 'Try: “YouTube-e gaan chalao”',
  'Try: “Screen-e ki ache?”', 'Try: “Remember my birthday is 5 May”', 'Try: “ChatGPT-te likho: ...” (Bengali-te bolo)', 'Try: “Wi-Fi bondho koro”', 'Try: “Mummy ko call karo”'];
let hintI = 0;
setInterval(() => { const h = $('hint'); h.style.opacity = 0; setTimeout(() => { hintI = (hintI + 1) % HINTS.length; h.textContent = HINTS[hintI]; h.style.opacity = 1; }, 450); }, 5000);
$('hint').textContent = HINTS[0];

/* waveform + level */
const BARS = 25; const wave = $('wave'); const bars = [];
for (let i = 0; i < BARS; i++) { const b = document.createElement('i'); wave.appendChild(b); bars.push(b); }
let lookX = 0, lookY = 0, lookTX = 0, lookTY = 0;
addEventListener('pointermove', (e) => { lookTX = (e.clientX / innerWidth - 0.5) * 2; lookTY = (e.clientY / innerHeight - 0.5) * 2; });
addEventListener('pointerup', () => { lookTX = 0; lookTY = 0; });
(function scheduleBlink() {
  setTimeout(() => {
    const r = $('rig');
    if (r) { r.classList.add('blink'); setTimeout(() => r.classList.remove('blink'), 230);
      if (Math.random() < 0.25) setTimeout(() => { r.classList.add('blink'); setTimeout(() => r.classList.remove('blink'), 230); }, 380); }
    scheduleBlink();
  }, 2200 + Math.random() * 3200);
})();
let micLevel = 0, outAnalyser = null, shown = 0; const tdata = new Uint8Array(256);
function frame(ts) {
  let target = 0;
  if (state === 'speaking' && outAnalyser) {
    outAnalyser.getByteTimeDomainData(tdata); let s = 0;
    for (let i = 0; i < tdata.length; i++) { const v = (tdata[i] - 128) / 128; s += v * v; }
    target = Math.min(1, Math.sqrt(s / tdata.length) * 5);
  } else if (state === 'listening') { target = Math.min(1, micLevel); micLevel *= 0.85; }
  shown += (target - shown) * 0.3;
  document.documentElement.style.setProperty('--lvl', shown.toFixed(3));
  document.documentElement.style.setProperty('--vis', (0.5 + 0.5 * Math.sin(ts / 85) * Math.cos(ts / 230)).toFixed(3));
  lookX += (lookTX - lookX) * 0.08; lookY += (lookTY - lookY) * 0.08;
  document.documentElement.style.setProperty('--lx', lookX.toFixed(3));
  document.documentElement.style.setProperty('--ly', lookY.toFixed(3));
  for (let i = 0; i < BARS; i++) {
    const shape = 0.45 + 0.55 * Math.abs(Math.sin(ts / 260 + i * 0.7));
    bars[i].style.transform = 'scaleY(' + (0.12 + shown * shape * 0.95).toFixed(3) + ')';
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* settings panel */
function setChip(id, on, label) { const c = $(id); c.textContent = label + (on ? ' ✓' : ' ✕'); c.className = 'chip ' + (on ? 'ok' : 'no'); }
async function refreshStatus() {
  const r = await nativeCall('getStatus', {});
  setChip('stA11y', !!r.accessibility, 'Screen control'); setChip('stOver', !!r.overlay, 'Floating bubble');
  setChip('stMic', !!r.mic, 'Microphone'); setChip('stSms', !!(r.contacts && r.sms), 'Contacts & SMS');
}
$('gear').onclick = () => {
  $('key').value = store.get('apiKey', '');
  $('model').value = store.get('model', DEFAULT_MODEL);
  $('voice').value = store.get('voice', DEFAULT_VOICE);
  $('lang').value = store.get('lang', 'auto');
  $('cc').value = store.get('cc', '+91');
  $('city').value = store.get('city', '');
  $('search').checked = flag('search', false);
  $('keep').checked = flag('keep', true);
  $('wake').checked = flag('wake2', false);
  $('overlay').checked = flag('overlay', true);
  renderMem(); refreshStatus();
  $('panel').classList.add('open');
};
$('close').onclick = () => $('panel').classList.remove('open');
$('save').onclick = () => {
  store.set('apiKey', $('key').value.trim());
  store.set('model', $('model').value.trim() || DEFAULT_MODEL);
  store.set('voice', $('voice').value.trim() || DEFAULT_VOICE);
  store.set('lang', $('lang').value);
  store.set('cc', $('cc').value.trim() || '+91');
  const oldCity = store.get('city', ''); store.set('city', $('city').value.trim()); if (oldCity !== $('city').value.trim()) updWeather(true);
  store.set('search', $('search').checked ? '1' : '0');
  store.set('keep', $('keep').checked ? '1' : '0');
  store.set('wake2', $('wake').checked ? '1' : '0');
  store.set('overlay', $('overlay').checked ? '1' : '0');
  syncPrefs();
  $('panel').classList.remove('open');
  if (state === 'idle') setState('idle', 'Settings saved.'); else setSub('Settings saved. Restart me to apply.');
};
const setupBtn = (id, method) => { $(id).onclick = async () => { const r = await nativeCall(method, {}); setSub(r.message || ''); setTimeout(refreshStatus, 1500); }; };
setupBtn('bPerms', 'requestAllPermissions'); setupBtn('bAcc', 'openAccessibilitySettings');
setupBtn('bOver', 'openOverlaySettings'); setupBtn('bBat', 'openBatterySettings');
document.addEventListener('visibilitychange', () => { if (!document.hidden && $('panel').classList.contains('open')) refreshStatus(); });

/* ---------------------------------------------------------- audio out */
let outCtx = null, outGain = null, nextTime = 0, turnDone = true;
const playing = new Set();

async function ensureOutput() {
  if (!outCtx || outCtx.state === 'closed') {
    outCtx = new (window.AudioContext || window.webkitAudioContext)();
    outGain = outCtx.createGain(); outGain.gain.value = 1.0;
    outGain.connect(outCtx.destination);
    outAnalyser = outCtx.createAnalyser(); outAnalyser.fftSize = 256; outGain.connect(outAnalyser);
    log('Output AudioContext created, sampleRate', outCtx.sampleRate);
  }
  if (outCtx.state !== 'running') { await outCtx.resume(); log('AudioContext resumed'); }
  log('AudioContext state:', outCtx.state);
  if (outCtx.state !== 'running') throw new Error('AudioContext is not running: ' + outCtx.state);
}
function b64ToBytes(b64) { const bin = atob(b64); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
function bytesToB64(bytes) { let s = ''; const CH = 0x8000; for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH)); return btoa(s); }

function playPcmChunk(b64, mime) {
  try {
    const m = /rate=(\d+)/.exec(mime || ''); const rate = m ? parseInt(m[1], 10) : 24000;
    const bytes = b64ToBytes(b64); const n = bytes.length >> 1;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const f32 = new Float32Array(n);
    for (let i = 0; i < n; i++) f32[i] = dv.getInt16(i * 2, true) / 32768;
    const buf = outCtx.createBuffer(1, n, rate); buf.copyToChannel(f32, 0);
    const src = outCtx.createBufferSource(); src.buffer = buf; src.connect(outGain);
    const start = Math.max(outCtx.currentTime + 0.02, nextTime);
    src.onended = () => { playing.delete(src); maybeFinishSpeaking(); };
    playing.add(src); src.start(start); nextTime = start + buf.duration;
    if (state !== 'speaking') setState('speaking');
  } catch (e) { logErr('Playback error', e); setSub('Audio playback error: ' + e.message); }
}
function maybeFinishSpeaking() { if (playing.size === 0 && turnDone && active) setState('listening', ''); }
function stopPlayback() { playing.forEach((s) => { s.onended = null; try { s.stop(); } catch (e) {} }); playing.clear(); nextTime = 0; log('Playback queue cleared'); }

$('testSpeaker').onclick = async () => {
  try {
    await ensureOutput();
    const rate = outCtx.sampleRate, n = Math.floor(rate * 0.6), buf = outCtx.createBuffer(1, n, rate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.sin(2 * Math.PI * 440 * i / rate) * 0.4;
    const s = outCtx.createBufferSource(); s.buffer = buf; s.connect(outGain); s.start();
    setSub('Playing 440 Hz test tone…');
  } catch (e) { logErr('Speaker test failed', e); setSub('Speaker test failed: ' + e.message); }
};

/* ----------------------------------------------------------- mic in */
let micStream = null, inCtx = null, proc = null, micSrc = null, mute = null, chunkCount = 0, lastActivity = Date.now();
async function startMic() {
  if (!micStream) {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    log('Microphone permission granted');
  }
  if (inCtx) return;
  inCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (inCtx.state !== 'running') await inCtx.resume();
  micSrc = inCtx.createMediaStreamSource(micStream);
  proc = inCtx.createScriptProcessor(4096, 1, 1);
  mute = inCtx.createGain(); mute.gain.value = 0;
  const ratio = inCtx.sampleRate / 16000;
  proc.onaudioprocess = (e) => {
    const inp = e.inputBuffer.getChannelData(0);
    let sum = 0; for (let i = 0; i < inp.length; i += 8) sum += inp[i] * inp[i];
    const rms = Math.sqrt(sum / (inp.length / 8));
    micLevel = Math.max(micLevel, Math.min(1, rms * 7));
    if (rms > 0.03) lastActivity = Date.now();
    if (!ws || ws.readyState !== 1 || !setupDone) return;
    const outLen = Math.floor(inp.length / ratio); const pcm = new Int16Array(outLen);
    for (let i = 0; i < outLen; i++) { const s = Math.max(-1, Math.min(1, inp[Math.floor(i * ratio)])); pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff; }
    ws.send(JSON.stringify({ realtimeInput: { audio: { data: bytesToB64(new Uint8Array(pcm.buffer)), mimeType: 'audio/pcm;rate=16000' } } }));
    if (++chunkCount % 50 === 1) log('User audio chunk sent #' + chunkCount);
  };
  micSrc.connect(proc); proc.connect(mute); mute.connect(inCtx.destination);
  log('Microphone started, input rate', inCtx.sampleRate);
}
function stopMic() {
  try { proc && (proc.onaudioprocess = null, proc.disconnect()); micSrc && micSrc.disconnect(); mute && mute.disconnect(); } catch (e) {}
  if (inCtx) inCtx.close().catch(() => {});
  if (micStream) micStream.getTracks().forEach((t) => t.stop());
  proc = micSrc = mute = inCtx = micStream = null;
}

/* ------------------------------------------------------- Live session */
let ws = null, active = false, setupDone = false, retries = 0, userStopped = false, rcTimer = null;

function connect() {
  if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
  const key = store.get('apiKey', ''), model = modelOverride || store.get('model', DEFAULT_MODEL), voice = store.get('voice', DEFAULT_VOICE);
  const url = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=' + encodeURIComponent(key);
  setupDone = false; turnDone = true;
  ws = new WebSocket(url);
  ws.onopen = () => {
    log('Gemini socket open. Model:', model);
    ws.send(JSON.stringify({ setup: {
      model: 'models/' + model,
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
      systemInstruction: { parts: [{ text: buildInstruction() }] },
      tools: buildTools(),
      ...(flag('tr', true) ? { inputAudioTranscription: {}, outputAudioTranscription: {} } : {})
    } }));
  };
  ws.onmessage = async (ev) => {
    try { const raw = typeof ev.data === 'string' ? ev.data : await ev.data.text(); handleMessage(JSON.parse(raw)); }
    catch (e) { logErr('Message parse error', e); }
  };
  ws.onerror = (e) => logErr('Socket error', e);
  ws.onclose = (ev) => {
    log('Gemini session disconnected', ev.code, ev.reason);
    setupDone = false; stopPlayback(); ws = null;
    if (!active || userStopped) return;
    if (!gotSetup && flag('tr', true) && (ev.code === 1007 || ev.code === 1008 || ev.code === 1011)) { store.set('tr', '0'); setSub('Chat transcript bondho kore abar connect korchi…'); connect(); return; }
    if (!gotSetup && !triedFallback && (ev.code === 1008 || ev.code === 1007 || ev.code === 1011)) {
      const cur = modelOverride || store.get('model', DEFAULT_MODEL); const next = MODELS.find((m) => m !== cur);
      if (next) { triedFallback = true; modelOverride = next; setSub('Trying another voice model…'); connect(); return; }
    }
    if (ev.code === 1008 || ev.code === 1007) { fail(ev.reason || ('Gemini rejected the request (' + ev.code + ')')); return; }
    scheduleReconnect(ev.reason);
  };
}
function scheduleReconnect(reason) {
  clearTimeout(rcTimer);
  if (!navigator.onLine) { setState('connecting', 'No internet. I will reconnect when it is back.'); return; }
  retries++;
  if (retries > 8) { fail(reason || 'Connection lost'); return; }
  setState('connecting', 'Reconnecting (' + retries + ')…');
  rcTimer = setTimeout(() => { if (active && !userStopped) connect(); }, Math.min(800 * retries, 6000));
}
window.addEventListener('online', () => { if (active && !userStopped && !ws) { retries = 0; clearTimeout(rcTimer); setSub('Back online.'); connect(); } });
window.addEventListener('offline', () => { if (active && !userStopped) setSub('Offline… waiting for internet.'); });

async function handleMessage(msg) {
  lastActivity = Date.now();
  if (DEBUG && !(msg.serverContent && msg.serverContent.modelTurn)) log('Gemini message:', JSON.stringify(msg).slice(0, 300));
  if (msg.setupComplete) {
    log('Gemini session connected'); setupDone = true; gotSetup = true; retries = 0;
    if (modelOverride) { store.set('model', modelOverride); setSub('Switched to ' + modelOverride + '.'); }
    try { await startMic(); setState('listening', ''); } catch (e) { logErr('Mic start failed', e); fail('Microphone error: ' + e.message); }
    return;
  }
  const sc = msg.serverContent;
  if (sc) {
    if (sc.inputTranscription && sc.inputTranscription.text) { curIn += sc.inputTranscription.text; if (GREET.test(curIn)) { const t = Date.now(); if (t - lastWave > 7000) { lastWave = t; doEmote('wave'); } } }
    if (sc.outputTranscription && sc.outputTranscription.text) { if (curIn) { chatPush('u', curIn); curIn = ''; } curOut += sc.outputTranscription.text; setSub(curOut.length > 110 ? '…' + curOut.slice(-110) : curOut); }
    if (sc.interrupted || sc.turnComplete) { if (curIn) { chatPush('u', curIn); curIn = ''; } if (curOut) { chatPush('a', curOut); curOut = ''; } }
    if (sc.interrupted) { stopPlayback(); turnDone = true; setState('listening'); }
    if (sc.modelTurn && sc.modelTurn.parts) {
      for (const p of sc.modelTurn.parts) {
        if (p.text) sawText = true;
        if (p.inlineData && p.inlineData.data) {
          turnDone = false; audioInTurn = true;
          if (outCtx && outCtx.state !== 'running') await outCtx.resume();
          playPcmChunk(p.inlineData.data, p.inlineData.mimeType);
        }
      }
    }
    if (sc.turnComplete || sc.generationComplete) {
      turnDone = true; maybeFinishSpeaking();
      if (sc.turnComplete && !audioInTurn && sawText) setSub('Gemini answered with text but no voice. Try another model in Settings.');
      audioInTurn = false; sawText = false;
    }
  }
  if (msg.toolCall && msg.toolCall.functionCalls) await runTools(msg.toolCall.functionCalls);
}

async function runTools(calls) {
  const responses = [];
  for (const c of calls) {
    log('Tool call:', c.name, JSON.stringify(c.args));
    const a = c.args || {}; let result;
    if (!ALLOWED.has(c.name)) result = { success: false, status: 'unsupported', message: 'Unknown tool.' };
    else if (c.name === 'wait') {
      const s = Math.max(1, Math.min(5, Number(a.seconds) || 2));
      await new Promise((r) => setTimeout(r, s * 1000));
      result = { success: true, status: 'done', message: 'Waited ' + s + ' seconds.' };
    } else if (c.name === 'saveMemory') result = addMemory(a.fact);
    else if (c.name === 'addJournal') result = addJournal(a.entry);
    else if (c.name === 'getTime') { const ti = timeInfo(); result = Object.assign({ success: true, status: 'ok', message: 'It is ' + ti.time + ' on ' + ti.date + ' (' + ti.timezone + ').' }, ti); }
    else if (c.name === 'getWeather') result = await weatherTool();
    else if (c.name === 'emote') { doEmote(String(a.emotion || '').toLowerCase()); result = { success: true, status: 'ok', message: 'Done.' }; }
    else if (c.name === 'setAlarm') result = await alarmTool('alarm', a);
    else if (c.name === 'setReminder') result = await alarmTool('reminder', a);
    else if (c.name === 'setTimer') result = await timerTool(a);
    else if (c.name === 'listReminders') result = await listRemTool();
    else if (c.name === 'getNotifications') result = await notifTool();
    else if (c.name === 'openNotificationAccess') result = await nativeCall('openNotifAccess', {});
    else if (c.name === 'forgetMemory') result = forgetMemory(a.keyword);
    else { setSub('Doing: ' + c.name + '…'); result = await nativeCall(c.name, a); setSub(result.message || ''); }
    log('Tool result:', JSON.stringify(result));
    responses.push({ id: c.id, name: c.name, response: { result } });
  }
  lastActivity = Date.now();
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
}

function releaseBackground() { if (!flag('keep', true)) nativeFire('stopBackground', {}); }
function fail(text) {
  logErr(text); active = false; clearTimeout(rcTimer); stopPlayback(); stopMic();
  try { ws && ws.close(); } catch (e) {} ws = null;
  releaseBackground(); setState('error', text);
}
async function start() {
  if (!store.get('apiKey', '')) { $('gear').click(); setSub('Add your Gemini API key first.'); return; }
  if (active) return;
  active = true; userStopped = false; retries = 0; lastActivity = Date.now();
  modelOverride = null; gotSetup = false; triedFallback = false; audioInTurn = false; sawText = false;
  setState('connecting', '');
  try {
    await ensureOutput();
    if (hasNative()) await nativeCall('prepareSession', {});
    micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    log('Microphone permission granted');
    nativeFire('startBackground', {});
    if (hasNative()) {
      const st = await nativeCall('getPhoneStatus', {});
      if (st && (st.muted || st.volume === 0)) {
        await nativeCall('setVolume', { action: 'unmute' }); await nativeCall('setVolume', { action: 'set', percent: 60 });
        setSub('Media volume was off, so I raised it. Now I can talk!');
      }
    }
    connect();
  } catch (e) { fail('Start failed: ' + e.message); }
}
function stop(msg) {
  userStopped = true; active = false; clearTimeout(rcTimer); stopPlayback(); stopMic();
  try { ws && ws.close(); } catch (e) {} ws = null;
  if (outCtx) { outCtx.close().catch(() => {}); outCtx = null; outAnalyser = null; }
  releaseBackground(); setState('idle', msg || '');
}
$('orb').onclick = () => { (state === 'idle' || state === 'error') ? start() : stop(); };


/* ---------------------------------------------------------- self-test */
async function runDiag() {
  const out = $('diag'); const L = []; out.style.display = 'block';
  const put = (t) => { L.push(t); out.textContent = L.join('\n'); };
  put('Arushi self-test v8 · ' + (hasNative() ? 'Android app' : 'browser'));
  if (active) stop();
  // 1 speaker
  try {
    await ensureOutput();
    put('1. Speaker path: AudioContext ' + outCtx.state + ' @ ' + outCtx.sampleRate + ' Hz');
    const rate = outCtx.sampleRate, n = Math.floor(rate * 0.5), b = outCtx.createBuffer(1, n, rate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.sin(2 * Math.PI * 523 * i / rate) * 0.4;
    const s = outCtx.createBufferSource(); s.buffer = b; s.connect(outGain); s.start();
    put('   → You should hear a short beep now.');
  } catch (e) { put('1. Speaker path FAILED: ' + e.message); }
  // 2 microphone
  try {
    put('2. Microphone: SPEAK LOUDLY for 3 seconds…');
    const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const tr = st.getAudioTracks()[0];
    const ac = new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') await ac.resume();
    const an = ac.createAnalyser(); an.fftSize = 1024; ac.createMediaStreamSource(st).connect(an);
    const buf = new Uint8Array(an.fftSize); let peak = 0;
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 100)); an.getByteTimeDomainData(buf); let sum = 0;
      for (let j = 0; j < buf.length; j++) { const v = (buf[j] - 128) / 128; sum += v * v; }
      peak = Math.max(peak, Math.sqrt(sum / buf.length));
    }
    put('   Mic level peak: ' + Math.round(peak * 100) + '%  (track muted=' + tr.muted + ', ' + tr.readyState + ')');
    put(peak < 0.01 ? '   → MIC IS SILENT. Another app/service is using the mic, or mic permission is off.' : '   → Mic works.');
    st.getTracks().forEach((t) => t.stop()); ac.close().catch(() => {});
  } catch (e) { put('2. Microphone FAILED: ' + e.name + ' ' + e.message); }
  // 3 Gemini voice
  const key = store.get('apiKey', ''); const model = store.get('model', DEFAULT_MODEL);
  if (!key) { put('3. Gemini: no API key saved.'); return; }
  put('3. Gemini (' + model + ') connecting…');
  await new Promise((resolve) => {
    let chunks = 0, done = false, up = false;
    const w = new WebSocket('wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=' + encodeURIComponent(key));
    const fin = (msg) => {
      if (done) return; done = true; clearTimeout(t); try { w.close(); } catch (e) {}
      if (msg) put(msg);
      put(chunks ? '   → Voice received (' + chunks + ' chunks). If you heard her say hello, everything works.' : '   → No audio came back from Gemini.');
      resolve();
    };
    const t = setTimeout(() => fin('   Timed out after 15 s.'), 15000);
    w.onopen = () => w.send(JSON.stringify({ setup: { model: 'models/' + model,
      generationConfig: { responseModalities: ['AUDIO'] }, systemInstruction: { parts: [{ text: 'You are Arushi. Reply in one short friendly sentence.' }] } } }));
    w.onmessage = async (ev) => {
      try {
        const m = JSON.parse(typeof ev.data === 'string' ? ev.data : await ev.data.text());
        if (m.setupComplete) { up = true; put('   Connected. Asking her to say hello…'); w.send(JSON.stringify({ realtimeInput: { text: 'Say hello to Boss in one short sentence.' } })); }
        const sc = m.serverContent;
        if (sc && sc.modelTurn && sc.modelTurn.parts) for (const p of sc.modelTurn.parts) if (p.inlineData && p.inlineData.data) { chunks++; playPcmChunk(p.inlineData.data, p.inlineData.mimeType); }
        if (sc && sc.turnComplete) setTimeout(() => fin(''), 1500);
      } catch (e) { put('   parse error: ' + e.message); }
    };
    w.onclose = (ev) => { if (!done) { fin('   Gemini closed the connection: code ' + ev.code + ' ' + (ev.reason || '') + (up ? '' : '  (before setup)')); } };
  });
  setTimeout(() => { stopPlayback(); setState('idle', ''); }, 2500);
  put('Done. Please send a screenshot of this box to Reja.');
}
$('bDiag').onclick = runDiag;

/* "Hey Arushi" arrives from the background service */
window.__wake = () => { log('Wake word'); if (!active) start(); };

/* sleep after a quiet while so "Hey Arushi" can wake her again */
setInterval(() => {
  if (active && state === 'listening' && hasNative() && flag('wake2', false) && Date.now() - lastActivity > 90000) {
    stop('Sleeping. Say “Hey Arushi” to wake me.');
  }
}, 5000);


/* ================================================================ HOME (Jarvis-style) */
const STBY = { idle: 'STANDBY', connecting: 'CONNECTING', listening: 'LISTENING', speaking: 'SPEAKING', error: 'ERROR' };
let pendingAsk = null;
function updateHud(s) {
  $('stbyT').textContent = STBY[s] || 'STANDBY';
  $('agentT').textContent = s === 'idle' ? 'Gemini Live · asleep' : s === 'speaking' ? 'Replying…' : s === 'listening' ? 'Hearing you' : 'Gemini Live';
}
function sendAsk(t) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify({ realtimeInput: { text: t } })); lastActivity = Date.now(); return true; } return false; }
function askArushi(t) {
  if (active && state !== 'connecting') { if (!sendAsk(t)) pendingAsk = t; }
  else { pendingAsk = t; if (!active) start(); }
}

/* greeting + date */
function tickClock() {
  const d = new Date(), h = d.getHours();
  $('gWord').textContent = (h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : h < 21 ? 'Good evening' : 'Good night') + ',';
  $('dNum').textContent = d.getDate();
  $('dMon').textContent = d.toLocaleDateString('en', { month: 'long' });
  $('dWk').textContent = d.toLocaleDateString('en', { weekday: 'long' });
  $('dTm').textContent = d.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' });
  const parts = d.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit', hour12: true }).split(' ');
  $('clkT').textContent = parts[0]; $('clkA').textContent = parts[1] || '';
  $('clkD').textContent = d.toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short' });
}
tickClock(); setInterval(tickClock, 1000);

/* battery */
function showBattery(p, ch) {
  $('bPct').textContent = p + '%'; $('bBar').style.width = p + '%';
  $('bSt').textContent = ch ? 'Charging' : 'Discharging';
  $('bHl').textContent = p >= 60 ? 'Battery good' : p >= 20 ? 'Battery okay' : 'Battery low';
  $('bBar').style.background = p < 20 ? 'linear-gradient(90deg,#ff7a8a,#ff4d6d)' : '';
}
async function updBattery() {
  try {
    if (hasNative()) { const r = await nativeCall('getPhoneStatus', {}); if (r && typeof r.battery === 'number' && r.battery >= 0) { showBattery(r.battery, !!r.charging); return; } }
    if (navigator.getBattery) { const b = await navigator.getBattery(); showBattery(Math.round(b.level * 100), b.charging); }
  } catch (e) { /* ignore */ }
}
updBattery(); setInterval(updBattery, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { updBattery(); tickClock(); } });

/* weather (open-meteo, no key) */
const WX = { 0: 'Clear sky', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Cloudy', 45: 'Foggy', 48: 'Foggy', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle',
  61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 80: 'Rain showers', 81: 'Rain showers', 82: 'Heavy showers', 95: 'Thunderstorm', 96: 'Thunderstorm', 99: 'Thunderstorm' };
function showWx(w) { $('wxT').textContent = w.t + '°C'; $('wxD').textContent = w.d; $('wxF').textContent = 'Feels ' + w.f + '° · ' + (w.c || ''); }
async function updWeather(force) {
  try { const c = JSON.parse(store.get('wx', 'null')); if (c) showWx(c); } catch (e) { /* ignore */ }
  try {
    let lat, lon, name = store.get('city', '');
    if (name) {
      const g = await (await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&name=' + encodeURIComponent(name))).json();
      if (g.results && g.results[0]) { lat = g.results[0].latitude; lon = g.results[0].longitude; name = g.results[0].name; }
    }
    if (lat === undefined) {
      const ip = await (await fetch('https://ipwho.is/')).json();
      if (ip && ip.success) { lat = ip.latitude; lon = ip.longitude; name = ip.city || ''; }
    }
    if (lat === undefined) throw new Error('no location');
    const w = await (await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon + '&current=temperature_2m,apparent_temperature,weather_code&timezone=auto')).json();
    const cur = w.current; const out = { t: Math.round(cur.temperature_2m), f: Math.round(cur.apparent_temperature), d: WX[cur.weather_code] || 'Weather', c: name };
    store.set('wx', JSON.stringify(out)); showWx(out); return out;
  } catch (e) { if (!store.get('wx', '')) { $('wxT').textContent = '--°'; $('wxD').textContent = 'Tap to set city'; $('wxF').textContent = ''; } logErr('weather', e); return null; }
}
async function weatherTool() {
  let w = await updWeather(); if (!w) { try { w = JSON.parse(store.get('wx', 'null')); } catch (e) { w = null; } }
  if (!w) return { success: false, status: 'unavailable', message: 'I could not get the weather. Check internet or set a city in Settings.' };
  return { success: true, status: 'ok', message: (w.c ? w.c + ': ' : '') + w.t + ' degrees Celsius, ' + w.d + ', feels like ' + w.f + '.', temperature: w.t, feelsLike: w.f, condition: w.d, city: w.c };
}
updWeather(); setInterval(updWeather, 20 * 60000);
$('cWx').onclick = () => $('gear').click();

/* journal */
function loadJour() { try { return JSON.parse(store.get('jour', '[]')); } catch (e) { return []; } }
function saveJour(a) { store.set('jour', JSON.stringify(a.slice(-200))); renderJour(); }
function addJournal(t) {
  t = String(t || '').trim().slice(0, 1500);
  if (t.length < 2) return { success: false, status: 'invalid', message: 'Nothing to write.' };
  const a = loadJour(); a.push({ t, d: Date.now() }); saveJour(a);
  return { success: true, status: 'saved', message: 'Journal entry saved.' };
}
function renderJour() {
  const box = $('jList'); box.innerHTML = ''; const a = loadJour();
  if (!a.length) { const e = document.createElement('div'); e.className = 'empty'; e.style.marginTop = '10px'; e.textContent = 'Kono entry nai. Prothom ta likho!'; box.appendChild(e); return; }
  a.slice().reverse().forEach((x) => {
    const r = document.createElement('div'); r.className = 'jr';
    const d = document.createElement('small'); d.textContent = new Date(x.d).toLocaleString('en', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const p = document.createElement('div'); p.textContent = x.t;
    const b = document.createElement('button'); b.textContent = '×'; b.setAttribute('aria-label', 'Delete');
    b.onclick = () => saveJour(loadJour().filter((y) => y.d !== x.d));
    r.appendChild(d); r.appendChild(p); r.appendChild(b); box.appendChild(r);
  });
}
$('jSave').onclick = () => { const r = addJournal($('jIn').value); if (r.success) $('jIn').value = ''; };
renderJour();
$('memAdd').onclick = () => { const r = addMemory($('memIn').value); if (r.success) $('memIn').value = ''; else $('memIn').placeholder = r.message; };
$('memClear2').onclick = () => saveMemList([]);

/* pages + navigation */
function setNav(id) { document.querySelectorAll('.nv').forEach((n) => n.classList.toggle('on', n.id === id)); }
function closePages() { document.querySelectorAll('.pg').forEach((p) => p.classList.remove('open')); setNav('nHome'); }
function openPage(id, nav) { closePages(); $(id).classList.add('open'); setNav(nav); if (id === 'pgMem') renderMem(); }
document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = closePages; });
document.querySelectorAll('.pg').forEach((p) => p.addEventListener('click', (e) => { if (e.target === p) closePages(); }));
$('nYaad').onclick = () => openPage('pgMem', 'nYaad');
$('pJour').onclick = () => openPage('pgJour', 'nHome');
$('nMic').onclick = () => $('orb').click();
$('nHome').onclick = closePages;
$('nScan').onclick = () => { closePages(); askArushi('Boss wants a screen scan. Use readScreen now and briefly tell Boss what is on the screen.'); };
$('menuBtn').onclick = () => $('gear').click();
$('bell').onclick = () => setSub('Kono notun notification nai, Boss.');
updateHud('idle');


/* ================================================================ LOOKS (avatar style, colour, size) */
const THEMES = {
  maya:   { light: true, c1: '#5b8def', c2: '#3b82f6', c3: '#1d4ed8', glow: 'rgba(80,140,255,.45)', a: '#e3ebfa', b: '#cddaf2', c: '#eaf0fc' },
  cyan:   { c1: '#8fe9ff', c2: '#2fa8ff', c3: '#0a2a7a', glow: 'rgba(60,170,255,.5)',  a: '#071448', b: '#0b2080', c: '#050c33' },
  pink:   { c1: '#ffc2e0', c2: '#ff5fa8', c3: '#7a1a4a', glow: 'rgba(255,95,168,.5)',  a: '#2a0a2e', b: '#5a1a5e', c: '#160520' },
  purple: { c1: '#d6b8ff', c2: '#8b5cf6', c3: '#3a1a7a', glow: 'rgba(139,92,246,.5)',  a: '#140a3e', b: '#2e1a7e', c: '#0a0526' },
  green:  { c1: '#9dffd0', c2: '#22c58b', c3: '#0a5a3a', glow: 'rgba(34,197,139,.5)',  a: '#05261f', b: '#0a4a3a', c: '#03140f' },
  gold:   { c1: '#ffe6a3', c2: '#f5a623', c3: '#7a4a0a', glow: 'rgba(245,166,35,.5)',  a: '#2a1a05', b: '#4a3008', c: '#150c02' }
};
let fullOk = false;
(function probeFull() { const im = new Image(); im.onload = () => { fullOk = true; $('fullImg').src = 'arushi_full.png'; applyLooks(); }; im.src = 'arushi_full.png'; })();
(function motes() {
  const st = $('stage'); if (!st) return;
  for (let i = 0; i < 12; i++) {
    const m = document.createElement('i'); m.className = 'mote';
    m.style.setProperty('--x', (14 + Math.random() * 72).toFixed(0) + '%'); m.style.setProperty('--d', (5 + Math.random() * 5).toFixed(1) + 's');
    m.style.setProperty('--dl', (-Math.random() * 8).toFixed(1) + 's'); m.style.setProperty('--dx', (Math.random() * 40 - 20).toFixed(0) + 'px');
    st.appendChild(m);
  }
})();
function applyLooks() {
  const raw = store.get('avStyle', 'bust'); const st = raw === 'full' ? 'full' : raw === 'portrait' ? 'portrait' : 'bust';
  const eff = st === 'full' && !fullOk ? 'bust' : st;
  const th = THEMES[store.get('theme', 'maya')] || THEMES.maya;
  const size = Math.min(125, Math.max(70, parseInt(store.get('avSize', '100'), 10) || 100)) / 100;
  const r = document.documentElement.style;
  r.setProperty('--c1', th.c1); r.setProperty('--c2', th.c2); r.setProperty('--c3', th.c3); r.setProperty('--glow', th.glow);
  r.setProperty('--bgA', th.a); r.setProperty('--bgB', th.b); r.setProperty('--bgC', th.c); r.setProperty('--avs', size);
  document.body.classList.remove('full'); document.body.classList.toggle('light', !!th.light);
  document.body.classList.toggle('bust', eff === 'bust');
  document.body.classList.toggle('fullimg', eff === 'full');
  const rig = $('rig'), imgs = $('headImgs'), port = eff === 'portrait';
  if (rig) { rig.setAttribute('viewBox', port ? '0 0 512 512' : '-20 0 552 520'); rig.setAttribute('preserveAspectRatio', port ? 'xMidYMid slice' : 'xMidYMid meet'); }
  if (imgs) { if (port) imgs.removeAttribute('mask'); else imgs.setAttribute('mask', 'url(#bustMask)'); }
  $('avStyle').value = st; $('theme').value = store.get('theme', 'maya'); $('avSize').value = Math.round(size * 100);
  $('avSizeV').textContent = Math.round(size * 100) + '%';
}
$('avStyle').onchange = () => { store.set('avStyle', $('avStyle').value); applyLooks(); if ($('avStyle').value === 'full' && !fullOk) setSub('Full body: transparent PNG ta assets/arushi_full.png nam e rakho.'); };
$('theme').onchange = () => { store.set('theme', $('theme').value); applyLooks(); };
$('avSize').oninput = () => { store.set('avSize', $('avSize').value); applyLooks(); };
applyLooks();

/* ================================================================ ALARMS / REMINDERS / NOTIFICATIONS */
function parseWhen(a) {
  const now = new Date();
  if (a.inMinutes) return new Date(now.getTime() + Number(a.inMinutes) * 60000);
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(a.time || '').trim());
  if (!m) return null;
  const h = +m[1], mi = +m[2];
  if (h > 23 || mi > 59) return null;
  let d;
  if (a.date && /^\d{4}-\d{2}-\d{2}$/.test(String(a.date))) { const p = String(a.date).split('-').map(Number); d = new Date(p[0], p[1] - 1, p[2], h, mi, 0, 0); }
  else { d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, mi, 0, 0); if (d <= now) d.setDate(d.getDate() + 1); }
  return d;
}
function whenText(d) { return d.toLocaleString('en', { weekday: 'long', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }); }
function ago(ts) {
  const m = Math.max(0, Math.round((Date.now() - ts) / 60000));
  return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago';
}
async function alarmTool(kind, a) {
  if (!hasNative()) return { success: false, status: 'unsupported', message: 'Alarms and reminders work only inside the Android app.' };
  const d = parseWhen(a);
  if (!d) return { success: false, status: 'invalid', message: 'I need a time like 07:00 (24-hour).' };
  if (d.getTime() <= Date.now() + 5000) return { success: false, status: 'past', message: 'That time has already passed. Ask Boss for a future time.' };
  const label = String(a.label || a.text || (kind === 'alarm' ? 'Alarm' : 'Reminder')).slice(0, 100);
  if (kind === 'alarm' && d.getTime() - Date.now() <= 23 * 3600 * 1000) {
    const r = await nativeCall('setSystemAlarm', { hour: d.getHours(), minute: d.getMinutes(), label });
    if (r && r.success) { refreshAlerts(); return { success: true, status: 'set', message: 'Alarm set in the clock app for ' + whenText(d) + '.' }; }
  }
  const r2 = await nativeCall('scheduleReminder', { ts: d.getTime(), text: label, kind });
  refreshAlerts();
  if (r2 && r2.success) return { success: true, status: 'set', message: (kind === 'alarm' ? 'Alarm' : 'Reminder') + ' set for ' + whenText(d) + '.' };
  return { success: false, status: 'failed', message: 'Could not schedule it.' };
}
async function timerTool(a) {
  if (!hasNative()) return { success: false, status: 'unsupported', message: 'Timers work only inside the Android app.' };
  const secs = Math.max(1, Math.round(Number(a.seconds) || 60));
  const r = await nativeCall('setTimer', { seconds: secs, label: String(a.label || 'Timer').slice(0, 60) });
  const mm = Math.floor(secs / 60), ss = secs % 60;
  return r && r.success ? { success: true, status: 'set', message: 'Timer started for ' + (mm ? mm + ' min ' : '') + (ss ? ss + ' sec' : '') + '.' } : { success: false, status: 'failed', message: (r && r.message) || 'Could not start the timer.' };
}
async function listRemTool() {
  if (!hasNative()) return { success: false, status: 'unsupported', message: 'Only inside the Android app.' };
  const r = await nativeCall('listReminders', {});
  const items = (r && r.items) || [];
  if (!items.length) return { success: true, status: 'empty', message: 'No reminders or alarms are scheduled by Arushi.' };
  return { success: true, status: 'ok', message: items.map((x) => (x.kind === 'alarm' ? 'Alarm' : 'Reminder') + ' "' + x.text + '" at ' + whenText(new Date(x.ts))).join('\n') };
}
async function notifTool() {
  if (!hasNative()) return { success: false, status: 'unsupported', message: 'Only inside the Android app.' };
  const r = await nativeCall('getNotifications', {});
  if (!r || !r.success) return { success: false, status: 'failed', message: 'Could not read notifications.' };
  if (!r.access) return { success: false, status: 'no_access', message: 'Notification access is off. Tell Boss and offer to open the settings with openNotificationAccess.' };
  const items = (r.items || []).slice(0, 12);
  markSeen();
  if (!items.length) return { success: true, status: 'empty', message: 'There are no recent notifications.' };
  return { success: true, status: 'ok', count: items.length,
    message: items.map((x) => (x.kind === 'call' ? '[call] ' : x.kind === 'message' ? '[message] ' : '') + x.app + ': ' + x.title + (x.text ? ' - ' + x.text : '') + ' (' + ago(x.ts) + ')').join('\n') };
}

let notifCache = [];
function markSeen() { store.set('notifSeen', String(Date.now())); updBadge(); }
function updBadge() {
  const seen = parseInt(store.get('notifSeen', '0'), 10) || 0;
  const n = notifCache.filter((x) => x.ts > seen).length;
  const b = $('bellB'); b.textContent = n > 9 ? '9+' : String(n); b.classList.toggle('on', n > 0);
}
function mkItem(icon, head, body, right, onDel) {
  const d = document.createElement('div'); d.className = 'it';
  const i = document.createElement('div'); i.className = 'ic'; i.textContent = icon;
  const t = document.createElement('div'); t.className = 'tx';
  const b = document.createElement('b'); b.textContent = head; const s = document.createElement('span'); s.textContent = body;
  t.appendChild(b); t.appendChild(s);
  const r = document.createElement('small'); r.textContent = right || '';
  d.appendChild(i); d.appendChild(t); d.appendChild(r);
  if (onDel) { const x = document.createElement('button'); x.textContent = '×'; x.setAttribute('aria-label', 'Delete'); x.onclick = onDel; d.appendChild(x); }
  return d;
}
function renderNotifs(items) {
  const box = $('nList'); box.innerHTML = '';
  if (!items.length) { const e = document.createElement('div'); e.className = 'empty'; e.style.marginTop = '8px'; e.textContent = hasNative() ? 'Kono notification nai.' : 'Notification sudhu Android app e kaj kore.'; box.appendChild(e); return; }
  items.slice(0, 30).forEach((x) => box.appendChild(mkItem(x.kind === 'call' ? '📞' : x.kind === 'message' ? '💬' : '🔔', x.app + (x.title ? ' · ' + x.title : ''), x.text || '', ago(x.ts))));
}
function renderRems(items) {
  const box = $('remList'); box.innerHTML = '';
  if (!items.length) { const e = document.createElement('div'); e.className = 'empty'; e.textContent = 'Kono reminder ba alarm nai.'; box.appendChild(e); return; }
  items.slice().sort((a, b) => a.ts - b.ts).forEach((x) => box.appendChild(mkItem(x.kind === 'alarm' ? '⏰' : '🔔', x.text, whenText(new Date(x.ts)), '', async () => { await nativeCall('cancelReminder', { id: x.id }); refreshAlerts(); })));
}
async function refreshAlerts() {
  if (!hasNative()) { $('nAccess').style.display = 'none'; renderNotifs([]); renderRems([]); return; }
  try {
    const r = await nativeCall('getNotifications', {});
    if (r && r.success) { notifCache = r.items || []; $('nAccess').style.display = r.access ? 'none' : 'block'; renderNotifs(notifCache); updBadge(); }
    const q = await nativeCall('listReminders', {});
    if (q && q.success) renderRems(q.items || []);
  } catch (e) { logErr('alerts', e); }
}
function localDT(d) { const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()); }
$('bell').onclick = () => {
  const n = new Date(); n.setHours(n.getHours() + 1, 0, 0, 0); if (!$('remAt').value) $('remAt').value = localDT(n);
  openPage('pgAlerts', 'nHome'); refreshAlerts(); markSeen();
};
$('nAccessBtn').onclick = () => nativeCall('openNotifAccess', {});
$('nClear').onclick = async () => { await nativeCall('clearNotifications', {}); notifCache = []; renderNotifs([]); updBadge(); };
async function addFromForm(kind) {
  const v = $('remAt').value; if (!v) { setSub('Shomoy ta select koro.'); return; }
  const r = await alarmTool(kind, { time: v.slice(11, 16), date: v.slice(0, 10), text: $('remText').value.trim() || (kind === 'alarm' ? 'Alarm' : 'Reminder'), label: $('remText').value.trim() || (kind === 'alarm' ? 'Alarm' : 'Reminder') });
  setSub(r.message); if (r.success) $('remText').value = '';
}
$('remAdd').onclick = () => addFromForm('reminder');
$('alarmAdd').onclick = () => addFromForm('alarm');
if (hasNative()) { refreshAlerts(); setInterval(() => { if (!document.hidden) refreshAlerts(); }, 20000); }
else renderRems([]);


/* ================================================================ MAYA-STYLE UI: emotes, chat, mood, input */
const GREET = /\b(hello|hi+|hey|hola|namaste|namaskar|nomoshkar|assalamu|salam|good (morning|afternoon|evening|night)|bye|tata|khoda hafez|allah hafez)\b|হ্যালো|হাই|নমস্কার|সালাম|বাই|টাটা/i;
let curIn = '', curOut = '', lastWave = 0, emoteTimer = null, emoteKind = null;
let chatLog = []; try { chatLog = JSON.parse(store.get('chat', '[]')); } catch (e) { chatLog = []; }

const MOODS = { idle: ['Shanto', 'Neend asche'], connecting: ['Jagchhi', 'Ektu opekkha'], listening: ['Shunchhi', 'Bolo Boss'], speaking: ['Bolchhi', 'Shono ekhon'], error: ['Chinta', 'Kichu gondogol'],
  wave: ['Khushi', 'Hello!'], angry: ['Raag', 'Hmph!'], happy: ['Pyaar', 'Sab bhalo'], shy: ['Lojja', 'Dhat!'] };
function setMood(k) { const m = MOODS[k] || MOODS.idle; $('moodT').textContent = m[0]; $('moodD').textContent = m[1]; }

function doEmote(name) {
  const cls = { wave: 'wave', angry: 'angry', shy: 'shy', happy: 'laugh', laugh: 'laugh' }[name];
  if (!cls) return;
  const b = document.body;
  ['wave', 'angry', 'shy'].forEach((c) => b.classList.remove(c));
  clearTimeout(emoteTimer);
  const ms = { wave: 2900, angry: 4200, shy: 3200, laugh: 2200 }[cls];
  if (cls === 'laugh') laugh(ms); else b.classList.add(cls);
  emoteKind = name === 'laugh' ? 'happy' : name; setMood(emoteKind);
  emoteTimer = setTimeout(() => { b.classList.remove(cls); emoteKind = null; setMood(state); }, ms);
}

/* chat */
function chatPush(role, text) {
  text = String(text || '').trim(); if (!text) return;
  chatLog.push({ r: role, t: text, d: Date.now() }); chatLog = chatLog.slice(-80);
  store.set('chat', JSON.stringify(chatLog)); renderChat();
}
function renderChat() {
  const box = $('chatList'); if (!box) return; box.innerHTML = '';
  if (!chatLog.length) { const e = document.createElement('div'); e.className = 'empty'; e.textContent = 'Ekhono kono kotha nai. Likhe ba bolo, shuru koro!'; box.appendChild(e); return; }
  chatLog.forEach((m) => {
    const d = document.createElement('div'); d.className = 'bub ' + (m.r === 'u' ? 'u' : 'a'); d.textContent = m.t;
    const t = document.createElement('small'); t.textContent = new Date(m.d).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' }); d.appendChild(t); box.appendChild(d);
  });
  const sh = $('pgChat').firstElementChild; if (sh) sh.scrollTop = sh.scrollHeight;
}
function sendText(inp) {
  const t = inp.value.trim(); if (!t) return; inp.value = '';
  chatPush('u', t); if (GREET.test(t)) doEmote('wave');
  askArushi(t);
}
$('askSend').onclick = () => sendText($('askIn'));
$('askIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendText($('askIn')); });
$('chatSend').onclick = () => sendText($('chatIn'));
$('chatIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendText($('chatIn')); });
$('chatClear').onclick = () => { chatLog = []; store.set('chat', '[]'); renderChat(); };
$('askAttach').onclick = () => $('nScan').click();
$('nChat').onclick = () => { openPage('pgChat', 'nChat'); renderChat(); };
renderChat();

/* pills */
$('pBolo').onclick = () => askArushi('Boss wants to listen to music. Ask what song or mood, then play it with the YouTube tool.');
$('pYaad').onclick = () => askArushi('Boss wants to study. Ask which subject or topic, then help step by step in a clear and friendly way.');

/* battery chip + mood follow state */
showBattery = function (p, ch) { $('chipBatT').textContent = p + '%'; };
const _uh = updateHud;
updateHud = function (s) { _uh(s); $('nMic').classList.toggle('live', s !== 'idle'); if (!emoteKind) setMood(s); };
$('nMic').classList.toggle('live', state !== 'idle'); setMood(state);

window.addEventListener('beforeunload', () => stop());
renderMem(); syncPrefs(); setState('idle', '');
