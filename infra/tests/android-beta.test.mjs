import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const template = JSON.parse(
  readFileSync(
    new URL('./android-beta.generated.json', import.meta.url),
    'utf8',
  ),
);
const resources = (type) =>
  template.resources.filter((resource) => resource.type === type);

test('the beta identity has access only to its own host blobs and signup table', () => {
  const storage = 'Microsoft.Storage/storageAccounts';
  const [account] = resources(storage);
  assert.equal(account.properties.allowBlobPublicAccess, false);
  assert.equal(account.properties.allowSharedKeyAccess, false);
  assert.equal(account.properties.supportsHttpsTrafficOnly, true);
  const tables = resources(storage + '/tableServices/tables');
  assert.equal(tables.length, 1);
  assert.match(tables[0].name, /AndroidBeta/);
  const roles = resources('Microsoft.Authorization/roleAssignments');
  assert.equal(roles.length, 2);
  for (const role of roles) {
    assert.match(role.properties.principalId, /runtimeIdentityName/);
    assert.match(role.scope, /storageAccountName/);
  }
  const tableRole = roles.find((role) => role.scope.includes('AndroidBeta'));
  assert.match(tableRole.properties.roleDefinitionId, /tableContributor/);
  assert.equal(
    template.variables.tableContributor,
    '0a9a7e1f-b9d0-4cc4-a60d-0319b160aaa3',
  );
  assert.match(
    roles.find((role) => role !== tableRole).properties.roleDefinitionId,
    /blobOwner/,
  );
  assert.equal(
    template.variables.blobOwner,
    'b7e6dc6d-f1e8-4753-8033-0f276bb0955b',
  );
});

test('the beta app allows a single site origin and uses keyless storage', () => {
  const [app] = resources('Microsoft.Web/sites');
  const [settings] = resources('Microsoft.Web/sites/config');
  assert.equal(app.properties.httpsOnly, true);
  assert.equal(app.identity.type, 'UserAssigned');
  assert.deepEqual(app.properties.siteConfig.cors, {
    allowedOrigins: [settings.properties.BETA_SITE_ORIGIN],
    supportCredentials: false,
  });
  assert.match(template.variables.origin, /https:.*siteHost/);
  assert.equal(
    settings.properties.AzureWebJobsStorage__credential,
    'managedidentity',
  );
  assert.equal(settings.properties.FUNCTIONS_REQUEST_BODY_SIZE_LIMIT, '2048');
  assert.doesNotMatch(
    JSON.stringify(template),
    /listKeys|AccountKey|reminder|FCM_|APNS_|APPLICATIONINSIGHTS/i,
  );
  const policies = resources(
    'Microsoft.Web/sites/basicPublishingCredentialsPolicies',
  );
  assert.deepEqual(
    policies.map((policy) => policy.properties.allow),
    [false, false],
  );
});
