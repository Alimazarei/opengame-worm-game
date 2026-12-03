'use strict';
/*
 * «مارمولک عاشق» — نسخهٔ موبایل (PWA) بازی گیم‌جم OpenGame
 *
 * کپی نسخهٔ دسکتاپ (game/) با سازگاری لمسی: درگ با انگشت برای ناز،
 * تپ برای بوس، درگ توت‌فرنگی با لمس. سرعت ناز بر حسب پیکسل CSS سنجیده
 * می‌شود تا حس بازی روی هر صفحه‌ای مثل دسکتاپ باشد. دنیای منطقی در
 * حالت عمودی باریک‌تر و بلندتر است تا مارمولک بزرگ و در مرکز بماند.
 * قابل نصب (manifest + service worker) و کاملاً آفلاین.
 *
 * مکانیک (همان نسخهٔ دسکتاپ):
 *  - ناز با درگ روی بدن مارمولک + پنجرهٔ سرعت طلایی (۱۵۰–۵۶۰ پیکسل CSS/ثانیه)
 *  - سه متر: عشق، حوصله، ناراحتی
 *  - برگشتن سر + پنجرهٔ کوتاه بوس (تپ روی لب)
 *  - گریه و قهر؛ سه قهر پیاپی = مارمولک می‌رود (پایان بد + شروع دوباره)
 *  - مرحلهٔ ۱ (آشنایی) کامل + پیشرفت به مرحلهٔ ۲ (دوستی)
 *  - رویداد پروانه و توت‌فرنگی، اسم مارمولک
 */

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');

// ---------- DOM ----------
const els = {
  loveBar: $('loveBar'), loveNum: $('loveNum'),
  patienceBar: $('patienceBar'), patienceNum: $('patienceNum'),
  upsetBar: $('upsetBar'), upsetNum: $('upsetNum'),
  stageBadge: $('stageBadge'), status: $('status'), hint: $('hint'),
  kissTimer: $('kissTimer'), kissFill: $('kissFill'),
  startOverlay: $('startOverlay'), endOverlay: $('endOverlay'),
  nameInput: $('nameInput'), startBtn: $('startBtn'),
  restartBtn: $('restartBtn'), endText: $('endText'), toast: $('toast'),
};

// ---------- ثابت‌ها ----------
let LW = 900, LH = 560;                   // مختصات منطقی صحنه (در حالت عمودی: ۵۶۰×۸۰۰)
const GOLDEN_MIN = 150, GOLDEN_MAX = 560; // پنجرهٔ سرعت طلایی (پیکسل CSS/ثانیه)
const LOVE_KISS_TRIGGER = 70;              // عشق لازم برای باز شدن پنجرهٔ بوس
const KISS_COOLDOWN = 3.0;                 // ثانیه مکث بین دو پنجرهٔ بوس
const SULK_TIME = 2.2;                     // مدت قهر (ثانیه)
const BERRY_RADIUS = 13;                   // شعاع توت‌فرنگی (~۲۶ پیکسل قطر)
const BERRY_FALL_SPEED = 72;               // سرعت افتادن توت‌فرنگی (واحد منطقی/ثانیه)
const BERRY_KISS_BONUS = 1.5;              // افزایش مدت پنجرهٔ بوس بعدی پس از خوردن توت‌فرنگی
const STAGES = [
  null,
  { name: 'آشنایی', kissWindow: 3.0, moodiness: 1.0 },
  { name: 'دوستی', kissWindow: 2.0, moodiness: 1.35 },
];

// ---------- اسپرایت‌های مارمولک ----------
// لنگرها کسری از پهنای/ارتفاع اسپرایت‌اند (از روی خود اسپرایت‌ها اندازه‌گیری شده).
const SPRITE_DEFS = {
  back:     { src: 'assets/back.png',     head: [0.365, 0.180], mouth: [0.365, 0.220] },
  turn:     { src: 'assets/turn.png',     head: [0.330, 0.190], mouth: [0.200, 0.315] },
  front:    { src: 'assets/front.png',    head: [0.565, 0.180], mouth: [0.560, 0.278] },
  shy:      { src: 'assets/shy.png',      head: [0.705, 0.188], mouth: [0.765, 0.305] },
  side:     { src: 'assets/side.png',     head: [0.722, 0.175], mouth: [0.915, 0.268] },
  sitting:  { src: 'assets/sitting.png',  head: [0.412, 0.214], mouth: [0.368, 0.374] },
  kissblow: { src: 'assets/kissblow.png', head: [0.374, 0.198], mouth: [0.202, 0.276] },
  heart:    { src: 'assets/heart.png',    head: [0.602, 0.202], mouth: [0.603, 0.324] },
  sulk:     { src: 'assets/sulk.png',     head: [0.720, 0.195], mouth: [0.835, 0.338] },
  bliss:    { src: 'assets/bliss.png',    head: [0.590, 0.190], mouth: [0.650, 0.275] },
  kiss:     { src: 'assets/kiss.png',     head: [0.300, 0.210], mouth: [0.176, 0.347] },
  joy:      { src: 'assets/joy.png',      head: [0.500, 0.180], mouth: [0.452, 0.272] },
};
const SPRITES = {};
let spritesSettled = 0;
for (const k in SPRITE_DEFS) {
  const img = new Image();
  img.onload = img.onerror = () => {
    spritesSettled += 1;
    if (spritesSettled >= Object.keys(SPRITE_DEFS).length) document.body.dataset.sprites = '1';
  };
  img.src = SPRITE_DEFS[k].src;
  SPRITES[k] = img;
}
const SPRITE_H = 360; // ارتفاع منطقی اسپرایت ایستاده (اسپرایت‌ها ~۶۰۰ پیکسل‌اند)

// ---------- وضعیت ----------
let S = null;
let lastDt = 0.016;

