// heartyhands service worker.
// One job: make sure a fix that is deployed actually reaches the phone, and keep
// the app able to open when the phone is offline. The shell is network-first, so a
// new build is picked up on the next load; hashed assets are cache-first, which is
// safe because their name changes with their content.
const VERSION = "v4";
const CACHE = "heartyhands-" + VERSION;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(CACHE);
        await cache.add(new Request("./", { cache: "reload" }));
      } catch {
        // offline install: the first online load fills the cache
      }
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n)));
      await self.clients.claim();
      const all = await self.clients.matchAll({ type: "window" });
      all.forEach((c) => c.postMessage({ type: "sw-ready", version: VERSION }));
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") void self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // The page itself: always try the network first, so a new build is not hidden
  // behind a cached copy. Only fall back to the cached shell when offline.
  if (req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html")) {
    event.respondWith(
      (async () => {
        try {
          // The page is asked for with no-store: the host's own HTTP cache (GitHub
          // Pages holds a page for minutes) would otherwise hand back the old build
          // under a new service worker, which is exactly how a fix goes missing.
          const fresh = await fetch(new Request(req.url, { cache: "no-store", credentials: "same-origin" }));
          const cache = await caches.open(CACHE);
          cache.put("./", fresh.clone()).catch(() => {});
          return fresh;
        } catch {
          const cache = await caches.open(CACHE);
          const hit = (await cache.match("./")) || (await cache.match(req));
          if (hit) return hit;
          return new Response("", { status: 503, statusText: "offline" });
        }
      })()
    );
    return;
  }

  // Files whose name carries their content hash never change under that name.
  if (url.pathname.includes("/assets/")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const hit = await cache.match(req);
        if (hit) return hit;
        const fresh = await fetch(req);
        cache.put(req, fresh.clone()).catch(() => {});
        return fresh;
      })()
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "heartyhands";
  const body = data.body || "";
  event.waitUntil(
    (async () => {
      const options = {
        body,
        icon: "./icon-192.png",
        badge: "./icon-192.png",
        tag: data.tag || undefined,
        vibrate: [80, 40, 80],
        data: { url: data.url || "./" },
      };
      try {
        await self.registration.showNotification(title, options);
      } catch {
        // A phone that rejects one of the options still gets the alert itself.
        await self.registration.showNotification(title, { body, data: { url: data.url || "./" } });
      }
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "./";
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of all) {
        if ("focus" in client) {
          try {
            await client.focus();
            if ("navigate" in client) await client.navigate(target);
            return;
          } catch {
            // fall through to opening a window
          }
        }
      }
      if (self.clients.openWindow) await self.clients.openWindow(target);
    })()
  );
});
