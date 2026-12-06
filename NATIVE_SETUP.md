# Namaz C: Android app banane ke steps (Roman Urdu)

C = aap ki B wali web app (wahi UI) + Android shell. Android shell ki wajah se **app band hone par bhi azan aur roz ki hadees ki notification** aati hai.

## Pehle ye install karo
1. **Node.js 24 (LTS)**: Capacitor 9 ka CLI Node 24 ya naya maangta hai. Check: `node --version`
2. **Android Studio** (latest) aur usme **Android SDK 37** (Android Studio khud mangega).
3. Android phone (USB debugging on).

## Chalane ke steps
```
npm install
npm run build
npx cap sync android
npx cap open android
```
Android Studio khulne par upar apna phone chuno aur hara **Run (▶)** dabao.

Sirf website (browser) mein chalana ho: `npm run dev`.

## Android folder pehle se tayyar hai
`android/` mein ye cheezein pehle se lagi hain (script `scripts/prepare-android.mjs` ne ki):
- azan ki awaz: `android/app/src/main/res/raw/azan.mp3` (aur `keep.xml`, taake release APK ye file na hataye)
- manifest mein ijazatein: notification, exact alarm, restart ke baad alarm, location, wake lock
- AdMob App ID (**Google ki TEST ID**)

Agar `android/` folder dobara banana ho:
```
rm -rf android
npx cap add android
node scripts/prepare-android.mjs
npx cap sync android
```

## Launch se pehle (zaroor)
1. **App ID badlo:** `capacitor.config.ts` mein `appId` ko apni unique ID karo (jaise `com.aapkanaam.namaz`), phir upar wale 4 commands se `android/` dobara banao.
2. **AdMob:** `android/app/src/main/AndroidManifest.xml` mein `APPLICATION_ID` ko apni asli AdMob App ID se badlo. Release build is tarah banao: `VITE_ADMOB_PRODUCTION=true npm run build` (tab `src/config/ads.ts` ki asli ad unit IDs chalti hain, warna Google ki TEST IDs). Test ke dauran asli ads par khud click mat karna.
3. **Azan ki awaz:** `public/azan1.mp3` YouTube se li hui recording hai. Play Store par daalne se pehle us ki ijazat lo, ya apni jaiz awaz isi naam se rakh do (phir `node scripts/prepare-android.mjs`).
4. **Hadees aur tarjume:** 500 hadees aur 22 zabaanon ke AI tarjume kisi alim se check karwao. Shia wuzu/namaz aur Hanafi guides ka bhi.

## AI features (optional)
Streak ki "AI photo verification" aur hadees ke tarjume ke liye `server.ts` chahiye (Node server + `GEMINI_API_KEY`).
- Android app mein ye tabhi chalta hai jab server kisi URL par chal raha ho: build se pehle `.env` mein `VITE_API_BASE=https://aapka-server.example` likho.
- Default **"Manual tick"** hai: koi server ya photo nahi chahiye, aur streak ka masla nahi aata.
- Server par ab har IP ke liye rate limit hai (15 photo checks / 10 minute), taake koi aap ki Gemini key kharch na kar sake.

## Alarm ke baare mein sach
- Alarm agle **30 din** ke lagte hain aur app kholne par dobara lagte hain. Agar koi 30 din tak app na khole to alarm ruk jayenge.
- Xiaomi, Oppo, Vivo, Infinix, Tecno jaise phones mein user ko **Autostart** aur battery **Unrestricted** khud karna padta hai. App ye force nahi kar sakti; "Make alarms reliable" card sirf wahan tak le jata hai.
- Azan lambi hai (takreeban 4 min 22 sec). Kuch phones notification ki awaz pehle kaat dete hain. Test karke dekho.
- Android 12 ke baad "Alarms & reminders" ki ijazat user ko khud deni hoti hai; card us ka button deta hai.

## Test checklist
- App ko recent apps se swipe karke band karo, phir alarm aane ka intezar karo
- Phone restart karke dekho
- Battery saver on karke test karo
- Notification ya exact alarm ki ijazat band karke dekho ke laal card aata hai
- Shia mode: 3 slot wali streak aur Asr/Isha ke alarm band
- Maine ye Android code phone par **chalaya nahi** (yahan Android SDK nahi hai); sirf type check, tests, web build aur browser test hue hain. Pehli baar run par koi error aaye to mujhe bhej do.