function freshState(name) {
  return {
    name: name || 'مارمولک',
    state: 'menu',            // menu | playing | sulking | leaving | ended
    time: 0,
    stage: 1,
    love: 0, patience: 80, upset: 0,
    sulkStreak: 0,
    kissWindow: null,         // { until, duration }
    lastKissAt: -10,
    sulkUntil: 0,
    leaveT: 0,
    petting: false,
    activePointerId: null,    // فقط یک انگشت فعال (لمس دوم نادیده گرفته می‌شود)
    pointer: { x: 0, y: 0, onBody: false, seg: -1 },
    speed: 0,                 // سرعت هموارشدهٔ نشانگر
    lastPointer: null,
    lastMoveAt: 0,
    favSeg: 3,                // نقطهٔ محبوب فعلی (۱=دم … ۵=سر)
    favTimer: 14,
    butterfly: { active: false, fleeing: false, x: 0, y: 140, dir: 1, flap: 0, nextIn: 12 },
    berry: { active: false, dragging: false, x: 0, y: 0, r: BERRY_RADIUS, nextIn: 20 },
    kissBonus: 0,
    particles: [],
    headTurn: 0,              // 0 = پشت به بیننده، 1 = رو به بیننده
    nextBeat: 0,
    toastUntil: 0,
    heartsSpawnAcc: 0,
    // اسپرایت‌ها
    spriteKey: 'back',
    curLayers: null, prevLayers: null, renderLayers: null, fadeT: 1,
    blissBlend: 0,
    joyUntil: 0, kissblowUntil: 0,
    sideFlip: false,
  };
}

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

// ---------- صدا (WebAudio — همه سنتزشده، بدون فایل) ----------
let actx = null;
function ensureAudio() {
  if (!actx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) actx = new AC();
  }
  if (actx && actx.state === 'suspended') actx.resume();
}
function tone(freq0, freq1, dur, vol, type) {
  if (!actx) return;
  const t = actx.currentTime;
  const o = actx.createOscillator();
  const g = actx.createGain();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(freq0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, freq1), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(actx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}
function thump() {            // تپش قلب: لاب-داب
  tone(68, 42, 0.16, 0.5, 'sine');
  setTimeout(() => tone(58, 38, 0.14, 0.35, 'sine'), 130);
}
function kissSound() {
  tone(700, 180, 0.12, 0.35, 'sine');
  setTimeout(() => tone(880, 990, 0.09, 0.2, 'sine'), 90);
}
function crySound() { tone(420, 190, 0.55, 0.22, 'sine'); }
function eatSound() {
  tone(480, 640, 0.09, 0.25, 'sine');
  setTimeout(() => tone(620, 820, 0.1, 0.22, 'sine'), 80);
}
function stageSound() {
  [523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, f, 0.16, 0.25, 'triangle'), i * 110));
}

// ---------- هندسه و تغییر اندازه ----------
const view = { scale: 1, ox: 0, oy: 0, w: 0, h: 0, dpr: 1 };

function resize() {
  const wrap = canvas.parentElement;
  const cw = wrap.clientWidth, ch = wrap.clientHeight;
  if (cw === 0 || ch === 0) return;
  // دنیای منطقی پاسخ‌گو: عمودی = باریک و بلند تا مارمولک بزرگ بماند
  if (cw < ch) { LW = 560; LH = 800; } else { LW = 900; LH = 560; }
  view.dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(cw * view.dpr);
  canvas.height = Math.round(ch * view.dpr);
  canvas.style.width = cw + 'px';
  canvas.style.height = ch + 'px';
  view.w = cw; view.h = ch;
  view.scale = Math.min(cw / LW, ch / LH);
  view.ox = (cw - LW * view.scale) / 2;
  view.oy = (ch - LH * view.scale) / 2;
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 60));
if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);

// شعاع لمس بر حسب پیکسل CSS روی صفحه (انگشت، نه ماوس): مقدار منطقی متناظر
function tapR(cssPx) { return Math.max(cssPx, cssPx / view.scale); }

function toLogical(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  return {
    x: (clientX - r.left - view.ox) / view.scale,
    y: (clientY - r.top - view.oy) / view.scale,
  };
}

function groundY() { return LH * 0.80; }

// مستطیل رسم اسپرایت: پاها روی زمین، وسط صحنه، با تاب‌خوردن ملایم
function spriteRect(key) {
  const img = SPRITES[key];
  const natH = (img && img.naturalHeight) || 600;
  const natW = (img && img.naturalWidth) || 400;
  const h = SPRITE_H * (natH / 600);
  const w = h * (natW / natH);
  const bob = Math.sin(S.time * 2.2) * 2 +
    (S.petting && S.pointer.onBody ? Math.sin(S.time * 9) * 1.5 : 0);
  return { x: LW / 2 - w / 2, y: groundY() - h + bob, w: w, h: h };
}

function anchorOf(key, which) {
  const r = spriteRect(key);
  let fx = SPRITE_DEFS[key][which][0];
  const fy = SPRITE_DEFS[key][which][1];
  if (key === 'side' && S.sideFlip) fx = 1 - fx;
  return { x: r.x + fx * r.w, y: r.y + fy * r.h };
}

function headPos() {
  const r = spriteRect(S.spriteKey);
  const a = anchorOf(S.spriteKey, 'head');
  return { x: a.x, y: a.y, r: r.h * 0.17 };
}
function mouthPos() { return anchorOf(S.spriteKey, 'mouth'); }
function lipPos() { return anchorOf('kiss', 'mouth'); } // لب غنچه‌کرده روی اسپرایت بوس

