// =====================================================================
//  EASTERNGO பொது அமைப்பு — index.html (முகப்பு), payani.html (பயணி), ottunar.html (ஓட்டுநர்) மூன்றும் இதையே பயன்படுத்துகின்றன.
//  விலை, தரகு, பிரபல இடங்கள் எதை மாற்றினாலும் இங்கே மட்டும் மாற்றினால் போதும்; இரண்டு பக்கங்களிலும் தானாக மாறும்.
// =====================================================================

// ---------- பெயர், ஓட்டுநர் எண், தொடங்கும் நகரம் ----------
//  இவற்றை மாற்றினால் `npm test` ஓட்டவும்: வேறு எங்கெல்லாம் கையால் மாற்ற வேண்டும் என்று அது சொல்லும்
//  (6 பக்கங்களின் <title>, <h1>; firestore.rules-இல் firstNumber; functions/telegram.js).
var BRAND_NAME = 'EASTERNGO';

//  முதல் ஓட்டுநரின் எண். பிறகு 1002, 1003 ... 9999, 10000, 10001 ... என்று தொடரும்.
//  வரம்பு 15 இலக்கம்: waitlist.html-இன் ஓட்டுநர் எண் பெட்டியும் firestore.rules-உம் அதற்கு மேல் ஏற்காது.
var DRIVER_ID_START = 1001;

var START_CITY = {
  name: { ta: 'திருகோணமலை', si: 'ත්‍රිකුණාමලය', en: 'Trincomalee' },
  center: [8.5874, 81.2152],                                          // payani.html வரைபடம் திறக்கும் இடம்
  demoDriver: [8.57749, 81.23474],                                    // ottunar.html மாதிரி ஓட்டுநர் நிற்கும் இடம் (மணிக்கூட்டுக் கோபுரம்)
  box: { west: 80.70, north: 9.10, east: 81.45, south: 7.95 },        // மாவட்டத்தைச் சுற்றிய பெட்டி
  match: ['trincomalee', 'திருகோணமலை', 'ත්‍රිකුණාමල']                 // வரைபடச் சேவை தரும் மாவட்டப் பெயர் (ஆங்கிலம் சிறிய எழுத்தில்)
};

//  வாசகங்களில் (STRINGS) உள்ள {brand}, {city}, {firstNo} ஆகியவற்றை மேலே உள்ள மதிப்புகளால் நிரப்பும். ஒவ்வொரு பக்கமும் ஒருமுறை அழைக்கும்.
function fillNames(strings) {
  Object.keys(strings).forEach(function (lang) {
    var s = strings[lang], v = { brand: BRAND_NAME, city: START_CITY.name[lang], firstNo: DRIVER_ID_START };
    Object.keys(s).forEach(function (k) {
      if (typeof s[k] === 'string') s[k] = s[k].replace(/\{(brand|city|firstNo)\}/g, function (_, n) { return v[n]; });
    });
  });
}

// ---------- கட்டண விலைகள் (ரூபாய்) ----------
//  படிநிலை: base = முதல் baseKm கி.மீக்கான குறைந்தபட்சக் கட்டணம்.
//  அதன் பிறகு ஒவ்வொரு படியும் upToKm கி.மீ வரை, ஒவ்வொரு கி.மீக்கும் perKm.
//  படிகள் upToKm ஏறுவரிசையில் இருக்க வேண்டும்; கடைசிப் படிக்கு upToKm: Infinity.
//  புதிய படி சேர்க்க: tiers-இல் ஒரு வரி சேர்த்தால் போதும் (எ.கா. { upToKm: 20, perKm: 80 }).
//  பக்கங்களில் உள்ள கட்டண விளக்க வரிகளும் (மூன்று மொழிகளிலும்) தானாக மாறும்.
var FARE = {
  base: 230,                            // முதல் கி.மீ (குறைந்தபட்சக் கட்டணம்)
  baseKm: 1,
  tiers: [
    { upToKm: 10,       perKm: 54 },    // 2 முதல் 10 கி.மீ வரை
    { upToKm: Infinity, perKm: 105 }    // 10 கி.மீக்கு மேல்
  ],
  roundTo: 10                           // இறுதிக் கட்டணம் அருகிலுள்ள 10 ரூபாய்க்கு
};

// ---------- EASTERNGO தரகு ----------
//  பயணக் கட்டணத்தின் சதவீதம். மீதி முழுவதும் ஓட்டுநருக்கு.
var COMMISSION = 10;

