/* Service Worker · 由 pwa-deploy-cn 构建
 *
 * 策略：
 *   - 外壳（HTML / manifest / 图标）预缓存，导航请求网络优先、失败回退缓存
 *   - 跨域请求完全不拦截（接口必须拿实时响应）
 */

const VERSION = 'v1.0.0';
const CACHE = 'app-shell-' + VERSION;

const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png'
];

/* 安装：预缓存外壳 */
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(cache =>
      // 逐个添加：addAll 是原子的，任一资源 404 会导致整个 SW 装不上
      Promise.all(SHELL.map(url =>
        cache.add(url).catch(() => console.warn('[SW] 预缓存跳过：' + url))
      ))
    ).then(() => self.skipWaiting())
  );
});

/* 激活：清理旧版本缓存 */
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k.startsWith('app-shell-') && k !== CACHE)
            .map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

/* 请求拦截 */
self.addEventListener('fetch', event => {
  const req = event.request;

  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // 只处理同源；跨域（接口调用）一律放行
  if (url.origin !== self.location.origin) return;

  // 导航请求：网络优先，失败回退缓存。
  // cache:'no-cache' 绕开托管平台的 max-age=600，保证更新后立刻可见。
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then(res => {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html').then(r => r || caches.match('./')))
    );
    return;
  }

  // 静态资源：缓存优先 + 后台更新
  event.respondWith(
    caches.match(req).then(cached => {
      const network = fetch(req)
        .then(res => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(c => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});

self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
