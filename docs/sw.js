// Keeps the app usable offline. Always prefers the newest version when there is a connection.
const CACHE = 'arabic-shell';
const FILES = ['./', 'app.css', 'manifest.webmanifest', 'data/week1.json', 'data/week2.json', 'data/talk1.json', 'data/talk2.json', 'data/words.json', 'data/roots.json', 'vendor/vad/silero16k.bin', 'vendor/ear/voice.f16',
  'js/main.js', 'js/version.js', 'js/mywords.js', 'js/ear.js', 'js/voicenet.js', 'js/cutter.js', 'js/spotter.js', 'js/commands.js', 'js/ui.js', 'js/store.js', 'js/content.js', 'js/gemini.js', 'js/claude.js', 'js/wav.js', 'js/studio.js', 'js/real.js', 'js/compare.js', 'data/voices.json', 'data/compare.json', 'js/brain.js', 'js/srs.js', 'js/memory.js', 'js/bank.js', 'js/need.js', 'js/back.js', 'js/words.js', 'js/roots.js', 'js/games.js', 'js/player.js', 'js/mic.js', 'js/vad.js', 'js/mic-worklet.js', 'js/session.js', 'js/play.js', 'js/reader.js', 'js/origin.js', 'js/setup.js',
  'fonts/alef-hebrew-400-normal.woff2', 'fonts/alef-hebrew-700-normal.woff2', 'fonts/alef-latin-400-normal.woff2', 'fonts/alef-latin-700-normal.woff2', 'fonts/noto-naskh-arabic-arabic-500-normal.woff2', 'fonts/noto-naskh-arabic-arabic-700-normal.woff2',
  'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  // recordings of speakers are kept with all other recordings, not here
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('.mp3')) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), page = e.request.mode === 'navigate', old = await c.match(page ? './' : e.request, { ignoreSearch: true });
    // fonts and model weights never change under the same name
    if (old && /\.(woff2|bin|f16|png)$/.test(u.pathname)) return old;
    try {
      const r = await fetch(page ? e.request.url : e.request, { signal: AbortSignal.timeout(old ? 4000 : 30000), cache: 'no-cache' });
      if (r.ok && !r.redirected) c.put(page ? './' : e.request, r.clone());
      return r;
    } catch (x) { if (old) return old; throw x; }
  })());
});