// ناحیه‌های محبوب روی بدن: ۱=دم، ۲=پایین کمر، ۳=پشت، ۴=شانه‌ها، ۵=سر
const FAV_ZONES = [null,
  [0.30, 0.84], [0.00, 0.68], [0.00, 0.50], [0.00, 0.33], [0.00, 0.15],
];
const TAIL_RIGHT = { back: 1, turn: 1, sitting: 1, kissblow: 1 };
function favPoint(seg) {
  const r = spriteRect(S.spriteKey);
  const z = FAV_ZONES[seg] || FAV_ZONES[3];
  let zx = z[0];
  if (seg === 1) {
    zx = TAIL_RIGHT[S.spriteKey] ? 0.30 : -0.30;
    if (S.spriteKey === 'side' && S.sideFlip) zx = -zx;
  }
  return { x: r.x + r.w / 2 + zx * r.w, y: r.y + z[1] * r.h };
}

// ---------- خلق‌وخو ----------
function mood() {
  if (!S) return 'calm';
  if (S.state === 'sulking') return 'crying';
  if (S.state === 'leaving' || S.state === 'ended') return 'sad';
  if (S.kissWindow) return 'love';
  if (S.petting && S.pointer.onBody) {
    if (S.speed > GOLDEN_MAX) return 'nervous';
    if (S.speed < GOLDEN_MIN) return 'bored';
    return 'happy';
  }
  if (S.butterfly.active && !S.butterfly.fleeing) return 'distracted';
  return 'calm';
}

// ---------- انتخاب اسپرایت ----------
function faceKey() {
  const md = mood();
  if (md === 'love') return 'heart';
  if (md === 'nervous' || md === 'bored') return 'shy';
  return 'front';
}

function turnLayers() {
  const t = S.headTurn, fk = faceKey();
  if (t <= 0.15) return [{ key: 'back', a: 1 }];
  if (t < 0.5) {
    const a = (t - 0.15) / 0.35;
    return [{ key: 'back', a: 1 - a }, { key: 'turn', a: a }];
  }
  if (t < 0.85) {
    const a = (t - 0.5) / 0.35;
    return [{ key: 'turn', a: 1 - a }, { key: fk, a: a }];
  }
  return [{ key: fk, a: 1 }];
}

function targetLayers() {
  if (S.state === 'menu') return [{ key: 'sitting', a: 1 }];
  if (S.state === 'leaving' || S.state === 'ended') return [{ key: 'back', a: 1 }];
  if (S.state === 'sulking') return [{ key: 'sulk', a: 1 }];
  if (S.kissWindow) return [{ key: 'kiss', a: 1 }];
  if (S.time < S.joyUntil) return [{ key: 'joy', a: 1 }];
  if (S.time < S.kissblowUntil) return [{ key: 'kissblow', a: 1 }];
  if (S.blissBlend > 0.02) {
    const base = turnLayers().map((l) => ({ key: l.key, a: l.a * (1 - S.blissBlend) }));
    base.push({ key: 'bliss', a: S.blissBlend });
    return base;
  }
  if (S.butterfly.active && !S.butterfly.fleeing) return [{ key: 'side', a: 1 }];
  return turnLayers();
}

// لایه‌های نهایی با محو متقاطع بین حالت‌ها
function computeLayers() {
  const target = targetLayers();
  const tKeys = target.map((l) => l.key).join(',');
  const cKeys = (S.curLayers || []).map((l) => l.key).join(',');
  if (tKeys !== cKeys) {
    S.prevLayers = S.renderLayers || target;
    S.fadeT = 0;
  }
  S.curLayers = target;
  S.fadeT = Math.min(1, S.fadeT + lastDt / 0.25);
  const f = S.fadeT;
  const out = [];
  if (f < 1 && S.prevLayers) {
    for (const l of S.prevLayers) out.push({ key: l.key, a: l.a * (1 - f) });
  }
  for (const l of target) out.push({ key: l.key, a: l.a * f });
  S.renderLayers = out;
  let best = target[0];
  for (const l of target) if (l.a > best.a) best = l;
  S.spriteKey = best.key;
  return out;
}

// ---------- ذره‌ها ----------
function spawnHeart(x, y, big) {
  S.particles.push({
    kind: 'heart', x: x, y: y,
    vx: (Math.random() * 16 - 8), vy: -(28 + Math.random() * 26),
    life: 1.4, maxLife: 1.4,
    size: big ? 15 + Math.random() * 9 : 9 + Math.random() * 6,
  });
}
function spawnTear(x, y) {
  S.particles.push({
    kind: 'tear', x: x, y: y,
    vx: (Math.random() * 10 - 5), vy: 95,
    life: 0.9, maxLife: 0.9, size: 5 + Math.random() * 2,
  });
}

// ---------- رویدادهای بازی ----------
function showToast(text) {
  els.toast.textContent = text;
  els.toast.classList.remove('hidden');
  S.toastUntil = S.time + 2.5;
}

function triggerSulk(reason) {
  if (S.state !== 'playing') return;
  S.state = 'sulking';
  S.kissWindow = null;
  S.sulkUntil = S.time + SULK_TIME;
  S.sulkStreak += 1;
  S.love = Math.max(0, S.love - 8);
  S.upset = 45;
  crySound();
  const msgs = {
    missed: 'دیر جنبیدی… قهر کرد! 😢',
    bored: 'حوصله‌اش سر رفت و قهر کرد…',
    upset: 'خیلی عصبی شد و قهر کرد!',
  };
  showToast(msgs[reason] || 'قهر کرد!');
  const h = headPos();
  for (let i = 0; i < 5; i++) spawnTear(h.x - 12 + Math.random() * 24, h.y + 4);
}

