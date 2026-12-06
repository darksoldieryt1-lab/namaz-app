import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

function getAiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function generateWithFallback(
  params: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>,
) {
  const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
  let lastError: unknown;
  for (let i = 0; i < models.length; i += 1) {
    try {
      return await getAiClient().models.generateContent({
        ...params,
        model: models[i],
      });
    } catch (err: any) {
      lastError = err;
      const msg = String(err?.message || err || '');
      const isTransient =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('overloaded');
      if (!isTransient || i === models.length - 1) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 350));
    }
  }
  throw lastError;
}

const VERIFICATION_SYSTEM_INSTRUCTION = `You are a strict Islamic Prayer Verification Vision Inspector for a Namaz Streak tracker.
Your task is to inspect an uploaded image and determine whether it genuinely depicts Islamic prayer context.

ACCEPT (verified = true) ONLY IF the photo clearly and unmistakably shows at least one of these three categories:
1. "mosque": The interior or exterior of a mosque/masjid (prayer hall, prayer rows/saff, mihrab, minbar, minaret, dome, masjid courtyard, or masjid entrance).
2. "prayer_mat": A prayer mat (janamaz / sajjadah) clearly laid out on a floor/surface for prayer (with or without a tasbih, turbah, or prayer cap nearby).
3. "person_praying": A person actively performing salah/namaz (standing with folded or lowered hands on a prayer mat, bowing in ruku, prostrating in sajdah, or sitting in tashahhud/qa'dah).

REJECT IMMEDIATELY (verified = false, category = "rejected") IF:
- The image is blank, pitch black, blurry beyond recognition, or covered by a finger/lens cap.
- It shows a random selfie, face close-up, everyday objects, food, pets, furniture, desk, laptop, street, or an ordinary room with NO visible prayer mat, mosque, or person praying.
- It is a meme, illustration/cartoon, text screenshot, or a photo of another phone/monitor screen attempting to spoof verification.
- You have reasonable doubt that it shows genuine prayer context.

Always provide clear, concise explanations in both Urdu (reason_ur) and English (reason_en).
If accepted, explain what was recognized (mosque, prayer mat, or person praying).
If rejected, politely explain why it was rejected and ask for a clear photo of a mosque, prayer mat (janamaz), or prayer in progress.`;