// ---------- முகப்பில் "ஓட்டுநராகப் பதிவு செய்யுங்கள்" இணைப்பு ----------
//  false: முகப்பில் தெரியாது. register.html முகவரியை நேரடியாகத் திறந்தால் மட்டும் பதிவு செய்யலாம்.
//  true:  முகப்பில் எல்லோருக்கும் தெரியும். (நிர்வாகப் பக்கம் தயாரான பிறகு இதை true ஆக்கவும்.)
var SHOW_REGISTER_LINK = false;

// ---------- முகப்பில் "பயணி" அழுத்தினால் எது திறக்க வேண்டும் ----------
//  'demo':     payani.html (மாதிரிப் பயணிப் பக்கம்). இப்போதைக்கு இது.
//  'waitlist': waitlist.html ("விரைவில் வருகிறது, பதிவு செய்யுங்கள்"). ஜனவரி 1 அன்று கீழே உள்ள சொல்லை இதுவாக மாற்றி push செய்யவும்.
//  அப்போது payani.html-ஐ நேரடியாகத் திறந்தாலும் waitlist.html-க்கே போகும்.
var PASSENGER_MODE = 'demo';

// ---------- ஓட்டுநர் பக்கம் (ottunar.html) ----------
//  'demo': மாதிரிப் பக்கம், உள்நுழைவு இல்லை. இப்போதைக்கு இது.
//  'live': அங்கீகரிக்கப்பட்ட ஓட்டுநர் மட்டும் உள்நுழையலாம்; மாதிரி ஓட்டம் "பயிற்சி" பொத்தானுக்குப் பின்னால்.
//  மாற்றும்போது எல்லாப் பக்கங்களிலும் "trincogo-config.js?v=" எண்ணையும் ஒன்று கூட்ட வேண்டும் (உலாவியில் பழைய கோப்பு தங்காமல்).
var DRIVER_MODE = 'demo';

// ---------- ஓட்டுநர் உதவி: WhatsApp எண் ----------
//  register.html-இல் "WhatsApp-இல் கேளுங்கள்" என்று வரும் இடங்களில் WhatsApp பொத்தான்.
//  வெற்றாக ('') இருந்தால் பொத்தான் தெரியாது. உதாரணம்: '0771234567' அல்லது '94771234567'.
//  கவனம்: இந்த எண் எல்லோருக்கும் தெரியும்.
var WHATSAPP_NUMBER = '94707635924';

//  மேலே உள்ள எண்ணைத் திரையில் காட்ட: "070 763 5924". சம்மத வாசகத்தின் தொடர்பு வரி (register.html, waitlist.html) இதைப் பயன்படுத்துகிறது.
//  எண் வெற்றாக இருந்தால் '' திரும்பும்; அப்போது அந்த வரி தெரியாது. \u00a0: எண் இரண்டு வரிகளாக உடையாமலிருக்க.
function whatsappLocal() {
  var m = String(WHATSAPP_NUMBER).replace(/\D/g, '').match(/^(?:94|0)?(7\d)(\d{3})(\d{4})$/);
  return m ? '0' + m[1] + '\u00a0' + m[2] + '\u00a0' + m[3] : '';
}

// ---------- விண்ணப்பத்தை நிராகரிக்கும் காரணங்கள் ----------
//  admin.html-இல் நிர்வாகி தெரிவு செய்வார்; register.html-இல் ஓட்டுநர் தன் மொழியில் படிப்பார்.
//  வாசகங்களை மாற்றலாம். இடப்பக்கச் சொற்களை (photo, mismatch...) மாற்றக் கூடாது: firestore.rules-உம் அவற்றைச் சோதிக்கிறது.
var REJECT_REASONS = {
  photo:    { ta: 'படம் தெளிவாக இல்லை', si: 'ඡායාරූපය පැහැදිලි නැත', en: 'A photo is not clear' },
  mismatch: { ta: 'விபரங்களும் ஆவணங்களும் பொருந்தவில்லை', si: 'විස්තර සහ ලේඛන නොගැළපේ', en: 'The details do not match the documents' },
  expired:  { ta: 'ஓர் ஆவணம் காலாவதியாகிவிட்டது', si: 'ලේඛනයක් කල් ඉකුත් වී ඇත', en: 'A document has expired' },
  plate:    { ta: 'வாகன எண் தெரியவில்லை அல்லது தவறு', si: 'වාහන අංකය නොපෙනේ හෝ වැරදියි', en: 'The vehicle number is not visible or is wrong' },
  document: { ta: 'தவறான ஆவணத்தின் படம்', si: 'වැරදි ලේඛනයක ඡායාරූපයකි', en: 'A photo shows the wrong document' },
  other:    { ta: 'வேறு காரணம். WhatsApp-இல் கேளுங்கள்', si: 'වෙනත් හේතුවක්. WhatsApp හරහා අසන්න', en: 'Another reason. Ask on WhatsApp' }
};