function doKiss() {
  if (!S.kissWindow || S.state !== 'playing') return;
  S.kissWindow = null;
  S.lastKissAt = S.time;
  S.love = Math.min(100, S.love + 12);
  S.patience = Math.min(100, S.patience + 25);
  S.upset = 0;
  S.sulkStreak = 0;
  S.kissblowUntil = S.time + 1.1;   // بوس را پس می‌فرستد
  kissSound();
  const lp = lipPos();
  for (let i = 0; i < 14; i++) {
    spawnHeart(lp.x + (Math.random() * 60 - 30), lp.y - 8 - Math.random() * 22, true);
  }
  showToast('بوسه! 💋❤️');
  if (S.love >= 100) {
    S.joyUntil = S.time + 2.2;
    if (S.stage === 1) {
      S.stage = 2;
      S.love = 45;
      S.patience = 80;
      stageSound();
      showToast('مرحلهٔ ۲: دوستی! پنجرهٔ بوس کوتاه‌تر شد 💕');
      els.stageBadge.textContent = 'مرحله ۲ — دوستی';
    } else {
      S.love = 50;
      stageSound();
      showToast(S.name + ' عاشقت شد! ❤️');
    }
  }
}

function onButterflyClick() {
  const b = S.butterfly;
  b.fleeing = true;
  S.upset = Math.min(100, S.upset + 20);
  showToast('حسادت کرد! 😠');
  if (S.upset >= 100) triggerSulk('upset');
}

function isBerryAtMouth(a) {
  const hp = headPos();
  const mp = mouthPos();
  return Math.hypot(a.x - hp.x, a.y - hp.y) <= hp.r + a.r ||
         Math.hypot(a.x - mp.x, a.y - mp.y) <= 34 + a.r;
}

function eatBerry() {
  const a = S.berry;
  a.active = false;
  a.dragging = false;
  a.nextIn = 25 + Math.random() * 15;
  S.love = clamp(S.love + 10, 0, 100);
  S.kissBonus = BERRY_KISS_BONUS;
  eatSound();
  const hp = headPos();
  for (let i = 0; i < 6; i++) {
    spawnHeart(hp.x + (Math.random() * 36 - 18), hp.y - 10 - Math.random() * 16, false);
  }
  showToast('توت‌فرنگی رو خورد! پنجرهٔ بوس بعدی طولانی‌تره 🍓');
}

function showEnd() {
  els.endText.textContent = S.name + ' سه بار قهر کرد و رفت… دوباره امتحان کن، این بار آروم‌تر نازش کن!';
  els.endOverlay.classList.remove('hidden');
}

// ---------- به‌روزرسانی ----------
function update(dt) {
  const m = STAGES[S.stage].moodiness;

  // پروانه
  const b = S.butterfly;
  if (!b.active) {
    b.nextIn -= dt;
    if (b.nextIn <= 0 && S.state === 'playing') {
      b.active = true; b.fleeing = false;
      b.dir = Math.random() < 0.5 ? 1 : -1;
      b.x = b.dir === 1 ? -70 : LW + 70;
      b.y = 110 + Math.random() * 90;
    }
  } else {
    b.flap += dt * 22;
    b.x += b.dir * (b.fleeing ? 260 : 62) * dt;
    if (b.x < -90 || b.x > LW + 90) {
      b.active = false;
      b.nextIn = 18 + Math.random() * 12;
    }
  }
  S.sideFlip = b.active && b.x < LW / 2; // رو به سمت پروانه

  // توت‌فرنگی
  const a = S.berry;
  if (!a.active) {
    if (S.state === 'playing') a.nextIn -= dt;
    if (a.nextIn <= 0 && S.state === 'playing' && !S.kissWindow) {
      a.active = true;
      a.dragging = false;
      a.x = 120 + Math.random() * (LW - 240);
      a.y = -a.r;
    }
  } else {
    if (S.state !== 'playing') a.dragging = false;
    if (!a.dragging) {
      a.y += BERRY_FALL_SPEED * dt;
      if (a.y >= groundY()) {
        a.active = false;
        a.nextIn = 25 + Math.random() * 15;
        if (S.state !== 'leaving') showToast('توت‌فرنگی افتاد زمین 🍓');
      }
    }
  }

  // نقطهٔ محبوب عوض می‌شود
  S.favTimer -= dt;
  if (S.favTimer <= 0) {
    S.favSeg = 1 + Math.floor(Math.random() * 5);
    S.favTimer = 12 + Math.random() * 8;
  }

  // اگر ماوس بی‌حرکت مانده، سرعت صفر حساب می‌شود
  if (S.petting && performance.now() - S.lastMoveAt > 120) S.speed = 0;

  // لذت ناز طلایی (محو نرم به حالت bliss)
  const golden = S.state === 'playing' && !S.kissWindow && S.petting &&
    S.pointer.onBody && S.speed >= GOLDEN_MIN && S.speed <= GOLDEN_MAX;
  S.blissBlend += ((golden ? 1 : 0) - S.blissBlend) * Math.min(1, dt * 5);

  if (S.state === 'playing') {
    // ناز کردن
    if (S.petting && S.pointer.onBody) {
      const fav = S.pointer.seg === S.favSeg ? 1.6 : 1;
      const distracted = (b.active && !b.fleeing) ? 0.5 : 1;
      if (S.speed >= GOLDEN_MIN && S.speed <= GOLDEN_MAX) {
        S.love += 11 * fav * distracted * dt;
        S.patience += 4 * dt;
        S.upset -= 3 * dt;
        S.heartsSpawnAcc += dt * 6;
        while (S.heartsSpawnAcc >= 1) {
          S.heartsSpawnAcc -= 1;
          spawnHeart(S.pointer.x + (Math.random() * 20 - 10), S.pointer.y - 10, false);
        }
      } else if (S.speed > GOLDEN_MAX) {
        S.upset += 7 * m * dt;
        S.patience -= 9 * m * dt;
        S.love += 1 * dt;
      } else {
        S.love += 2 * dt;
        S.patience -= 4 * m * dt;
      }
    } else {
      S.love -= 1.2 * dt;
      S.patience -= 1.0 * m * dt;
      S.upset -= 2 * dt;
    }
    S.love = clamp(S.love, 0, 100);
    S.patience = clamp(S.patience, 0, 100);
    S.upset = clamp(S.upset, 0, 100);

    // باز شدن پنجرهٔ بوس
    if (!S.kissWindow && S.love >= LOVE_KISS_TRIGGER && S.time - S.lastKissAt > KISS_COOLDOWN) {
      const dur = STAGES[S.stage].kissWindow + S.kissBonus;
      S.kissBonus = 0;
      S.kissWindow = { until: S.time + dur, duration: dur };
      S.nextBeat = S.time;
      showToast('برگشت! زود باش، بوسش کن! 💋');
    }
    if (S.kissWindow) {
      const remain = S.kissWindow.until - S.time;
      const progress = 1 - remain / S.kissWindow.duration;
      const interval = 0.85 - 0.43 * progress;   // تپش قلب تندتر می‌شود
      if (S.time >= S.nextBeat) { thump(); S.nextBeat = S.time + interval; }
      if (remain <= 0) { S.kissWindow = null; triggerSulk('missed'); }
    }

    if (S.state === 'playing') {
      if (S.patience <= 0) triggerSulk('bored');
      else if (S.upset >= 100) triggerSulk('upset');
    }
  }

  if (S.state === 'sulking' && S.time >= S.sulkUntil) {
    if (S.sulkStreak >= 3) { S.state = 'leaving'; S.leaveT = 0; }
    else { S.state = 'playing'; S.patience = 60; }
  }
  if (S.state === 'leaving') {
    S.leaveT += dt;
    if (S.leaveT > 1.8) { S.state = 'ended'; showEnd(); }
  }

  // چرخش سر به‌سمت بیننده
  const target = S.kissWindow ? 1 : 0;
  S.headTurn += (target - S.headTurn) * Math.min(1, dt * 4);

  // ذره‌ها
  for (let i = S.particles.length - 1; i >= 0; i--) {
    const p = S.particles[i];
    p.life -= dt;
    p.x += (p.vx || 0) * dt;
    p.y += p.vy * dt;
    if (p.life <= 0) S.particles.splice(i, 1);
  }

  if (S.toastUntil && S.time > S.toastUntil) {
    els.toast.classList.add('hidden');
    S.toastUntil = 0;
  }

  updateHint();
}

