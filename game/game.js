'use strict';
/*
 * «مارمولک عاشق» — بازی گیم‌جم OpenGame
 *
 * کاملاً استاتیک: بدون سرور و بدون درخواست خارجی. مارمولک با اسپرایت‌های
 * PNG محلی (assets/) رسم می‌شود؛ صدای تپش قلب با WebAudio سنتز می‌شود.
 * ماوس‌محور (طبق قوانین جم: بازی فقط-لمسی واجد شرایط نیست).
 *
 * مکانیک:
 *  - ناز با ماوس (درگ روی بدن مارمولک) + پنجرهٔ سرعت طلایی
 *  - سه متر: عشق، حوصله، ناراحتی
 *  - برگشتن سر + پنجرهٔ کوتاه بوس (کلیک روی لب، یا Space وقتی ماوس روی لب است)
 *  - گریه و قهر؛ سه قهر پیاپی = مارمولک می‌رود (پایان بد + شروع دوباره)
 *  - مرحلهٔ ۱ (آشنایی) کامل + پیشرفت به مرحلهٔ ۲ (دوستی)؛ مرحلهٔ ۲ پنجرهٔ
 *    بوس کوتاه‌تر و خلق‌وخوی دمدمی‌تری دارد
 *  - رویداد پروانه: حواس مارمولک را پرت می‌کند؛ کلیک روی پروانه = حسادت
 *  - رویداد توت‌فرنگی: از بالا می‌افتد؛ با کشیدن به سمت دهان مارمولک خورده
 *    می‌شود و پنجرهٔ بوس بعدی را طولانی‌تر می‌کند
 *  - اسم مارمولک (قابل تغییر در صفحهٔ شروع)
 *
 * موکول به ساخت کامل: مرحله‌های ۳ تا ۵، سه پایان کامل، رویدادهای
 * مارمولک رقیب / باران، آیتم‌های بازشدنی (کلاه، پاپیون، عینک، رنگ).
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
  endLine: $('endLine'), recapBtn: $('recapBtn'), recapBox: $('recapBox'),
  recapFav: $('recapFav'), recapSpace: $('recapSpace'), recapHand: $('recapHand'),
  endTitle: $('endTitle'), langToggle: $('langToggle'),
  langFaBtn: $('langFaBtn'), langEnBtn: $('langEnBtn'),
};

// ---------- ثابت‌ها ----------
const LW = 900, LH = 560;                 // مختصات منطقی صحنه
const GOLDEN_MIN = 150, GOLDEN_MAX = 560; // پنجرهٔ سرعت طلایی (واحد منطقی/ثانیه)
const LOVE_KISS_TRIGGER = 70;              // عشق لازم برای باز شدن پنجرهٔ بوس
const KISS_COOLDOWN = 3.0;                 // ثانیه مکث بین دو پنجرهٔ بوس
const SULK_TIME = 9;                       // قهر ترمیم‌نشده بعد از این مدت تمام می‌شود (ترمیم با صبر ۵ ثانیه‌ای)
const BERRY_RADIUS = 13;                   // شعاع توت‌فرنگی (~۲۶ پیکسل قطر)
const BERRY_FALL_SPEED = 72;               // سرعت افتادن توت‌فرنگی (واحد منطقی/ثانیه)
const BERRY_KISS_BONUS = 1.5;              // افزایش مدت پنجرهٔ بوس بعدی پس از خوردن توت‌فرنگی
const STAGES = [
  null,
  { kissWindow: 3.0, moodiness: 1.0 },
  { kissWindow: 2.0, moodiness: 1.35 },
  { kissWindow: 1.7, moodiness: 1.6 },
  { kissWindow: 1.45, moodiness: 1.85 },
  { kissWindow: 1.25, moodiness: 2.1 },
];
const SESSION_LEN = 150;                   // طول جلسه (ثانیه)؛ غروب نشانهٔ پیشرفت است
const PATIENCE_DRAIN = [0, 0.5, 0.7, 1.0, 1.6, 2.2]; // تخلیهٔ حوصله در هر مرحله
const UPSET_RATE_CAP = 18;                 // سقف افزایش ناراحتی (واحد/ثانیه)
const SIGNAL_WEIGHTS = {                   // وزن حالت‌های سیگنال در هر مرحله [باز، مردد، بسته]
  1: [1, 0, 0], 2: [0.8, 0.2, 0], 3: [0.6, 0.25, 0.15], 4: [0.45, 0.35, 0.20], 5: [0.5, 0.3, 0.20],
};
// سقف کشیدن لباس در هر مرحله (پیشرفت رضایت)
const PULL_CAPS = [0, 0.05, 0.15, 0.45, 0.75, 1.0];

// ---------- دوزبانه (فارسی/English) ----------
const TOUCH = false;
const STRINGS = {
  fa: {
    docTitle: 'مارمولک عاشق',
    title: '🦎 مارمولک عاشق',
    defaultName: 'مارمولک',
    meterLove: '❤️ عشق', meterPatience: '😊 حوصله', meterUpset: '😠 ناراحتی',
    kissTimerLabel: '💋 بوسش کن!',
    stageNames: ['', 'آشنایی', 'دوستی', 'علاقه', 'عشق', 'عاشقانه'],
    stageBadge: 'مرحله {n} — {stage}',
    statusLine: '«{name}» — مرحلهٔ {n} ({stage}) — قهرهای پیاپی: {streak} از ۳',
    hintSulking: 'قهر کرد… بذار آروم بشه 😢',
    hintLeaving: 'داره می‌ره… 💔',
    hintKiss: TOUCH ? 'زود باش! روی لبش بزن! 💋' : 'زود باش! روی لبش کلیک کن! 💋',
    hintBerryDrag: 'توت‌فرنگی رو بکش سمت دهن مارمولک و رها کن! 🍓',
    hintBerryFall: TOUCH ? 'توت‌فرنگی داره می‌افته! با انگشت بکشش سمت دهن مارمولک 🍓' : 'توت‌فرنگی داره می‌افته! با ماوس بکشش سمت دهن مارمولک 🍓',
    hintButterfly: 'پروانه حواسش رو پرت کرده… ناز کمتر اثر می‌کنه!',
    hintTooFast: 'آهسته‌تر! داری عصبی‌ش می‌کنی 😬',
    hintTooSlow: 'یه کم تندتر نازش کن…',
    hintGolden: 'همین سرعت! عالیه! ❤️',
    hintIdle: TOUCH ? 'انگشتت رو روی مارمولک بکش تا نازش کنی' : 'ماوس رو روی مارمولک نگه دار و بکش تا نازش کنی',
    sulkMissed: 'دیر جنبیدی… قهر کرد! 😢',
    sulkBored: 'حوصله‌اش سر رفت و قهر کرد…',
    sulkUpset: 'خیلی عصبی شد و قهر کرد!',
    sulkGeneric: 'قهر کرد!',
    kissToast: 'بوسه! 💋❤️',
    stageUp: 'مرحلهٔ {n}: {stage}! پنجرهٔ بوس کوتاه‌تر شد 💕',
    fellInLove: '{name} عاشقت شد! ❤️',
    jealous: 'حسادت کرد! 😠',
    berryEaten: 'توت‌فرنگی رو خورد! پنجرهٔ بوس بعدی طولانی‌تره 🍓',
    berryFell: 'اون مال مورچه‌هاست. اونا هم مهمانن. 🍓',
    kissOpen: 'برگشت! زود باش، بوسش کن! 💋',
    endLeftTitle: '💔 مارمولک رفت…',
    endLeftText: '{name} سه بار قهر کرد و رفت… دوباره امتحان کن، این بار آروم‌تر نازش کن!',
    endLoveTitle: '💖 عاشق ابدی',
    endLoveText: '{name} عاشقت شد و موند. گوش دادی، صبر کردی، به جزئیات توجه کردی — رازش همین بود.',
    endFriendTitle: '🌸 دوست معمولی',
    endFriendText: 'مهربان بودی. بهت اعتماد دارد. بعضی حس‌ها آهسته‌تر رشد می‌کنند.',
    intro: TOUCH
      ? 'یه مارمولک بامزه پشت به تو نشسته و منتظر نازه. با <b>انگشت</b> نازش کن تا سرش رو برگردونه — بعد سریع بوسش کن!'
      : 'یه مارمولک بامزه پشت به تو نشسته و منتظر نازه. با <b>ماوس</b> نازش کن تا سرش رو برگردونه — بعد سریع بوسش کن!',
    inst1: TOUCH ? '👆 انگشتت رو روی بدن مارمولک نگه دار و بکش؛ سرعت درست رو پیدا کن — نه خیلی تند، نه خیلی کند.' : '🖱️ ماوس رو روی بدن مارمولک نگه دار و بکش؛ سرعت درست رو پیدا کن — نه خیلی تند، نه خیلی کند.',
    inst2: TOUCH ? '💋 وقتی عشق پر شد و مارمولک برگشت، سریع روی لبش بزن.' : '💋 وقتی عشق پر شد و مارمولک برگشت، سریع روی لبش کلیک کن (یا Space بزن).',
    inst3: '😢 اگه دیر بجنبی قهر می‌کنه؛ سه بار قهر پشت سر هم = مارمولک می‌ره.',
    inst4: TOUCH ? '🦋 پروانه حواسش رو پرت می‌کنه؛ روش نزن، وگرنه حسادت می‌کنه!' : '🦋 پروانه حواسش رو پرت می‌کنه؛ روش کلیک نکن، وگرنه حسادت می‌کنه!',
    inst5: TOUCH ? '🍓 توت‌فرنگی که افتاد، با انگشت بکشش سمت دهن مارمولک تا بخوره و پنجرهٔ بوس بعدی طولانی‌تر بشه.' : '🍓 توت‌فرنگی که افتاد، با ماوس بکشش سمت دهن مارمولک تا بخوره و پنجرهٔ بوس بعدی طولانی‌تر بشه.',
    inst6: '✨ نقطه‌های براق روی بدن مارمولک، نقطهٔ محبوبشن — اونجا ناز کنی عشق بیشتری می‌گیری.',
    nameLabel: 'اسم مارمولک:',
    startBtn: 'شروع بازی',
    restartBtn: 'دوباره ببینش',
    hintGarment: 'می‌تونی بند لباسش رو آروم بکشی… ولی به حد هر مرحله احترام بذار',
    hintPulling: 'آروم… آروم…',
    holdFirm1: 'هی! هنوز زوده…',
    holdFirm2: 'نه نه… اول باهام دوست شو',
    respect1: 'آفرین… صبوری بلدی',
    respect2: 'همینه… عجله نمی‌کنی، خوشم میاد',
    shiftFirst: 'اوه… یه کم جابه‌جا شد…',
    nearFull: 'نزدیکه… قلبم داره تند می‌زنه',
    fullRemoval: 'وای! …حالا فقط قلبا موندن',
    selfRemoval: 'خودم درش آوردم… حالا چی؟',
    redress: 'بسه دیگه… دوباره می‌پوشم',
    sulkPullRefusal: 'قهرم! الان نه…',
    // --- لایهٔ آداب معاشرت و طنز (گام ۴) ---
    segNames: ['دم', 'پایین‌تنه', 'شکم', 'سینه', 'سر'],
    humorFast: 'قالی شب عید نیستم. آروم‌تر.',
    humorSlow: 'چای‌م سرد شد تا این یکی برسه.',
    humorButterfly: 'نه نه، برو. پروانهه آدم خوبیه.',
    humorSulk: 'قهر نیستم. این دیوار خیلی جالبه.',
    humorBerry: 'اون مال مورچه‌هاست. اونا هم مهمانن.',
    principleSpace: 'یه لحظه لازم داشت. تو بهش دادی.',
    principleRepair: 'عصبانی نیست. فقط می‌خواست ازش پرسیده بشه.',
    principleInitiation: 'این بار اون به سمتت دست دراز کرد.',
    principleSpot: 'این نقطهٔ محبوبشه. امیدواره یادت بمونه.',
    hintUnsure: 'مردده… آروم‌تر، فقط نقطهٔ محبوبش رو ناز کن',
    hintClosed: 'الان فضا می‌خواد… دست نگه دار',
    closedWaited: 'ممنون که صبر کردی…',
    reverseHint: 'خودش به سمتت اومد! روی دستش کلیک کن 🤲',
    reverseRetreat: 'اوه… عقب کشید. اول دستش، نه لبش',
    reverseMissed: 'دستش رو پس کشید… شاید دفعهٔ بعد',
    finalKissHint: 'بوس آخر: اول دستش، بعد لبش 💋',
    shyCovered: 'دهنش رو پوشوند… زودتر تصمیم بگیر',
    sulkRepairHint: 'قهره… یا صبر کن، یا با توت‌فرنگی عذرخواهی کن 🍓',
    apologyDone: 'عذرخواهیت رو قبول کرد 🍓',
    repairDone: 'برگشت… صبرت جواب داد',
    sneezeHint: 'داره عطسه می‌کنه! اول دستمال، بعد بینی 🤧',
    sneezeDone: 'آخی… ممنون! 🤧💕',
    sneezeFail: 'عطسه کرد… دستمال دیر رسید',
    coldHint: 'دستات سرده! آروم‌تر ناز کن، یا سوپ بده 🍲',
    soupDone: 'سوپ گرمش کرد! 🍲💕',
    glanceHint: 'قلبش روی پروانه‌ست… با ناز طلایی برش گردون 🦋',
    glanceDone: 'قلبش برگشت پیش تو 💖',
    rainHint: 'بارون اومده… دستت می‌لغزه، آروم‌تر 🌧️',
    rivalHint: 'یه مارمولک دیگه اومده… حواست به خودش باشه',
    rivalJealous: 'داری اون رو ناز می‌کنی؟! 😠',
    rivalIgnored: 'دیدی که موندی… 💕',
    leaveBoundary: 'هی ازت فضا خواست. وقتی امن حس کند، برمی‌گردد.',
    leaveApology: 'منتظر یه عذرخواهی موند که نیومد. در هنوز بازه.',
    leaveRush: 'دوستت داشت. فقط حس کرد عجله داری.',
    endLoveLine: '«خوبه. به مامانم می‌گم. جمعه با شیرینی بیا.»',
    endFriendLine: '«مثل داداشمی. با گرما می‌گم. تقریباً.»',
    endLeftLine: '«می‌رم خونهٔ مامانم. در قفل نیست.»',
    seeNeedsBtn: 'ببین چی لازم داشت',
    recapTitle: 'چی لازم داشت؟',
    recapFav: 'نقطهٔ محبوبش: {seg}',
    recapSpace: '{n} بار ازت فضا خواست',
    recapHandYes: 'به سمتت دست دراز کرد — و تو گرفتیش 🤲',
    recapHandNo: 'هنوز دستش رو به سمتت دراز نکرده بود',
  },
  en: {
    docTitle: 'Lovelorn Lizard',
    title: '🦎 Lovelorn Lizard',
    defaultName: 'Lizzy',
    meterLove: '❤️ Love', meterPatience: '😊 Patience', meterUpset: '😠 Upset',
    kissTimerLabel: '💋 Kiss her!',
    stageNames: ['', 'First Meeting', 'Friendship', 'Fondness', 'Love', 'Romance'],
    stageBadge: 'Stage {n} — {stage}',
    statusLine: '"{name}" — Stage {n} ({stage}) — sulks in a row: {streak} of 3',
    hintSulking: "She's sulking… give her a moment 😢",
    hintLeaving: "She's leaving… 💔",
    hintKiss: TOUCH ? 'Quick! Tap her lips! 💋' : 'Quick! Click her lips! 💋',
    hintBerryDrag: 'Drag the strawberry to her mouth and let go! 🍓',
    hintBerryFall: TOUCH ? 'A strawberry is falling! Drag it to her mouth with your finger 🍓' : 'A strawberry is falling! Drag it to her mouth with the mouse 🍓',
    hintButterfly: 'The butterfly has her attention… petting works half as well!',
    hintTooFast: "Slower! You're making her nervous 😬",
    hintTooSlow: 'A little faster, gently…',
    hintGolden: 'That speed! Perfect! ❤️',
    hintIdle: TOUCH ? 'Drag your finger over the lizard to pet her' : 'Hold the mouse on the lizard and drag to pet her',
    sulkMissed: "Too slow… she's sulking! 😢",
    sulkBored: 'She got bored and sulked…',
    sulkUpset: 'That was too much — she sulked!',
    sulkGeneric: "She's sulking!",
    kissToast: 'A kiss! 💋❤️',
    stageUp: 'Stage {n}: {stage}! The kiss window got shorter 💕',
    fellInLove: '{name} fell in love with you! ❤️',
    jealous: 'Jealous! 😠',
    berryEaten: 'She ate the strawberry! The next kiss window is longer 🍓',
    berryFell: "That one is for the ants. They're guests too. 🍓",
    kissOpen: 'She turned! Quick — kiss her! 💋',
    endLeftTitle: '💔 She left…',
    endLeftText: '{name} sulked three times and left… Try again — gentler this time. A lady notices how you handle a "no".',
    endLoveTitle: '💖 Eternal Love',
    endLoveText: '{name} adores you. You listened, you waited, you noticed the little things. That\'s the whole secret.',
    endFriendTitle: '🌸 Just Friends',
    endFriendText: 'You were kind. She trusts you. Some feelings grow slower.',
    intro: TOUCH
      ? 'A cute little lizard is sitting with her back to you, waiting to be petted. Pet her with your <b>finger</b> until she turns her head — then kiss her, quick!'
      : 'A cute little lizard is sitting with her back to you, waiting to be petted. Pet her with the <b>mouse</b> until she turns her head — then kiss her, quick!',
    inst1: TOUCH ? '👆 Drag your finger over her body. Find the right speed — not too fast, not too slow. She can tell.' : '🖱️ Hold the mouse on her body and drag. Find the right speed — not too fast, not too slow. She can tell.',
    inst2: TOUCH ? '💋 When her love fills up and she turns, tap her lips fast. Timing is everything.' : '💋 When her love fills up and she turns, click her lips fast (or press Space). Timing is everything.',
    inst3: '😢 Too slow and she sulks. Three sulks in a row and she leaves. Respect the mood.',
    inst4: TOUCH ? "🦋 The butterfly steals her attention. Don't tap it — jealousy is real." : "🦋 The butterfly steals her attention. Don't click it — jealousy is real.",
    inst5: TOUCH ? '🍓 When a strawberry falls, drag it to her mouth with your finger. Small kindnesses count.' : '🍓 When a strawberry falls, drag it to her mouth with the mouse. Small kindnesses count.',
    inst6: '✨ The sparkling spot is her favorite. Pet there for extra love. Knowing her preferences matters.',
    nameLabel: 'Her name:',
    startBtn: 'Start',
    restartBtn: 'Meet her again',
    hintGarment: "You could gently tug her bikini… but respect each stage's limit",
    hintPulling: 'Gently… gently…',
    holdFirm1: 'Hey! Too soon…',
    holdFirm2: 'Nope… befriend me first',
    respect1: 'Good… you know how to wait',
    respect2: "That's it… no rushing. I like that",
    shiftFirst: 'Oh… it shifted a little…',
    nearFull: 'Almost… my heart is racing',
    fullRemoval: 'Oh my! …now only the hearts remain',
    selfRemoval: 'I took it off myself… now what?',
    redress: "That's enough… putting it back on",
    sulkPullRefusal: "I'm sulking! Not now…",
    // --- etiquette layer + humor (step 4) ---
    segNames: ['her tail', 'her hips', 'her belly', 'her chest', 'her head'],
    humorFast: "I'm not a carpet before Nowruz. Slower.",
    humorSlow: 'My tea went cold waiting for that one.',
    humorButterfly: 'No, no. Go on. The butterfly seems nice.',
    humorSulk: "I'm not sulking. This wall is just very interesting.",
    humorBerry: "That one is for the ants. They're guests too.",
    principleSpace: 'She needed a moment. You gave it to her.',
    principleRepair: "She's not angry. She just wanted to be asked.",
    principleInitiation: 'This time, she reached for you.',
    principleSpot: "That's her favorite spot. She hopes you'll remember.",
    hintUnsure: "She's unsure… slower, and only her favorite spot",
    hintClosed: 'She needs space right now… hands off',
    closedWaited: 'Thanks for waiting…',
    reverseHint: 'She came to you! Click her hand 🤲',
    reverseRetreat: 'Oh… she pulled back. Her hand first, not her lips',
    reverseMissed: 'She took her hand back… maybe next time',
    finalKissHint: 'The final kiss: her hand first, then her lips 💋',
    shyCovered: 'She covered her mouth… decide sooner',
    sulkRepairHint: "She's sulking… wait it out, or apologize with a strawberry 🍓",
    apologyDone: 'She accepted your apology 🍓',
    repairDone: "She's back… your patience worked",
    sneezeHint: "She's about to sneeze! Tissue first, then her nose 🤧",
    sneezeDone: 'Ahh… thank you! 🤧💕',
    sneezeFail: 'She sneezed… the tissue was late',
    coldHint: 'Your hands are cold! Pet slower, or offer soup 🍲',
    soupDone: 'The soup warmed her up! 🍲💕',
    glanceHint: 'Her heart is on the butterfly… win it back with golden petting 🦋',
    glanceDone: 'Her heart came back to you 💖',
    rainHint: "It's raining… your hand slips, go slower 🌧️",
    rivalHint: 'Another lizard showed up… keep your eyes on her',
    rivalJealous: "You're petting HER?! 😠",
    rivalIgnored: 'She saw that you stayed… 💕',
    leaveBoundary: 'She kept asking for space. When she feels safe, she will return.',
    leaveApology: 'She waited for an apology that never came. The door is still open.',
    leaveRush: 'She liked you. She just felt rushed.',
    endLoveLine: "\u201cGood. I'll tell my mother. Bring pastries on Friday.\u201d",
    endFriendLine: "\u201cYou're like a brother to me. I mean that warmly. Mostly.\u201d",
    endLeftLine: "\u201cI'm going to my mother's. The door isn't locked.\u201d",
    seeNeedsBtn: 'See what she needed',
    recapTitle: 'What did she need?',
    recapFav: 'Her favorite spot: {seg}',
    recapSpace: 'She asked you for space {n} times',
    recapHandYes: 'She reached for you — and you took her hand 🤲',
    recapHandNo: "She hadn't reached for you yet",
  },
};

let LANG = 'fa';
try {
  const saved = localStorage.getItem('lizard-lang');
  if (saved === 'fa' || saved === 'en') LANG = saved;
} catch (e) { /* حافظه در دسترس نیست */ }