// ---------- ஆங்கிலத்தில் பெரிய எழுத்துகள் (சோதனை) ----------
//  true: ஆங்கிலம் (EN) தெரிவு செய்திருக்கும்போது மூன்று பக்கங்களிலும் எல்லா எழுத்துகளும் பெரிய எழுத்தில் (CAPITAL).
//  false: பழையபடி. உரை (STRINGS) மாறாது; CSS text-transform மூலம் தோற்றம் மட்டும் மாறுகிறது.
//  தமிழ், சிங்களத்தில் எந்த மாற்றமும் இல்லை. பெட்டியில் தட்டச்சு செய்த மதிப்பும் (தேடலுக்குப் போவது) மாறாது.
var UPPERCASE_EN = true;

//  மூன்று பக்கங்களும் மொழியை அமைக்கும்போது இதை அழைக்கின்றன.
function applyCaseSetting(lang) {
  if (!document.getElementById('tg-uc-en')) {
    var st = document.createElement('style');
    st.id = 'tg-uc-en';
    st.textContent = 'html.uc-en, html.uc-en *, html.uc-en *::before, html.uc-en *::after, ' +
                     'html.uc-en ::placeholder { text-transform: uppercase; }';
    document.head.appendChild(st);
  }
  var root = document.documentElement, on = !!UPPERCASE_EN && lang === 'en';
  root.className = (' ' + root.className + ' ').replace(/ uc-en /g, ' ').trim() + (on ? ' uc-en' : '');
}

// ---------- கணக்குகள் (விலைகள் மேலே உள்ளவற்றிலிருந்து மட்டும்) ----------
function calcFare(km) {
  var fare = FARE.base, from = FARE.baseKm;
  km = km > 0 ? km : 0;
  FARE.tiers.forEach(function (tier) {
    if (km > from) fare += (Math.min(km, tier.upToKm) - from) * tier.perKm;
    from = tier.upToKm;
  });
  fare = Math.round(fare * 100) / 100;                       // மிதக்கும் புள்ளிப் பிழை நீக்க
  return Math.round(fare / FARE.roundTo) * FARE.roundTo;     // அருகிலுள்ள roundTo ரூபாய்க்கு
}

// பயணக் கட்டணத்தை EASTERNGO பங்காகவும் ஓட்டுநர் வருமானமாகவும் பிரிக்கும்
function splitFare(fare) {
  var cut = Math.round(fare * COMMISSION / 100);
  return { fare: fare, cut: cut, driver: fare - cut };
}

