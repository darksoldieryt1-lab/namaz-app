# C: B mein kya badla (A ki cheezein shamil)

## A se aayi cheezein
- Shia: streak 3 waqt par (Fajr, Dhuhr+Asr, Maghrib+Isha), progress "x / 3"
- Manual tick (ek button se "Mark done"), bina photo aur bina server
- Adsterra 320x50 banner (website) + "Revive Streak" ke liye direct link aur 15 second ka timer
- Hadees ki zabaan ab mulk se tay hoti hai ("Auto"): Pakistan Urdu, India Hindi, Bangladesh Bangla, Arab mulk Arabic, wagaira
- App English mein khulti hai
- Android shell: app band hone par bhi azan alarm aur roz ki hadees ki notification
- AdMob banner aur rewarded ad (Android app mein), Google ki TEST IDs jab tak production build na ho
- "Make alarms reliable" card: exact alarm, battery settings, app settings

## B ki ghaltiyan jo theek hui
- `npm install` fail hota tha (esbuild ka version), ab theek
- Shafi'i ko Shia ki tarah combined alarm mil rahe the; ab sirf Shia mein combine hote hain
- Streak ko har school mein paanchon namazein chahiye thin; ab Shia ko 3
- Alarm ki khidki 60 second thi aur background tab mein chhoot sakta tha; ab 2 minute
- Server: rate limit, error ka andar ka message client ko nahi jata, CORS Android app ke liye
- Banner par asli AdMob ad unit ID screen par dikhti thi; hata di
- public/ mein 1.8 MB ki bekar HTML file thi; hata di
- Naye tests: Shia slots, manual tick, mulk ke hisaab se zabaan (15 tests pass)

## Jo nahi badla
- B ka UI aur sab features (500 hadees, 22 zabaanein, shehron ki list, AI photo verification, guides) waise hi hain
- UI sirf Urdu aur English mein hai (Hindi/Arabic UI nahi)
