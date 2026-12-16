const { startsAt, weekends } = JSON.parse(
  document.getElementById('schedule').textContent,
);
const days = document.querySelectorAll('.dimmer button');
const regions = document.querySelectorAll('.places button');
let weekend;
let rollover;

function showMorning() {
  const sunday = days[1].getAttribute('aria-pressed') === 'true';
  const dark = sunday === weekend.forward;
  document.body.classList.toggle('predawn', dark);
  document
    .querySelector('.daylight')
    .setAttribute(
      'aria-label',
      dark
        ? 'A Sydney bedroom in blue twilight at 6:30 am'
        : 'The same Sydney bedroom in golden light at 6:30 am',
    );
  const messages = weekend.forward
    ? [
        'A brighter breakfast before the clocks go forward.',
        'Clocks go forward an hour. Less light at breakfast.',
      ]
    : [
        'A darker breakfast before the clocks go back.',
        'Clocks go back an hour. More light at breakfast.',
      ];
  document.querySelector('.response').textContent = sunday
    ? messages[1]
    : messages[0];
}

function showPlace() {
  const index = Array.from(regions).findIndex(
    (button) => button.getAttribute('aria-pressed') === 'true',
  );
  const place = weekend.places[index];
  document.querySelector('.dial .kicker').textContent = place.label;
  document.querySelector('.dial strong').textContent = place.times;
  document.querySelector('.dial p:last-child').textContent = place.direction;
}

function refreshWeekend() {
  clearTimeout(rollover);
  const now = Date.now();
  const next = now >= startsAt && weekends.find((item) => item.at > now);
  // Keep the illustration usable beyond the pack without promising a future date.
  weekend = next || weekends.at(-1);
  document.querySelector('.time-at span').textContent = next
    ? 'Next change · ' + weekend.year
    : 'Example · ' + weekend.year;
  days.forEach((button, i) => {
    button.textContent = weekend.dates[i];
    button.setAttribute('aria-label', weekend.dates[i] + ' ' + weekend.year);
  });
  document.querySelector('.places .kicker').textContent =
    (next ? '' : 'Example · ') + weekend.title;
  document.querySelector('.places .lead').textContent = next
    ? 'Pick a place to see what happens when daylight saving ' +
      (weekend.forward ? 'starts.' : 'ends.')
    : 'The next Sydney change is unavailable. Pick a place to explore this example.';
  showMorning();
  showPlace();
  // A single timeout for a change months away would overflow browser timers.
  if (next)
    rollover = setTimeout(refreshWeekend, Math.min(next.at - now, 86400000));
}

function enable(buttons, render) {
  buttons.forEach((button) =>
    button.addEventListener('click', () => {
      buttons.forEach((other) =>
        other.setAttribute('aria-pressed', other === button),
      );
      render();
    }),
  );
  buttons[0].parentElement.hidden = false;
}
refreshWeekend();
enable(days, showMorning);
enable(regions, showPlace);
window.addEventListener('pageshow', refreshWeekend);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshWeekend();
});
