import assert from 'node:assert/strict';
import { test } from 'node:test';

import { exceptions, validateAudit } from './audit.mjs';

const decoderUrl = 'https://github.com/advisories/GHSA-qr28-fpjm-wq7f';
const nodesOf = (packageName) => [
  ...exceptions.find(({ name }) => name === packageName).nodes,
];

const advisory = (name, url, severity) => ({
  source: 1,
  name,
  dependency: name,
  severity,
  url,
});

const audit = () => ({
  metadata: { vulnerabilities: { high: 7, moderate: 2 } },
  vulnerabilities: {
    '@expo/fingerprint': {
      severity: 'moderate',
      via: ['minimatch'],
      effects: [],
      nodes: ['node_modules/@expo/fingerprint'],
    },
    'decode-uri-component': {
      severity: 'high',
      via: [
        advisory(
          'decode-uri-component',
          'https://github.com/advisories/GHSA-vcc3-ghjq-m6fr',
          'moderate',
        ),
        advisory('decode-uri-component', decoderUrl, 'high'),
      ],
      effects: ['query-string'],
      nodes: ['node_modules/decode-uri-component'],
    },
    'query-string': {
      severity: 'high',
      via: ['decode-uri-component'],
      effects: ['expo-router'],
      nodes: ['node_modules/query-string'],
    },
    'expo-router': {
      severity: 'high',
      via: ['query-string'],
      effects: [],
      nodes: ['node_modules/expo-router'],
    },
    minimatch: {
      severity: 'moderate',
      via: [
        advisory(
          'minimatch',
          'https://github.com/advisories/GHSA-g3hv-75wg-m249',
          'moderate',
        ),
        advisory(
          'minimatch',
          'https://github.com/advisories/GHSA-c859-jr93-m5j4',
          'moderate',
        ),
      ],
      effects: ['@expo/fingerprint'],
      nodes: nodesOf('minimatch'),
    },
    parse5: {
      severity: 'high',
      via: [
        advisory(
          'parse5',
          'https://github.com/advisories/GHSA-wp8c-jm64-5g84',
          'high',
        ),
      ],
      effects: ['jsdom'],
      nodes: ['node_modules/parse5'],
    },
    jsdom: {
      severity: 'high',
      via: ['parse5'],
      effects: [],
      nodes: ['node_modules/jsdom'],
    },
    plist: {
      severity: 'high',
      via: [
        advisory(
          'plist',
          'https://github.com/advisories/GHSA-rwwr-mcmf-whxp',
          'high',
        ),
      ],
      effects: ['simple-plist'],
      nodes: ['node_modules/plist'],
    },
    'simple-plist': {
      severity: 'high',
      via: ['plist'],
      effects: [],
      nodes: ['node_modules/simple-plist'],
    },
  },
});

const lock = {
  packages: {
    'node_modules/expo-router': {
      version: '57.0.32',
      dependencies: { 'query-string': '^7.1.3' },
    },
    'node_modules/query-string': {
      version: '7.1.3',
      dependencies: { 'decode-uri-component': '^0.2.2' },
    },
    'node_modules/decode-uri-component': { version: '0.2.2' },
  },
};
for (const { name, dependents } of exceptions) {
  for (const path of dependents) {
    const entry = (lock.packages[path] ??= {});
    entry.dependencies = { [name]: '*', ...entry.dependencies };
  }
}

const withPackage = (path, entry) => ({
  packages: { ...lock.packages, [path]: entry },
});

test('allows only the temporary exceptions', () => {
  assert.doesNotThrow(() => validateAudit(audit(), lock));
});

test('rejects an unexpected moderate-or-higher advisory', () => {
  const report = audit();
  report.vulnerabilities.minimatch.via.push(
    advisory('minimatch', 'https://github.com/advisories/GHSA-other', 'high'),
  );
  assert.throws(() => validateAudit(report, lock), /unexpected advisories/i);
});

test('rejects malformed audit output and audit endpoint errors', () => {
  assert.throws(() => validateAudit({}, lock), /invalid npm audit output/i);
  assert.throws(
    () => validateAudit({ error: { summary: 'offline' } }, lock),
    /npm audit failed/i,
  );
});

test('rejects unresolved audit references', () => {
  const report = audit();
  report.vulnerabilities['@expo/fingerprint'].via = ['missing'];
  assert.throws(
    () => validateAudit(report, lock),
    /unresolved npm audit references/i,
  );
});

test('rejects an audit edge missing its reciprocal effect', () => {
  const report = audit();
  report.vulnerabilities.evil = {
    severity: 'critical',
    via: ['decode-uri-component'],
    effects: [],
    nodes: ['node_modules/evil'],
  };
  assert.throws(
    () => validateAudit(report, lock),
    /unreciprocated npm audit references/i,
  );
});

