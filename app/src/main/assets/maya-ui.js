'use strict';
/* Maya-style UI layer: character emotions, cards, chat sheet, text input.
   app.js calls window.MayaUI.* hooks; nothing here talks to Gemini except sendText(). */
(function () {
  const $ = (id) => document.getElementById(id);
  const B = document.body;
  let emoTimer = null, gTimer = null, pendingEmo = null, firstTurn = false;

  /* ---------------- little helpers ---------------- */
  let toastT = null;
  function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 2200); }

  /* ---------------- greeting, date, battery, weather ---------------- */
  function greet() {
    const h = new Date().getHours();
    $('hi').textContent = h < 5 ? 'Good night,' : h < 12 ? 'Good morning,' : h < 17 ? 'Good afternoon,' : h < 21 ? 'Good evening,' : 'Good night,';
    const d = new Date();
    $('dN').textContent = d.getDate();
    $('dD').textContent = d.toLocaleDateString('en-US', { weekday: 'short' }) + ', ' + d.toLocaleDateString('en-US', { month: 'short' });
  }
  greet(); setInterval(greet, 60000);

  async function energy() {
    try {
      if (typeof hasNative === 'function' && hasNative()) {
        const r = await nativeCall('getPhoneStatus', {});
        if (r && typeof r.battery === 'number' && r.battery >= 0) { $('enVal').textContent = r.battery + '%'; return; }
      } else if (navigator.getBattery) {
        const b = await navigator.getBattery(); $('enVal').textContent = Math.round(b.level * 100) + '%'; return;
      }
    } catch (e) {}
  }
  energy(); setInterval(energy, 120000);

  async function weather() {
    try {
      const cached = JSON.parse(localStorage.getItem('maya.wx') || 'null');
      if (cached && Date.now() - cached.t < 30 * 60000) { showWx(cached); return; }
      const c = new AbortController(); setTimeout(() => c.abort(), 7000);
      const r = await fetch('https://wttr.in/?format=j1', { signal: c.signal });
      const j = await r.json(); const cur = j.current_condition[0];
      const w = { t: Date.now(), temp: cur.temp_C, desc: cur.weatherDesc[0].value, hum: cur.humidity };
      localStorage.setItem('maya.wx', JSON.stringify(w)); showWx(w);
    } catch (e) { $('wT').textContent = '--°'; $('wD').textContent = 'Tap karke poochho'; }
  }
  function showWx(w) { $('wT').textContent = w.temp + '°'; $('wD').textContent = w.desc + ' · ' + w.hum + '%'; }
  weather();

  /* ---------------- emotions ---------------- */
  const MOOD = {
    idle: ['Pyaar', 'Sab badhiya'], connecting: ['Taiyaar', 'Jaag rahi hu'], listening: ['Dhyan', 'Sun rahi hu'],
    speaking: ['Khush', 'Baatein chalu'], error: ['Pareshan', 'Kuch gadbad'],
    angry: ['Gussa', 'Mat chhedo!'], laugh: ['Hasi', 'Hehe~'], shy: ['Sharm', 'Aww Boss'], sad: ['Udaas', 'Dil dukha'],
    wave: ['Hii!', 'Hello Boss'], happy: ['Khush', 'Maza aa gaya']
  };
  function curState() { return B.dataset.state || 'idle'; }
  function face() {
    const e = B.dataset.emo, s = curState();
    if (e === 'laugh' || B.classList.contains('laugh')) return 'laugh';
    if (s === 'speaking') return 'talk';
    if (e === 'angry') return 'angry';
    if (e === 'sad' || s === 'error') return 'sad';
    if (e === 'shy') return 'o';
    if (s === 'listening') return 'o';
    return 'smile';
  }
  function refresh() {
    B.dataset.face = face();
    const e = B.dataset.emo;
    const m = (e && e !== 'none' && MOOD[e]) || MOOD[curState()] || MOOD.idle;
    $('mT').textContent = m[0]; $('mD').textContent = m[1];
  }
  function emo(name, ms) {
    clearTimeout(emoTimer); B.dataset.emo = name;
    if (name !== 'none') emoTimer = setTimeout(() => { B.dataset.emo = 'none'; refresh(); }, ms || 2800);
    refresh();
  }
  // keep the mouth in sync when app.js toggles the old "laugh" class
  new MutationObserver(refresh).observe(B, { attributes: true, attributeFilter: ['class'] });

  const RX = {
    wave: /\b(hi+|hii+|hello|hey|heya|namaste|namaskar|salam|assalam\w*|good\s*(morning|afternoon|evening|night)|bye|goodbye|tata)\b|হ্যালো|হাই|হেলো|নমস্কার|নমস্তে|শুভ|বিদায়|হैलो|हेलो|हाय|नमस्ते|सलाम|अलविदा/i,
    angry: /\b(gussa|gusse|naraz|naraaz|angry|mad at|rag(e|i)|pagal|bewakoof|chup|shut up|mat chhedo|irritat\w*)\b|রাগ|রেগে|পাগল|বোকা|চুপ|গুস্সা|गुस्सा|नाराज|पागल|बेवकूफ|चुप/i,
    laugh: /\b(haha+|hehe+|hihi+|lol|lmao|funny|mazak|joke)\b|হা\s?হা|হিহি|হাসি|হাসছ|হাস্যকর|হাহা|हाहा|हा हा|हंस|मज़ाक|मजाक/i,
    sad: /\b(sorry|sad|dukh|dukhi|udaas|maaf|cry|crying|rona|miss you)\b|দুঃখ|দুখ|কষ্ট|কান্না|ক্ষমা|মাফ|দুঃখিত|दुख|उदास|माफ|रोना|दुखी/i,
    shy: /\b(sharm|sharma|lajja|blush|cute|pyaar|pyar|love you|love|i like you|sweet|pretty|beautiful|sundar)\b|লজ্জা|শরম|ভালোবাস\w*|প্রেম|সুন্দর|মিষ্টি|शर्म|प्यार|प्रेम|सुंदर|खूबसूरत/i
  };
  function detect(t) {
    for (const k of ['angry', 'laugh', 'sad', 'shy', 'wave']) if (RX[k].test(t)) return k;
    return null;
  }

  /* ---------------- hand gestures while talking ---------------- */
  function startGestures() {
    stopGestures();
    const tick = () => { B.dataset.g = Math.random() < 0.3 ? '' : (Math.random() < 0.5 ? 'a' : 'b'); gTimer = setTimeout(tick, 1800 + Math.random() * 2600); };
    gTimer = setTimeout(tick, 900);
  }
  function stopGestures() { clearTimeout(gTimer); B.dataset.g = ''; }

  /* ---------------- chat log (kept in memory only) ---------------- */
  const log = []; // {who, text, open}
  function addChat(who, text) {
    const last = log[log.length - 1];
    if (last && last.who === who && last.open) last.text += text; else log.push({ who, text, open: true });
    if (log.length > 60) log.shift();
    renderChat();
  }
  function closeTurn() { const l = log[log.length - 1]; if (l) l.open = false; }
  function renderChat() {
    const box = $('chatList'); if (!box) return; box.innerHTML = '';
    if (!log.length) { const e = document.createElement('div'); e.className = 'empty'; e.textContent = 'Abhi koi chat nahi. Bolo ya neeche type karo.'; box.appendChild(e); return; }
    log.forEach((m) => { const d = document.createElement('div'); d.className = 'bub ' + m.who; d.textContent = m.text.trim(); box.appendChild(d); });
    box.scrollTop = box.scrollHeight;
  }
  renderChat();

  /* ---------------- text to Arushi ---------------- */
  function sendText(raw) {
    const t = (raw || '').trim(); if (!t) return;
    addChat('user', t); closeTurn();
    const e = detect(t); if (e === 'wave') pendingEmo = 'wave';
    const go = () => { try { ws.send(JSON.stringify({ realtimeInput: { text: t } })); } catch (err) { toast('Bhej nahi paayi'); } };
    if (ws && ws.readyState === 1 && setupDone) { go(); return; }
    if (!active) start();
    let n = 0;
    const iv = setInterval(() => {
      if (ws && ws.readyState === 1 && setupDone) { clearInterval(iv); setTimeout(go, 350); }
      else if (++n > 60 || (!active && n > 4)) { clearInterval(iv); }
    }, 500);
  }

  /* ---------------- hooks used by app.js ---------------- */
  window.MayaUI = {
    onState(s, prev) {
      if (s === 'connecting') firstTurn = true;
      if (s === 'speaking' && prev !== 'speaking') {
        startGestures();
        if (pendingEmo) { emo(pendingEmo, pendingEmo === 'wave' ? 3600 : 3000); pendingEmo = null; firstTurn = false; }
        else if (firstTurn) { firstTurn = false; emo('wave', 3600); }
      }
      if (s !== 'speaking') { stopGestures(); closeTurn(); }
      if (s === 'idle' || s === 'error') pendingEmo = null;
      refresh();
    },
    heard(text, who) {
      if (!text) return;
      addChat(who === 'user' ? 'user' : 'maya', text);
      const e = detect(text);
      if (!e) return;
      if (who === 'user') { if (e === 'wave' || curState() !== 'speaking') pendingEmo = e; }
      else emo(e, e === 'angry' ? 4600 : e === 'wave' ? 3600 : 3200);
    },
    turnEnd() { closeTurn(); }
  };

  /* ---------------- buttons ---------------- */
  function openMem() { $('gear').click(); setTimeout(() => { const m = $('memList'); if (m) m.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 120); }
  $('bell').onclick = () => { $('bell').classList.add('seen'); toast($('hint').textContent || 'Arushi se kuch bhi poochho!'); };
  $('attach').onclick = () => toast('Attach jaldi aa raha hai');
  $('send').onclick = () => { const i = $('msg'); const v = i.value; i.value = ''; sendText(v); };
  $('msg').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('send').click(); } });
  document.querySelectorAll('.pill').forEach((p) => { p.onclick = () => sendText(p.dataset.ask); });
  $('cWeather').onclick = () => sendText('Mere yahan ka mausam kaisa hai?');
  $('cDate').onclick = () => sendText('Aaj ki date aur din kya hai?');
  $('cMood').onclick = () => { emo(['shy', 'laugh', 'happy'][Math.floor(Math.random() * 3)], 3200); };
  $('nHome').onclick = () => { $('chat').classList.remove('open'); $('panel').classList.remove('open'); };
  $('nScan').onclick = () => sendText('Mere phone ki screen par kya hai? readScreen use karke batao.');
  $('nMem').onclick = openMem;
  $('nChat').onclick = () => { $('chat').classList.add('open'); renderChat(); };
  $('chatClose').onclick = () => $('chat').classList.remove('open');
  $('girl').onclick = () => { const r = ['laugh', 'shy', 'happy', 'wave']; emo(r[Math.floor(Math.random() * r.length)], 2800); };

  refresh();
})();