function faNum(n) {
  return String(n).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
}
function t(key, vars) {
  let s = (STRINGS[LANG] && STRINGS[LANG][key]) ?? STRINGS.fa[key] ?? key;
  if (vars) {
    for (const k in vars) {
      const v = (LANG === 'fa' && typeof vars[k] === 'number') ? faNum(vars[k]) : vars[k];
      s = s.split('{' + k + '}').join(String(v));
    }
  }
  return s;
}
function stageName(n) {
  const names = STRINGS[LANG].stageNames;
  return names[n] || names[1];
}
function updateStageBadge() {
  els.stageBadge.textContent = t('stageBadge', { n: S ? S.stage : 1, stage: stageName(S ? S.stage : 1) });
}
function renderToast() {
  if (!S || !S.lastToast) return;
  els.toast.textContent = t(S.lastToast.key, S.lastToast.vars);
}
function renderEnd() {
  const kind = S ? S.ending : 'left';
  const titleKey = kind === 'love' ? 'endLoveTitle' : kind === 'friend' ? 'endFriendTitle' : 'endLeftTitle';
  const textKey = kind === 'love' ? 'endLoveText' : kind === 'friend' ? 'endFriendText' : 'endLeftText';
  els.endTitle.textContent = t(titleKey);
  let txt = t(textKey, { name: S ? S.name : t('defaultName') });
  if (kind === 'left' && S) {
    const lk = S.leaveReason === 'boundary' ? 'leaveBoundary' : S.leaveReason === 'apology' ? 'leaveApology' : 'leaveRush';
    txt = t(lk);
  }
  els.endText.textContent = txt;
  const lineKey = kind === 'love' ? 'endLoveLine' : kind === 'friend' ? 'endFriendLine' : 'endLeftLine';
  els.endLine.textContent = t(lineKey);
  // خلاصهٔ «ببین چی لازم داشت»
  const segs = STRINGS[LANG].segNames;
  els.recapFav.textContent = t('recapFav', { seg: segs[(S ? S.favSeg : 3) - 1] });
  els.recapSpace.textContent = t('recapSpace', { n: S ? S.quality.closedCount : 0 });
  els.recapHand.textContent = t(S && S.quality.initiations > 0 ? 'recapHandYes' : 'recapHandNo');
}
function applyLang(lang) {
  LANG = (lang === 'en') ? 'en' : 'fa';
  try { localStorage.setItem('lizard-lang', LANG); } catch (e) { /* نادیده بگیر */ }
  document.documentElement.lang = LANG;
  document.documentElement.dir = LANG === 'fa' ? 'rtl' : 'ltr';
  document.title = t('docTitle');
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-html]').forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
  els.langToggle.textContent = LANG === 'fa' ? 'English' : 'فارسی';
  els.langFaBtn.classList.toggle('active', LANG === 'fa');
  els.langEnBtn.classList.toggle('active', LANG === 'en');
  // اسم پیش‌فرض فقط وقتی عوض می‌شود که بازیکن اسم خودش را ننوشته باشد
  const cur = els.nameInput.value.trim();
  if (cur === '' || cur === STRINGS.fa.defaultName || cur === STRINGS.en.defaultName) {
    els.nameInput.value = t('defaultName');
  }
  updateStageBadge();
  if (S) {
    if (S.toastUntil && S.time <= S.toastUntil) renderToast();
    if (S.state === 'ended') renderEnd();
    updateHint();
  }
}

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
  holdfirm: { src: 'assets/holdfirm.png', head: [0.557, 0.175], mouth: [0.596, 0.286] },
  shycover: { src: 'assets/shycover.png', head: [0.657, 0.192], mouth: [0.704, 0.348] },
  bottomhold: { src: 'assets/bottomhold.png', head: [0.658, 0.198], mouth: [0.769, 0.294] },
};
// تکه‌های لباس برای پرواز هنگام درآوردن
const PIECES = {};
for (const k of ['top', 'bottom']) {
  const img = new Image();
  img.src = 'assets/' + k + '.png';
  PIECES[k] = img;
}
const CRYSTAL = new Image();
CRYSTAL.src = 'assets/crystal-heart.png';
// ناحیه‌های لباس روی اسپرایت‌های روبه‌رو (کسری، اندازه‌گیری‌شده روی front.png)
const GARMENT_ZONES = {
  top:    { x0: 0.370, x1: 0.790, y0: 0.340, y1: 0.570 },
  bottom: { x0: 0.310, x1: 0.835, y0: 0.605, y1: 0.825 },
};
const GARMENT_BANDS = {
  top:    { x0: 0.320, x1: 0.840, y0: 0.320, y1: 0.590, travel: 0.14 },
  bottom: { x0: 0.270, x1: 0.870, y0: 0.590, y1: 0.850, travel: 0.10 },
};
const FRONT_KEYS = ['front', 'shy', 'heart', 'bliss', 'kiss', 'holdfirm', 'shycover', 'bottomhold', 'sulk', 'vidIdle', 'vidTurn', 'vidSulk'];
// ناحیه‌های لباس روی فریم‌های ویدیویی (کسری از فریم، اندازه‌گیری‌شده)
const GARMENT_ZONES_VID = {
  vidIdle: { top: { x0: 0.30, x1: 0.74, y0: 0.32, y1: 0.48 }, bottom: { x0: 0.28, x1: 0.76, y0: 0.52, y1: 0.67 } },
  vidTurn: { top: { x0: 0.30, x1: 0.74, y0: 0.32, y1: 0.48 }, bottom: { x0: 0.28, x1: 0.76, y0: 0.52, y1: 0.67 } },
  vidSulk: { top: { x0: 0.48, x1: 0.74, y0: 0.30, y1: 0.46 }, bottom: { x0: 0.42, x1: 0.72, y0: 0.52, y1: 0.65 } },
};
function garmentZonesFor(key) {
  return GARMENT_ZONES_VID[key] || GARMENT_ZONES;
}
const BAND_CANVASES = {};
function buildBands(key) {
  const img = SPRITES[key];
  if (!img || !img.naturalWidth) return;
  BAND_CANVASES[key] = {};
  for (const gk of ['top', 'bottom']) {
    const b = GARMENT_BANDS[gk];
    const sx = b.x0 * img.naturalWidth, sy = b.y0 * img.naturalHeight;
    const sw = (b.x1 - b.x0) * img.naturalWidth, sh = (b.y1 - b.y0) * img.naturalHeight;
    const c = document.createElement('canvas');
    c.width = Math.round(sw); c.height = Math.round(sh);
    const cx = c.getContext('2d');
    cx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
    // محو لبه‌ها تا برش با بدن یکی شود
    cx.globalCompositeOperation = 'destination-in';
    const grad = cx.createLinearGradient(0, 0, 0, c.height);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.18, 'rgba(0,0,0,1)');
    grad.addColorStop(0.82, 'rgba(0,0,0,1)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    cx.fillStyle = grad;
    cx.fillRect(0, 0, c.width, c.height);
    const gradX = cx.createLinearGradient(0, 0, c.width, 0);
    gradX.addColorStop(0, 'rgba(0,0,0,0)');
    gradX.addColorStop(0.12, 'rgba(0,0,0,1)');
    gradX.addColorStop(0.88, 'rgba(0,0,0,1)');
    gradX.addColorStop(1, 'rgba(0,0,0,0)');
    cx.fillStyle = gradX;
    cx.fillRect(0, 0, c.width, c.height);
    BAND_CANVASES[key][gk] = c;
  }
}
const SPRITES = {};
let spritesSettled = 0;
for (const k in SPRITE_DEFS) {
  const img = new Image();
  img.onload = img.onerror = () => {
    if (FRONT_KEYS.includes(k)) buildBands(k);
    spritesSettled += 1;
    if (spritesSettled >= Object.keys(SPRITE_DEFS).length) document.body.dataset.sprites = '1';
  };
  img.src = SPRITE_DEFS[k].src;
  SPRITES[k] = img;
}
// ---------- انیمیشن‌های ویدیویی (اسپرایت‌استریپ از کلیپ‌های i2v) ----------
// فریم‌ها از کلیپ‌های image-to-video بریده و شفاف شده‌اند؛ لنگرها روی
// فریم نمایندهٔ هر استریپ اندازه‌گیری شده‌اند (کسری از فریم).
const ANIM_STRIPS = {
  vidTurn:     { src: 'assets/anim-turn.png',     frames: 35, fw: 277, fh: 392, fps: 24, head: [0.54, 0.16], mouth: [0.44, 0.228] },
  vidSulk:     { src: 'assets/anim-sulk.png',     frames: 49, fw: 266, fh: 392, fps: 24, head: [0.63, 0.16], mouth: [0.81, 0.245] },
  vidIdle:     { src: 'assets/anim-idle.png',     frames: 72, fw: 266, fh: 392, fps: 24, head: [0.52, 0.17], mouth: [0.52, 0.265] },
  vidKissblow: { src: 'assets/anim-kissblow.png', frames: 65, fw: 259, fh: 392, fps: 24, head: [0.50, 0.15], mouth: [0.50, 0.235] },
};
let animsSettled = 0;
for (const k in ANIM_STRIPS) {
  const st = ANIM_STRIPS[k];
  st.ready = false;
  st.img = new Image();
  st.img.onload = () => { st.ready = true; animsSettled += 1; if (animsSettled >= Object.keys(ANIM_STRIPS).length) document.body.dataset.anims = '1'; };
  st.img.onerror = () => { st.ready = false; animsSettled += 1; if (animsSettled >= Object.keys(ANIM_STRIPS).length) document.body.dataset.anims = '1'; };
  st.img.src = st.src;
}
function pingpong(t, n) {
  if (n <= 1) return 0;
  const period = 2 * (n - 1);
  const i = ((t % period) + period) % period;
  return i < n ? i : period - i;
}
// موقعیت کسری در استریپ: پخش با درون‌یابی بین دو فریم همسایه انجام می‌شود
// تا حرکت ۲۴ فریمی روی نمایشگر ۶۰ هرتزی پیوسته دیده شود (بدون پله).
function pingpongF(t, n) {
  if (n <= 1) return 0;
  const period = 2 * (n - 1);
  let i = t % period;
  if (i < 0) i += period;
  return i <= n - 1 ? i : period - i;
}
function vidFrameF(key) {
  const st = ANIM_STRIPS[key];
  if (!st) return 0;
  if (key === 'vidTurn') return clamp((S.headTurn - 0.10) / 0.90, 0, 1) * (st.frames - 1);
  if (key === 'vidIdle') return pingpongF(S.time * st.fps, st.frames);
  if (key === 'vidSulk') return pingpongF(Math.max(0, S.time - S.sulkStartT) * st.fps, st.frames);
  if (key === 'vidKissblow') return clamp((S.time - S.kissblowAnimStart) / 2.2, 0, 1) * (st.frames - 1);
  return 0;
}
function vidFrame(key) {
  return Math.round(vidFrameF(key));
}
// شکل‌دهی وزن‌های ترکیب چهره: عبور سریع از ناحیهٔ میانی تا «دو صورت»
// روی هم نماند (شبح‌دار شدن از ماندن در وزن ۵۰٪ می‌آید).
function smooth01(x) {
  x = clamp(x, 0, 1);
  return x * x * (3 - 2 * x);
}
function spriteH() { return 455; } // ارتفاع منطقی اسپرایت ایستاده (اسپرایت‌ها ~۶۰۰ پیکسل‌اند)
function kScale() { return spriteH() / 360; } // ضریب مقیاس نسبت به اندازهٔ قبلی (برای حلقه/شعاع‌ها)

