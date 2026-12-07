import { test } from 'node:test';
import assert from 'node:assert/strict';

import { readingFor, routeFor, usCategory } from '../lib/zone-reading.js';

const routes = {
  places: {
    srinagar: { label: 'Srinagar', kind: 'district' },
    kanipora: { label: 'Kanipora', kind: 'sensor' },
    anantnag_city: { label: 'Anantnag', kind: 'estimate' },
  },
  legacy: { leh: 'zero-waste-ladakh' },
  raw: ['kanipora'],
};

const TS = 1796490000;

function sample(extra = {}) {
  return {
    zone_id: 'kanipora',
    source: 'airgradient + openmeteo',
    timestamp_unix: TS,
    us_aqi: 152,
    us_main_pollutant: 'pm2_5',
    concentrations_us_units: { pm2_5: 57.53, pm10: 82.7 },
    ...extra,
  };
}

test('usCategory follows the EPA breakpoints', () => {
  assert.equal(usCategory(50), 'Good');
  assert.equal(usCategory(51), 'Moderate');
  assert.equal(usCategory(150), 'Unhealthy for Sensitive Groups');
  assert.equal(usCategory(152), 'Unhealthy');
  assert.equal(usCategory(301), 'Hazardous');
});

test('readingFor writes the live sentence and hero fields', () => {
  const reading = readingFor(sample(), routes.places.kanipora, TS + 600);
  assert.equal(reading.value, '152');
  assert.equal(reading.chip, 'US AQI');
  assert.equal(reading.category, 'Unhealthy');
  assert.equal(reading.updated, '10m ago');
  assert.equal(reading.primaryHtml, 'PM<sub>2.5</sub>');
  assert.match(
    reading.sentence,
    /^Kanipora AQI right now is 152 \(Unhealthy\) on the US EPA scale\./
  );
  assert.match(reading.sentence, /PM2\.5 is 57\.5 µg\/m³ and PM10 is 82\.7 µg\/m³\./);
  assert.match(reading.sentence, /Updated .+ IST\.$/);
});

test('readingFor adds the 24 hour range from history', () => {
  const history = [40, 95, 180, 120, 60, 75, 300].map((us_aqi, i) => ({
    ts: i === 6 ? TS - 30 * 3600 : TS - i * 3600,
    us_aqi,
  }));
  const reading = readingFor(
    sample({ history, averages_24h: { us_aqi: 101 } }),
    routes.places.kanipora,
    TS
  );
  assert.match(
    reading.sentence,
    /Over the last 24 hours it ranged from 40 to 180, averaging 101\. Updated/
  );
});

test('readingFor skips the range when history is too short', () => {
  const reading = readingFor(
    sample({ history: [{ ts: TS, us_aqi: 90 }] }),
    routes.places.kanipora,
    TS
  );
  assert.doesNotMatch(reading.sentence, /24 hours/);
});

test('readingFor leaves out PM10 when the sensor reports none', () => {
  const reading = readingFor(
    sample({ concentrations_us_units: { pm2_5: 1.8, pm10: 0 } }),
    routes.places.kanipora,
    TS
  );
  assert.match(reading.sentence, /PM2\.5 is 1\.8 µg\/m³\. Updated/);
  assert.doesNotMatch(reading.sentence, /PM10/);
});

test('readingFor flags satellite estimates', () => {
  const reading = readingFor(
    sample({ source: 'openmeteo air pollution api' }),
    routes.places.anantnag_city,
    TS
  );
  assert.match(reading.sentence, /satellite estimate/);
});

test('readingFor reports an offline sensor instead of a number', () => {
  const offline = readingFor(sample({ source: 'openmeteo fallback' }), routes.places.kanipora, TS);
  assert.equal(offline.value, 'OFFLINE');
  assert.equal(offline.chip, null);
  assert.doesNotMatch(offline.sentence, /\d/);

  const spike = readingFor(
    sample({ status_detail: { state: 'spike' } }),
    routes.places.kanipora,
    TS
  );
  assert.equal(spike.value, 'SPIKE');
  assert.match(spike.sentence, /spike protection/);
});

test('readingFor gives up on missing or empty data', () => {
  assert.equal(readingFor(null, routes.places.kanipora, TS), null);
  assert.equal(readingFor(sample(), undefined, TS), null);
  assert.equal(readingFor(sample({ us_aqi: 0 }), routes.places.kanipora, TS), null);
  assert.equal(readingFor(sample({ timestamp_unix: undefined }), routes.places.kanipora, TS), null);
});

test('routeFor serves known zones and skips their history', () => {
  assert.deepEqual(routeFor('/zone/srinagar', routes), { action: 'pass', zone: 'srinagar' });
  assert.deepEqual(routeFor('/zone/srinagar/history', routes), { action: 'pass', zone: null });
  assert.deepEqual(routeFor('/zone/srinagar/', routes), { action: 'pass', zone: null });
  assert.deepEqual(routeFor('/zone/nowhere', routes), { action: 'pass', zone: null });
  assert.deepEqual(routeFor('/zone/%E0%A4', routes), { action: 'pass', zone: null });
});

test('routeFor carries over the legacy redirects and raw rewrites', () => {
  assert.deepEqual(routeFor('/zone/leh', routes), {
    action: 'redirect',
    location: '/zone/zero-waste-ladakh',
  });
  assert.deepEqual(routeFor('/zone/leh/history', routes), {
    action: 'redirect',
    location: '/zone/zero-waste-ladakh/history',
  });
  assert.deepEqual(routeFor('/zone/kanipora-raw', routes), {
    action: 'rewrite',
    path: '/zone/kanipora',
    zone: 'kanipora',
  });
  assert.deepEqual(routeFor('/zone/kanipora-raw/history', routes), {
    action: 'rewrite',
    path: '/zone/kanipora/history',
    zone: null,
  });
  assert.deepEqual(routeFor('/zone/srinagar-raw', routes), { action: 'pass', zone: null });
});
