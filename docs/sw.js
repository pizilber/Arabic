// Keeps the app usable offline. Always prefers the newest version when there is a connection.
const CACHE = 'arabic-shell';
const FILES = [
  // files.mjs writes from here
  './',
  'app.css',
  'data/compare.json',
  'data/roots.json',
  'data/talk1.json',
  'data/talk2.json',
  'data/voices.json',
  'data/week1.json',
  'data/week2.json',
  'data/words.json',
  'fonts/alef-hebrew-400-normal.woff2',
  'fonts/alef-hebrew-700-normal.woff2',
  'fonts/alef-latin-400-normal.woff2',
  'fonts/alef-latin-700-normal.woff2',
  'fonts/noto-naskh-arabic-arabic-500-normal.woff2',
  'fonts/noto-naskh-arabic-arabic-700-normal.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'js/ai/check.js',
  'js/ai/claude.js',
  'js/ai/explain.js',
  'js/ai/google.js',
  'js/ai/listen.js',
  'js/ai/speech.js',
  'js/ai/think.js',
  'js/ai/voices.js',
  'js/app/events.js',
  'js/app/router.js',
  'js/course/arabic.js',
  'js/course/clips.js',
  'js/course/content.js',
  'js/course/length.js',
  'js/course/load.js',
  'js/course/origin.js',
  'js/course/pairs.js',
  'js/course/reading.js',
  'js/course/real.js',
  'js/course/srs.js',
  'js/course/stats.js',
  'js/course/stories.js',
  'js/lesson/marks.js',
  'js/lesson/piece.js',
  'js/lesson/plan.js',
  'js/lesson/question.js',
  'js/lesson/screen.js',
  'js/lesson/session.js',
  'js/lesson/sounds.js',
  'js/lesson/summary.js',
  'js/lesson/tile.js',
  'js/main.js',
  'js/phone/background.js',
  'js/phone/install.js',
  'js/phone/room.js',
  'js/phone/store.js',
  'js/recordings/make.js',
  'js/recordings/need-words.js',
  'js/recordings/need.js',
  'js/recordings/phone-voice.js',
  'js/recordings/play-item.js',
  'js/recordings/player.js',
  'js/recordings/quota.js',
  'js/recordings/speakers.js',
  'js/recordings/studio.js',
  'js/recordings/wav.js',
  'js/screens/ask.js',
  'js/screens/cards.js',
  'js/screens/compare.js',
  'js/screens/games/build.js',
  'js/screens/games/index.js',
  'js/screens/games/minute.js',
  'js/screens/games/pairs.js',
  'js/screens/games/pool.js',
  'js/screens/games/quiz.js',
  'js/screens/home.js',
  'js/screens/my-words.js',
  'js/screens/own-words.js',
  'js/screens/read-index.js',
  'js/screens/read-page.js',
  'js/screens/read-view.js',
  'js/screens/road.js',
  'js/screens/roots.js',
  'js/screens/settings-view.js',
  'js/screens/settings.js',
  'js/screens/setup.js',
  'js/screens/sounds-wrong.js',
  'js/screens/word-list.js',
  'js/screens/word-sheet.js',
  'js/screens/word-tap.js',
  'js/screens/words.js',
  'js/time.js',
  'js/ui/frames.js',
  'js/ui/html.js',
  'js/ui/icons.js',
  'js/ui/messages.js',
  'js/ui/overlay.js',
  'js/ui/parts.js',
  'js/version.js',
  'js/voice/commands.js',
  'js/voice/cutter.js',
  'js/voice/ear.js',
  'js/voice/enroll.js',
  'js/voice/mic-worklet.js',
  'js/voice/mic.js',
  'js/voice/spotter.js',
  'js/voice/utterance.js',
  'js/voice/vad.js',
  'js/voice/voicenet.js',
  'js/words/bank.js',
  'js/words/choose.js',
  'js/words/meanings.js',
  'js/words/memory.js',
  'js/words/own.js',
  'js/words/schedule.js',
  'js/words/uses.js',
  'manifest.webmanifest',
  'vendor/ear/voice.f16',
  'vendor/vad/silero16k.bin',
  // to here
];
const FOREVER = /\.(woff2|bin|f16|png)$/; // fonts and model weights never change under the same name
// How long to wait for the network: with an older copy at hand, and without one
const PATIENCE = { old: 4000, none: 30000 };

self.addEventListener('install', (e) => {
  const store = async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FILES);
    await self.skipWaiting();
  };
  e.waitUntil(store());
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

async function answer(request, path) {
  const page = request.mode === 'navigate';
  const name = page ? './' : request;
  const cache = await caches.open(CACHE);
  const old = await cache.match(name, { ignoreSearch: true });
  if (old && FOREVER.test(path)) return old;
  try {
    const signal = AbortSignal.timeout(old ? PATIENCE.old : PATIENCE.none);
    const fresh = await fetch(page ? request.url : request, { signal, cache: 'no-cache' });
    if (fresh.ok && !fresh.redirected) cache.put(name, fresh.clone());
    return fresh;
  } catch (e) {
    if (old) return old;
    throw e;
  }
}
self.addEventListener('fetch', (e) => {
  const { origin, pathname } = new URL(e.request.url);
  // recordings of speakers are kept with all other recordings, not here
  if (e.request.method !== 'GET' || origin !== location.origin || pathname.endsWith('.mp3')) return;
  e.respondWith(answer(e.request, pathname));
});
