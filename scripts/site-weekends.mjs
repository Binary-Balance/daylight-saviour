import { readFileSync } from 'node:fs';
import {
  activateAustralianTimeZoneDataPack,
  decideCivilTime,
} from '@daylight-saviour/domain';

const pack = activateAustralianTimeZoneDataPack(
  JSON.parse(
    readFileSync(
      'packages/time-zone-data/generated/australian-coverage.pack.json',
      'utf8',
    ),
  ),
);
const areas = [
  ['Sydney', 'Australia/Sydney'],
  ['Brisbane', 'Australia/Brisbane'],
  ['Lord Howe Island', 'Australia/Lord_Howe'],
];

// The domain supplies local calendar fields. Never reinterpret them in the viewer's zone.
const dateOf = ({ year, month, day }) => Date.UTC(year, month - 1, day);
function formatDate(date, style) {
  return new Date(date)
    .toLocaleDateString('en-AU', {
      timeZone: 'UTC',
      weekday: style,
      day: 'numeric',
      month: style,
      ...(style === 'long' ? { year: 'numeric' } : {}),
    })
    .replace(',', '');
}
function time({ hour, minute }) {
  const mins = minute ? ':' + String(minute).padStart(2, '0') : '';
  return (hour % 12 || 12) + mins + (hour < 12 ? ' am' : ' pm');
}
function describe(event) {
  const minutes = Math.abs(event.offsetDeltaSeconds) / 60;
  const amount = minutes === 60 ? 'one hour' : minutes + ' minutes';
  return {
    times: time(event.localBefore) + ' → ' + time(event.localAfter),
    direction: (event.offsetDeltaSeconds > 0 ? 'Forward ' : 'Back ') + amount,
  };
}

export const schedule = {
  startsAt: Date.parse(pack.coverage.startsAt),
  weekends: [],
};
let instant = new Date(pack.coverage.startsAt);
while (true) {
  const event = decideCivilTime(
    pack,
    'Australia/Sydney',
    instant,
  ).nextChangeEvent;
  if (!event) break;
  const at = Date.parse(event.at);
  const day = dateOf(event.localBefore);
  const yesterday = new Date(day);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  // Compare the same date everywhere, even when Lord Howe has already changed.
  const places = areas.map(([label, id]) => {
    const change = decideCivilTime(pack, id, yesterday).nextChangeEvent;
    if (!change || dateOf(change.localBefore) !== day)
      return { label, times: 'No change', direction: 'Clocks stay the same' };
    return { label, ...describe(change) };
  });
  schedule.weekends.push({
    at,
    forward: event.offsetDeltaSeconds > 0,
    year: event.localBefore.year,
    dates: [formatDate(yesterday, 'short'), formatDate(day, 'short')],
    title: formatDate(day, 'long'),
    places,
  });
  instant = new Date(at);
}