test('rejects an audit effect missing its reciprocal reference', () => {
  const report = audit();
  report.vulnerabilities.minimatch.effects = ['@expo/fingerprint', 'evil'];
  assert.throws(
    () => validateAudit(report, lock),
    /unreciprocated npm audit effects/i,
  );
});

test('rejects a moderate-or-higher record without an advisory chain', () => {
  const report = audit();
  report.vulnerabilities.evil = { severity: 'critical', via: [] };
  assert.throws(
    () => validateAudit(report, lock),
    /unexpected npm audit vulnerability chains/i,
  );
});

test('rejects a vulnerability record without a valid severity', () => {
  const report = audit();
  report.vulnerabilities.evil = { severity: 'urgent', via: ['minimatch'] };
  assert.throws(
    () => validateAudit(report, lock),
    /invalid npm audit vulnerabilities/i,
  );
});

test('rejects an advisory without a valid severity', () => {
  const report = audit();
  report.vulnerabilities.minimatch.via.push({
    name: 'other',
    dependency: 'other',
    url: 'https://example.test/other',
  });
  assert.throws(
    () => validateAudit(report, lock),
    /invalid npm audit advisories/i,
  );
});

test('requires every temporary exception to still apply', () => {
  const report = audit();
  report.vulnerabilities.minimatch.via.shift();
  assert.throws(
    () => validateAudit(report, lock),
    /no longer apply: minimatch; remove them/i,
  );
});

test('requires each exception for a package with two advisories', () => {
  const report = audit();
  report.vulnerabilities['decode-uri-component'].via.pop();
  assert.throws(
    () => validateAudit(report, lock),
    /no longer apply: decode-uri-component; remove them/i,
  );
});

test('rejects an unlisted advisory on a package with an exception', () => {
  const report = audit();
  report.vulnerabilities.minimatch.via.push(
    advisory('minimatch', 'https://example.com/other', 'moderate'),
  );
  assert.throws(() => validateAudit(report, lock), /unexpected advisories/i);
});

test('rejects an excepted advisory whose severity changed', () => {
  const report = audit();
  report.vulnerabilities.minimatch.severity = 'critical';
  report.vulnerabilities.minimatch.via[0].severity = 'critical';
  assert.throws(() => validateAudit(report, lock), /unexpected advisories/i);
});

test('rejects a second installed copy of an excepted package', () => {
  const report = audit();
  report.vulnerabilities['decode-uri-component'].nodes.push(
    'node_modules/other/decode-uri-component',
  );
  assert.throws(() => validateAudit(report, lock), /unexpected advisories/i);
});

test('rejects a new installed copy of a nested package', () => {
  const report = audit();
  report.vulnerabilities.minimatch.nodes.push('node_modules/other/minimatch');
  assert.throws(() => validateAudit(report, lock), /unexpected advisories/i);
});

test('rejects a replaced installed copy of a nested package', () => {
  const report = audit();
  report.vulnerabilities.minimatch.nodes[0] = 'node_modules/other/minimatch';
  assert.throws(() => validateAudit(report, lock), /unexpected advisories/i);
});

test('rejects a replaced direct dependent of an excepted package', () => {
  const packages = {
    ...lock.packages,
    'node_modules/other': { dependencies: { minimatch: '' } },
  };
  delete packages['node_modules/eslint'];
  assert.throws(
    () => validateAudit(audit(), { packages }),
    /unexpected advisories/i,
  );
});

test('rejects an excepted package with a new direct dependent', () => {
  for (const field of [
    'dependencies',
    'devDependencies',
    'optionalDependencies',
    'peerDependencies',
  ]) {
    assert.throws(
      () =>
        validateAudit(
          audit(),
          withPackage('node_modules/other', { [field]: { minimatch: '' } }),
        ),
      /unexpected advisories/i,
      field,
    );
  }
});

test('rejects a changed decoder chain or lockfile version', () => {
  for (const selectedLock of [
    withPackage('node_modules/other', {
      dependencies: { 'query-string': '*' },
    }),
    withPackage('node_modules/query-string', {
      ...lock.packages['node_modules/query-string'],
      version: '7.1.4',
    }),
    withPackage('node_modules/expo-router', {
      ...lock.packages['node_modules/expo-router'],
      version: '57.0.33',
    }),
  ]) {
    assert.throws(
      () => validateAudit(audit(), selectedLock),
      /temporary decode-uri-component exception changed/i,
    );
  }
});
