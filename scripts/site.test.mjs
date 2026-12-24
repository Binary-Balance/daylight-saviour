import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { registrationEndpoint } from './site-beta.mjs';

const read = (path) => readFileSync(path, 'utf8');
const links = JSON.parse(
  read('apps/mobile/src/features/status/support-links.json'),
);
const site = 'https://daylightsaviour.binarybalance.com.au/';
const repo = 'https://github.com/Binary-Balance/daylight-saviour';

test('Settings opens the permanent HTTPS links directly', () => {
  for (const slug of ['help', 'privacy', 'acknowledgements']) {
    assert.equal(links[slug], site + slug + '/');
  }
});

for (const root of [
  site,
  'https://binary-balance.github.io/daylight-saviour/',
]) {
  test(`pages and local links work at ${root}`, () => checkPages(root));
}

function checkPages(root) {
  for (const slug of [
    '',
    'help',
    'privacy',
    'acknowledgements',
    'methodology',
    'android-beta',
  ]) {
    const path = slug ? slug + '/' : '';
    const url = root + path;
    const page = read('dist/site/' + path + 'index.html');
    assert.match(page, /<html lang="en-AU">/);
    assert.match(page, /<h1>[^<]+/);
    assert.doesNotMatch(page, /\{\{|mailto:|@/i);
    if (slug && slug !== 'android-beta') assert.doesNotMatch(page, /<script/i);
    for (const [, path] of page.matchAll(/(?:href|src)="([^"]+)"/g)) {
      const target = new URL(path, url);
      assert.equal(target.protocol, 'https:', path);
      if (target.origin !== new URL(root).origin) continue;
      assert.ok(target.href.startsWith(root), path);
      const file =
        'dist/site/' + target.pathname.slice(new URL(root).pathname.length);
      const destination = file.endsWith('/') ? file + 'index.html' : file;
      assert.ok(existsSync(destination), destination);
      if (target.hash)
        assert.ok(
          read(destination).includes(`id="${target.hash.slice(1)}"`),
          path,
        );
    }
    for (const [, id] of page.matchAll(/<h2 id="([^"]+)"/g)) {
      assert.ok(page.includes(`href="#${id}"`), id);
    }
  }
}

test('help, Settings and issue forms separate ordinary and private reporting', () => {
  assert.equal(links.source, repo);
  assert.equal(links.report, repo + '/issues/new/choose');
  assert.equal(links.security, repo + '/security/policy');
  const help = read('dist/site/help/index.html');
  assert.ok(help.includes(links.report) && help.includes(links.security));
  const privateReport = repo + '/security/advisories/new';
  for (const file of [
    'SECURITY.md',
    '.github/ISSUE_TEMPLATE/bug.yml',
    '.github/ISSUE_TEMPLATE/feature.yml',
  ]) {
    const text = read(file);
    assert.ok(text.includes(privateReport));
    for (const warning of [
      'personal information',
      'identifiers',
      'push tokens',
      'credentials',
      'logs',
    ])
      assert.ok(text.includes(warning), warning);
  }
  assert.ok(read('.github/ISSUE_TEMPLATE/config.yml').includes(privateReport));
});

test('the policy explains deletion, inactivity, operational records and private contact', () => {
  const policy = read('dist/site/privacy/index.html').replace(/\s+/g, ' ');
  for (const detail of [
    'Disable and delete reminders',
    'uninstalling',
    '12 months',
    '24 months',
    '30 days',
    'request logs',
    '90 days',
    'developer contact',
    'Firebase Cloud Messaging',
    'Apple Push Notification',
    'Azure',
  ]) {
    assert.ok(policy.includes(detail), detail);
  }
});

test('the homepage ships local assets and only the clock comparison script', () => {
  const home = read('dist/site/index.html');
  const scripts = [...home.matchAll(/<script[^>]* src="([^"]+)"/g)];
  assert.deepEqual(
    scripts.map((match) => match[1]),
    ['mornings.js'],
  );
  assert.doesNotMatch(
    home,
    /store link preview|testflight|closed testing|#store/i,
  );
  for (const [, path] of read('dist/site/site.css').matchAll(
    /url\(['"]?([^'")]+)['"]?\)/g,
  )) {
    assert.ok(existsSync('dist/site/' + path), path);
  }
});

test('the packaged dates compare the same Australian day in each region', () => {
  const home = read('dist/site/index.html');
  const data = home.match(
    /<script id="schedule" type="application\/json">([^<]+)<\/script>/,
  );
  const { weekends } = JSON.parse(data[1]);
  const autumn = weekends.findIndex(
    ({ at }) => at === Date.parse('2027-04-03T16:00:00Z'),
  );
  assert.ok(autumn >= 0);
  const back = weekends[autumn];
  const forward = weekends[autumn + 1];
  assert.deepEqual(back.dates, ['Sat 3 Apr', 'Sun 4 Apr']);
  assert.equal(back.title, 'Sunday 4 April 2027');
  assert.equal(back.forward, false);
  assert.deepEqual(
    back.places.map((p) => p.times),
    ['3 am → 2 am', 'No change', '2 am → 1:30 am'],
  );
  assert.equal(forward.at, Date.parse('2027-10-02T16:00:00Z'));
  assert.deepEqual(forward.dates, ['Sat 2 Oct', 'Sun 3 Oct']);
  assert.equal(forward.forward, true);
  assert.deepEqual(
    forward.places.map((p) => p.times),
    ['2 am → 3 am', 'No change', '2 am → 2:30 am'],
  );
});

test('beta signup is direct-link only and closed without an endpoint', () => {
  const page = read('dist/site/android-beta/index.html');
  assert.doesNotMatch(read('dist/site/index.html'), /android-beta/);
  assert.match(page, /14 days/);
  const policy = read('dist/site/privacy/index.html');
  assert.match(policy, /id="android-beta"/);
  assert.match(policy, /Sign-ups don’t expire automatically/);
  const origin = process.env.ANDROID_BETA_API_ORIGIN;
  if (!origin) {
    assert.match(page, /Registrations are closed/);
    assert.doesNotMatch(page, /<form|<input|<script/);
    assert.equal(existsSync('dist/site/android-beta.js'), false);
    return;
  }
  assert.ok(page.includes('data-endpoint="' + origin + '/android-beta"'));
  assert.match(page, /method="post"/);
  assert.match(page, /href="\.\.\/privacy\/#android-beta"/);
  assert.match(page, /autocomplete="given-name"/);
  assert.match(page, /type="email"/);
  assert.match(page, /role="status"/);
  assert.match(page, /src="\.\.\/android-beta.js"/);
});

test('beta builds accept a public HTTPS alias without paths or credentials', () => {
  assert.equal(registrationEndpoint(''), undefined);
  assert.equal(
    registrationEndpoint('https://signup.example.test'),
    'https://signup.example.test/android-beta',
  );
  for (const rejected of [
    'https://sample.azurewebsites.net',
    'https://sample.region.azurewebsites.net',
    'http://signup.example.test',
    'https://signup.example.test/',
    'https://signup.example.test?key=test',
    'https://person@signup.example.test',
    'https://signup.example.test" injected="',
  ])
    assert.throws(() => registrationEndpoint(rejected), /public HTTPS alias/);
});