// ---------- وضعیت ----------
let S = null;
let lastDt = 0.016;

function freshState(name) {
  return {
    name: name || t('defaultName'),
    state: 'menu',            // menu | playing | sulking | leaving | ended
    time: 0,
    stage: 1,
    love: 0, patience: 80, upset: 0,
    sulkStreak: 0,
    totalKisses: 0, totalSulks: 0,
    ending: 'left',           // left | love | friend
    actBlends: { base: 'front', shy: 0, hold: 0, cover: 0, kiss: 0, pullRatio: 0 },
    garment: {
      top:    { pull: 0, state: 'worn', passedHalf: false, shiftBonus: false, nearLine: false, removedAt: 0, flyT: 99, flyBackT: 99, coverT: 99, snapT: 99, snapFactor: 1 },
      bottom: { pull: 0, state: 'worn', passedHalf: false, shiftBonus: false, nearLine: false, removedAt: 0, flyT: 99, flyBackT: 99, coverT: 99, snapT: 99, snapFactor: 1 },
      pulling: null, pullStartY: 0, pullStartAmount: 0, pullForce: 0, rawPull: 0,
      capHitAt: -99, attempts: [], lastRespectAt: -99,
      holdfirmUntil: 0, holdfirmKey: 'holdfirm', shycoverUntil: 0,
      selfStage: 0, selfT: 0, selfRemovedThisStage5: false,
      holdIdx: 0, respectIdx: 0,
    },
    kissWindow: null,         // { until, duration }
    sessionT: 0,              // زمان جلسه (غروب + پایان تایمر)
    signal: { state: 'open', until: 10, beatUntil: 0, closedAt: 0, pettedInClosed: 0, violatedThis: false },
    quality: { repairs: 0, respects: 0, initiations: 0, violations: 0, closedCount: 0, unrepairedSulks: 0 },
    principles: { space: false, repair: false, initiation: false, spot: false },
    warnT: 0,                 // باند هشدار فشار (۰٫۴ ثانیه پیش از جریمه)
    humorAt: { fast: -99, slow: -99, butterfly: -99 },
    sulkIdleT: 0, sulkApologyUsed: false,
    reverseKiss: null,        // { until } او شروع می‌کند: کلیک روی دست
    finalKiss: null,          // { step, until } بوس نهایی دوکلیکی
    stageKisses: 0,           // بوس‌های موفق در مرحلهٔ فعلی (برای بوس معکوس)
    events: {
      nextIn: 11, rainUntil: 0, coldUntil: 0, coldDone: false,
      sneeze: null, sneezeStages: {}, glanceUntil: 0, glanceAcc: 0,
      rival: { active: false, x: 0, until: 0, petted: false, dir: 1 },
      soup: { active: false, dragging: false, x: 0, y: 0 },
    },
    leaveReason: 'rush',
    tailHmphAt: -99,
    lastKissAt: -10,
    sulkUntil: 0,
    leaveT: 0,
    petting: false,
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
    lastToast: null,
    heartsSpawnAcc: 0,
    // اسپرایت‌ها
    spriteKey: 'back',
    curLayers: null, prevLayers: null, renderLayers: null, fadeT: 1, fadeDur: 0.12,
    blissBlend: 0,
    joyUntil: 0, kissblowUntil: 0,
    kissblowAnimStart: -99, kissblowAnimUntil: 0,  // انیمیشن ویدیویی بوس‌فرستادن
    frontLingerUntil: 0,      // بعد از بوس مدتی رو به بیننده می‌ماند (idle ویدیویی)
    sulkStartT: 0, vidKey: null,
    sideFlip: false,
    // انیمیشن رویه‌ای (زندگی و نرمی حرکت مارمولک)
    anim: {
      phase: 0,            // فاز تنفس (انباشته، بدون پرش هنگام تغییر فرکانس)
      lean: 0,             // خم‌شدن به‌سمت نشانگر هنگام ناز (رادیان، هموار)
      squash: 0,           // فشردگی هنگام ناز (هموار)
      blissAmp: 0,         // دامنهٔ تاب‌خوردن حالت bliss (هموار)
      goldenTime: 0,       // زمان پیوسته در ناحیهٔ طلایی
      anticipation: 0,     // هیجان پیش از برگشتن سر (هموار)
      sulkBlend: 0,        // افتادگی قهر (هموار)
      butterflyBlend: 0,   // خم‌شدن به‌سمت پروانه (هموار)
      kissPopT: 99,        // زمان از باز شدن پنجرهٔ بوس (پاپ اسکیل)
      kissBounceT: 99,     // زمان از بوس موفق (پرش شادی)
      joyBounceT: 99,      // زمان از ارتقای مرحله (پرش بزرگ)
      nodT: 99,            // زمان از خوردن توت‌فرنگی (سر تکان‌دادن)
      prevKiss: false,
      blushLevel: 0, coverBlend: 0, snapBounceT: 99,
      // خروجی نهایی هر فریم:
      rot: 0, scaleX: 1, scaleY: 1, hopY: 0, bobY: 0, skew: 0,
    },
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
let purrOsc = null, purrGain = null;
function updatePurr() {
  if (!actx) return;
  if (!purrOsc) {
    purrOsc = actx.createOscillator();
    purrGain = actx.createGain();
    purrOsc.type = 'sine';
    purrOsc.frequency.value = 52;
    purrGain.gain.value = 0;
    purrOsc.connect(purrGain).connect(actx.destination);
    purrOsc.start();
  }
  const on = S && S.state === 'playing' && S.petting && S.pointer.onBody && inBand(S.speed) && S.signal.state !== 'closed';
  const f = on ? 52 + 26 * S.blissBlend : 52;
  purrOsc.frequency.setTargetAtTime(f, actx.currentTime, 0.1);
  purrGain.gain.setTargetAtTime(on ? 0.045 : 0, actx.currentTime, 0.15);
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

function groundY() { return LH * 0.86; }

// مستطیل پایهٔ رسم اسپرایت: پاها روی زمین، وسط صحنه (بدون انیمیشن)
function spriteRect(key) {
  const strip = ANIM_STRIPS[key];
  if (strip) {
    const h = spriteH();
    const w = h * (strip.fw / strip.fh);
    return { x: LW / 2 - w / 2, y: groundY() - h, w: w, h: h };
  }
  const img = SPRITES[key];
  const natH = (img && img.naturalHeight) || 600;
  const natW = (img && img.naturalWidth) || 400;
  const h = spriteH() * (natH / 600);
  const w = h * (natW / natH);
  return { x: LW / 2 - w / 2, y: groundY() - h, w: w, h: h };
}

// تبدیل نقطهٔ کسری اسپرایت (fx, fy) با انیمیشن فعلی — حول محور پاها.
// همهٔ لنگرها (سر، دهان، لب، نقطهٔ محبوب) از همین مسیر می‌گذرند تا
// حلقهٔ بوس و نقطهٔ کلیک دقیقاً روی اسپرایت متحرک بمانند.
function xformPoint(key, fx, fy) {
  const r = spriteRect(key);
  const A = S.anim;
  let lx = (fx - 0.5) * r.w;
  let ly = (fy - 1) * r.h;
  lx = (lx + A.skew * ly) * A.scaleX;
  ly *= A.scaleY;
  const c = Math.cos(A.rot), s = Math.sin(A.rot);
  return {
    x: LW / 2 + lx * c - ly * s,
    y: groundY() + A.hopY + A.bobY + lx * s + ly * c,
  };
}

function anchorOf(key, which) {
  const def = ANIM_STRIPS[key] || SPRITE_DEFS[key];
  let fx = def[which][0];
  const fy = def[which][1];
  if (key === 'side' && S.sideFlip) fx = 1 - fx;
  return xformPoint(key, fx, fy);
}

function headPos() {
  const r = spriteRect(S.spriteKey);
  const a = anchorOf(S.spriteKey, 'head');
  return { x: a.x, y: a.y, r: r.h * 0.17 * S.anim.scaleY };
}
function mouthPos() { return anchorOf(S.spriteKey, 'mouth'); }
function lipPos() {
  // هنگام پنجرهٔ بوس، لب روی فریم نهایی چرخش ویدیویی است
  if (S && S.kissWindow && ANIM_STRIPS.vidTurn.ready) return anchorOf('vidTurn', 'mouth');
  return anchorOf('kiss', 'mouth');
}

// ناحیه‌های محبوب روی بدن: ۱=دم، ۲=پایین کمر، ۳=پشت، ۴=شانه‌ها، ۵=سر
const FAV_ZONES = [null,
  [0.30, 0.84], [0.00, 0.68], [0.00, 0.50], [0.00, 0.33], [0.00, 0.15],
];
const TAIL_RIGHT = { back: 1, turn: 1, sitting: 1, kissblow: 1 };
function favPoint(seg) {
  const z = FAV_ZONES[seg] || FAV_ZONES[3];
  let zx = z[0];
  if (seg === 1) {
    zx = TAIL_RIGHT[S.spriteKey] ? 0.30 : -0.30;
    if (S.spriteKey === 'side' && S.sideFlip) zx = -zx;
  }
  return xformPoint(S.spriteKey, 0.5 + zx, z[1]);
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

function idleVideoReady() {
  // idle ویدیویی فقط در حالت آرامِ روبه‌رو: سیگنال باز، بدون ناز/کشش/پروانه
  return ANIM_STRIPS.vidIdle.ready && S.state === 'playing' && !S.kissWindow &&
    S.signal.state === 'open' && !S.petting && S.blissBlend < 0.3 &&
    S.headTurn > 0.8 && !(S.butterfly.active && !S.butterfly.fleeing) &&
    !S.reverseKiss && !S.finalKiss && S.time >= S.joyUntil && S.time >= S.kissblowAnimUntil &&
    !S.garment.pulling && S.garment.top.pull <= 0.02 && S.garment.bottom.pull <= 0.02 &&
    S.garment.top.state !== 'removed' && S.garment.bottom.state !== 'removed';
}

function turnLayers() {
  if (ANIM_STRIPS.vidTurn.ready) {
    if (S.headTurn <= 0.10) return [{ key: 'back', a: 1 }];
    if (idleVideoReady()) return [{ key: 'vidIdle', a: 1 }];
    return [{ key: 'vidTurn', a: 1 }];
  }
  return turnLayersStatic();
}

function turnLayersStatic() {
  const t = S.headTurn, fk = faceKey();
  if (t <= 0.15) return [{ key: 'back', a: 1 }];
  if (t < 0.5) {
    const a = smooth01((t - 0.15) / 0.35);
    return [{ key: 'back', a: 1 - a }, { key: 'turn', a: a }];
  }
  if (t < 0.85) {
    const a = smooth01((t - 0.5) / 0.35);
    return [{ key: 'turn', a: 1 - a }, { key: fk, a: a }];
  }
  return [{ key: fk, a: 1 }];
}

function targetLayers() {
  if (S.state === 'menu') return [{ key: 'sitting', a: 1 }];
  if (S.state === 'leaving' || S.state === 'ended') return [{ key: 'back', a: 1 }];
  if (S.state === 'sulking') return [{ key: ANIM_STRIPS.vidSulk.ready ? 'vidSulk' : 'sulk', a: 1 }];
  if (S.kissWindow) {
    // مرحلهٔ ۴: در ۴۰٪ آخر پنجره دهانش را می‌پوشاند
    if (S.stage === 4) {
      const prog = 1 - (S.kissWindow.until - S.time) / S.kissWindow.duration;
      if (prog > 0.6) return [{ key: 'shy', a: 1 }];
    }
    // غنچهٔ لب با چرخش سر به‌تدریج شکل می‌گیرد
    const w = clamp((S.headTurn - 0.45) / 0.55, 0, 1);
    S.actBlends.kiss = w;
    if (ANIM_STRIPS.vidTurn.ready) return [{ key: 'vidTurn', a: 1 }];
    const wk = smooth01(w);
    return [{ key: 'heart', a: 1 - wk }, { key: 'kiss', a: wk }];
  }
  if (S.reverseKiss || S.finalKiss) {
    return [{ key: 'heart', a: 1 }];
  }
  if (S.time < S.kissblowAnimUntil && ANIM_STRIPS.vidKissblow.ready) return [{ key: 'vidKissblow', a: 1 }];
  if (S.time < S.joyUntil) return [{ key: 'joy', a: 1 }];
  if (S.time < S.kissblowUntil) return [{ key: 'kissblow', a: 1 }];
  if (S.garment.selfStage === 1) return [{ key: 'holdfirm', a: 1 }];
  if (S.garment.selfStage === 2 || S.garment.selfStage === 3) return [{ key: 'shycover', a: 1 }];
  if (S.time < S.garment.holdfirmUntil) return [{ key: S.garment.holdfirmKey, a: 1 }];
  if (S.garment.top.state === 'removed' || S.garment.bottom.state === 'removed') {
    return [{ key: 'bliss', a: 1 }];   // حالت پاداش: رو به بیننده با قلب‌ها
  }
  // بازیگری پیوستهٔ لباس: front/bliss ← shy ← holdfirm بر اساس کشش و مقاومت
  {
    const G = S.garment;
    const cap = PULL_CAPS[S.stage] || 1;
    const maxPull = Math.max(G.top.state === 'removed' ? 0 : G.top.pull,
                             G.bottom.state === 'removed' ? 0 : G.bottom.pull);
    const pullRatio = cap > 0 ? clamp(maxPull / cap, 0, 1) : 0;
    if (G.pulling || maxPull > 0.02 || G.pullForce > 0.02 || S.anim.coverBlend > 0.02) {
      const baseKey = S.blissBlend > 0.3 ? 'bliss' : 'front';
      // وزن‌ها با smooth01 شکل می‌گیرند تا حالت میانی (دو صورت) نماند
      const shyW = smooth01(pullRatio) * 0.92;
      const holdW = smooth01(clamp(G.pullForce, 0, 1));
      const coverW = smooth01(clamp(S.anim.coverBlend, 0, 1));
      S.actBlends = { base: baseKey, shy: shyW, hold: holdW, cover: coverW, kiss: 0, pullRatio: pullRatio };
      let layers = [{ key: baseKey, a: 1 - shyW }, { key: 'shy', a: shyW }];
      layers = layers.map((l) => ({ key: l.key, a: l.a * (1 - holdW) }));
      layers.push({ key: G.holdfirmKey, a: holdW });
      layers = layers.map((l) => ({ key: l.key, a: l.a * (1 - coverW) }));
      layers.push({ key: 'shycover', a: coverW });
      return layers.filter((l) => l.a > 0.01);
    }
    S.actBlends = { base: 'front', shy: 0, hold: 0, cover: 0, kiss: 0, pullRatio: pullRatio };
  }
  if (S.blissBlend > 0.02) {
    const bw = smooth01(S.blissBlend);
    const base = turnLayers().map((l) => ({ key: l.key, a: l.a * (1 - bw) }));
    base.push({ key: 'bliss', a: bw });
    return base;
  }
  if (S.butterfly.active && !S.butterfly.fleeing) return [{ key: 'side', a: 1 }];
  return turnLayers();
}

// لایه‌های نهایی با محو متقاطع بین حالت‌ها.
// پنجرهٔ محو کوتاه است (حداکثر ۱۲۰ms؛ حالت‌های خیلی متفاوت ۶۰ms) و با
// smoothstep رد می‌شود تا تصویر دوتاییِ وسط محو روی صفحه نماند.
function computeLayers() {
  const target = targetLayers();
  const tKeys = target.map((l) => l.key).join(',');
  const cKeys = (S.curLayers || []).map((l) => l.key).join(',');
  if (tKeys !== cKeys) {
    S.prevLayers = S.renderLayers || target;
    S.fadeT = 0;
    const prevKeys = new Set((S.prevLayers || []).map((l) => l.key));
    const shared = target.some((l) => prevKeys.has(l.key));
    S.fadeDur = shared ? 0.12 : 0.06;
  }
  S.curLayers = target;
  S.fadeT = Math.min(1, S.fadeT + lastDt / (S.fadeDur || 0.12));
  const f = smooth01(S.fadeT);
  const out = [];
  if (f < 1 && S.prevLayers) {
    for (const l of S.prevLayers) out.push({ key: l.key, a: l.a * (1 - f) });
  }
  for (const l of target) out.push({ key: l.key, a: l.a * f });
  S.renderLayers = out;
  let best = target[0];
  for (const l of target) if (l.a > best.a) best = l;
  S.spriteKey = best.key;
  S.vidKey = ANIM_STRIPS[best.key] ? best.key : null;
  return out;
}

// ---------- انیمیشن رویه‌ای مارمولک ----------
// همهٔ پارامترها با dt هموار می‌شوند (بدون پرش) و خروجی نهایی در
// S.anim.rot/scaleX/scaleY/hopY/bobY نوشته می‌شود؛ رسم و لنگرها هر دو
// از همین خروجی استفاده می‌کنند.
const DEG = Math.PI / 180;
function approach(cur, target, rate, dt) {
  return cur + (target - cur) * (1 - Math.exp(-rate * dt));
}

function updateAnimation(dt) {
  const A = S.anim;
  if (!A) return;
  A.kissPopT += dt; A.kissBounceT += dt; A.joyBounceT += dt; A.nodT += dt;

  // لبهٔ باز شدن پنجرهٔ بوس → پاپ
  const kissNow = !!S.kissWindow;
  if (kissNow && !A.prevKiss) A.kissPopT = 0;
  A.prevKiss = kissNow;

  const onBody = S.petting && S.pointer.onBody;
  const golden = S.state === 'playing' && !S.kissWindow && onBody &&
    S.speed >= GOLDEN_MIN && S.speed <= GOLDEN_MAX;
  A.goldenTime = golden ? A.goldenTime + dt : Math.max(0, A.goldenTime - dt * 2);

  // هدف‌های هموار
  const r0 = spriteRect(S.spriteKey);
  let leanTarget = 0;
  if (onBody) {
    const dx = clamp((S.pointer.x - LW / 2) / (r0.w * 0.5), -1, 1);
    leanTarget = dx * 4 * DEG;              // خم‌شدن به‌سمت نشانگر (تا ۴ درجه)
  }
  A.lean = approach(A.lean, leanTarget, onBody ? 9 : 5, dt); // برگشت ~۰٫۶ ثانیه

  const speedNorm = clamp((S.speed - GOLDEN_MIN) / (GOLDEN_MAX - GOLDEN_MIN), 0, 1);
  let squashTarget = 0;
  if (onBody && S.speed >= GOLDEN_MIN) {
    const pulse = 0.5 + 0.5 * Math.sin(S.time * 10);   // ریتم ناز
    squashTarget = (0.012 + 0.026 * speedNorm) * (0.4 + 0.6 * pulse);
  }
  A.squash = approach(A.squash, squashTarget, 10, dt);

  const blissTarget = clamp(A.goldenTime / 2.5, 0, 1) * S.blissBlend;
  A.blissAmp = approach(A.blissAmp, blissTarget, 3, dt);

  let anticTarget = 0;
  if (S.state === 'playing' && !S.kissWindow) {
    anticTarget = clamp((S.love - 45) / (LOVE_KISS_TRIGGER - 45), 0, 1);
  }
  anticTarget = Math.max(anticTarget, S.headTurn * 0.6);
  A.anticipation = approach(A.anticipation, anticTarget, 4, dt);

  A.sulkBlend = approach(A.sulkBlend, S.state === 'sulking' ? 1 : 0, 4, dt);

  const bfTarget = (S.butterfly.active && !S.butterfly.fleeing) ? 1 : 0;
  A.butterflyBlend = approach(A.butterflyBlend, bfTarget, 4, dt);

  // تنفس: فرکانس با هیجان (برگشتن سر، کشش، bliss) تا ~۰٫۵ هرتز بالا می‌رود
  const capA = PULL_CAPS[S.stage] || 1;
  const maxPullA = Math.max(S.garment.top.state === 'removed' ? 0 : S.garment.top.pull,
                            S.garment.bottom.state === 'removed' ? 0 : S.garment.bottom.pull);
  const pullRatioA = capA > 0 ? clamp(maxPullA / capA, 0, 1) : 0;
  const excitement = clamp(0.4 * A.anticipation + 0.35 * pullRatioA + 0.3 * A.blissAmp, 0, 1);
  const freq = 0.25 + 0.25 * excitement - 0.09 * A.sulkBlend;
  // سرخی گونه‌ها
  const blushTarget = clamp(0.55 * pullRatioA + 0.35 * A.anticipation + 0.3 * A.blissAmp + (S.kissWindow ? 0.25 : 0), 0, 1);
  A.blushLevel += (blushTarget - A.blushLevel) * (1 - Math.exp(-(blushTarget > A.blushLevel ? 3 : 0.8) * dt));
  // ترکیب shycover
  const coverTarget = S.time < S.garment.shycoverUntil ? 1 : 0;
  A.coverBlend += (coverTarget - A.coverBlend) * (1 - Math.exp(-9.5 * dt));
  if (A.snapBounceT < 99) A.snapBounceT += dt;
  A.phase += dt * Math.PI * 2 * freq;
  const breath = Math.sin(A.phase);

  // پرش‌ها
  let hopY = 0, landingSquash = 0;
  if (A.kissBounceT < 0.9) {
    const t = A.kissBounceT, ph = t / 0.45;
    hopY = Math.min(hopY, -14 * Math.abs(Math.sin(Math.PI * ph)) * Math.exp(-1.1 * t));
    const frac = ph - Math.round(ph);
    if (t > 0.06) landingSquash += 0.03 * Math.exp(-Math.pow(frac * 6, 2)) * Math.exp(-1.1 * t);
  }
  if (A.joyBounceT < 1.6) {
    const t = A.joyBounceT, ph = t / 0.5;
    hopY = Math.min(hopY, -22 * Math.abs(Math.sin(Math.PI * ph)) * Math.exp(-0.8 * t));
    const frac = ph - Math.round(ph);
    if (t > 0.06) landingSquash += 0.035 * Math.exp(-Math.pow(frac * 6, 2)) * Math.exp(-0.8 * t);
  }

  // سر تکان‌دادن بعد از خوردن توت‌فرنگی (دو فرورفتگی کوچک)
  let nod = 0;
  if (A.nodT < 0.5) nod = 0.025 * Math.abs(Math.sin(Math.PI * A.nodT / 0.25)) * Math.exp(-2 * A.nodT);

  // پاپ باز شدن پنجرهٔ بوس: ۱٫۰۳ ← ۱٫۰ با اورشوت ملایم
  let pop = 1;
  if (A.kissPopT < 0.6) pop = 1 + 0.03 * Math.exp(-6 * A.kissPopT) * Math.cos(10 * A.kissPopT);

  // چرخش نهایی
  const idleSway = Math.sin(S.time * 0.7) * 1.2 * DEG * (1 - A.sulkBlend * 0.5);
  const blissSway = Math.sin(S.time * 2.4) * 3 * DEG * A.blissAmp;
  const sulkRot = (S.pointer.x && S.pointer.x < LW / 2 ? 3 : -3) * DEG * A.sulkBlend;
  const bfDir = S.butterfly.x < LW / 2 ? -1 : 1;
  const bfLean = bfDir * 3.5 * DEG * A.butterflyBlend;
  let joyWiggle = 0;
  if (A.joyBounceT < 1.6) joyWiggle = Math.sin(A.joyBounceT * 10) * 3 * DEG * Math.exp(-1.5 * A.joyBounceT);

  // واکنش به دست هنگام کشیدن لباس: مقاومت = دور شدن؛ اجازه در مرحله‌های ۴-۵ = نزدیک شدن
  let pullLean = 0;
  if (S.garment.pulling) {
    const dirSign = (S.pointer.x && S.pointer.x < LW / 2) ? -1 : 1;
    if (S.garment.pullForce > 0.25) pullLean = -dirSign * 2 * DEG * S.garment.pullForce;
    else if (S.stage >= 4) pullLean = dirSign * 1.5 * DEG * pullRatioA;
  }
  // ریزحرکت: کج‌شدن سر با نویز آهسته + تاب دم‌وار (skew)
  const headTilt = (Math.sin(S.time * 0.37) + Math.sin(S.time * 0.53 + 1.7)) * 0.4 * DEG * (1 - A.sulkBlend * 0.6);
  A.skew = Math.sin(S.time * (1.1 + A.blissAmp * 0.9)) * 0.0105 * (1 + A.blissAmp * 0.6);
  // سیگنال: مردد/بسته = چرخش ملایم دور از بیننده
  let signalRot = 0;
  if (S.signal.state === 'unsure') signalRot = 1.5 * DEG;
  else if (S.signal.state === 'closed') signalRot = 3 * DEG;
  // دم خائن در قهر: اشاره‌گر آرام = بدن به سمتش می‌خزد؛ تند = «همف»
  let tailRot = 0;
  if (S.state === 'sulking' && S.pointer.x) {
    const dirSign2 = S.pointer.x < LW / 2 ? -1 : 1;
    if (S.speed > 560) {
      tailRot = -dirSign2 * 2 * DEG;
      if (S.time - S.tailHmphAt > 1.2) { S.tailHmphAt = S.time; tone(180, 120, 0.12, 0.1, 'triangle'); }
    } else if (S.speed < 200) {
      tailRot = dirSign2 * 2.5 * DEG;
    }
  }
  A.rot = idleSway + A.lean + blissSway + sulkRot + bfLean + joyWiggle + pullLean + headTilt + signalRot + tailRot;
  const vidBreath = S.vidKey === 'vidIdle' ? 0.25 : 1;   // ویدیوی idle خودش نفس می‌کشد
  const breathScale = 0.012 * breath * vidBreath;
  const crouch = 0.02 * A.anticipation * (S.kissWindow ? 0 : 1);
  const droop = 0.03 * A.sulkBlend;
  A.scaleY = (1 + breathScale - A.squash - crouch - droop - nod - landingSquash) * pop;
  A.scaleX = (1 - breathScale * 0.4 + A.squash * 0.6 + crouch * 0.3 + landingSquash * 0.5) * pop;
  if (A.snapBounceT < 0.3) hopY -= 4 * Math.sin(Math.PI * A.snapBounceT / 0.3);
  A.hopY = hopY;
  A.bobY = -1.5 * breath * vidBreath - 1.0 * A.blissAmp * Math.sin(S.time * 2.4);
}

// ---------- ذره‌ها ----------
function spawnHeart(x, y, big) {
  // قلب‌های بوس: شناور و تاب‌خورنده، ~۱٫۲ ثانیه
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
function showToast(key, vars) {
  S.lastToast = { key: key, vars: vars || null };
  renderToast();
  els.toast.classList.remove('hidden');
  S.toastUntil = S.time + 2.5;
}

// ---------- مکانیک لباس (کشیدن با پیشرفت رضایت) ----------
function garmentKey() {
  // لایهٔ روبه‌روی غالب (حتی وسط محو متقاطع) مبنای ناحیه‌های لباس است
  let best = null, bestA = 0.005;  // هر لایهٔ روبه‌روی حاضر لنگر ناحیهٔ لباس است (حتی کم‌رنگ)
  for (const l of (S.renderLayers || [])) {
    if (FRONT_KEYS.includes(l.key) && l.a > bestA) { best = l.key; bestA = l.a; }
  }
  if (best) return best;
  return FRONT_KEYS.includes(S.spriteKey) ? S.spriteKey : null;
}
function pointerToSpriteFrac(p) {
  const r = spriteRect(garmentKey() || S.spriteKey);
  const A = S.anim;
  const dx = p.x - LW / 2;
  const dy = p.y - (groundY() + A.hopY + A.bobY);
  const c = Math.cos(-A.rot), sn = Math.sin(-A.rot);
  let lx = dx * c - dy * sn;
  let ly = dx * sn + dy * c;
  lx /= A.scaleX; ly /= A.scaleY;
  return { fx: lx / r.w + 0.5, fy: ly / r.h + 1 };
}
function garmentAt(p) {
  if (!garmentKey()) return null;
  const f = pointerToSpriteFrac(p);
  const zones = garmentZonesFor(garmentKey());
  for (const gk of ['top', 'bottom']) {
    const z = zones[gk];
    if (f.fx >= z.x0 && f.fx <= z.x1 && f.fy >= z.y0 && f.fy <= z.y1) return gk;
  }
  return null;
}
function garmentZonePoint(gk) {
  const z = garmentZonesFor(garmentKey() || S.spriteKey)[gk];
  return xformPoint(garmentKey() || S.spriteKey, (z.x0 + z.x1) / 2, (z.y0 + z.y1) / 2);
}
function zoneHeartsBurst(gk, n) {
  const c = garmentZonePoint(gk);
  for (let i = 0; i < n; i++) {
    spawnHeart(c.x + (Math.random() * 70 - 35), c.y - 10 - Math.random() * 26, true);
  }
}
function removeGarment(gk, silent) {
  const g = S.garment[gk];
  g.state = 'removed';
  g.pull = 1;
  g.removedAt = S.time;
  g.flyT = 0;
  g.coverT = 0;
  if (!silent) {
    S.love = clamp(S.love + 15, 0, 100);
    showToast('fullRemoval');
    S.anim.joyBounceT = 0;
    zoneHeartsBurst(gk, 10);
  }
}
function redressGarment(gk) {
  const g = S.garment[gk];
  if (g.state !== 'removed') return;
  g.state = 'worn';
  g.pull = 0;
  g.passedHalf = false;
  g.nearLine = false;
  g.flyBackT = 0;
  S.garment.shycoverUntil = S.time + 0.8;
  showToast('redress');
}
function onCapHit(gk) {
  const G = S.garment;
  G.capHitAt = S.time;
  if (S.stage <= 2) {
    if (!(S.time < G.holdfirmUntil && G.holdfirmKey === 'bottomhold')) {
      G.holdfirmKey = gk === 'bottom' ? 'bottomhold' : 'holdfirm';
    }
    G.holdfirmUntil = S.time + 1.2;
    G.pullForce = 1;
    showToast(G.holdIdx % 2 === 0 ? 'holdFirm1' : 'holdFirm2');
    G.holdIdx += 1;
  } else if (S.stage <= 4) {
    G.shycoverUntil = S.time + 0.6;
  }
}
function startPull(gk, p) {
  const G = S.garment;
  if (S.signal.state === 'closed') {
    G.holdfirmKey = gk === 'bottom' ? 'bottomhold' : 'holdfirm';
    G.pullForce = 1;
    G.holdfirmUntil = S.time + 1.2;
    showToast(G.holdIdx % 2 === 0 ? 'holdFirm1' : 'holdFirm2');
    G.holdIdx += 1;
    return;
  }
  const g = G[gk];
  const cap = PULL_CAPS[S.stage];
  if (g.pull >= cap - 0.001 && cap < 1) {
    G.attempts = G.attempts.filter((t0) => S.time - t0 < 3);
    G.attempts.push(S.time);
    if (G.attempts.length >= 2) S.upset = clamp(S.upset + 5, 0, 100);
    onCapHit(gk);
  }
  G.pulling = gk;
  G.pullStartY = p.y;
  G.pullStartAmount = g.pull;
  S.petting = false;
  S.pointer.onBody = false;
}
function movePull(p) {
  const G = S.garment;
  const gk = G.pulling;
  const g = G[gk];
  const r = spriteRect(S.spriteKey);
  const cap = PULL_CAPS[S.stage];
  const raw = G.pullStartAmount + (p.y - G.pullStartY) / (0.35 * r.h);
  G.rawPull = raw;
  const np = clamp(raw, 0, cap);
  if (np >= cap && g.pull < cap && cap < 1) onCapHit(gk);
  if (np > 0.5 && g.pull <= 0.5 && !g.passedHalf) {
    g.passedHalf = true;
    G.shycoverUntil = S.time + 0.8;
  }
  if (S.stage >= 3 && np >= 0.2 && !g.shiftBonus) {
    g.shiftBonus = true;
    S.love = clamp(S.love + 5, 0, 100);
    showToast('shiftFirst');
  }
  if (S.stage === 4 && np >= 0.6 && !g.nearLine) {
    g.nearLine = true;
    showToast('nearFull');
  }
  g.pull = np;
  if (cap < 1 && np >= cap - 0.001) G.capHitAt = S.time;   // مقاومت حس شده؛ رها کردن سریع = احترام
  g.state = np > 0.02 ? 'shifted' : 'worn';
  if (np >= 1) {
    G.pulling = null;
    removeGarment(gk, false);
  }
}
function endPull() {
  const G = S.garment;
  if (!G.pulling) return;
  const gk = G.pulling;
  G.pulling = null;
  if (G[gk].state !== 'removed' && G[gk].pull > 0.02) {
    G[gk].snapT = 0;                 // برگشت کشسانی نوار لباس
    S.anim.snapBounceT = 0;          // پرش ریز بدن
  }
  const cap = PULL_CAPS[S.stage];
  if (cap < 1 && S.time - G.capHitAt <= 1 && S.time - G.lastRespectAt >= 10) {
    G.lastRespectAt = S.time;
    S.love = clamp(S.love + 3, 0, 100);
    showToast(G.respectIdx % 2 === 0 ? 'respect1' : 'respect2');
    G.respectIdx += 1;
  }
}
function easeOutBack(x) {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}
function updateGarment(dt) {
  const G = S.garment;
  // نیروی مقاومت: روی سقف با فشار بیشتر می‌شود، بعد از رها کردن فروکش می‌کند
  let forceTarget = 0;
  if (G.pulling) {
    const cap = PULL_CAPS[S.stage];
    if (G.rawPull >= cap && cap < 1) {
      forceTarget = clamp((G.rawPull - cap) * 2.5 + (S.speed > 600 ? 0.4 : 0), 0, 1);
    }
  }
  G.pullForce += (forceTarget - G.pullForce) * (1 - Math.exp(-(forceTarget > G.pullForce ? 7 : 3.2) * dt));
  for (const gk of ['top', 'bottom']) {
    const g = G[gk];
    if (g.flyT < 99) g.flyT += dt;
    if (g.flyBackT < 99) g.flyBackT += dt;
    if (g.coverT < 99) g.coverT += dt;
    if (g.snapT < 99) g.snapT += dt;
    g.snapFactor = g.snapT < 0.35 ? 1 - 0.3 * easeOutBack(clamp(g.snapT / 0.35, 0, 1)) : 1;
    if (g.state === 'removed' && S.time - g.removedAt > 45) redressGarment(gk);
  }
  if (G.pulling && S.state === 'playing') {
    const g = G[G.pulling];
    const cap = PULL_CAPS[S.stage];
    if (S.speed > 700) S.upset = clamp(S.upset + 20 * dt, 0, 100);          // کشیدن خشن
    else if (S.stage >= 4 && S.speed < 380 && g.pull > 0.02) S.love = clamp(S.love + 1.5 * dt, 0, 100); // کشیدن ملایم
    if (g.pull >= cap - 0.001 && cap < 1 && S.speed > 600) S.upset = clamp(S.upset + 26 * dt, 0, 100); // فشار روی سقف
  }
  // جرقه‌های گاه‌به‌گاه دور قلب کریستالی
  if (G.bottom.state === 'removed' && Math.random() < dt * 0.8) {
    const c = garmentZonePoint('bottom');
    S.particles.push({
      kind: 'sparkle', x: c.x + (Math.random() * 90 - 45), y: c.y + (Math.random() * 50 - 25),
      vx: 0, vy: -12, life: 0.8, maxLife: 0.8, size: 5 + Math.random() * 4,
    });
  }
  // درآوردن خودخواسته (مرحلهٔ ۵): اول بالا، بعد پایین (۰٫۴ ثانیه فاصله)
  if (G.selfStage > 0) {
    G.selfT += dt;
    if (G.selfStage === 1 && G.selfT >= 0.6) G.selfStage = 2;
    if (G.selfStage === 2 && G.selfT >= 1.4) {
      G.selfStage = 3;
      removeGarment('top', true);
      zoneHeartsBurst('top', 12);
    }
    if (G.selfStage === 3 && G.selfT >= 1.8) {
      G.selfStage = 0;
      removeGarment('bottom', true);
      S.love = clamp(S.love + 20, 0, 100);
      showToast('selfRemoval');
      S.anim.joyBounceT = 0;
      zoneHeartsBurst('bottom', 6);
    }
  }
}


// ---------- لایهٔ آداب معاشرت (گام ۴) ----------
function bandScale() {
  return TOUCH ? 1 : clamp(window.innerWidth / 1280, 0.75, 1.25);
}
function effBand() {
  let lo = GOLDEN_MIN, hi = GOLDEN_MAX;
  if (S) {
    if (S.signal.state === 'unsure') { lo = 200; hi = 480; }
    if (S.time < S.events.coldUntil) { lo = 220; hi = 480; }
    if (S.time < S.events.rainUntil) { lo = 120; hi = 650; }
  }
  const sc = bandScale();
  return [lo * sc, hi * sc];
}
function inBand(speed) {
  const b = effBand();
  return speed >= b[0] && speed <= b[1];
}
function setSignal(state, dur) {
  const sg = S.signal;
  const was = sg.state;
  if (was === 'closed' && state !== 'closed') {
    // بسته تمام شد: صبر کرده بود؟
    if (!sg.violatedThis) {
      S.quality.respects += 1;
      S.patience = clamp(S.patience + 8, 0, 100);
      S.anim.snapBounceT = 0;   // کشش بدن هنگام بازشدن
      if (!S.principles.space) { S.principles.space = true; showToast('principleSpace'); }
      else showToast('closedWaited');
    }
  }
  sg.state = state;
  sg.beatUntil = S.time + 0.5;   // ضربهٔ سیگنال: نیم ثانیه نه سود نه جریمه
  sg.until = S.time + (dur || (state === 'closed' ? 4 + Math.random() * 2 : 8 + Math.random() * 6));
  if (state === 'closed') {
    sg.closedAt = S.time;
    sg.pettedInClosed = 0;
    sg.violatedThis = false;
    S.quality.closedCount += 1;
  }
  tone(state === 'closed' ? 300 : state === 'unsure' ? 380 : 520, state === 'closed' ? 220 : 440, 0.18, 0.08, 'sine');
}
function rollSignal() {
  const w = SIGNAL_WEIGHTS[S.stage] || SIGNAL_WEIGHTS[1];
  const r = Math.random();
  if (r < w[2]) return 'closed';
  if (r < w[2] + w[1]) return 'unsure';
  return 'open';
}
function updateSignal(dt) {
  if (S.state !== 'playing') return;
  const sg = S.signal;
  if (S.time >= sg.until) setSignal(rollSignal());
  if (sg.state === 'closed' && S.petting && S.pointer.onBody && S.time > sg.beatUntil) {
    sg.pettedInClosed += dt;
    if (sg.pettedInClosed > 0.6 && !sg.violatedThis) {
      sg.violatedThis = true;
      S.quality.violations += 1;
      if (S.quality.violations >= 5 && S.quality.respects === 0) {
        S.leaveReason = 'boundary';
        S.state = 'leaving'; S.leaveT = 0;
      }
    }
  }
}
function handPos() {
  const key = garmentKey() || 'front';
  return xformPoint(key, 0.26, 0.56);
}
function moveFavSpot() {
  const old = S.favSeg;
  let n = old;
  while (n === old) n = 1 + Math.floor(Math.random() * 5);
  S.favSeg = n;
  // رد برق از نقطهٔ قدیم به جدید
  const a = favPoint(old), b = favPoint(n);
  for (let i = 0; i <= 10; i++) {
    S.particles.push({
      kind: 'sparkle', x: a.x + (b.x - a.x) * i / 10, y: a.y + (b.y - a.y) * i / 10,
      vy: -6, vx: 0, size: 5 + Math.random() * 4, life: 0.8, maxLife: 0.8,
    });
  }
}
function evaluateEnding() {
  const q = S.quality;
  if (S.stage >= 5 && q.repairs >= 2 && q.initiations >= 2) return 'love';
  if (S.stage >= 5) return 'friend';
  if (S.stage === 4 && S.love >= 70) return 'friend';
  if (q.violations > 0 && q.respects === 0) S.leaveReason = 'boundary';
  else if (q.unrepairedSulks >= 2) S.leaveReason = 'apology';
  else S.leaveReason = 'rush';
  return 'left';
}
function finishSession() {
  if (S.state === 'ended' || S.state === 'leaving') return;
  S.ending = evaluateEnding();
  if (S.ending === 'left') { S.state = 'leaving'; S.leaveT = 0; }
  else { S.state = 'ended'; S.joyUntil = S.time + 2.2; S.anim.joyBounceT = 0; stageSound(); showEnd(); }
}
function repairSulk(kind) {
  if (S.state !== 'sulking') return;
  S.state = 'playing';
  S.frontLingerUntil = S.time + 4;
  S.sulkStreak = 0;                    // قهر ترمیم‌شده زنجیره را می‌شکند
  S.quality.repairs += 1;
  S.upset = 10;
  if (kind === 'apology') {
    S.love = clamp(S.love + 4, 0, 100);
    S.patience = 75;
    showToast('apologyDone');
  } else {
    S.patience = 60;
    showToast('repairDone');
  }
  if (!S.principles.repair) {
    S.principles.repair = true;
    setTimeout(() => { if (S && S.state === 'playing') showToast('principleRepair'); }, 1400);
  }
  const hp = headPos();
  for (let i = 0; i < 5; i++) spawnHeart(hp.x + (Math.random() * 30 - 15), hp.y - 10, false);
}
function acceptReverseKiss() {
  S.reverseKiss = null;
  S.quality.initiations += 1;
  S.love = clamp(S.love + 12, 0, 100);
  S.patience = clamp(S.patience + 25, 0, 100);
  S.upset = 0;
  S.kissblowUntil = S.time + 1.1;
  S.kissblowAnimStart = S.time; S.kissblowAnimUntil = S.time + 2.2;
  S.frontLingerUntil = S.time + 5.5;
  S.anim.kissBounceT = 0;
  kissSound();
  const lp = lipPos();
  for (let i = 0; i < 22; i++) spawnHeart(lp.x + (Math.random() * 70 - 35), lp.y - 8 - Math.random() * 26, true);
  if (!S.principles.initiation) { S.principles.initiation = true; showToast('principleInitiation'); }
  else showToast('kissToast');
}
function retreatReverse() {
  S.reverseKiss = null;
  S.finalKiss = null;
  setSignal('unsure', 8);
  showToast('reverseRetreat');
  if (S.love >= 100) S.love = 95;
}
function completeFinalKiss() {
  S.finalKiss = null;
  S.kissblowUntil = S.time + 1.4;
  S.kissblowAnimStart = S.time; S.kissblowAnimUntil = S.time + 2.2;
  S.anim.joyBounceT = 0;
  S.joyUntil = S.time + 2.2;
  kissSound();
  const lp = lipPos();
  for (let i = 0; i < 30; i++) spawnHeart(lp.x + (Math.random() * 90 - 45), lp.y - 10 - Math.random() * 34, true);
  S.ending = evaluateEnding();
  if (S.ending === 'left') S.ending = 'friend';   // بوس نهایی کامل شد: دست‌کم دوستی
  S.state = 'ended';
  stageSound();
  showEnd();
}
function startEvent() {
  const ev = S.events;
  const st = S.stage;
  const pool = [];
  if (st >= 3 && !ev.sneeze && !ev.sneezeStages[st]) pool.push('sneeze');
  if (st >= 3) pool.push('glance', 'rain');
  if (st === 4 && !ev.coldDone) pool.push('cold');
  if (st >= 4 && !ev.rival.active) pool.push('rival');
  if (!pool.length) return;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  if (pick === 'sneeze') {
    ev.sneezeStages[st] = true;
    ev.sneeze = { step: 'tissue', until: S.time + 2.4, x: LW * 0.16, y: groundY() - 60 };
    showToast('sneezeHint');
  } else if (pick === 'glance') {
    if (!S.butterfly.active) {
      S.butterfly.active = true; S.butterfly.fleeing = false;
      S.butterfly.dir = Math.random() < 0.5 ? 1 : -1;
      S.butterfly.x = S.butterfly.dir === 1 ? -70 : LW + 70;
      S.butterfly.y = 120 + Math.random() * 60;
    }
    ev.glanceUntil = S.time + 6;
    ev.glanceAcc = 0;
    showToast('glanceHint');
  } else if (pick === 'rain') {
    ev.rainUntil = S.time + 12;
    showToast('rainHint');
  } else if (pick === 'cold') {
    ev.coldDone = true;
    ev.coldUntil = S.time + 10;
    ev.soup.active = true; ev.soup.dragging = false;
    ev.soup.x = LW * 0.82; ev.soup.y = groundY() - 30;
    showToast('coldHint');
  } else if (pick === 'rival') {
    ev.rival.active = true;
    ev.rival.dir = Math.random() < 0.5 ? 1 : -1;
    ev.rival.x = ev.rival.dir === 1 ? LW * 0.14 : LW * 0.86;
    ev.rival.until = S.time + 9;
    ev.rival.petted = false;
    showToast('rivalHint');
  }
}
function updateEvents(dt) {
  const ev = S.events;
  if (S.state === 'playing' && S.stage >= 3) {
    ev.nextIn -= dt;
    if (ev.nextIn <= 0) { startEvent(); ev.nextIn = 10 + Math.random() * 2; }
  }
  if (ev.sneeze && S.time > ev.sneeze.until) {
    ev.sneeze = null;
    S.upset = clamp(S.upset + 8, 0, 100);
    showToast('sneezeFail');
    tone(500, 200, 0.25, 0.15, 'triangle');
  }
  if (ev.rival.active) {
    if (S.time > ev.rival.until) {
      ev.rival.active = false;
      if (!ev.rival.petted && S.signal.state === 'closed') {
        S.love = clamp(S.love + 8, 0, 100);
        setSignal('open', 10);
        showToast('rivalIgnored');
      }
    }
  }
  if (ev.glanceUntil && S.time > ev.glanceUntil) ev.glanceUntil = 0;
  if (S.reverseKiss && S.time > S.reverseKiss.until) {
    S.reverseKiss = null;
    showToast('reverseMissed');
  }
  if (S.finalKiss && S.time > S.finalKiss.until) {
    S.finalKiss = null;
    S.love = 95;
    showToast('reverseMissed');
  }
}

function triggerSulk(reason) {
  if (S.state !== 'playing') return;
  S.state = 'sulking';
  S.sulkStartT = S.time;
  S.frontLingerUntil = 0;
  S.kissWindow = null;
  S.sulkUntil = S.time + SULK_TIME;
  S.sulkIdleT = 0;
  S.sulkApologyUsed = false;
  S.totalSulks += 1;
  S.garment.pulling = null;
  S.garment.selfStage = 0;
  redressGarment('top');
  redressGarment('bottom');
  S.love = Math.max(0, S.love - 8);
  S.upset = 45;
  crySound();
  const msgs = { missed: 'sulkMissed', bored: 'sulkBored', upset: 'sulkUpset' };
  showToast(S.totalSulks % 2 === 0 ? 'humorSulk' : (msgs[reason] || 'sulkGeneric'));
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
  S.totalKisses += 1;
  S.kissblowUntil = S.time + 1.1;   // بوس را پس می‌فرستد
  S.kissblowAnimStart = S.time; S.kissblowAnimUntil = S.time + 2.2;
  S.frontLingerUntil = S.time + 5.5;
  S.anim.kissBounceT = 0;           // پرش شادی هم‌زمان با قلب‌ها
  kissSound();
  const lp = lipPos();
  for (let i = 0; i < 24; i++) {
    spawnHeart(lp.x + (Math.random() * 80 - 40), lp.y - 8 - Math.random() * 30, true);
  }
  S.stageKisses += 1;
  if (S.stage >= 3) moveFavSpot();   // شکار نقطهٔ محبوب
  showToast('kissToast');
  if (S.love >= 100) {
    S.joyUntil = S.time + 2.2;
    S.anim.joyBounceT = 0;          // پرش بزرگ شادی
    if (S.stage < 5) {
      S.stage += 1;
      S.stageKisses = 0;
      S.love = 45;
      S.patience = 80;
      if (S.stage === 5) S.garment.selfRemovedThisStage5 = false;
      stageSound();
      showToast('stageUp', { n: S.stage, stage: stageName(S.stage) });
      updateStageBadge();
    } else {
      // بوس نهایی را او شروع می‌کند: اول دست، بعد لب
      S.finalKiss = { step: 0, until: S.time + 2.5 };
      showToast('finalKissHint');
      return;
    }
  }
  // بوس معکوس: بعد از هر دومین بوس موفق مرحلهٔ ۵، او شروع می‌کند
  if (S.stage === 5 && S.stageKisses % 2 === 0 && !S.finalKiss) {
    S.reverseKiss = { until: S.time + 2 };
    showToast('reverseHint');
  }
  // درآوردن خودخواسته: مرحلهٔ ۵، عشق ≥ ۶۰ بعد از بوس، هر دو لباس سر جایشان
  if (S.stage === 5 && S.love >= 60 && !S.garment.selfRemovedThisStage5 &&
      S.garment.top.state !== 'removed' && S.garment.bottom.state !== 'removed') {
    S.garment.selfRemovedThisStage5 = true;
    S.garment.selfStage = 1;
    S.garment.selfT = 0;
  }
}

function onButterflyClick() {
  const b = S.butterfly;
  b.fleeing = true;
  S.upset = Math.min(100, S.upset + 20);
  showToast('jealous');
  if (S.upset >= 100) triggerSulk('upset');
}

function isBerryAtMouth(a) {
  const hp = headPos();
  const mp = mouthPos();
  return Math.hypot(a.x - hp.x, a.y - hp.y) <= hp.r + a.r ||
         Math.hypot(a.x - mp.x, a.y - mp.y) <= 34 * kScale() + a.r;
}

function eatBerry() {
  const a = S.berry;
  a.active = false;
  a.dragging = false;
  a.nextIn = 25 + Math.random() * 15;
  if (S.state === 'sulking' && !S.sulkApologyUsed) {
    S.sulkApologyUsed = true;
    S.anim.nodT = 0;
    eatSound();
    repairSulk('apology');
    return;
  }
  S.love = clamp(S.love + 10, 0, 100);
  S.kissBonus = BERRY_KISS_BONUS;
  S.anim.nodT = 0;                  // سر تکان‌دادن خوشحالی
  eatSound();
  const hp = headPos();
  for (let i = 0; i < 6; i++) {
    spawnHeart(hp.x + (Math.random() * 36 - 18), hp.y - 10 - Math.random() * 16, false);
  }
  showToast('berryEaten');
}

function showEnd() {
  renderEnd();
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
    if (S.state === 'playing' || S.state === 'sulking') a.nextIn -= dt;
    if (a.nextIn <= 0 && (S.state === 'playing' || S.state === 'sulking') && !S.kissWindow) {
      a.active = true;
      a.dragging = false;
      a.x = 120 + Math.random() * (LW - 240);
      a.y = -a.r;
    }
  } else {
    if (S.state !== 'playing' && S.state !== 'sulking') a.dragging = false;
    if (!a.dragging) {
      a.y += BERRY_FALL_SPEED * dt;
      if (a.y >= groundY()) {
        a.active = false;
        a.nextIn = 25 + Math.random() * 15;
        if (S.state !== 'leaving') showToast('berryFell');
      }
    }
  }

  // نقطهٔ محبوب: مرحله‌های ۱-۲ ثابت؛ از مرحلهٔ ۳ بعد از هر بوس جابه‌جا می‌شود

  // اگر ماوس بی‌حرکت مانده، سرعت صفر حساب می‌شود
  if (S.petting && performance.now() - S.lastMoveAt > 120) S.speed = 0;

  // لذت ناز طلایی (محو نرم به حالت bliss)
  const golden = S.state === 'playing' && !S.kissWindow && S.petting &&
    S.pointer.onBody && inBand(S.speed) && S.signal.state !== 'closed' && S.time > S.signal.beatUntil;
  const blissTarget = golden ? clamp(S.anim.goldenTime / 1.2, 0, 1) : 0;
  S.blissBlend += (blissTarget - S.blissBlend) * Math.min(1, dt * 4.5);

  if (S.state === 'playing') {
    S.sessionT += dt;
    if (S.sessionT >= SESSION_LEN) finishSession();
    updateSignal(dt);
    updateEvents(dt);
    const prevUpset = S.upset;
    const band = effBand();
    const inBeat = S.time <= S.signal.beatUntil;
    // باند هشدار فشار: ۰٫۴ ثانیه درخشش پیش از جریمه
    if (S.petting && S.pointer.onBody && !inBand(S.speed)) S.warnT += dt; else S.warnT = 0;
    const penalize = S.warnT > 0.4;
    // حوصله: فشار اصلی مرحله‌های بالا
    S.patience -= PATIENCE_DRAIN[S.stage] * dt;
    // ناز کردن
    if (S.petting && S.pointer.onBody && !inBeat) {
      const isFav = S.pointer.seg === S.favSeg;
      const fav = isFav ? 1.6 : (S.stage >= 3 ? 0.7 : 1);
      const distracted = (b.active && !b.fleeing) ? 0.5 : 1;
      const rateMult = S.stage <= 2 ? 1.5 : 1;
      if (S.signal.state === 'closed') {
        S.upset += 6 * dt;   // حالت بسته: ناز عشق نمی‌دهد و ناراحتی می‌آورد
      } else if (inBand(S.speed)) {
        let loveRate = 11 * fav * distracted * rateMult;
        if (S.signal.state === 'unsure' && !isFav) loveRate *= 0.5;
        S.love += loveRate * dt;
        S.patience += 2.5 * dt;
        S.upset -= 3 * dt;
        S.heartsSpawnAcc += dt * 6;
        while (S.heartsSpawnAcc >= 1) {
          S.heartsSpawnAcc -= 1;
          spawnHeart(S.pointer.x + (Math.random() * 20 - 10), S.pointer.y - 10, false);
        }
        // کشف نقطهٔ محبوب (مرحلهٔ ۲+)
        if (isFav && S.stage >= 2 && !S.principles.spot) {
          S.principles.spot = true;
          showToast('principleSpot');
        }
        // نگاه حسودانه: ناز طلایی قلب را برمی‌گرداند
        if (S.events.glanceUntil) {
          S.events.glanceAcc += dt;
          if (S.events.glanceAcc >= 1) {
            S.events.glanceUntil = 0;
            S.love = clamp(S.love + 5, 0, 100);
            showToast('glanceDone');
          }
        }
      } else if (S.speed > band[1]) {
        if (penalize) {
          S.upset += 7 * m * dt;
          S.patience -= 9 * m * dt;
        }
        S.love += 1 * dt;
        if (S.warnT > 1.2 && S.time - S.humorAt.fast > 20) { S.humorAt.fast = S.time; showToast('humorFast'); }
      } else {
        S.love += 2 * dt;
        if (penalize) S.patience -= 4 * m * dt;
        if (S.warnT > 1.2 && S.time - S.humorAt.slow > 20) { S.humorAt.slow = S.time; showToast('humorSlow'); }
      }
    } else if (!inBeat) {
      S.love -= 1.2 * dt;
      S.patience -= 0.5 * dt;
      S.upset -= 2 * dt;
    }
    // سقف نرخ ناراحتی: حداکثر ۱۸ واحد/ثانیه
    if (S.upset > prevUpset + UPSET_RATE_CAP * dt) S.upset = prevUpset + UPSET_RATE_CAP * dt;
    S.love = clamp(S.love, 0, 100);
    S.patience = clamp(S.patience, 0, 100);
    S.upset = clamp(S.upset, 0, 100);
    // طنز پروانه
    if (b.active && !b.fleeing && S.time - S.humorAt.butterfly > 25 && Math.random() < dt * 0.1) {
      S.humorAt.butterfly = S.time;
      showToast('humorButterfly');
    }

    // باز شدن پنجرهٔ بوس
    if (!S.kissWindow && !S.reverseKiss && !S.finalKiss && S.love >= LOVE_KISS_TRIGGER && S.time - S.lastKissAt > KISS_COOLDOWN &&
        (S.stage < 5 || S.signal.state === 'open')) {
      const dur = STAGES[S.stage].kissWindow + S.kissBonus;
      S.kissBonus = 0;
      S.kissWindow = { until: S.time + dur, duration: dur };
      S.nextBeat = S.time;
      showToast('kissOpen');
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

  if (S.state === 'sulking') {
    S.sessionT += dt;
    if (S.sessionT >= SESSION_LEN) finishSession();
    if (S.petting && S.pointer.onBody) {
      S.upset = clamp(S.upset + 10 * dt, 0, 100);   // ناز در قهر: تایمر از نو
      S.sulkIdleT = 0;
      S.sulkUntil = S.time + SULK_TIME;
    } else {
      S.sulkIdleT += dt;
      S.upset = clamp(S.upset - 2 * dt, 0, 100);
    }
    if (S.sulkIdleT >= 5) repairSulk('wait');
    else if (S.time >= S.sulkUntil) {
      // قهر ترمیم‌نشده تمام شد
      S.sulkStreak += 1;
      S.quality.unrepairedSulks += 1;
      if (S.sulkStreak >= 3) { S.leaveReason = 'apology'; S.state = 'leaving'; S.leaveT = 0; }
      else { S.state = 'playing'; S.patience = 40; }
    }
  }
  if (S.state === 'leaving') {
    S.leaveT += dt;
    if (S.leaveT > 1.8) { S.ending = 'left'; S.state = 'ended'; showEnd(); }
  }

  updateGarment(dt);

  // چرخش سر به‌سمت بیننده — برگشتن آرام‌تر است تا استریپ چرخش نزدیک
  // سرعت واقعی پخش شود (نرم، بدون پله)؛ برگشتن به پشت سریع‌تر می‌ماند
  const target = (S.kissWindow || S.reverseKiss || S.finalKiss || S.time < S.frontLingerUntil) ? 1 : 0;
  S.headTurn += (target - S.headTurn) * Math.min(1, dt * (target > S.headTurn ? 2.4 : 4));

  // ذره‌ها
  for (let i = S.particles.length - 1; i >= 0; i--) {
    const p = S.particles[i];
    p.life -= dt;
    p.x += (p.vx || 0) * dt + (p.kind === 'heart' ? Math.sin(S.time * 3 + (p.sway || 0)) * 14 * dt : 0);
    p.y += p.vy * dt;
    if (p.life <= 0) S.particles.splice(i, 1);
  }

  if (S.toastUntil && S.time > S.toastUntil) {
    els.toast.classList.add('hidden');
    S.toastUntil = 0;
  }

  updatePurr();
  updateHint();
}

function updateHint() {
  let t2 = '';
  if (S.state === 'sulking') t2 = t('sulkRepairHint');
  else if (S.state === 'leaving') t2 = t('hintLeaving');
  else if (S.state === 'ended') t2 = '';
  else if (S.finalKiss) t2 = t(S.finalKiss.step === 0 ? 'reverseHint' : 'hintKiss');
  else if (S.reverseKiss) t2 = t('reverseHint');
  else if (S.kissWindow) t2 = t('hintKiss');
  else if (S.events.sneeze) t2 = t('sneezeHint');
  else if (S.signal.state === 'closed') t2 = t('hintClosed');
  else if (S.signal.state === 'unsure' && S.petting) t2 = t('hintUnsure');
  else if (S.garment.pulling) t2 = t('hintPulling');
  else if (S.berry.active && S.berry.dragging) t2 = t('hintBerryDrag');
  else if (S.berry.active) t2 = t('hintBerryFall');
  else if (S.butterfly.active && !S.butterfly.fleeing) t2 = t('hintButterfly');
  else if (S.petting && S.pointer.onBody) {
    const band = effBand();
    if (S.speed > band[1]) t2 = t('hintTooFast');
    else if (S.speed < band[0]) t2 = t('hintTooSlow');
    else t2 = t('hintGolden');
  } else if (S.blissBlend > 0.5) {
    t2 = t('hintGarment');
  } else {
    t2 = t('hintIdle');
  }
  els.hint.textContent = t2;

  if (S.kissWindow) {
    els.kissTimer.classList.remove('hidden');
    const remain = Math.max(0, S.kissWindow.until - S.time);
    els.kissFill.style.width = (remain / S.kissWindow.duration * 100) + '%';
  } else {
    els.kissTimer.classList.add('hidden');
  }

  els.status.textContent = t('statusLine', {
    name: S.name, n: S.stage, stage: stageName(S.stage), streak: S.sulkStreak,
  });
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

function drawSunset(w, h) {
  if (!S) return;
  const prog = clamp(S.sessionT / SESSION_LEN, 0, 1);
  // قرص خورشید در طول جلسه حرکت می‌کند و پایین می‌رود
  const sx = w * (0.14 + 0.68 * prog);
  const sy = h * (0.16 + 0.30 * prog * prog);
  const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 90);
  glow.addColorStop(0, 'rgba(255,190,110,' + (0.30 + 0.25 * prog) + ')');
  glow.addColorStop(1, 'rgba(255,190,110,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sx - 90, sy - 90, 180, 180);
  ctx.fillStyle = 'rgba(255,205,130,' + (0.55 + 0.3 * prog) + ')';
  ctx.beginPath(); ctx.arc(sx, sy, 26, 0, Math.PI * 2); ctx.fill();
  // رنگ گرم غروب روی کل صحنه
  ctx.fillStyle = 'rgba(255,130,60,' + (0.16 * prog) + ')';
  ctx.fillRect(0, 0, w, h);
  // باران
  if (S.time < S.events.rainUntil) {
    ctx.strokeStyle = 'rgba(120,160,220,0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 40; i++) {
      const rx = ((i * 137.5 + S.time * 260) % (w + 40)) - 20;
      const ry = ((i * 89.3 + S.time * 420) % (h + 30)) - 15;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 3, ry + 12);
    }
    ctx.stroke();
  }
}
function drawBackground() {
  const w = view.w, h = view.h;

  if (bgImage) {
    // پوشش کامل قاب با حفظ نسبت تصویر
    const s = Math.max(w / bgImage.naturalWidth, h / bgImage.naturalHeight);
    const dw = bgImage.naturalWidth * s, dh = bgImage.naturalHeight * s;
    ctx.drawImage(bgImage, (w - dw) / 2, (h - dh) / 2, dw, dh);
    drawSunset(w, h);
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
  const A = S.anim;

  // سایهٔ نرم زیر مارمولک (هنگام پرش کوچک‌تر و کم‌رنگ‌تر می‌شود)
  const r0 = spriteRect(S.spriteKey);
  const hopLift = clamp(-A.hopY / 22, 0, 1);
  ctx.fillStyle = 'rgba(0,0,0,' + (0.12 - 0.05 * hopLift) + ')';
  ctx.beginPath();
  ctx.ellipse(LW / 2, groundY() + 8, r0.w * 0.40 * A.scaleX * (1 - 0.25 * hopLift), 13, 0, 0, Math.PI * 2);
  ctx.fill();

  for (const l of layers) {
    if (l.a <= 0.01) continue;
    const strip = ANIM_STRIPS[l.key];
    const img = strip ? strip.img : SPRITES[l.key];
    if (!img || !img.complete || !img.naturalWidth) continue; // اسپرایت نیامده: هیچ نکش
    if (strip && !strip.ready) continue;
    const r = spriteRect(l.key);
    ctx.save();
    ctx.globalAlpha = clamp(l.a, 0, 1);
    // تبدیل انیمیشن حول محور پاها (وسطِ پایین اسپرایت)
    ctx.translate(LW / 2, groundY() + A.hopY + A.bobY);
    ctx.rotate(A.rot);
    ctx.scale(A.scaleX, A.scaleY);
    ctx.transform(1, 0, A.skew, 1, 0, 0);
    if (l.key === 'side' && S.sideFlip) ctx.scale(-1, 1);
    if (strip) {
      // درون‌یابی کسری: فریم پایه با آلفای کامل لایه، فریم بعدی با سهم کسری
      const pos = vidFrameF(l.key);
      const i0 = Math.floor(pos);
      const i1 = Math.min(strip.frames - 1, i0 + 1);
      const fr = pos - i0;
      ctx.drawImage(img, i0 * strip.fw, 0, strip.fw, strip.fh, -r.w / 2, -r.h, r.w, r.h);
      if (fr > 0.01 && i1 !== i0) {
        ctx.globalAlpha = clamp(l.a, 0, 1) * fr;
        ctx.drawImage(img, i1 * strip.fw, 0, strip.fw, strip.fh, -r.w / 2, -r.h, r.w, r.h);
        ctx.globalAlpha = clamp(l.a, 0, 1);
      }
    } else {
      ctx.drawImage(img, -r.w / 2, -r.h, r.w, r.h);
    }
    // نوار لباس: جابه‌جایی و کشش ملایم بر اساس pullAmount
    const bands = BAND_CANVASES[l.key];
    if (bands) {
      for (const gk of ['top', 'bottom']) {
        const g = S.garment[gk];
        if (g.state === 'removed' || g.pull <= 0.01 || !bands[gk]) continue;
        const b = GARMENT_BANDS[gk];
        const bw = (b.x1 - b.x0) * r.w;
        const bh = (b.y1 - b.y0) * r.h;
        let dy = g.pull * b.travel * r.h;
        const capB = PULL_CAPS[S.stage] || 1;
        const tension = capB > 0 ? clamp(g.pull / capB, 0, 1) : 0;
        if (S.garment.pulling === gk) {
          dy += Math.sin(S.time * 37.7) * 1.0 * tension;                 // لرزش کشسانی ~۶ هرتز
          dy -= Math.sin(S.time * 22) * 2.5 * S.garment.pullForce;       // کشمکش روی سقف
        }
        dy *= g.snapFactor;                                              // برگشت کشسانی بعد از رها کردن
        const stretch = 1 + 0.25 * g.pull;
        ctx.drawImage(bands[gk], -r.w / 2 + b.x0 * r.w, -r.h + b.y0 * r.h + dy, bw, bh * stretch);
      }
    }
    ctx.restore();
  }

  // سرخی گونه‌ها (بازیگری چهره)
  if (A.blushLevel > 0.02) {
    const bk = garmentKey();
    if (bk && bk !== 'side') {
      const hd = (ANIM_STRIPS[bk] || SPRITE_DEFS[bk]).head;
      const rB = spriteRect(bk);
      const pulse = A.blushLevel > 0.6 ? 1 + 0.08 * Math.sin(A.phase) : 1;
      for (const sd of [-1, 1]) {
        const c = xformPoint(bk, hd[0] + sd * 0.14, hd[1] + 0.06);
        const rad = 0.085 * rB.h * A.scaleY;
        const grad = ctx.createRadialGradient(c.x, c.y, 1, c.x, c.y, rad);
        grad.addColorStop(0, 'rgba(255,110,155,' + (0.34 * A.blushLevel * pulse) + ')');
        grad.addColorStop(1, 'rgba(255,110,155,0)');
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.arc(c.x, c.y, rad, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  // پوشش ناحیهٔ درآورده‌شده: بالا = قلب‌های شناور؛ پایین = قلب کریستالی
  {
    const gTop = S.garment.top;
    if (gTop.state === 'removed') {
      const z = GARMENT_ZONES.top;
      const c = garmentZonePoint('top');
      const r = spriteRect(S.spriteKey);
      const zw = (z.x1 - z.x0) * r.w * S.anim.scaleX;
      const zh = (z.y1 - z.y0) * r.h * S.anim.scaleY;
      const offs = [[0, 0], [-0.34, -0.18], [0.34, -0.14], [-0.2, 0.26], [0.24, 0.3], [0, -0.34]];
      for (let i = 0; i < offs.length; i++) {
        const bob = Math.sin(S.time * 3 + i * 1.3) * 3;
        drawHeart(c.x + offs[i][0] * zw, c.y + offs[i][1] * zh + bob,
          (17 + (i % 3) * 4) * kScale(), '#ff5d8f', 0.95);
      }
      for (let i = 0; i < 3; i++) {
        const tw = (Math.sin(S.time * 4 + i * 2.1) + 1) / 2;
        ctx.save();
        ctx.globalAlpha = 0.4 + 0.5 * tw;
        drawStar(c.x + (i - 1) * zw * 0.3, c.y - zh * 0.3 + Math.sin(S.time * 3.4 + i) * 3, 7 * kScale(), '#ffd94d');
        ctx.restore();
      }
    }
    const gBot = S.garment.bottom;
    if (gBot.state === 'removed' && CRYSTAL.complete && CRYSTAL.naturalWidth) {
      const c = garmentZonePoint('bottom');
      const r = spriteRect(S.spriteKey);
      const cw = 0.46 * r.w * S.anim.scaleX;
      const ch = cw * (CRYSTAL.naturalHeight / CRYSTAL.naturalWidth);
      const inQ = clamp(gBot.coverT / 0.5, 0, 1);
      const ease = 1 - Math.pow(1 - inQ, 3);
      const sc = 0.7 + 0.3 * ease;
      const shimmer = 0.96 + 0.04 * Math.sin(S.time * 1.2);
      const bob = Math.sin(S.time * 2.2) * 2;
      ctx.save();
      // هالهٔ نرم پشت قلب
      const glow = ctx.createRadialGradient(c.x, c.y + bob, 4, c.x, c.y + bob, cw * 0.75);
      glow.addColorStop(0, 'rgba(255,183,213,' + (0.30 * ease + 0.06 * Math.sin(S.time * 1.2)) + ')');
      glow.addColorStop(1, 'rgba(255,183,213,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(c.x, c.y + bob, cw * 0.75, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = shimmer * clamp(gBot.coverT / 0.4, 0, 1);
      ctx.translate(c.x, c.y + bob);
      ctx.rotate(S.anim.rot);
      ctx.scale(sc, sc);
      ctx.drawImage(CRYSTAL, -cw / 2, -ch / 2, cw, ch);
      ctx.restore();
    }
  }

  // پرواز تکهٔ لباس (درآوردن) و برگشت آن (دوباره پوشیدن)
  for (const gk of ['top', 'bottom']) {
    const g = S.garment[gk];
    const img = PIECES[gk];
    if (!img || !img.complete || !img.naturalWidth) continue;
    const z = GARMENT_ZONES[gk];
    const c = garmentZonePoint(gk);
    const r = spriteRect(S.spriteKey);
    const pw = (z.x1 - z.x0) * r.w * 1.05;
    const ph = pw * (img.naturalHeight / img.naturalWidth);
    const dir = gk === 'top' ? 1 : -1;
    if (g.flyT < 0.9) {
      const q = g.flyT / 0.9;
      const x = c.x + dir * 170 * q;
      const y = c.y - 130 * Math.sin(Math.PI * q) + 70 * q * q;
      ctx.save();
      ctx.globalAlpha = 1 - q;
      ctx.translate(x, y);
      ctx.rotate(dir * q * Math.PI * 3);
      ctx.drawImage(img, -pw / 2, -ph / 2, pw, ph);
      ctx.restore();
    } else if (g.flyBackT < 0.6) {
      const q = g.flyBackT / 0.6;
      const x = c.x + dir * 120 * (1 - q);
      const y = c.y - 80 * (1 - q);
      ctx.save();
      ctx.globalAlpha = q;
      ctx.translate(x, y);
      ctx.rotate(dir * (1 - q) * Math.PI);
      ctx.drawImage(img, -pw / 2, -ph / 2, pw, ph);
      ctx.restore();
    }
  }

  // جرقهٔ نقطهٔ محبوب (خوانا روی بدن صورتی)
  if (S.state === 'playing') {
    const fp = favPoint(S.favSeg);
    const tw = (Math.sin(S.time * 4) + 1) / 2;
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.4 * tw;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(fp.x, fp.y - 10, 13 * kScale(), 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.6 + 0.4 * tw;
    drawStar(fp.x, fp.y - 10, 11 * kScale(), '#ffd94d');
    drawStar(fp.x + 14, fp.y - 22, 5 * kScale(), '#fff3b0');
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
    } else if (p.kind === 'sparkle') {
      ctx.save();
      ctx.globalAlpha = a;
      drawStar(p.x, p.y, p.size, '#ffd94d');
      ctx.restore();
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
  if (!S.petting || !S.pointer.onBody || S.state === 'sulking') return;
  // درخشش فشاری: طلایی = صورتی گرم؛ تند = سفید + خط تنش؛ کند = خاکستری-آبی
  const band = effBand();
  const px = S.pointer.x, py = S.pointer.y;
  ctx.save();
  let c0, c1;
  if (S.signal.state === 'closed') { c0 = 'rgba(160,170,200,0.35)'; c1 = 'rgba(160,170,200,0)'; }
  else if (S.speed >= band[0] && S.speed <= band[1]) { c0 = 'rgba(255,120,165,0.45)'; c1 = 'rgba(255,120,165,0)'; }
  else if (S.speed > band[1]) { c0 = 'rgba(255,255,255,0.5)'; c1 = 'rgba(255,255,255,0)'; }
  else { c0 = 'rgba(140,165,205,0.4)'; c1 = 'rgba(140,165,205,0)'; }
  const g = ctx.createRadialGradient(px, py, 2, px, py, 46);
  g.addColorStop(0, c0); g.addColorStop(1, c1);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(px, py, 46, 0, Math.PI * 2); ctx.fill();
  if (S.speed > band[1] && S.signal.state !== 'closed') {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) {
      const a2 = S.time * 6 + i * Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(px + Math.cos(a2) * 20, py + Math.sin(a2) * 20);
      ctx.lineTo(px + Math.cos(a2) * 30, py + Math.sin(a2) * 30);
      ctx.stroke();
    }
  }
  ctx.restore();
}
function drawHandTarget() {
  const hp = handPos();
  const pulse = 1 + Math.sin(S.time * 8) * 0.15;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,170,60,0.95)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(hp.x, hp.y, 26 * kScale() * pulse, 0, Math.PI * 2); ctx.stroke();
  drawHeart(hp.x, hp.y - 34 * kScale(), 9 + Math.sin(S.time * 8) * 2, '#ff9d5c', 0.95);
  ctx.restore();
}
function drawEvents() {
  const ev = S.events;
  // رقیب
  if (ev.rival.active) {
    const img = SPRITES.side;
    if (img && img.complete && img.naturalWidth) {
      ctx.save();
      ctx.globalAlpha = 0.9;
      const rh = 200, rw = rh * img.naturalWidth / img.naturalHeight;
      ctx.translate(ev.rival.x, groundY());
      if (ev.rival.dir === 1) ctx.scale(-1, 1);
      ctx.drawImage(img, -rw / 2, -rh, rw, rh);
      ctx.restore();
    }
  }
  // دستمال عطسه
  if (ev.sneeze && ev.sneeze.step === 'tissue') {
    ctx.save();
    ctx.font = '34px serif';
    ctx.textAlign = 'center';
    ctx.fillText('🧻', ev.sneeze.x, ev.sneeze.y + Math.sin(S.time * 6) * 3);
    ctx.restore();
  }
  if (ev.sneeze && ev.sneeze.step === 'nose') {
    const hd = headPos();
    ctx.save();
    ctx.strokeStyle = 'rgba(120,190,255,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(hd.x, hd.y, 30 * kScale() * (1 + Math.sin(S.time * 10) * 0.1), 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  // کاسهٔ سوپ
  if (ev.soup.active) {
    ctx.save();
    ctx.font = '36px serif';
    ctx.textAlign = 'center';
    ctx.fillText('🍲', ev.soup.x, ev.soup.y + 12);
    ctx.restore();
  }
  // قلب روی پروانه (نگاه حسودانه)
  if (ev.glanceUntil && S.butterfly.active) {
    drawHeart(S.butterfly.x, S.butterfly.y - 26, 9 + Math.sin(S.time * 7) * 2, '#ff5d8f', 0.95);
  }
  // نشان سیگنال بالای سر
  if (S.state === 'playing' && S.signal.state !== 'open') {
    const hd = headPos();
    ctx.save();
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = S.signal.state === 'closed' ? 'rgba(90,110,170,0.95)' : 'rgba(200,140,60,0.95)';
    ctx.fillText(S.signal.state === 'closed' ? '✋' : '…', hd.x + 40 * kScale(), hd.y - 26 * kScale());
    ctx.restore();
  }
}

function drawKissTarget() {
  const lp = lipPos();
  const hp = headPos();
  const pulse = 1 + Math.sin(S.time * 8) * 0.15;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,93,143,0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(lp.x, lp.y, 30 * kScale() * pulse, 0, Math.PI * 2); ctx.stroke();
  drawHeart(hp.x, hp.y - spriteRect('kiss').h * 0.16 * S.anim.scaleY, 10 + Math.sin(S.time * 8) * 2, '#ff5d8f', 0.9);
  ctx.restore();
}

function draw() {
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  drawBackground();
  if (!bgImage) drawSunset(view.w, view.h);
  if (!S) return;
  ctx.save();
  ctx.translate(view.ox, view.oy);
  ctx.scale(view.scale, view.scale);
  const leaveX = S.state === 'leaving' ? -S.leaveT * 500 : 0;
  ctx.translate(leaveX, 0);
  drawButterfly();
  drawEvents();
  drawLizard();
  drawBerry();
  drawParticles();
  drawPointerFx();
  if (S.kissWindow) drawKissTarget();
  if (S.reverseKiss || (S.finalKiss && S.finalKiss.step === 0)) drawHandTarget();
  if (S.finalKiss && S.finalKiss.step === 1) drawKissTarget();
  ctx.restore();
}

// ---------- ورودی ----------
function updatePointerBody(p) {
  const r = spriteRect(S.spriteKey);
  const c = xformPoint(S.spriteKey, 0.5, 0.52);
  const cx = c.x, cy = c.y;
  const rx = r.w * 0.46 * S.anim.scaleX, ry = r.h * 0.52 * S.anim.scaleY;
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
  if (S.events.soup.active && S.events.soup.dragging) {
    S.events.soup.x = clamp(p.x, 30, LW - 30);
    S.events.soup.y = clamp(p.y, 30, LH - 30);
    S.pointer.x = p.x; S.pointer.y = p.y;
    S.lastPointer = null;
    S.speed = 0;
    return;
  }
  if (S.berry.active && S.berry.dragging) {
    canvas.style.cursor = 'grabbing';
  } else if (S.kissWindow) {
    const lp = lipPos();
    canvas.style.cursor = Math.hypot(p.x - lp.x, p.y - lp.y) < 34 * kScale() ? 'pointer' : 'default';
  } else if (S.berry.active && Math.hypot(p.x - S.berry.x, p.y - S.berry.y) < S.berry.r + 15) {
    canvas.style.cursor = 'grab';
  } else if (S.garment.pulling) {
    canvas.style.cursor = 'grabbing';
  } else if (S.petting && S.pointer.onBody) {
    canvas.style.cursor = 'grabbing';
  } else {
    canvas.style.cursor = 'default';
  }
}

canvas.addEventListener('pointerdown', (e) => {
  if (!S) return;
  ensureAudio();
  const p = toLogical(e.clientX, e.clientY);
  if (S.state === 'sulking') {
    if (garmentAt(p)) {
      S.upset = clamp(S.upset + 4, 0, 100);
      showToast('sulkPullRefusal');
      return;
    }
    // توت‌فرنگی عذرخواهی در قهر هم قابل گرفتن است
    const ba = S.berry;
    if (ba.active && Math.hypot(p.x - ba.x, p.y - ba.y) < ba.r + 15) {
      ba.dragging = true;
      ba.x = clamp(p.x, ba.r, LW - ba.r);
      ba.y = clamp(p.y, ba.r, LH - ba.r);
      S.pointer.x = p.x; S.pointer.y = p.y;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* نادیده بگیر */ }
      return;
    }
    S.petting = true;
    S.pointer.x = p.x; S.pointer.y = p.y;
    S.lastPointer = { x: p.x, y: p.y, t: performance.now() };
    S.lastMoveAt = performance.now();
    updatePointerBody(p);
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* نادیده بگیر */ }
    return;
  }
  if (S.state !== 'playing') return;
  S.pointer.x = p.x; S.pointer.y = p.y;
  // اول پروانه؟
  const b = S.butterfly;
  if (b.active && Math.hypot(p.x - b.x, p.y - b.y) < 36) { onButterflyClick(); return; }
  // بوس نهایی: اول دست، بعد لب
  if (S.finalKiss) {
    const hp2 = handPos();
    const lp2 = lipPos();
    const dHandF = Math.hypot(p.x - hp2.x, p.y - hp2.y);
    const dLipF = Math.hypot(p.x - lp2.x, p.y - lp2.y);
    if (S.finalKiss.step === 0 && dHandF < 40 * kScale() && dHandF <= dLipF) {
      S.finalKiss.step = 1;
      showToast('hintKiss');
      return;
    }
    if (dLipF < 34 * kScale()) {
      if (S.finalKiss.step === 1) completeFinalKiss();
      else retreatReverse();
      return;
    }
    return;
  }
  // بوس معکوس: کلیک روی دست، نه لب
  if (S.reverseKiss) {
    const hp3 = handPos();
    const lp3 = lipPos();
    const dHand = Math.hypot(p.x - hp3.x, p.y - hp3.y);
    const dLip = Math.hypot(p.x - lp3.x, p.y - lp3.y);
    if (dHand < 40 * kScale() && dHand <= dLip) { acceptReverseKiss(); return; }
    if (dLip < 34 * kScale()) { retreatReverse(); return; }
    return;
  }
  // عطسه: اول دستمال، بعد بینی
  if (S.events.sneeze) {
    const sn = S.events.sneeze;
    if (sn.step === 'tissue' && Math.hypot(p.x - sn.x, p.y - sn.y) < 42) {
      sn.step = 'nose';
      sn.until = S.time + 1.2;
      return;
    }
    if (sn.step === 'nose') {
      const hd = headPos();
      if (Math.hypot(p.x - hd.x, p.y - hd.y) < 46 * kScale()) {
        S.events.sneeze = null;
        S.love = clamp(S.love + 6, 0, 100);
        S.patience = clamp(S.patience + 10, 0, 100);
        S.anim.nodT = 0;
        showToast('sneezeDone');
        return;
      }
    }
  }
  // بعد لب، اگر پنجرهٔ بوس باز است
  if (S.kissWindow) {
    const lp = lipPos();
    if (Math.hypot(p.x - lp.x, p.y - lp.y) < 34 * kScale()) {
      if (S.stage === 4) {
        const prog = 1 - (S.kissWindow.until - S.time) / S.kissWindow.duration;
        if (prog > 0.6) { showToast('shyCovered'); return; }
      }
      doKiss(); return;
    }
  }
  // بعد توت‌فرنگی (درگ جدا از ناز کردن)
  const a = S.berry;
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
  // لباس: شروع کشیدن (در پنجرهٔ بوس فعال نیست)
  if (!S.kissWindow && S.garment.selfStage === 0) {
    const gz = garmentAt(p);
    if (gz && S.garment[gz].state !== 'removed') {
      startPull(gz, p);
      S.lastPointer = { x: p.x, y: p.y, t: performance.now() };
      S.lastMoveAt = performance.now();
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* نادیده بگیر */ }
      return;
    }
  }
  // کاسهٔ سوپ (دست‌های سرد)
  const soup = S.events.soup;
  if (soup.active && Math.hypot(p.x - soup.x, p.y - soup.y) < 40) {
    soup.dragging = true;
    soup.x = clamp(p.x, 30, LW - 30);
    soup.y = clamp(p.y, 30, LH - 30);
    S.petting = false;
    S.lastPointer = null;
    S.speed = 0;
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
    const inst = dist / dt;
    const slip = (S.time < S.events.rainUntil) ? 0.45 : 0.7;   // باران: دست می‌لغزد
    S.speed = S.speed * slip + inst * (1 - slip);
  }
  S.lastPointer = { x: p.x, y: p.y, t: now };
  S.lastMoveAt = now;
  S.pointer.x = p.x; S.pointer.y = p.y;
  if (S.garment.pulling) { movePull(p); updateCursor(p); return; }
  if (S.petting) {
    updatePointerBody(p);
    // ناز رقیب؟
    const rv = S.events.rival;
    if (rv.active && Math.hypot(p.x - rv.x, p.y - (groundY() - 90)) < 90) {
      if (!rv.petted) {
        rv.petted = true;
        if (S.signal.state !== 'open') {
          S.upset = clamp(S.upset + 15, 0, 100);
          showToast('rivalJealous');
          if (S.upset >= 100) triggerSulk('upset');
        }
      }
    }
  }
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
  if (checkEat && (S.state === 'playing' || S.state === 'sulking') && isBerryAtMouth(S.berry)) {
    eatBerry();
  }
}

function endPetting() {
  if (!S) return;
  S.petting = false;
  S.lastPointer = null;
  S.speed = 0;
}
function releaseSoup() {
  const soup = S.events.soup;
  if (!soup.active || !soup.dragging) return;
  soup.dragging = false;
  const mp = mouthPos();
  if (Math.hypot(soup.x - mp.x, soup.y - mp.y) < 60 * kScale()) {
    soup.active = false;
    S.events.coldUntil = 0;
    S.love = clamp(S.love + 8, 0, 100);
    S.anim.nodT = 0;
    eatSound();
    showToast('soupDone');
  }
}
canvas.addEventListener('pointerup', (e) => {
  if (S) releaseSoup();
  releaseBerry(true, e);
  endPull();
  endPetting();
  if (S && e && typeof e.clientX === 'number') updateCursor(toLogical(e.clientX, e.clientY));
});
canvas.addEventListener('pointercancel', () => {
  releaseBerry(false);
  endPull();
  endPetting();
});
canvas.addEventListener('pointerleave', () => {
  releaseBerry(false);
  endPull();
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
      const covered = S.stage === 4 && (1 - (S.kissWindow.until - S.time) / S.kissWindow.duration) > 0.6;
      if (!covered && Math.hypot(S.pointer.x - lp.x, S.pointer.y - lp.y) < 40 * kScale()) doKiss();
    }
  }
  if (S.state === 'ended' && (e.code === 'KeyR' || e.code === 'Enter')) restart();
});

// ---------- شروع / شروع دوباره ----------
function startGame() {
  const name = els.nameInput.value.trim() || t('defaultName');
  S = freshState(name);
  S.state = 'playing';
  S.favSeg = 1 + Math.floor(Math.random() * 5);
  els.startOverlay.classList.add('hidden');
  els.endOverlay.classList.add('hidden');
  updateStageBadge();
  ensureAudio();
  resize();
}

function restart() {
  const name = S ? S.name : (els.nameInput.value.trim() || t('defaultName'));
  S = freshState(name);
  S.state = 'playing';
  els.endOverlay.classList.add('hidden');
  updateStageBadge();
  ensureAudio();
}

els.startBtn.addEventListener('click', startGame);
els.restartBtn.addEventListener('click', restart);
els.recapBtn.addEventListener('click', () => els.recapBox.classList.toggle('hidden'));
els.langFaBtn.addEventListener('click', () => applyLang('fa'));
els.langEnBtn.addEventListener('click', () => applyLang('en'));
els.langToggle.addEventListener('click', () => applyLang(LANG === 'fa' ? 'en' : 'fa'));

// ---------- حلقهٔ اصلی ----------
S = freshState(t('defaultName'));
resize();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => resize());

applyLang(LANG);

let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  lastDt = dt;
  if (S.state !== 'ended') S.time += dt;
  if (S.state === 'playing' || S.state === 'sulking' || S.state === 'leaving') update(dt);
  updateAnimation(dt);
  draw();
  updateMeters();
  if (!document.body.dataset.ready) document.body.dataset.ready = '1';
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// قلاب تست خودکار (بی‌اثر در بازی عادی)
window.__lizardGame = {
  state: () => S,
  anim: () => S.anim,
  lipPos: lipPos, mouthPos: mouthPos, headPos: headPos,
  favPoint: favPoint, spriteRect: spriteRect,
  toLogical: toLogical, view: view,
  doKiss: doKiss, eatBerry: eatBerry, triggerSulk: triggerSulk,
  applyLang: applyLang, lang: () => LANG, t: t,
  garmentAt: garmentAt, garmentZonePoint: garmentZonePoint, PULL_CAPS: PULL_CAPS,
  animStrips: () => ANIM_STRIPS, vidFrame: vidFrame, vidFrameF: vidFrameF,
  handPos: handPos, setSignal: setSignal, effBand: effBand, startEvent: startEvent,
  startGame: startGame,
};
window.__lizardState = () => ({
  vidKey: S.vidKey, vidFrame: S.vidKey ? vidFrame(S.vidKey) : -1,
  vidFrameF: S.vidKey ? vidFrameF(S.vidKey) : -1,
  blends: S.actBlends,
  blushLevel: S.anim.blushLevel,
  pullForce: S.garment.pullForce,
  snapTop: S.garment.top.snapFactor,
  snapBottom: S.garment.bottom.snapFactor,
  skew: S.anim.skew,
  state: S.state, stage: S.stage, love: S.love, upset: S.upset,
  top: { pull: S.garment.top.pull, state: S.garment.top.state },
  bottom: { pull: S.garment.bottom.pull, state: S.garment.bottom.state },
});
