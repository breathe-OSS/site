import { AQIData } from './types.js';

export type SensorState = 'offline' | 'spike';

export const EYE_OFF_PATH =
  'M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46C3.08 8.3 1.78 10.02 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2zm4.31-.78l3.15 3.15.02-.16c0-1.66-1.34-3-3-3l-.17.01z';

export const SPIKE_PATH = 'M7 2v11h3v9l7-12h-4l4-8z';

export function sensorState(data: AQIData | null | undefined): SensorState | null {
  if (!data || !data.status_detail) {
    return null;
  }
  return data.status_detail.state;
}

export function statusIconSvg(state: SensorState): string {
  const path = state === 'spike' ? SPIKE_PATH : EYE_OFF_PATH;
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
}

export function statusWord(state: SensorState): string {
  return state === 'spike' ? 'SPIKE' : 'OFFLINE';
}

export function agoText(ts: number | null | undefined): string {
  if (!ts) {
    return 'a while ago';
  }
  const minutes = Math.max(0, Math.round((Date.now() / 1000 - ts) / 60));
  if (minutes < 60) {
    return `${minutes}m ago`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 48) {
    return `${hours}h ago`;
  }
  return `${Math.round(hours / 24)}d ago`;
}

export function clearsInText(clearsAt: number): string {
  const minutes = Math.max(1, Math.round((clearsAt - Date.now() / 1000) / 60));
  return `${minutes} min`;
}

export function statusShortLine(data: AQIData): string {
  const detail = data.status_detail;
  if (!detail) {
    return '';
  }
  if (detail.state === 'spike' && detail.spike) {
    return `Spike protection · clears in ${clearsInText(detail.spike.clears_at)}`;
  }
  return `Offline · last seen ${agoText(detail.last_seen)}`;
}

export const STATUS_EXPLAINERS: Record<'live' | SensorState, { title: string; body: string }> = {
  live: {
    title: 'Live sensor',
    body: 'A BreatheOSS AirGradient sensor that reported in the last hour. Its reading is what you see.',
  },
  offline: {
    title: 'Offline sensor',
    body: "The sensor hasn't reported for over an hour, so it's shown greyed out with the satellite estimate for its spot. Its history from when it was online is still there.",
  },
  spike: {
    title: 'Spike protection',
    body: 'The sensor sent a very high or unnatural reading, so it sits out for an hour. Two limits trip it. An absolute ceiling (600 PM2.5 or 900 PM10, raised to 3000 and 5000 from October to February) and a rolling one, PM2.5 rising more than 200 in an hour (300 from October to February). It comes back on its own once the hour is up.',
  },
};

function spikeReason(data: AQIData): string {
  const spike = data.status_detail?.spike;
  if (!spike) {
    return '';
  }
  if (spike.kind === 'ceiling') {
    return `Absolute limit. A reading went over ${spike.pm2_5_limit} PM2.5 or ${spike.pm10_limit} PM10.`;
  }
  return `Rolling limit. PM2.5 rose ${Math.round(spike.jump ?? 0)} in an hour, over the ${spike.jump_limit} allowed.`;
}

export function heroStatusHtml(data: AQIData): string {
  const detail = data.status_detail;
  if (!detail) {
    return '';
  }
  if (detail.state === 'spike' && detail.spike) {
    const spike = detail.spike;
    const pm10 = spike.pm10 !== null ? ` · PM<sub>10</sub> ${Math.round(spike.pm10)}` : '';
    return `
      <div class="hero-status-title">${statusIconSvg('spike')}Spike protection triggered</div>
      <p>Triggered by very high or unnatural readings. ${spikeReason(data)} Clears in ${clearsInText(spike.clears_at)}.</p>
      <div class="hero-status-readings">Held back PM<sub>2.5</sub> ${Math.round(spike.pm2_5)}${pm10} µg/m³</div>
      <p>You can still view historical data.</p>
    `;
  }
  return `
    <div class="hero-status-title">${statusIconSvg('offline')}Sensor offline</div>
    <p>Last reported ${agoText(detail.last_seen)}. You can still view the historical data from when it was online.</p>
  `;
}

function statusCard(state: SensorState, title: string, lines: string[]): string {
  return `
    <div class="cigarette-card advice-card status-card" style="--aqi-color: var(--status-${state});">
      <div class="cigarette-icon advice-icon">${statusIconSvg(state)}</div>
      <div class="cigarette-content">
        <div class="cigarette-value">${title}</div>
        ${lines.join('')}
      </div>
    </div>
  `;
}

export function statusBoxHtml(data: AQIData, satelliteAqi: number, standardLabel: string): string {
  const detail = data.status_detail;
  if (!detail) {
    return '';
  }
  const satellite = `<div class="status-card-note">Satellite estimate for this spot ${satelliteAqi} ${standardLabel}</div>`;

  if (detail.state === 'spike' && detail.spike) {
    const spike = detail.spike;
    const pm10 = spike.pm10 !== null ? ` · PM<sub>10</sub> ${Math.round(spike.pm10)}` : '';
    return statusCard('spike', 'Spike protection triggered', [
      `<div class="cigarette-label">Triggered by very high or unnatural readings. ${spikeReason(data)} Clears in ${clearsInText(spike.clears_at)}. You can still view historical data.</div>`,
      `<div class="status-card-readings">Held back PM<sub>2.5</sub> ${Math.round(spike.pm2_5)}${pm10} µg/m³</div>`,
      satellite,
    ]);
  }

  return statusCard('offline', 'Sensor offline', [
    `<div class="cigarette-label">Last reported ${agoText(detail.last_seen)}. You can still view the historical data from when it was online.</div>`,
    satellite,
  ]);
}
