'use strict';
/*
 * «کرم عاشق» — نمونهٔ اولیهٔ هستهٔ بازی (گیم‌جم OpenGame)
 *
 * کاملاً استاتیک: بدون هیچ دارایی خارجی، بدون فایل صوتی و بدون تصویر.
 * کرم با Canvas رسم می‌شود؛ صدای تپش قلب با WebAudio سنتز می‌شود.
 * ماوس‌محور (طبق قوانین جم: بازی فقط-لمسی واجد شرایط نیست).
 *
 * پیاده‌شده در این نمونه:
 *  - ناز با ماوس (درگ روی بدن کرم) + پنجرهٔ سرعت طلایی
 *  - سه متر: عشق، حوصله، ناراحتی
 *  - برگشتن سر + پنجرهٔ کوتاه بوس (کلیک روی لب، یا Space وقتی ماوس روی لب است)
 *  - گریه و قهر؛ سه قهر پیاپی = کرم می‌رود (پایان بد + شروع دوباره)
 *  - مرحلهٔ ۱ (آشنایی) کامل + پیشرفت به مرحلهٔ ۲ (دوستی)؛ مرحلهٔ ۲ پنجرهٔ
 *    بوس کوتاه‌تر و خلق‌وخوی دمدمی‌تری دارد
 *  - رویداد پروانه: حواس کرم را پرت می‌کند؛ کلیک روی پروانه = حسادت
 *  - رویداد سیب: از بالا می‌افتد؛ با کشیدن به سمت دهان کرم خورده می‌شود و
 *    پنجرهٔ بوس بعدی را طولانی‌تر می‌کند
 *  - اسم کرم (قابل تغییر در صفحهٔ شروع)
 *
 * موکول به ساخت کامل: مرحله‌های ۳ تا ۵، سه پایان کامل، رویدادهای
 * کرم رقیب / باران، آیتم‌های بازشدنی (کلاه، پاپیون، عینک، رنگ).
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
const LW = 900, LH = 560;                 // مختصات منطقی صحنه
const SEGMENTS = 7;                        // تعداد حلقه‌های بدن کرم
const GOLDEN_MIN = 150, GOLDEN_MAX = 560; // پنجرهٔ سرعت طلایی (واحد منطقی/ثانیه)
const LOVE_KISS_TRIGGER = 70;              // عشق لازم برای باز شدن پنجرهٔ بوس
const KISS_COOLDOWN = 3.0;                 // ثانیه مکث بین دو پنجرهٔ بوس
const SULK_TIME = 2.2;                     // مدت قهر (ثانیه)
const APPLE_RADIUS = 13;                   // شعاع سیب (~۲۶ پیکسل قطر)
const APPLE_FALL_SPEED = 72;               // سرعت افتادن سیب (واحد منطقی/ثانیه)
const APPLE_KISS_BONUS = 1.5;              // افزایش مدت پنجرهٔ بوس بعدی پس از خوردن سیب
const STAGES = [
  null,
  { name: 'آشنایی', kissWindow: 3.0, moodiness: 1.0 },
  { name: 'دوستی', kissWindow: 2.0, moodiness: 1.35 },
];

// ---------- وضعیت ----------
let S = null;

function freshState(name) {
  return {
    name: name || 'کرم',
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
    pointer: { x: 0, y: 0, onBody: false, seg: -1 },
    speed: 0,                 // سرعت هموارشدهٔ نشانگر
    lastPointer: null,
    lastMoveAt: 0,
    favSeg: 2,                // نقطهٔ محبوب فعلی (شمارهٔ حلقه)
    favTimer: 14,
    butterfly: { active: false, fleeing: false, x: 0, y: 140, dir: 1, flap: 0, nextIn: 12 },
    apple: { active: false, dragging: false, x: 0, y: 0, r: APPLE_RADIUS, nextIn: 20 },
    kissBonus: 0,
    particles: [],
    headTurn: 0,              // 0 = پشت به بیننده، 1 = رو به بیننده
    nextBeat: 0,
    toastUntil: 0,
    heartsSpawnAcc: 0,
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

function toLogical(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  return {
    x: (clientX - r.left - view.ox) / view.scale,
    y: (clientY - r.top - view.oy) / view.scale,
  };
}

function groundY() { return LH * 0.80; }

// ستون فقرات کرم: ۷ نقطه روی یک قوس ملایم
function spine() {
  const cx = LW / 2, gy = groundY();
  const pts = [];
  const wig = Math.sin(S.time * 2.2) * 3 + (S.petting ? Math.sin(S.time * 9) * 2 : 0);
  for (let i = 0; i < SEGMENTS; i++) {
    const t = i / (SEGMENTS - 1);
    pts.push({
      x: cx + (i - (SEGMENTS - 1) / 2) * 46 + Math.sin(t * Math.PI) * 6,
      y: gy - Math.sin(t * Math.PI) * 30 + wig * Math.sin(t * Math.PI),
      r: 30 - Math.abs(i - 3) * 2.2,
    });
  }
  return pts;
}
function headPos() {
  const pts = spine();
  const h = pts[SEGMENTS - 1];
  return { x: h.x + 16, y: h.y - 16, r: 37 };
}
function lipPos() {
  const h = headPos();
  return { x: h.x + 2, y: h.y + 16 };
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
  kissSound();
  const lp = lipPos();
  for (let i = 0; i < 14; i++) {
    spawnHeart(lp.x + (Math.random() * 60 - 30), lp.y - 8 - Math.random() * 22, true);
  }
  showToast('بوسه! 💋❤️');
  if (S.love >= 100) {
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

function isAppleAtMouth(a) {
  const hp = headPos();
  const lp = lipPos();
  return Math.hypot(a.x - hp.x, a.y - hp.y) <= hp.r + a.r ||
         Math.hypot(a.x - lp.x, a.y - lp.y) <= 34 + a.r;
}

function eatApple() {
  const a = S.apple;
  a.active = false;
  a.dragging = false;
  a.nextIn = 25 + Math.random() * 15;
  S.love = clamp(S.love + 10, 0, 100);
  S.kissBonus = APPLE_KISS_BONUS;
  eatSound();
  const hp = headPos();
  for (let i = 0; i < 6; i++) {
    spawnHeart(hp.x + (Math.random() * 36 - 18), hp.y - 10 - Math.random() * 16, false);
  }
  showToast('سیب رو خورد! پنجرهٔ بوس بعدی طولانیتره');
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

  // سیب
  const a = S.apple;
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
      a.y += APPLE_FALL_SPEED * dt;
      if (a.y >= groundY()) {
        a.active = false;
        a.nextIn = 25 + Math.random() * 15;
        if (S.state !== 'leaving') showToast('سیب افتاد زمین');
      }
    }
  }

  // نقطهٔ محبوب عوض می‌شود
  S.favTimer -= dt;
  if (S.favTimer <= 0) {
    S.favSeg = 1 + Math.floor(Math.random() * (SEGMENTS - 2));
    S.favTimer = 12 + Math.random() * 8;
  }

  // اگر ماوس بی‌حرکت مانده، سرعت صفر حساب می‌شود
  if (S.petting && performance.now() - S.lastMoveAt > 120) S.speed = 0;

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
  else if (S.kissWindow) t = 'زود باش! روی لبش کلیک کن! 💋';
  else if (S.apple.active && S.apple.dragging) t = 'سیب رو بکش سمت دهن کرم و رها کن! 🍎';
  else if (S.apple.active) t = 'سیب داره می‌افته! با ماوس بکشش سمت دهن کرم 🍎';
  else if (S.butterfly.active && !S.butterfly.fleeing) t = 'پروانه حواسش رو پرت کرده… ناز کمتر اثر می‌کنه!';
  else if (S.petting && S.pointer.onBody) {
    if (S.speed > GOLDEN_MAX) t = 'آهسته‌تر! داری عصبی‌ش می‌کنی 😬';
    else if (S.speed < GOLDEN_MIN) t = 'یه کم تندتر نازش کن…';
    else t = 'همین سرعت! عالیه! ❤️';
  } else {
    t = 'ماوس رو روی کرم نگه دار و بکش تا نازش کنی';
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

function drawBackground() {
  const w = view.w, h = view.h;
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#aee3ff');
  sky.addColorStop(0.65, '#dff3ff');
  sky.addColorStop(1, '#fff6d8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // خورشید
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath(); ctx.arc(w * 0.12, h * 0.16, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255, 217, 77, 0.3)';
  ctx.beginPath(); ctx.arc(w * 0.12, h * 0.16, 46, 0, Math.PI * 2); ctx.fill();

  // ابرها
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (let i = 0; i < 3; i++) {
    const cx = ((i * 340 + S.time * (8 + i * 4)) % (w + 240)) - 120;
    const cy = h * (0.12 + i * 0.09);
    ctx.beginPath();
    ctx.arc(cx, cy, 22, 0, Math.PI * 2);
    ctx.arc(cx + 24, cy - 8, 26, 0, Math.PI * 2);
    ctx.arc(cx + 52, cy, 20, 0, Math.PI * 2);
    ctx.fill();
  }

  // چمن
  const gy = view.oy + groundY() * view.scale;
  ctx.fillStyle = '#79c94f';
  ctx.beginPath();
  ctx.moveTo(0, gy + 8);
  ctx.quadraticCurveTo(w * 0.25, gy - 14, w * 0.5, gy + 4);
  ctx.quadraticCurveTo(w * 0.75, gy + 18, w, gy + 2);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#5da83c';
  ctx.beginPath();
  ctx.moveTo(0, gy + 26);
  ctx.quadraticCurveTo(w * 0.3, gy + 12, w * 0.6, gy + 28);
  ctx.quadraticCurveTo(w * 0.85, gy + 38, w, gy + 24);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // گل‌های کوچک
  const flowers = [[0.08, 0.86, '#ff8fab'], [0.9, 0.9, '#fff'], [0.78, 0.84, '#ffd94d'], [0.2, 0.92, '#c9a7ff']];
  for (const f of flowers) {
    const fx = f[0] * w, fy = f[1] * h;
    ctx.strokeStyle = '#3f7d2c'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - 14); ctx.stroke();
    ctx.fillStyle = f[2];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(fx + Math.cos(a) * 5, fy - 16 + Math.sin(a) * 5, 3.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#ffcf3f';
    ctx.beginPath(); ctx.arc(fx, fy - 16, 3.2, 0, Math.PI * 2); ctx.fill();
  }
}

function drawWorm() {
  const pts = spine();
  const md = mood();

  // سایه زیر کرم
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.beginPath();
  ctx.ellipse(LW / 2, groundY() + 34, 190, 15, 0, 0, Math.PI * 2);
  ctx.fill();

  // بدن: از دم به سر
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const grad = ctx.createRadialGradient(p.x - p.r * 0.3, p.y - p.r * 0.35, p.r * 0.2, p.x, p.y, p.r);
    grad.addColorStop(0, '#a5e08a');
    grad.addColorStop(1, i % 2 === 0 ? '#7cc465' : '#8ed081');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(60,120,50,0.5)';
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + p.r * 0.45, p.r * 0.55, p.r * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // جرقهٔ نقطهٔ محبوب
  if (S.state === 'playing') {
    const fp = pts[S.favSeg];
    const tw = (Math.sin(S.time * 4) + 1) / 2;
    ctx.save();
    ctx.globalAlpha = 0.3 + 0.5 * tw;
    drawStar(fp.x, fp.y - fp.r - 8, 8, '#fff7ae');
    ctx.restore();
  }

  drawHead(md);
}

function drawHead(md) {
  const h = headPos();
  const hx = h.x, hy = h.y;

  // سر
  const grad = ctx.createRadialGradient(hx - 10, hy - 12, 6, hx, hy, h.r);
  grad.addColorStop(0, '#a5e08a');
  grad.addColorStop(1, '#7cc465');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(hx, hy, h.r, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(60,120,50,0.5)';
  ctx.stroke();

  // شاخک‌ها
  ctx.strokeStyle = '#4c8a3f';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(hx - 12, hy - h.r + 4);
  ctx.quadraticCurveTo(hx - 18, hy - h.r - 16, hx - 10, hy - h.r - 20);
  ctx.moveTo(hx + 12, hy - h.r + 4);
  ctx.quadraticCurveTo(hx + 18, hy - h.r - 16, hx + 10, hy - h.r - 20);
  ctx.stroke();
  ctx.fillStyle = '#ff8fab';
  ctx.beginPath(); ctx.arc(hx - 10, hy - h.r - 20, 4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(hx + 10, hy - h.r - 20, 4, 0, Math.PI * 2); ctx.fill();

  // صورت: فقط وقتی سر برگشته (یا موقع گریه) دیده می‌شود
  const faceAlpha = (S.state === 'sulking') ? 0.95 : S.headTurn;
  if (faceAlpha < 0.05) return;

  ctx.save();
  ctx.globalAlpha = faceAlpha;
  const ex = 13, ey = -7;   // جای چشم‌ها نسبت به مرکز سر

  if (md === 'love') {
    drawHeart(hx - ex, hy + ey, 9, '#ff5d8f', 1);
    drawHeart(hx + ex, hy + ey, 9, '#ff5d8f', 1);
  } else if (md === 'happy') {
    ctx.strokeStyle = '#2f4a26'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(hx + sx * ex, hy + ey + 2, 6, Math.PI, 0);
      ctx.stroke();
    }
  } else if (md === 'nervous') {
    for (const sx of [-1, 1]) {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(hx + sx * ex, hy + ey, 7.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2f4a26';
      ctx.beginPath(); ctx.arc(hx + sx * ex, hy + ey, 2.2, 0, Math.PI * 2); ctx.fill();
    }
  } else if (md === 'bored') {
    ctx.strokeStyle = '#2f4a26'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(hx + sx * ex - 6, hy + ey);
      ctx.lineTo(hx + sx * ex + 6, hy + ey);
      ctx.stroke();
    }
  } else if (md === 'crying') {
    ctx.strokeStyle = '#2f4a26'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(hx + sx * ex - 5, hy + ey - 4);
      ctx.lineTo(hx + sx * ex + 5, hy + ey);
      ctx.lineTo(hx + sx * ex - 5, hy + ey + 4);
      ctx.stroke();
    }
    // اشک روی گونه
    ctx.fillStyle = 'rgba(90,160,255,0.9)';
    ctx.beginPath(); ctx.arc(hx - ex - 2, hy + ey + 12, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(hx + ex + 2, hy + ey + 12, 3.5, 0, Math.PI * 2); ctx.fill();
  } else if (md === 'sad') {
    ctx.strokeStyle = '#2f4a26'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(hx + sx * ex, hy + ey + 6, 5, 0, Math.PI);
      ctx.stroke();
    }
  } else { // calm / distracted
    const look = (md === 'distracted' && S.butterfly.active)
      ? clamp((S.butterfly.x - hx) / 300, -1, 1) * 3 : 0;
    for (const sx of [-1, 1]) {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(hx + sx * ex, hy + ey, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2f4a26';
      ctx.beginPath(); ctx.arc(hx + sx * ex + look, hy + ey, 2.6, 0, Math.PI * 2); ctx.fill();
    }
  }

  // گونه‌های سرخ
  const blushA = 0.3 + (md === 'love' ? 0.55 : 0.3 * (S.love / 100));
  ctx.fillStyle = 'rgba(255,158,176,' + blushA + ')';
  ctx.beginPath(); ctx.ellipse(hx - 23, hy + 8, 7, 4.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(hx + 23, hy + 8, 7, 4.5, 0, 0, Math.PI * 2); ctx.fill();

  // دهان
  ctx.strokeStyle = '#2f4a26';
  ctx.fillStyle = '#e75480';
  ctx.lineWidth = 3; ctx.lineCap = 'round';
  if (md === 'love') {
    // لب‌های غنچه‌کرده
    ctx.beginPath(); ctx.arc(hx - 4.5, hy + 14, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(hx + 4.5, hy + 14, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(hx - 8, hy + 14);
    ctx.lineTo(hx + 8, hy + 14);
    ctx.lineTo(hx, hy + 22);
    ctx.closePath(); ctx.fill();
  } else if (md === 'happy') {
    ctx.beginPath(); ctx.arc(hx, hy + 10, 8, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  } else if (md === 'nervous') {
    ctx.beginPath();
    ctx.moveTo(hx - 8, hy + 14);
    ctx.lineTo(hx - 4, hy + 11);
    ctx.lineTo(hx, hy + 14);
    ctx.lineTo(hx + 4, hy + 11);
    ctx.lineTo(hx + 8, hy + 14);
    ctx.stroke();
  } else if (md === 'bored') {
    ctx.beginPath(); ctx.moveTo(hx - 7, hy + 14); ctx.lineTo(hx + 7, hy + 14); ctx.stroke();
  } else if (md === 'crying' || md === 'sad') {
    ctx.beginPath(); ctx.arc(hx, hy + 20, 7, 1.15 * Math.PI, 1.85 * Math.PI); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(hx, hy + 10, 6, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
  }
  ctx.restore();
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

function drawApple() {
  const a = S.apple;
  if (!a.active) return;
  const r = a.r;
  ctx.save();
  ctx.translate(a.x, a.y);

  // بدنهٔ سیب (~۲۶ پیکسل قطر)
  const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.15, 0, 0, r);
  grad.addColorStop(0, '#ff7b7b');
  grad.addColorStop(0.55, '#e83845');
  grad.addColorStop(1, '#b81d2a');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(120, 20, 30, 0.55)';
  ctx.stroke();

  // برق روی سیب
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.35, -r * 0.32, r * 0.28, r * 0.16, -0.5, 0, Math.PI * 2);
  ctx.fill();

  // چوب سیب
  ctx.strokeStyle = '#6b4226';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -r + 2);
  ctx.quadraticCurveTo(1, -r - 5, 3, -r - 7);
  ctx.stroke();

  // برگ کوچک سبز
  ctx.fillStyle = '#6cc24a';
  ctx.strokeStyle = '#3f7d2c';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.ellipse(6, -r - 4, 6, 3.2, -0.45, 0, Math.PI * 2);
  ctx.fill();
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
  ctx.beginPath(); ctx.arc(lp.x, lp.y, 30 * pulse, 0, Math.PI * 2); ctx.stroke();
  drawHeart(hp.x, hp.y - 62, 10 + Math.sin(S.time * 8) * 2, '#ff5d8f', 0.9);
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
  drawWorm();
  drawApple();
  drawParticles();
  drawPointerFx();
  if (S.kissWindow) drawKissTarget();
  ctx.restore();
}

// ---------- ورودی ----------
function updatePointerBody(p) {
  const pts = spine();
  let best = -1, bestD = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const d = Math.hypot(p.x - pts[i].x, p.y - pts[i].y);
    if (d < bestD) { bestD = d; best = i; }
  }
  if (bestD < pts[best].r + 16) { S.pointer.onBody = true; S.pointer.seg = best; }
  else { S.pointer.onBody = false; S.pointer.seg = -1; }
}

function updateCursor(p) {
  if (S.apple.active && S.apple.dragging) {
    canvas.style.cursor = 'grabbing';
  } else if (S.kissWindow) {
    const lp = lipPos();
    canvas.style.cursor = Math.hypot(p.x - lp.x, p.y - lp.y) < 34 ? 'pointer' : 'default';
  } else if (S.apple.active && Math.hypot(p.x - S.apple.x, p.y - S.apple.y) < S.apple.r + 15) {
    canvas.style.cursor = 'grab';
  } else if (S.petting && S.pointer.onBody) {
    canvas.style.cursor = 'grabbing';
  } else {
    canvas.style.cursor = 'default';
  }
}

canvas.addEventListener('pointerdown', (e) => {
  if (!S || S.state !== 'playing') return;
  ensureAudio();
  const p = toLogical(e.clientX, e.clientY);
  S.pointer.x = p.x; S.pointer.y = p.y;
  // اول پروانه؟
  const b = S.butterfly;
  if (b.active && Math.hypot(p.x - b.x, p.y - b.y) < 36) { onButterflyClick(); return; }
  // بعد لب، اگر پنجرهٔ بوس باز است
  if (S.kissWindow) {
    const lp = lipPos();
    if (Math.hypot(p.x - lp.x, p.y - lp.y) < 34) { doKiss(); return; }
  }
  // بعد سیب (درگ جدا از ناز کردن)
  const a = S.apple;
  if (a.active && Math.hypot(p.x - a.x, p.y - a.y) < a.r + 15) {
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
  const p = toLogical(e.clientX, e.clientY);
  const now = performance.now();
  if (S.apple.active && S.apple.dragging) {
    S.apple.x = clamp(p.x, S.apple.r, LW - S.apple.r);
    S.apple.y = clamp(p.y, S.apple.r, LH - S.apple.r);
    S.pointer.x = p.x; S.pointer.y = p.y;
    S.lastPointer = null;
    S.speed = 0;
    updateCursor(p);
    return;
  }
  if (S.lastPointer) {
    const dt = Math.max(1, now - S.lastPointer.t) / 1000;
    const dist = Math.hypot(p.x - S.lastPointer.x, p.y - S.lastPointer.y);
    const inst = dist / dt;
    S.speed = S.speed * 0.7 + inst * 0.3;
  }
  S.lastPointer = { x: p.x, y: p.y, t: now };
  S.lastMoveAt = now;
  S.pointer.x = p.x; S.pointer.y = p.y;
  if (S.petting) updatePointerBody(p);
  updateCursor(p);
});

function releaseApple(checkEat, e) {
  if (!S || !S.apple.active || !S.apple.dragging) return;
  if (e && typeof e.clientX === 'number') {
    const p = toLogical(e.clientX, e.clientY);
    S.apple.x = clamp(p.x, S.apple.r, LW - S.apple.r);
    S.apple.y = clamp(p.y, S.apple.r, LH - S.apple.r);
  }
  S.apple.dragging = false;
  if (checkEat && S.state === 'playing' && isAppleAtMouth(S.apple)) {
    eatApple();
  }
}

function endPetting() {
  if (!S) return;
  S.petting = false;
  S.lastPointer = null;
  S.speed = 0;
}
canvas.addEventListener('pointerup', (e) => {
  releaseApple(true, e);
  endPetting();
  if (S && e && typeof e.clientX === 'number') updateCursor(toLogical(e.clientX, e.clientY));
});
canvas.addEventListener('pointercancel', () => {
  releaseApple(false);
  endPetting();
});
canvas.addEventListener('pointerleave', () => {
  releaseApple(false);
  endPetting();
});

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
      if (Math.hypot(S.pointer.x - lp.x, S.pointer.y - lp.y) < 40) doKiss();
    }
  }
  if (S.state === 'ended' && (e.code === 'KeyR' || e.code === 'Enter')) restart();
});

// ---------- شروع / شروع دوباره ----------
function startGame() {
  const name = els.nameInput.value.trim() || 'کرم';
  S = freshState(name);
  S.state = 'playing';
  els.startOverlay.classList.add('hidden');
  els.endOverlay.classList.add('hidden');
  els.stageBadge.textContent = 'مرحله ۱ — آشنایی';
  ensureAudio();
  resize();
}

function restart() {
  const name = S ? S.name : (els.nameInput.value.trim() || 'کرم');
  S = freshState(name);
  S.state = 'playing';
  els.endOverlay.classList.add('hidden');
  els.stageBadge.textContent = 'مرحله ۱ — آشنایی';
  ensureAudio();
}

els.startBtn.addEventListener('click', startGame);
els.restartBtn.addEventListener('click', restart);

// ---------- حلقهٔ اصلی ----------
S = freshState('کرم');
resize();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => resize());

let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  if (S.state !== 'ended') S.time += dt;
  if (S.state === 'playing' || S.state === 'sulking' || S.state === 'leaving') update(dt);
  draw();
  updateMeters();
  if (!document.body.dataset.ready) document.body.dataset.ready = '1';
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
