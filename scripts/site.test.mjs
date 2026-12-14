import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(path, 'utf8');
const links = JSON.parse(
  read('apps/mobile/src/features/status/support-links.json'),
);
const root = 'https://binary-balance.github.io/daylight-saviour/';
const repo = 'https://github.com/Binary-Balance/daylight-saviour';

test('each Settings page works as a direct visit under the Pages project path', () => {
  for (const slug of ['help', 'privacy', 'acknowledgements']) {
    const url = root + slug + '/';
    assert.equal(links[slug], url);
    const page = read(`dist/site/${slug}/index.html`);
    assert.match(page, /<html lang="en-AU">/);
    assert.match(page, /<h1>[^<]+<\/h1>/);
    assert.doesNotMatch(page, /\{\{|<script|mailto:|@/i);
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
});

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
    'developer contact',
    'Firebase Cloud Messaging',
    'Apple Push Notification',
    'Microsoft Azure',
  ]) {
    assert.ok(policy.includes(detail), detail);
  }
});
