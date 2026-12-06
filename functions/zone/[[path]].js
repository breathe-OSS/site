import { esc, readingFor, routeFor } from '../../lib/zone-reading.js';

const API_URL = 'https://api.breatheoss.app';
const API_TIMEOUT_MS = 1500;
const API_CACHE_SECONDS = 600;

let routesPromise = null;

function loadRoutes(env, url) {
  if (!routesPromise) {
    routesPromise = env.ASSETS.fetch(new URL('/zone-routes.json', url))
      .then((res) => {
        if (!res.ok) {
          throw new Error(`zone-routes.json returned ${res.status}`);
        }
        return res.json();
      })
      .catch((e) => {
        console.error('Zone routes failed', e);
        routesPromise = null;
        return null;
      });
  }
  return routesPromise;
}

async function fetchZone(id, context) {
  const apiUrl = `${API_URL}/aqi/zone/${encodeURIComponent(id)}`;
  const key = new Request(apiUrl);
  try {
    const cache = caches.default;
    const hit = await cache.match(key);
    if (hit) {
      return await hit.json();
    }
    const res = await fetch(apiUrl, { signal: AbortSignal.timeout(API_TIMEOUT_MS) });
    if (!res.ok) {
      return null;
    }
    const body = await res.text();
    const data = JSON.parse(body);
    context.waitUntil(
      cache.put(
        key,
        new Response(body, {
          headers: {
            'content-type': 'application/json',
            'cache-control': `max-age=${API_CACHE_SECONDS}`,
          },
        })
      )
    );
    return data;
  } catch (e) {
    console.error(`Zone reading failed for ${id}`, e);
    return null;
  }
}

function setText(text) {
  return {
    element(el) {
      if (text !== null) {
        el.setInnerContent(text);
      }
    },
  };
}

function withReading(response, zone, reading) {
  const sentence = esc(reading.sentence);
  return new HTMLRewriter()
    .on('#seo-hero .place-intro', {
      element(el) {
        el.after(`\n      <p class="place-intro">${sentence}</p>`, { html: true });
      },
    })
    .on('#detail-intro', {
      element(el) {
        el.after(
          `<p class="place-intro" id="detail-reading" data-zone="${esc(zone)}">${sentence}</p>`,
          { html: true }
        );
      },
    })
    .on('#detail-aqi', setText(reading.value))
    .on('#detail-header-aqi', setText(reading.value))
    .on('#detail-standard-chip', setText(reading.chip))
    .on('#detail-updated', setText(reading.updated))
    .on('#aqi-bar-label', setText(reading.category))
    .on('#detail-primary', {
      element(el) {
        if (reading.primaryHtml !== null) {
          el.setInnerContent(reading.primaryHtml, { html: true });
        }
      },
    })
    .transform(response);
}

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return context.next();
  }

  const url = new URL(request.url);
  const routes = await loadRoutes(env, url);
  if (!routes) {
    return context.next();
  }

  const route = routeFor(url.pathname, routes);
  if (route.action === 'redirect') {
    return Response.redirect(new URL(route.location + url.search, url).toString(), 301);
  }

  const response =
    route.action === 'rewrite'
      ? await env.ASSETS.fetch(new Request(new URL(route.path, url), request))
      : await context.next();

  if (!route.zone || response.status !== 200) {
    return response;
  }
  if (!(response.headers.get('content-type') || '').includes('text/html')) {
    return response;
  }

  const place = routes.places[route.zone];
  const data = await fetchZone(route.zone, context);
  const reading = readingFor(data, place, Date.now() / 1000);
  if (!reading) {
    return response;
  }
  return withReading(response, route.zone, reading);
}
