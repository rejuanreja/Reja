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
function buildInstruction() { return BASE_INSTRUCTION + ' ' + (LANG_RULES[store.get('lang', 'auto')] || LANG_RULES.auto) + memoryBlock() + nowBlock(); }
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
  if (s === 'listening' && prev === 'connecting') setTimeout(() => laugh(1800), 500);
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
      tools: buildTools()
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
$('pYaad').onclick = () => openPage('pgMem', 'nYaad'); $('nYaad').onclick = () => openPage('pgMem', 'nYaad');
$('pJour').onclick = () => openPage('pgJour', 'nHome');
$('pBolo').onclick = () => $('orb').click(); $('nMic').onclick = () => $('orb').click();
$('nHome').onclick = closePages;
$('nScan').onclick = () => { closePages(); askArushi('Boss wants a screen scan. Use readScreen now and briefly tell Boss what is on the screen.'); };
$('nSet').onclick = () => $('gear').click(); $('menuBtn').onclick = () => $('gear').click();
$('bell').onclick = () => setSub('Kono notun notification nai, Boss.');
updateHud('idle');

window.addEventListener('beforeunload', () => stop());
renderMem(); syncPrefs(); setState('idle', '');
