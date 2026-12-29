/* 가상 프로야구 PWA — Service Worker
 * 버전을 올릴 때: 아래 CACHE의 버전과 version.json, index.html의 PAGE_VERSION을 함께 올리세요.
 * - 설치: 핵심 파일 프리캐시
 * - 활성화: 이전 vpb-* 캐시 삭제 + clients.claim()
 * - 문서(index.html): network-first (업데이트 즉시 반영) / 오프라인 시 캐시 폴백
 * - version.json: network-first (버전 확인용)
 * - 아이콘·기타 정적 파일: cache-first + 백그라운드 갱신
 * - 새 SW는 대기 상태로 두고, 페이지의 "새 버전 적용" 버튼이 SKIP_WAITING을 보내면 즉시 활성화
 */
const CACHE = 'vpb-v0.7.5-rot'; // v0.7.5 핫픽스: manifest orientation any(가로·세로 자유 회전) 반영
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './version.json',
  './icon-192.png',
  './icon-512.png',
  './icon-192-maskable.png',
  './icon-512-maskable.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.startsWith('vpb-') && k !== CACHE)
        .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }
  if (url.origin !== self.location.origin) return;
  // 범위 밖 경로는 그대로 통과
  const scopePath = new URL(self.registration.scope).pathname;
  if (!url.pathname.startsWith(scopePath)) return;

  const rel = url.pathname.slice(scopePath.length); // 예: '', 'index.html', 'icon-192.png'

  const isDoc = req.mode === 'navigate' || rel === '' || rel === 'index.html';
  if (isDoc) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const fresh = await fetch(req, { cache: 'no-cache' });
        if (fresh && fresh.ok) {
          await cache.put(new Request('./index.html'), fresh.clone());
        }
        return fresh;
      } catch (e) {
        return (
          (await cache.match(new Request('./index.html'))) ||
          (await cache.match(new Request('./'))) ||
          new Response('오프라인 상태입니다. 한 번 이상 접속한 뒤에는 오프라인에서도 실행됩니다.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          })
        );
      }
    })());
    return;
  }

  if (rel === 'version.json') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const fresh = await fetch(req, { cache: 'no-store' });
        if (fresh && fresh.ok) await cache.put(new Request('./version.json'), fresh.clone());
        return fresh;
      } catch (e) {
        return (await cache.match(new Request('./version.json'))) || Response.error();
      }
    })());
    return;
  }

  // 정적 파일(아이콘·manifest 등): cache-first + 백그라운드 갱신
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req, { ignoreSearch: true });
    const network = fetch(req)
      .then(async (res) => {
        if (res && res.ok) await cache.put(req, res.clone());
        return res;
      })
      .catch(() => null);
    if (cached) return cached;
    return (await network) || Response.error();
  })());
});