// =====================================================================
//  திருகோணமலையின் பிரபலமான இடங்கள் — payani.html-இன் பரிந்துரைகளும் ottunar.html-இன் போலி அழைப்புகளும் இங்கிருந்தே.
//  பரிந்துரைகள் இவற்றிலிருந்து உடனே வரும் (இணையம் தேவையில்லை).
//  ta / si / en : மூன்று மொழிப் பெயர்கள் (பட்டியலில் காட்டப்படுவது)
//  lat / lon    : இருப்பிடம். OpenStreetMap-ல் சரிபார்க்கப்பட்டது; "osm: false" என்றது மட்டும் மதிப்பீடு.
//  aliases      : வேறு எழுத்துக்கூட்டல்கள், பழைய / பேச்சு வழக்குப் பெயர்கள் (தேடலுக்கு மட்டும், காட்டப்படாது)
//  வரிசை முக்கியம்: சம அளவில் பொருந்தும்போது மேலே உள்ளவை முதலில் வரும்.
// =====================================================================
var POPULAR_PLACES = [
  { ta: 'திருகோணமலை நகரம்', si: 'ත්‍රිකුණාමලය නගරය', en: 'Trincomalee Town', lat: 8.57643, lon: 81.23450,
    aliases: ['Trinco', 'Trincomalee', 'Tirukonamalai', 'திருகோணமலை', 'திருமலை', 'ත්‍රිකුණාමලය'] },
  { ta: 'திருகோணமலை பேருந்து நிலையம்', si: 'ත්‍රිකුණාමලය බස් නැවතුම්පොළ', en: 'Trincomalee Bus Station', lat: 8.57661, lon: 81.23518,
    aliases: ['Bus Stand', 'CTB', 'பஸ் நிலையம்', 'பஸ் ஸ்டாண்ட்', 'බස් නැවතුම'] },
  { ta: 'திருகோணமலை புகையிரத நிலையம்', si: 'ත්‍රිකුණාමලය දුම්රිය ස්ථානය', en: 'Trincomalee Railway Station', lat: 8.58441, lon: 81.22620,
    aliases: ['Train Station', 'ரயில் நிலையம்', 'දුම්රිය ස්ථානය'] },
  { ta: 'திருகோணமலை பொது வைத்தியசாலை', si: 'ත්‍රිකුණාමලය මහ රෝහල', en: 'Trincomalee General Hospital', lat: 8.56418, lon: 81.23981,
    aliases: ['Base Hospital', 'Base General Hospital', 'மருத்துவமனை', 'ஆஸ்பத்திரி', 'රෝහල'] },
  { ta: 'திருகோணமலை மத்திய சந்தை', si: 'ත්‍රිකුණාමලය වෙළඳපොළ', en: 'Trinco Market', lat: 8.57704, lon: 81.23426,
    aliases: ['Central Market', 'Trincomalee Market', 'சந்தை', 'මාකට් එක'] },
  { ta: 'மணிக்கூட்டுக் கோபுரம்', si: 'ඔරලෝසු කණුව', en: 'Clock Tower', lat: 8.57749, lon: 81.23474,
    aliases: ['மணிக்கூண்டு'] },
  { ta: 'திருக்கோணேஸ்வரம் கோயில்', si: 'කෝනේශ්වරම් කෝවිල', en: 'Koneswaram Temple', lat: 8.5825, lon: 81.2455, osm: false,
    aliases: ['Thirukoneswaram', 'Konesar', 'Swami Rock', 'கோணேசர் கோயில்', 'திருக்கோணேச்சரம்'] },
  { ta: 'பத்திரகாளி அம்மன் கோயில்', si: 'පත්තිරකාලි අම්මන් කෝවිල', en: 'Pathirakali Amman Kovil', lat: 8.57479, lon: 81.23459,
    aliases: ['Kali Kovil', 'காளி கோவில்', 'Bhadrakali'] },
  { ta: 'பிரெட்ரிக் கோட்டை', si: 'ෆ්‍රෙඩ්රික් බලකොටුව', en: 'Fort Frederick', lat: 8.57896, lon: 81.24376,
    aliases: ['Fort', 'திருகோணமலை கோட்டை', 'ත්‍රිකුණාමලය බලකොටුව'] },
  { ta: 'கோகண்ண ரஜமகா விகாரை', si: 'ගෝකණ්ණ රජමහා විහාරය', en: 'Gokanna Raja Maha Viharaya', lat: 8.57671, lon: 81.24113,
    aliases: ['Gokanna Temple'] },
  { ta: 'டச்சுக் குடா கடற்கரை', si: 'ලන්දේසි බොක්ක වෙරළ', en: 'Dutch Bay Beach', lat: 8.57005, lon: 81.23869,
    aliases: ['Dutch Bay'] },
  { ta: 'மார்பிள் கடற்கரை', si: 'මාබල් වෙරළ', en: 'Marble Beach', lat: 8.51230, lon: 81.21047,
    aliases: [] },
  { ta: 'உப்புவெளி', si: 'උප්පුවේලි', en: 'Uppuveli', lat: 8.60133, lon: 81.21782,
    aliases: ['Uppuveli Beach', 'Alles Garden'] },
  { ta: 'நிலாவெளி', si: 'නිලාවේලි', en: 'Nilaveli', lat: 8.68154, lon: 81.19161,
    aliases: ['Nilaveli Beach', 'Nilaweli'] },
  { ta: 'கன்னியா வெந்நீரூற்று', si: 'කන්නියා උණු දිය ළිං', en: 'Kanniya Hot Wells', lat: 8.60449, lon: 81.17131,
    aliases: ['Kanniya', 'Hot Springs', 'Hot Water Wells', 'வெந்நீர் கிணறு'] },
  { ta: 'திருகோணமலை போர்க் கல்லறை', si: 'ත්‍රිකුණාමලය යුද සුසාන භූමිය', en: 'Trincomalee War Cemetery', lat: 8.61573, lon: 81.21232,
    aliases: ['Commonwealth War Cemetery'] },
  { ta: 'சீனன்குடா விமான நிலையம்', si: 'චීන වරාය ගුවන් තොටුපළ', en: 'China Bay Airport', lat: 8.53982, lon: 81.18371,
    aliases: ['China Bay', 'Airport', 'சீனன்குடா'] },
  { ta: 'கிண்ணியா', si: 'කින්නියා', en: 'Kinniya', lat: 8.50165, lon: 81.19122,
    aliases: [] },
  { ta: 'கிண்ணியாப் பாலம்', si: 'කින්නියා පාලම', en: 'Kinniya Bridge', lat: 8.50695, lon: 81.19127,
    aliases: [] },
  { ta: 'மூதூர்', si: 'මුතූර්', en: 'Mutur', lat: 8.45797, lon: 81.26670,
    aliases: ['Muttur', 'Moothur'] },
  { ta: 'கந்தளாய்', si: 'කන්තලේ', en: 'Kantale', lat: 8.36700, lon: 81.00284,
    aliases: ['Kantalai', 'Kanthalai', 'Kanthale'] },
  { ta: 'கந்தளாய்க் குளம்', si: 'කන්තලේ වැව', en: 'Kantale Tank', lat: 8.36301, lon: 80.97906,
    aliases: ['Kantale Wewa', 'Kantalai Tank'] },
  { ta: 'குச்சவெளி', si: 'කුච්චවේලි', en: 'Kuchchaveli', lat: 8.81826, lon: 81.09962,
    aliases: ['Kuchaveli'] },
  { ta: 'தம்பலகாமம்', si: 'තඹලගමුව', en: 'Thampalakamam', lat: 8.49834, lon: 81.09535,
    aliases: ['Tambalagamuwa', 'Thambalagamuwa'] },
  { ta: 'சேருவில', si: 'සේරුවිල', en: 'Seruwila', lat: 8.37118, lon: 81.31647,
    aliases: ['Seruwila Mangala Raja Maha Viharaya', 'Seruwawila'] },
  { ta: 'வெல்கம் விகாரை', si: 'වෙල්ගම් වෙහෙර', en: 'Velgam Vehera', lat: 8.64578, lon: 81.17086,
    aliases: ['Velgam Viharaya'] },
  { ta: 'சல்லி முத்துமாரியம்மன் கோயில்', si: 'සල්ලි මුත්තුමාරියම්මන් කෝවිල', en: 'Salli Muthumariamman Kovil', lat: 8.62245, lon: 81.22046,
    aliases: ['Salli', 'Salli Amman'] },
  { ta: 'ஸ்ரீ கோணேஸ்வர இந்துக் கல்லூரி', si: 'ශ්‍රී කෝණේශ්වර හින්දු විද්‍යාලය', en: 'Sri Koneswara Hindu College', lat: 8.57417, lon: 81.23468,
    aliases: ['Hindu College', 'இந்துக் கல்லூரி'] },
  { ta: 'புனித சூசையப்பர் கல்லூரி', si: 'ශාන්ත ජෝසප් විද්‍යාලය', en: "St. Joseph's College", lat: 8.57318, lon: 81.22918,
    aliases: ['St Josephs', 'சென் ஜோசப்'] },
  { ta: 'கிழக்குப் பல்கலைக்கழக திருகோணமலை வளாகம்', si: 'නැගෙනහිර විශ්වවිද්‍යාලයේ ත්‍රිකුණාමලය මණ්ඩපය', en: 'Eastern University Trincomalee Campus', lat: 8.65325, lon: 81.21155,
    aliases: ['Trinco Campus', 'Konesapuri', 'EUSL'] },
  { ta: 'லிங்கநகர்', si: 'ලිංගනගර්', en: 'Linganagar', lat: 8.58327, lon: 81.21588,
    aliases: [] },
  { ta: 'சம்பூர்', si: 'සම්පූර්', en: 'Sampur', lat: 8.48463, lon: 81.29194,
    aliases: [] },
  { ta: 'புல்மோட்டை', si: 'පුල්මුඩේ', en: 'Pulmoddai', lat: 8.93821, lon: 80.98923,
    aliases: ['Pulmudai'] },
  // Sun Cable Systems கிளைகள் (இருப்பிடங்கள் உரிமையாளர் தந்தவை)
  { ta: 'சன் கேபிள் சிஸ்டம்ஸ் – திருகோணமலை', si: 'සන් කේබල් සිස්ටම්ස් – ත්‍රිකුණාමලය', en: 'Sun Cable Systems – Trincomalee', lat: 8.57112, lon: 81.23512,
    aliases: ['Sun Cable', 'Sun', 'சன் கேபிள்', 'சன்', 'සන් කේබල්'] },
  { ta: 'சன் கேபிள் சிஸ்டம்ஸ் – தம்பலகாமம்', si: 'සන් කේබල් සිස්ටම්ස් – තඹලගමුව', en: 'Sun Cable Systems – Thampalakamam', lat: 8.49914, lon: 81.10247,
    aliases: ['Sun Cable', 'Sun', 'சன் கேபிள்', 'சன்', 'සන් කේබල්'] }
];
