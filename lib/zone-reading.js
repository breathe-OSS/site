const POLLUTANTS = {
  pm2_5: { text: 'PM2.5', html: 'PM<sub>2.5</sub>' },
  pm10: { text: 'PM10', html: 'PM<sub>10</sub>' },
  no2: { text: 'NO2', html: 'NO<sub>2</sub>' },
  so2: { text: 'SO2', html: 'SO<sub>2</sub>' },
  o3: { text: 'O3', html: 'O<sub>3</sub>' },
  co: { text: 'CO', html: 'CO' },
};

export function esc(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function usCategory(aqi) {
  if (aqi <= 50) {
    return 'Good';
  }
  if (aqi <= 100) {
    return 'Moderate';
  }
  if (aqi <= 150) {
    return 'Unhealthy for Sensitive Groups';
  }
  if (aqi <= 200) {
    return 'Unhealthy';
  }
  if (aqi <= 300) {
    return 'Very Unhealthy';
  }
  return 'Hazardous';
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function istTime(unix) {
  return new Date(unix * 1000).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function dayRange(data) {
  if (!Array.isArray(data.history)) {
    return null;
  }
  const since = data.timestamp_unix - 24 * 3600;
  const values = data.history
    .filter((h) => h && typeof h.ts === 'number' && h.ts >= since)
    .map((h) => h.us_aqi)
    .filter((v) => typeof v === 'number' && v > 0);
  if (values.length < 6) {
    return null;
  }
  const avg =
    data.averages_24h && typeof data.averages_24h.us_aqi === 'number'
      ? data.averages_24h.us_aqi
      : Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  return { min: Math.min(...values), max: Math.max(...values), avg };
}

function downState(data, place) {
  if (data.status_detail && data.status_detail.state) {
    return data.status_detail.state;
  }
  if (
    place.kind === 'sensor' &&
    typeof data.source === 'string' &&
    data.source.startsWith('openmeteo')
  ) {
    return 'offline';
  }
  return null;
}

export function readingFor(data, place, nowUnix) {
  if (!data || !place) {
    return null;
  }

  const down = downState(data, place);
  if (down) {
    const why = down === 'spike' ? 'is held back by spike protection' : 'is offline';
    return {
      value: down === 'spike' ? 'SPIKE' : 'OFFLINE',
      chip: null,
      primaryHtml: null,
      updated: null,
      category: 'No live reading',
      sentence: `The ${place.label} sensor ${why} right now, so there is no live AQI for it.`,
    };
  }

  const aqi = data.us_aqi;
  if (typeof aqi !== 'number' || aqi <= 0 || typeof data.timestamp_unix !== 'number') {
    return null;
  }

  const category = usCategory(aqi);
  const conc = data.concentrations_us_units || data.readings || {};
  const pollutant = POLLUTANTS[data.us_main_pollutant] || POLLUTANTS[data.main_pollutant] || null;

  const parts = [`${place.label} AQI right now is ${aqi} (${category}) on the US EPA scale.`];
  if (typeof conc.pm2_5 === 'number') {
    if (typeof conc.pm10 === 'number' && conc.pm10 > 0) {
      parts.push(`PM2.5 is ${round1(conc.pm2_5)} µg/m³ and PM10 is ${round1(conc.pm10)} µg/m³.`);
    } else {
      parts.push(`PM2.5 is ${round1(conc.pm2_5)} µg/m³.`);
    }
  }
  const range = dayRange(data);
  if (range) {
    parts.push(
      `Over the last 24 hours it ranged from ${range.min} to ${range.max}, averaging ${range.avg}.`
    );
  }
  if (place.kind === 'estimate') {
    parts.push('This is a satellite estimate, since there is no ground sensor here yet.');
  }
  parts.push(`Updated ${istTime(data.timestamp_unix)} IST.`);

  const minutes = Math.max(0, Math.round((nowUnix - data.timestamp_unix) / 60));

  return {
    value: String(aqi),
    chip: 'US AQI',
    primaryHtml: pollutant ? pollutant.html : null,
    updated: `${minutes}m ago`,
    category,
    sentence: parts.join(' '),
  };
}

export function routeFor(pathname, routes) {
  const match = /^\/zone\/([^/]+)(\/history)?$/.exec(pathname);
  if (!match) {
    return { action: 'pass', zone: null };
  }

  let id;
  try {
    id = decodeURIComponent(match[1]);
  } catch (e) {
    return { action: 'pass', zone: null };
  }
  const history = match[2] || '';

  if (routes.places[id]) {
    return { action: 'pass', zone: history ? null : id };
  }

  if (routes.legacy[id]) {
    return {
      action: 'redirect',
      location: `/zone/${encodeURIComponent(routes.legacy[id])}${history}`,
    };
  }

  if (id.endsWith('-raw')) {
    const base = id.slice(0, -'-raw'.length);
    if (routes.raw.includes(base)) {
      return {
        action: 'rewrite',
        path: `/zone/${encodeURIComponent(base)}${history}`,
        zone: history ? null : base,
      };
    }
  }

  return { action: 'pass', zone: null };
}