function updateHint() {
  let t = '';
  if (S.state === 'sulking') t = 'قهر کرد… بذار آروم بشه 😢';
  else if (S.state === 'leaving') t = 'داره می‌ره… 💔';
  else if (S.state === 'ended') t = '';
  else if (S.kissWindow) t = 'زود باش! روی لبش بزن! 💋';
  else if (S.berry.active && S.berry.dragging) t = 'توت‌فرنگی رو بکش سمت دهن مارمولک و رها کن! 🍓';
  else if (S.berry.active) t = 'توت‌فرنگی داره می‌افته! با انگشت بکشش سمت دهن مارمولک 🍓';
  else if (S.butterfly.active && !S.butterfly.fleeing) t = 'پروانه حواسش رو پرت کرده… ناز کمتر اثر می‌کنه!';
  else if (S.petting && S.pointer.onBody) {
    if (S.speed > GOLDEN_MAX) t = 'آهسته‌تر! داری عصبی‌ش می‌کنی 😬';
    else if (S.speed < GOLDEN_MIN) t = 'یه کم تندتر نازش کن…';
    else t = 'همین سرعت! عالیه! ❤️';
  } else {
    t = 'انگشتت رو روی مارمولک بکش تا نازش کنی';
  }
  els.hint.textContent = t;

  if (S.kissWindow) {
    els.kissTimer.classList.remove('hidden');
    const remain = Math.max(0, S.kissWindow.until - S.time);
    els.kissFill.style.width = (remain / S.kissWindow.duration * 100) + '%';
  } else {
    els.kissTimer.classList.add('hidden');
  }

  els.status.textContent = '«' + S.name + '» — مرحلهٔ ' + S.stage +
    ' (' + STAGES[S.stage].name + ') — قهرهای پیاپی: ' + S.sulkStreak + ' از ۳';
}

function updateMeters() {
  els.loveBar.style.width = S.love + '%';
  els.loveNum.textContent = Math.round(S.love);
  els.patienceBar.style.width = S.patience + '%';
  els.patienceNum.textContent = Math.round(S.patience);
  els.upsetBar.style.width = S.upset + '%';
  els.upsetNum.textContent = Math.round(S.upset);
}

// ---------- رسم ----------
function drawHeart(x, y, s, color, alpha) {
  ctx.save();
  ctx.globalAlpha = (alpha === undefined ? 1 : alpha);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.9);
  ctx.bezierCurveTo(x - s * 1.2, y, x - s * 0.7, y - s, x, y - s * 0.35);
  ctx.bezierCurveTo(x + s * 0.7, y - s, x + s * 1.2, y, x, y + s * 0.9);
  ctx.fill();
  ctx.restore();
}