async function startServer() {
  const app = express();
  app.set('trust proxy', 1); // correct client IP behind Cloud Run / a proxy
  app.use(express.json({ limit: '8mb' }));

  // Simple per-IP rate limit so nobody can burn your Gemini key through these endpoints.
  const buckets = new Map<string, { count: number; reset: number }>();
  const rateLimit =
    (name: string, max: number, windowMs: number): express.RequestHandler =>
    (req, res, next) => {
      const key = `${name}:${req.ip ?? 'unknown'}`;
      const now = Date.now();
      const b = buckets.get(key);
      if (!b || now > b.reset) {
        buckets.set(key, { count: 1, reset: now + windowMs });
        return next();
      }
      if (b.count >= max) {
        res.setHeader('Retry-After', String(Math.ceil((b.reset - now) / 1000)));
        res.status(429).json({
          errorUr: 'بہت زیادہ درخواستیں۔ کچھ دیر بعد کوشش کریں۔',
          errorEn: 'Too many requests. Please try again later.',
        });
        return;
      }
      b.count += 1;
      next();
    };
  setInterval(() => {
    const t = Date.now();
    for (const [k, v] of buckets) if (t > v.reset) buckets.delete(k);
  }, 60_000).unref();

  // CORS: lets the Android app (origin https://localhost) call this server.
  const allowedOrigins = (
    process.env.ALLOWED_ORIGINS ?? 'https://localhost,capacitor://localhost,http://localhost'
  )
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post('/api/verify-prayer-photo', rateLimit('verify', 15, 10 * 60_000), async (req, res) => {
    try {
      const { imageBase64, mimeType, prayerName } = req.body ?? {};

      if (
        typeof imageBase64 !== 'string' ||
        imageBase64.length < 100 ||
        typeof mimeType !== 'string' ||
        !mimeType.startsWith('image/')
      ) {
        res.status(400).json({
          errorUr: 'تصویر کا ڈیٹا درست نہیں ہے۔ براہِ کرم دوبارہ تصویر منتخب کریں۔',
          errorEn: 'Invalid image data provided. Please select a valid photo.',
        });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          errorUr:
            'اے آئی تصدیق سروس اس وقت دستیاب نہیں ہے کیونکہ GEMINI_API_KEY ترتیب نہیں دی گئی۔',
          errorEn:
            'AI verification service is unavailable because GEMINI_API_KEY is not configured.',
        });
        return;
      }

      const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');

      const response = await generateWithFallback({
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: cleanBase64,
              },
            },
            {
              text: `Verify this photo submitted for the "${String(prayerName || 'Namaz')}" prayer streak check. Strictly enforce the acceptance and rejection rules.`,
            },
          ],
        },
        config: {
          systemInstruction: VERIFICATION_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              verified: {
                type: Type.BOOLEAN,
                description:
                  'True ONLY if the photo clearly shows a mosque, a prayer mat laid out, or a person actively praying.',
              },
              category: {
                type: Type.STRING,
                description:
                  'One of: mosque, prayer_mat, person_praying, rejected',
              },
              confidence: {
                type: Type.NUMBER,
                description: 'Confidence score between 0 and 1',
              },
              reason_ur: {
                type: Type.STRING,
                description:
                  'Clear explanation in natural Urdu of why the photo was verified or rejected.',
              },
              reason_en: {
                type: Type.STRING,
                description:
                  'Clear explanation in English of why the photo was verified or rejected.',
              },
            },
            required: [
              'verified',
              'category',
              'confidence',
              'reason_ur',
              'reason_en',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({
          errorUr: 'اے آئی سروس سے جواب موصول نہیں ہوا۔ براہِ کرم دوبارہ کوشش کریں۔',
          errorEn: 'Empty response from AI verification service. Please try again.',
        });
        return;
      }

      const parsed = JSON.parse(rawText);
      const validCategories = new Set([
        'mosque',
        'prayer_mat',
        'person_praying',
        'rejected',
      ]);
      const category = validCategories.has(parsed.category)
        ? parsed.category
        : parsed.verified
          ? 'prayer_mat'
          : 'rejected';

      const verified = Boolean(parsed.verified) && category !== 'rejected';

      res.json({
        verified,
        category: verified ? category : 'rejected',
        confidence:
          typeof parsed.confidence === 'number' ? parsed.confidence : 0.5,
        reason_ur:
          parsed.reason_ur ||
          (verified
            ? 'تصویر کی تصدیق ہو گئی ہے۔'
            : 'تصویر میں مسجد، جائے نماز یا نماز کی حالت واضح نہیں ہے۔'),
        reason_en:
          parsed.reason_en ||
          (verified
            ? 'Prayer photo verified.'
            : 'Photo does not clearly show a mosque, prayer mat, or person praying.'),
      });
    } catch (err: any) {
      const msg = String(err?.message || err || 'Unknown error');
      console.error('verify-prayer-photo failed:', msg);
      const status =
        msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
          ? 429
          : msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')
            ? 403
            : 500;
      res.status(status).json({
        errorUr:
          status === 429
            ? 'اے آئی تصدیق کی حد عارضی طور پر مکمل ہو گئی ہے۔ تھوڑی دیر بعد دوبارہ کوشش کریں۔'
            : 'تصویر کی تصدیق کے دوران خرابی پیش آئی۔ براہِ کرم دوبارہ کوشش کریں۔',
        errorEn: 'Verification request failed. Please try again.',
      });
    }
  });

  const HADITH_LANG_NAMES: Record<string, string> = {
    ur: 'Urdu',
    en: 'English',
    hi: 'Hindi (Devanagari script)',
    bn: 'Bangla (Bengali)',
    ar: 'Arabic',
    id: 'Indonesian',
    ms: 'Malay',
    tr: 'Turkish',
    fa: 'Persian (Farsi)',
    fr: 'French',
    es: 'Spanish',
    de: 'German',
    ru: 'Russian',
    pt: 'Portuguese',
    ta: 'Tamil',
    te: 'Telugu',
    mr: 'Marathi',
    pa: 'Punjabi',
    gu: 'Gujarati',
    sw: 'Swahili',
    uz: 'Uzbek',
    ps: 'Pashto',
  };
  const TRANS_CACHE_FILE = '/tmp/namaz-hadith-translations.json';
  const transCache = new Map<string, string>();
  try {
    if (fs.existsSync(TRANS_CACHE_FILE)) {
      const cachedObj = JSON.parse(fs.readFileSync(TRANS_CACHE_FILE, 'utf8'));
      for (const [k, v] of Object.entries(cachedObj)) {
        if (typeof v === 'string') transCache.set(k, v);
      }
    }
  } catch {
    // ignore corrupt cache file
  }

  app.post('/api/translate-hadith', rateLimit('translate', 60, 10 * 60_000), async (req, res) => {
    try {
      const { hadithId, targetLang, ar, en, ur } = req.body ?? {};
      if (
        typeof targetLang !== 'string' ||
        !HADITH_LANG_NAMES[targetLang] ||
        typeof ar !== 'string' ||
        typeof en !== 'string'
      ) {
        res.status(400).json({ error: 'Invalid translation request.' });
        return;
      }

      const cacheKey = `${Number(hadithId) || 0}:${targetLang}`;
      const existing = transCache.get(cacheKey);
      if (existing) {
        res.json({ translation: existing, cached: true });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'Translation service unavailable (GEMINI_API_KEY missing).',
        });
        return;
      }

      const targetName = HADITH_LANG_NAMES[targetLang];
      const response = await generateWithFallback({
        contents: `Translate this authentic Hadith accurately and respectfully into ${targetName}.
Arabic text: ${ar}
English reference: ${en}
${typeof ur === 'string' && ur ? `Urdu reference: ${ur}` : ''}
Return only the faithful translation in natural ${targetName}, preserving the narrator opening and the Prophet's words clearly.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              translation: {
                type: Type.STRING,
                description: `Faithful Hadith translation in ${targetName}`,
              },
            },
            required: ['translation'],
          },
        },
      });

      const raw = (response.text ?? '').trim();
      const parsed = JSON.parse(raw);
      const translation =
        typeof parsed.translation === 'string' ? parsed.translation.trim() : '';
      if (!translation) {
        res.status(502).json({ error: 'Empty translation returned.' });
        return;
      }

      transCache.set(cacheKey, translation);
      try {
        fs.writeFileSync(
          TRANS_CACHE_FILE,
          JSON.stringify(Object.fromEntries(transCache.entries())),
        );
      } catch {
        // ignore disk write error
      }

      res.json({ translation, cached: false });
    } catch (err: any) {
      res.status(500).json({
        error: `Translation failed: ${String(err?.message || err)}`,
      });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Namaz server listening on http://localhost:${PORT}`);
  });
}

startServer();
