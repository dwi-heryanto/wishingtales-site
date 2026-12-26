/*
 * WishingTales service worker.
 *
 * Activates immediately, handles Web Push delivery/clicks and serves saved stories
 * offline. Story pages and narration MP3s are put into Cache Storage by the page
 * (site/lib/offline.ts); static assets are cached as they load. Unsaved pages keep
 * normal network behaviour.
 */
const VERSION = "2026-12-21-offline";
const ICON = "/icons/icon-192.png";
/* Keep these names in step with OFFLINE_VERSION / caches in site/lib/offline.ts. */
const PAGES_CACHE = "wt-offline-pages-v1";
const ASSETS_CACHE = "wt-offline-assets-v1";
const AUDIO_CACHE = "wt-offline-audio-v1";
const OWN_CACHES = new Set([PAGES_CACHE, ASSETS_CACHE, AUDIO_CACHE]);

function safePath(value) {
  // Only allow same-origin paths from a push payload, never an absolute URL.
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return "/";
  try {
    const url = new URL(value, self.location.origin);
    if (url.origin !== self.location.origin) return "/";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/";
  }
}

function readPayload(event) {
  if (!event.data) return {};
  try {
    const parsed = event.data.json();
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return { body: event.data.text() };
  }
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith("wt-offline-") && !OWN_CACHES.has(name))
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

/** Serve a byte range from a cached full audio response. */
async function rangeResponse(request, cached) {
  const range = request.headers.get("range");
  if (!range) return cached;
  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!match) return cached;
  const buffer = await cached.arrayBuffer();
  const total = buffer.byteLength;
  if (total === 0) return cached;
  let start;
  let end;
  if (match[1] === "") {
    const suffix = Number(match[2]);
    if (!Number.isFinite(suffix) || suffix <= 0) return cached;
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else {
    start = Number(match[1]);
    if (!Number.isFinite(start) || start < 0 || start >= total) {
      return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + total } });
    }
    end = match[2] === "" ? total - 1 : Math.min(Number(match[2]), total - 1);
    if (!Number.isFinite(end) || end < start) return cached;
  }
  const slice = buffer.slice(start, end + 1);
  return new Response(slice, {
    status: 206,
    statusText: "Partial Content",
    headers: {
      "Content-Type": cached.headers.get("content-type") || "audio/mpeg",
      "Content-Length": String(slice.byteLength),
      "Content-Range": "bytes " + start + "-" + end + "/" + total,
      "Accept-Ranges": "bytes",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Expose-Headers": "Content-Range",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

/** Saved narration requests (offline) and static asset caching for offline pages. */
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (request.mode === "navigate" && url.origin === self.location.origin) {
    event.respondWith(
      (async () => {
        try {
          return await fetch(request);
        } catch {
          const pages = await caches.open(PAGES_CACHE);
          const cached = await pages.match(url.pathname, { ignoreVary: true });
          if (cached) return cached;
          return new Response("Offline and this page is not saved.", {
            status: 503,
            headers: { "content-type": "text/plain; charset=utf-8" },
          });
        }
      })(),
    );
    return;
  }

  if (/^\/audio\/[^/]+\.mp3$/.test(url.pathname)) {
    event.respondWith(
      (async () => {
        const audio = await caches.open(AUDIO_CACHE);
        const cached = await audio.match(url.href, { ignoreVary: true });
        if (cached) return rangeResponse(request, cached);
        return fetch(request);
      })(),
    );
    return;
  }

  if (url.origin === self.location.origin && url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      (async () => {
        const assets = await caches.open(ASSETS_CACHE);
        const cached = await assets.match(request, { ignoreVary: true });
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok && response.status === 200 && response.type === "basic") {
          await assets.put(request, response.clone());
        }
        return response;
      })(),
    );
    return;
  }

  // Covers and icons are keyed by slug, not content hash: revalidate online, cache offline.
  if (url.origin === self.location.origin && /^\/(?:covers|icons)\//.test(url.pathname)) {
    event.respondWith(
      (async () => {
        const assets = await caches.open(ASSETS_CACHE);
        try {
          const response = await fetch(request);
          if (response.ok && response.status === 200 && response.type === "basic") {
            await assets.put(request, response.clone());
          }
          return response;
        } catch (error) {
          const cached = await assets.match(request, { ignoreVary: true });
          if (cached) return cached;
          throw error;
        }
      })(),
    );
  }
});

self.addEventListener("push", (event) => {
  const payload = readPayload(event);
  const title = typeof payload.title === "string" && payload.title ? payload.title : "WishingTales";
  const body = typeof payload.body === "string" ? payload.body : "";
  const options = {
    body,
    icon: ICON,
    badge: ICON,
    data: { url: safePath(payload.url) },
    tag: typeof payload.tag === "string" && payload.tag ? payload.tag : undefined,
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = safePath(event.notification.data && event.notification.data.url);
  const target = new URL(path, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (client.url === target && "focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
      return undefined;
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "version" && event.ports && event.ports[0]) {
    event.ports[0].postMessage({ version: VERSION });
  }
});