function drawStar(x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

// تصویر پس‌زمینهٔ اختیاری: اگر assets/background.png یک تصویر واقعی باشد
// (پهن‌تر از ۱۰۰ پیکسل) استفاده می‌شود؛ فایل فعلی یک نگه‌دارندهٔ شفاف است
// تا کنسول تمیز بماند. وگرنه پس‌زمینهٔ سادهٔ Canvas زیر رسم می‌شود.
let bgImage = null;
{
  const img = new Image();
  img.onload = () => { if (img.naturalWidth > 100) bgImage = img; };
  img.src = 'assets/background.png';
}

function drawBackground() {
  const w = view.w, h = view.h;

  if (bgImage) {
    // پوشش کامل قاب با حفظ نسبت تصویر
    const s = Math.max(w / bgImage.naturalWidth, h / bgImage.naturalHeight);
    const dw = bgImage.naturalWidth * s, dh = bgImage.naturalHeight * s;
    ctx.drawImage(bgImage, (w - dw) / 2, (h - dh) / 2, dw, dh);
    return;
  }

  // آسمان پاستلی گرم: کرم تا هلویی کم‌رنگ — خالی و آرام، تمرکز روی مارمولک
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#fff8ec');
  sky.addColorStop(0.6, '#fdeedd');
  sky.addColorStop(1, '#f9e7d2');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const gy = view.oy + groundY() * view.scale;

  // خورشید نرم و کم‌رنگ (شکل دوردست ۱)
  ctx.fillStyle = 'rgba(255, 214, 150, 0.35)';
  ctx.beginPath(); ctx.arc(w * 0.14, h * 0.18, 52, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255, 224, 170, 0.55)';
  ctx.beginPath(); ctx.arc(w * 0.14, h * 0.18, 32, 0, Math.PI * 2); ctx.fill();

  // تپه‌های دوردست بسیار ملایم (شکل‌های دوردست ۲ و ۳)
  ctx.fillStyle = 'rgba(226, 205, 175, 0.35)';
  ctx.beginPath();
  ctx.moveTo(0, gy + 6);
  ctx.quadraticCurveTo(w * 0.22, gy - h * 0.10, w * 0.48, gy + 4);
  ctx.lineTo(w * 0.48, gy + 8);
  ctx.lineTo(0, gy + 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(216, 199, 168, 0.28)';
  ctx.beginPath();
  ctx.moveTo(w * 0.55, gy + 6);
  ctx.quadraticCurveTo(w * 0.8, gy - h * 0.07, w, gy + 2);
  ctx.lineTo(w, gy + 8);
  ctx.lineTo(w * 0.55, gy + 8);
  ctx.closePath();
  ctx.fill();

  // زمین: یک شکل نرم و روشن، بدون هیچ تزئینی
  const ground = ctx.createLinearGradient(0, gy, 0, h);
  ground.addColorStop(0, '#dde8c6');
  ground.addColorStop(1, '#cfdfae');
  ctx.fillStyle = ground;
  ctx.beginPath();
  ctx.moveTo(0, gy + 6);
  ctx.quadraticCurveTo(w * 0.5, gy - 10, w, gy + 4);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();
}

function drawLizard() {
  const layers = computeLayers();

  // سایهٔ نرم زیر مارمولک
  const r0 = spriteRect(S.spriteKey);
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.beginPath();
  ctx.ellipse(LW / 2, groundY() + 8, r0.w * 0.40, 13, 0, 0, Math.PI * 2);
  ctx.fill();

  for (const l of layers) {
    if (l.a <= 0.01) continue;
    const img = SPRITES[l.key];
    if (!img || !img.complete || !img.naturalWidth) continue; // اسپرایت نیامده: هیچ نکش
    const r = spriteRect(l.key);
    ctx.save();
    ctx.globalAlpha = clamp(l.a, 0, 1);
    if (l.key === 'side' && S.sideFlip) {
      ctx.translate(r.x + r.w / 2, 0);
      ctx.scale(-1, 1);
      ctx.translate(-(r.x + r.w / 2), 0);
    }
    ctx.drawImage(img, r.x, r.y, r.w, r.h);
    ctx.restore();
  }

  // جرقهٔ نقطهٔ محبوب (خوانا روی بدن صورتی)
  if (S.state === 'playing') {
    const fp = favPoint(S.favSeg);
    const tw = (Math.sin(S.time * 4) + 1) / 2;
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.4 * tw;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(fp.x, fp.y - 10, 13, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.6 + 0.4 * tw;
    drawStar(fp.x, fp.y - 10, 11, '#ffd94d');
    drawStar(fp.x + 14, fp.y - 22, 5, '#fff3b0');
    ctx.restore();
  }
}

function drawButterfly() {
  const b = S.butterfly;
  if (!b.active) return;
  const flap = Math.sin(b.flap) * 0.55;
  ctx.save();
  ctx.translate(b.x, b.y);
  if (b.dir < 0) ctx.scale(-1, 1);
  // بال‌ها
  ctx.fillStyle = '#ffb347';
  ctx.save(); ctx.rotate(-0.5 - flap); ctx.beginPath(); ctx.ellipse(-8, -8, 13, 8, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  ctx.fillStyle = '#ff8fab';
  ctx.save(); ctx.rotate(0.5 + flap); ctx.beginPath(); ctx.ellipse(8, -8, 13, 8, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  ctx.fillStyle = '#ff8fab';
  ctx.save(); ctx.rotate(-0.4 - flap * 0.5); ctx.beginPath(); ctx.ellipse(-7, 7, 10, 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  ctx.fillStyle = '#ffb347';
  ctx.save(); ctx.rotate(0.4 + flap * 0.5); ctx.beginPath(); ctx.ellipse(7, 7, 10, 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  // بدن
  ctx.fillStyle = '#5a3a28';
  ctx.beginPath(); ctx.ellipse(0, 0, 3.5, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#5a3a28'; ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-2, -8); ctx.quadraticCurveTo(-5, -14, -8, -15);
  ctx.moveTo(2, -8); ctx.quadraticCurveTo(5, -14, 8, -15);
  ctx.stroke();
  ctx.restore();
}

function drawBerry() {
  const a = S.berry;
  if (!a.active) return;
  const r = a.r;
  ctx.save();
  ctx.translate(a.x, a.y);

  // بدنهٔ توت‌فرنگی: پهن در بالا، نوک‌تیز در پایین (~۲۶ پیکسل قطر)
  const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.15, 0, 0, r * 1.15);
  grad.addColorStop(0, '#ff8fa3');
  grad.addColorStop(0.5, '#f43f5e');
  grad.addColorStop(1, '#be123c');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, r * 1.05);
  ctx.bezierCurveTo(-r * 1.05, r * 0.35, -r * 0.95, -r * 0.55, -r * 0.45, -r * 0.72);
  ctx.bezierCurveTo(-r * 0.2, -r * 0.82, r * 0.2, -r * 0.82, r * 0.45, -r * 0.72);
  ctx.bezierCurveTo(r * 0.95, -r * 0.55, r * 1.05, r * 0.35, 0, r * 1.05);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(120, 20, 40, 0.5)';
  ctx.stroke();

  // دانه‌ها
  ctx.fillStyle = 'rgba(255, 240, 200, 0.9)';
  const seeds = [[-0.45, -0.3], [0, -0.42], [0.45, -0.3], [-0.6, 0.05], [-0.2, -0.05],
                 [0.2, -0.05], [0.6, 0.05], [-0.35, 0.35], [0, 0.3], [0.35, 0.35], [0, 0.62]];
  for (const s of seeds) {
    ctx.beginPath();
    ctx.ellipse(s[0] * r, s[1] * r, r * 0.07, r * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // برق روی توت‌فرنگی
  ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.38, -r * 0.35, r * 0.2, r * 0.12, -0.5, 0, Math.PI * 2);
  ctx.fill();

  // برگ‌های سبز بالا
  ctx.fillStyle = '#4caf50';
  ctx.strokeStyle = '#2e7d32';
  ctx.lineWidth = 1.2;
  for (const ang of [-0.9, -0.45, 0, 0.45, 0.9]) {
    ctx.save();
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.85, r * 0.16, r * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // ساقه
  ctx.strokeStyle = '#2e7d32';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.8);
  ctx.quadraticCurveTo(1, -r * 1.05, 3, -r * 1.15);
  ctx.stroke();

  ctx.restore();
}

function drawParticles() {
  for (const p of S.particles) {
    const a = clamp(p.life / p.maxLife, 0, 1);
    if (p.kind === 'heart') {
      drawHeart(p.x, p.y, p.size, '#ff5d8f', a);
    } else if (p.kind === 'tear') {
      ctx.fillStyle = 'rgba(90,160,255,' + a + ')';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(p.x - p.size, p.y);
      ctx.lineTo(p.x, p.y - p.size * 1.6);
      ctx.lineTo(p.x + p.size, p.y);
      ctx.closePath(); ctx.fill();
    }
  }
}

function drawPointerFx() {
  if (!S.petting || !S.pointer.onBody) return;
  // برق نرم دور نشانگر موقع ناز کردن
  ctx.save();
  ctx.strokeStyle = 'rgba(255,143,171,0.7)';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(S.pointer.x, S.pointer.y, 16 + Math.sin(S.time * 10) * 3, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

function drawKissTarget() {
  const lp = lipPos();
  const hp = headPos();
  const pulse = 1 + Math.sin(S.time * 8) * 0.15;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,93,143,0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(lp.x, lp.y, tapR(30) * pulse, 0, Math.PI * 2); ctx.stroke();
  drawHeart(hp.x, hp.y - spriteRect('kiss').h * 0.16, 10 + Math.sin(S.time * 8) * 2, '#ff5d8f', 0.9);
  ctx.restore();
}

function draw() {
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  drawBackground();
  if (!S) return;
  ctx.save();
  ctx.translate(view.ox, view.oy);
  ctx.scale(view.scale, view.scale);
  const leaveX = S.state === 'leaving' ? -S.leaveT * 500 : 0;
  ctx.translate(leaveX, 0);
  drawButterfly();
  drawLizard();
  drawBerry();
  drawParticles();
  drawPointerFx();
  if (S.kissWindow) drawKissTarget();
  ctx.restore();
}

// ---------- ورودی ----------
function updatePointerBody(p) {
  const r = spriteRect(S.spriteKey);
  const cx = r.x + r.w / 2, cy = r.y + r.h * 0.52;
  const rx = r.w * 0.46, ry = r.h * 0.52;
  const dx = (p.x - cx) / rx, dy = (p.y - cy) / ry;
  if (dx * dx + dy * dy <= 1) {
    S.pointer.onBody = true;
    // نزدیک‌ترین ناحیهٔ محبوب
    let best = 3, bestD = Infinity;
    for (let s = 1; s <= 5; s++) {
      const fp = favPoint(s);
      const d = Math.hypot(p.x - fp.x, p.y - fp.y);
      if (d < bestD) { bestD = d; best = s; }
    }
    S.pointer.seg = best;
  } else {
    S.pointer.onBody = false;
    S.pointer.seg = -1;
  }
}

function updateCursor(p) {
  if (S.berry.active && S.berry.dragging) {
    canvas.style.cursor = 'grabbing';
  } else if (S.kissWindow) {
    const lp = lipPos();
    canvas.style.cursor = Math.hypot(p.x - lp.x, p.y - lp.y) < tapR(34) ? 'pointer' : 'default';
  } else if (S.berry.active && Math.hypot(p.x - S.berry.x, p.y - S.berry.y) < S.berry.r + tapR(15)) {
    canvas.style.cursor = 'grab';
  } else if (S.petting && S.pointer.onBody) {
    canvas.style.cursor = 'grabbing';
  } else {
    canvas.style.cursor = 'default';
  }
}

canvas.addEventListener('pointerdown', (e) => {
  if (!S || S.state !== 'playing') return;
  if (S.activePointerId !== null && S.activePointerId !== e.pointerId) return; // انگشت دوم: نادیده بگیر
  S.activePointerId = e.pointerId;
  e.preventDefault();
  ensureAudio();
  const p = toLogical(e.clientX, e.clientY);
  S.pointer.x = p.x; S.pointer.y = p.y;
  // اول پروانه؟
  const b = S.butterfly;
  if (b.active && Math.hypot(p.x - b.x, p.y - b.y) < tapR(36)) { onButterflyClick(); return; }
  // بعد لب، اگر پنجرهٔ بوس باز است
  if (S.kissWindow) {
    const lp = lipPos();
    if (Math.hypot(p.x - lp.x, p.y - lp.y) < tapR(34)) { doKiss(); return; }
  }
  // بعد توت‌فرنگی (درگ جدا از ناز کردن)
  const a = S.berry;
  if (a.active && Math.hypot(p.x - a.x, p.y - a.y) < a.r + tapR(15)) {
    a.dragging = true;
    a.x = clamp(p.x, a.r, LW - a.r);
    a.y = clamp(p.y, a.r, LH - a.r);
    S.petting = false;
    S.pointer.onBody = false;
    S.lastPointer = null;
    S.speed = 0;
    updateCursor(p);
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* نادیده بگیر */ }
    return;
  }
  S.petting = true;
  S.lastPointer = { x: p.x, y: p.y, t: performance.now() };
  S.lastMoveAt = performance.now();
  updatePointerBody(p);
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* نادیده بگیر */ }
});

canvas.addEventListener('pointermove', (e) => {
  if (!S) return;
  if (S.activePointerId !== null && S.activePointerId !== e.pointerId) return;
  const p = toLogical(e.clientX, e.clientY);
  const now = performance.now();
  if (S.berry.active && S.berry.dragging) {
    S.berry.x = clamp(p.x, S.berry.r, LW - S.berry.r);
    S.berry.y = clamp(p.y, S.berry.r, LH - S.berry.r);
    S.pointer.x = p.x; S.pointer.y = p.y;
    S.lastPointer = null;
    S.speed = 0;
    updateCursor(p);
    return;
  }
  if (S.lastPointer) {
    const dt = Math.max(1, now - S.lastPointer.t) / 1000;
    const dist = Math.hypot(p.x - S.lastPointer.x, p.y - S.lastPointer.y);
    // سرعت بر حسب پیکسل CSS روی صفحه تا حس ناز روی هر اندازه‌ای یکسان باشد
    const inst = (dist * view.scale) / dt;
    S.speed = S.speed * 0.7 + inst * 0.3;
  }
  S.lastPointer = { x: p.x, y: p.y, t: now };
  S.lastMoveAt = now;
  S.pointer.x = p.x; S.pointer.y = p.y;
  if (S.petting) updatePointerBody(p);
  updateCursor(p);
});

function releaseBerry(checkEat, e) {
  if (!S || !S.berry.active || !S.berry.dragging) return;
  if (e && typeof e.clientX === 'number') {
    const p = toLogical(e.clientX, e.clientY);
    S.berry.x = clamp(p.x, S.berry.r, LW - S.berry.r);
    S.berry.y = clamp(p.y, S.berry.r, LH - S.berry.r);
  }
  S.berry.dragging = false;
  if (checkEat && S.state === 'playing' && isBerryAtMouth(S.berry)) {
    eatBerry();
  }
}

function endPetting() {
  if (!S) return;
  S.petting = false;
  S.activePointerId = null;
  S.lastPointer = null;
  S.speed = 0;
}
canvas.addEventListener('pointerup', (e) => {
  if (S && S.activePointerId !== null && S.activePointerId !== e.pointerId) return;
  releaseBerry(true, e);
  endPetting();
  if (S && e && typeof e.clientX === 'number') updateCursor(toLogical(e.clientX, e.clientY));
});
canvas.addEventListener('pointercancel', (e) => {
  if (S && S.activePointerId !== null && S.activePointerId !== e.pointerId) return;
  releaseBerry(false);
  endPetting();
});
canvas.addEventListener('pointerleave', () => {
  releaseBerry(false);
  endPetting();
});
// لمس طولانی نباید منوی مرورگر را باز کند
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  if (!S || e.target === els.nameInput) return;
  if (S.state === 'menu' && (e.code === 'Space' || e.code === 'Enter')) {
    e.preventDefault();
    startGame();
    return;
  }
  if (S.state === 'playing' && e.code === 'Space') {
    e.preventDefault();
    if (S.kissWindow) {
      const lp = lipPos();
      if (Math.hypot(S.pointer.x - lp.x, S.pointer.y - lp.y) < tapR(40)) doKiss();
    }
  }
  if (S.state === 'ended' && (e.code === 'KeyR' || e.code === 'Enter')) restart();
});

// ---------- شروع / شروع دوباره ----------
function startGame() {
  const name = els.nameInput.value.trim() || 'مارمولک';
  S = freshState(name);
  S.state = 'playing';
  els.startOverlay.classList.add('hidden');
  els.endOverlay.classList.add('hidden');
  els.stageBadge.textContent = 'مرحله ۱ — آشنایی';
  ensureAudio();
  resize();
}

function restart() {
  const name = S ? S.name : (els.nameInput.value.trim() || 'مارمولک');
  S = freshState(name);
  S.state = 'playing';
  els.endOverlay.classList.add('hidden');
  els.stageBadge.textContent = 'مرحله ۱ — آشنایی';
  ensureAudio();
}

els.startBtn.addEventListener('click', startGame);
els.restartBtn.addEventListener('click', restart);

// ---------- حلقهٔ اصلی ----------
S = freshState('مارمولک');
resize();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => resize());

let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  lastDt = dt;
  if (S.state !== 'ended') S.time += dt;
  if (S.state === 'playing' || S.state === 'sulking' || S.state === 'leaving') update(dt);
  draw();
  updateMeters();
  if (!document.body.dataset.ready) document.body.dataset.ready = '1';
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// قلاب تست خودکار (بی‌اثر در بازی عادی)
window.__lizardGame = {
  state: () => S,
  lipPos: lipPos, mouthPos: mouthPos, headPos: headPos,
  favPoint: favPoint, spriteRect: spriteRect,
  toLogical: toLogical, view: view,
};
