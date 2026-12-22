import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const compiledTemplatePath = new URL(
  './minimal-functions-platform.generated.json',
  import.meta.url,
);
const compiledTemplate = JSON.parse(readFileSync(compiledTemplatePath, 'utf8'));
const callerCompiledTemplatePath = new URL(
  './sanitized-caller.generated.json',
  import.meta.url,
);
const callerCompiledTemplate = JSON.parse(
  readFileSync(callerCompiledTemplatePath, 'utf8'),
);

function resourcesOfType(type, template = compiledTemplate) {
  const matches = [];

  function visit(value) {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }

    if (value === null || typeof value !== 'object') {
      return;
    }

    if (value.type === type && typeof value.apiVersion === 'string') {
      matches.push(value);
    }

    Object.values(value).forEach(visit);
  }

  visit(template);
  return matches;
}

function oneResource(type, template = compiledTemplate) {
  const resources = resourcesOfType(type, template);
  assert.equal(resources.length, 1, `expected one ${type} resource`);
  return resources[0];
}

function compute() {
  return resourcesOfType('Microsoft.Resources/deployments').find(
    ({ name }) => name === 'notification-platform-compute',
  );
}

function computeTemplate() {
  return compute().properties.template;
}

function observability() {
  return resourcesOfType('Microsoft.Resources/deployments').find(
    ({ name }) => name === 'notification-platform-observability',
  );
}

function observabilityTemplate() {
  return observability().properties.template;
}

const workspaceId =
  "[resourceId('Microsoft.OperationalInsights/workspaces', parameters('logAnalyticsWorkspaceName'))]";
const ruleId =
  "[resourceId('Microsoft.Insights/dataCollectionRules', parameters('dataCollectionRuleName'))]";

describe('minimal Functions platform Bicep module', () => {
  it('keeps one small environment-independent interface', () => {
    assert.deepEqual(Object.keys(compiledTemplate.parameters).sort(), [
      'buildVersion',
      'fcm',
      'location',
      'reminderDispatch',
      'resourceNames',
      'runtime',
      'scale',
      'security',
      'tags',
    ]);

    assert.deepEqual(
      compiledTemplate.definitions.RuntimeSettings.properties.name
        .allowedValues,
      ['node'],
    );
    assert.deepEqual(
      compiledTemplate.definitions.RuntimeSettings.properties.version
        .allowedValues,
      ['22', '24'],
    );
    assert.deepEqual(
      [
        ...compiledTemplate.definitions.ScaleSettings.properties
          .instanceMemoryMB.allowedValues,
      ].sort((left, right) => left - right),
      [512, 2048, 4096],
    );
    assert.equal(
      compiledTemplate.definitions.ScaleSettings.properties.maximumInstanceCount
        .minValue,
      1,
    );
  });

  it('adds no reminder dispatch setting but the gates unless a caller opts in', () => {
    const settings =
      compiledTemplate.definitions.ReminderDispatchSettings.properties;
    const { baseAppSettings, reminderDispatchAppSettings } =
      computeTemplate().variables;

    assert.deepEqual(Object.keys(settings).sort(), [
      'apnsEnvironment',
      'apnsKeyId',
      'apnsPrivateKeyReference',
      'apnsTeamId',
      'apnsTopic',
      'enabled',
      'subscriptionExpiryEnabled',
      'timeZoneDataManifestUrl',
      'timeZoneDataTrustedKeysJson',
    ]);
    assert.equal(compiledTemplate.parameters.reminderDispatch.nullable, true);
    assert.equal(settings.subscriptionExpiryEnabled.nullable, true);
    assert.equal(
      compute().properties.parameters.reminderDispatch.value,
      "[parameters('reminderDispatch')]",
    );
    assert.equal(
      baseAppSettings.REMINDER_DISPATCH_ENABLED,
      "[if(coalesce(tryGet(parameters('reminderDispatch'), 'enabled'), false()), 'true', 'false')]",
    );
    assert.equal(
      baseAppSettings.REMINDER_SUBSCRIPTION_EXPIRY_ENABLED,
      "[if(coalesce(tryGet(parameters('reminderDispatch'), 'subscriptionExpiryEnabled'), false()), 'true', 'false')]",
    );
    assert.deepEqual(
      Object.keys(baseAppSettings).filter((name) =>
        /^(APNS_|TIME_ZONE_DATA_)/.test(name),
      ),
      [],
    );
    assert.ok(
      reminderDispatchAppSettings.startsWith(
        "[if(equals(parameters('reminderDispatch'), null()), createObject(), createObject(",
      ),
    );
    assert.equal(
      oneResource('Microsoft.Web/sites/config').properties,
      "[union(variables('baseAppSettings'), variables('reminderDispatchAppSettings'))]",
    );
  });

  it('maps every reminder dispatch setting to its own field', () => {
    const { reminderDispatchAppSettings } = computeTemplate().variables;

    for (const [name, field] of [
      ['APNS_ENVIRONMENT', 'apnsEnvironment'],
      ['APNS_KEY_ID', 'apnsKeyId'],
      ['APNS_PRIVATE_KEY', 'apnsPrivateKeyReference'],
      ['APNS_TEAM_ID', 'apnsTeamId'],
      ['APNS_TOPIC', 'apnsTopic'],
      ['TIME_ZONE_DATA_MANIFEST_URL', 'timeZoneDataManifestUrl'],
      ['TIME_ZONE_DATA_TRUSTED_KEYS_JSON', 'timeZoneDataTrustedKeysJson'],
    ]) {
      assert.ok(
        reminderDispatchAppSettings.includes(
          `'${name}', tryGet(parameters('reminderDispatch'), '${field}')`,
        ),
        name,
      );
    }
  });

  it('resolves a Key Vault reference only for a caller that opts in', () => {
    assert.equal(
      oneResource('Microsoft.Web/sites').properties.keyVaultReferenceIdentity,
      "[if(equals(parameters('reminderDispatch'), null()), null(), parameters('runtimeIdentityId'))]",
    );
  });

  it('lets a caller enable reminder dispatch', () => {
    const caller = resourcesOfType(
      'Microsoft.Resources/deployments',
      callerCompiledTemplate,
    ).find(({ name }) => name === 'sample-notify-platform');
    const dispatch = caller.properties.parameters.reminderDispatch.value;

    assert.equal(dispatch.enabled, true);
    assert.ok(
      dispatch.apnsPrivateKeyReference.startsWith('@Microsoft.KeyVault('),
    );
    assert.deepEqual(
      Object.keys(dispatch).sort(),
      Object.keys(
        compiledTemplate.definitions.ReminderDispatchSettings.properties,
      ).sort(),
    );
  });

  it('injects only caller-supplied FCM federation settings', () => {
    const fcm = compiledTemplate.definitions.FcmSettings.properties;
    const appSettings = computeTemplate().variables.baseAppSettings;

    assert.deepEqual(Object.keys(fcm).sort(), [
      'enabled',
      'entraAssertionAudience',
      'projectId',
      'serviceAccountEmail',
      'testSendEnabled',
      'workloadIdentityProvider',
    ]);
    assert.equal(compiledTemplate.parameters.fcm.defaultValue.enabled, false);
    assert.equal(
      compiledTemplate.parameters.fcm.defaultValue.testSendEnabled,
      false,
    );
    assert.equal(
      appSettings.FCM_TEST_SEND_ENABLED,
      "[if(parameters('fcmTestSendEnabled'), 'true', 'false')]",
    );
    assert.equal(
      appSettings.FCM_RUNTIME_ENABLED,
      "[if(parameters('fcmEnabled'), 'true', 'false')]",
    );
    assert.equal(
      JSON.stringify(compiledTemplate).includes(
        '@portable-project.iam.gserviceaccount.com',
      ),
      false,
    );
  });

  it('enforces Azure naming length limits at the interface', () => {
    const names = compiledTemplate.definitions.PlatformResourceNames.properties;

    assert.deepEqual(
      Object.fromEntries(
        Object.entries(names).map(([name, definition]) => [
          name,
          [definition.minLength, definition.maxLength],
        ]),
      ),
      {
        applicationInsights: [1, 260],
        dataCollectionRule: [1, 64],
        deploymentContainer: [3, 63],
        functionApp: [2, 60],
        functionPlan: [1, 60],
        keyVault: [3, 24],
        logAnalyticsWorkspace: [4, 63],
        runtimeIdentity: [3, 128],
        storageAccount: [3, 24],
      },
    );
    assert.equal(
      compiledTemplate.definitions.PlatformResourceNames.additionalProperties,
      false,
    );
  });

  it('uses managed identity for Functions host and package storage', () => {
    const functionApp = oneResource('Microsoft.Web/sites');
    const appSettings = computeTemplate().variables.baseAppSettings;
    const deploymentStorage =
      functionApp.properties.functionAppConfig.deployment.storage;

    assert.equal(functionApp.identity.type, 'UserAssigned');
    assert.equal(deploymentStorage.type, 'blobContainer');
    assert.equal(deploymentStorage.authentication.type, 'UserAssignedIdentity');
    assert.equal(
      appSettings.AzureWebJobsStorage__credential,
      'managedidentity',
    );
    assert.ok(appSettings.AzureWebJobsStorage__clientId);
    assert.equal(appSettings.FUNCTIONS_EXTENSION_VERSION, '~4');
    assert.ok(appSettings.KEY_VAULT_URI);
    assert.equal(appSettings.BUILD_VERSION, "[parameters('buildVersion')]");
  });

  it('configures runtime through Flex metadata without legacy worker setting', () => {
    const functionPlan = oneResource('Microsoft.Web/serverfarms');
    const functionApp = oneResource('Microsoft.Web/sites');
    const appSettings = computeTemplate().variables.baseAppSettings;

    assert.deepEqual(functionPlan.sku, {
      name: 'FC1',
      tier: 'FlexConsumption',
    });
    assert.deepEqual(functionApp.properties.functionAppConfig.runtime, {
      name: "[parameters('runtimeName')]",
      version: "[parameters('runtimeVersion')]",
    });
    assert.equal(Object.hasOwn(appSettings, 'FUNCTIONS_WORKER_RUNTIME'), false);
    assert.equal(
      appSettings.AzureWebJobsStorage__accountName,
      "[parameters('storageAccountName')]",
    );
    assert.equal(
      appSettings.AzureWebJobsStorage__clientId,
      "[parameters('runtimeIdentityClientId')]",
    );
    assert.equal(
      appSettings.AzureWebJobsStorage__credential,
      'managedidentity',
    );
    assert.equal(
      appSettings.REMINDER_MANAGED_IDENTITY_CLIENT_ID,
      "[parameters('runtimeIdentityClientId')]",
    );
    assert.equal(
      appSettings.REMINDER_STORAGE_ACCOUNT_NAME,
      "[parameters('storageAccountName')]",
    );
    assert.equal(appSettings.KEY_VAULT_URI, "[parameters('keyVaultUri')]");
    assert.equal(appSettings.BUILD_VERSION, "[parameters('buildVersion')]");
  });

  it('denies shared-key, public-blob, and basic publishing access', () => {
    const storage = oneResource('Microsoft.Storage/storageAccounts');
    const deploymentContainer = oneResource(
      'Microsoft.Storage/storageAccounts/blobServices/containers',
    );
    const functionApp = oneResource('Microsoft.Web/sites');
    const publishingPolicies = resourcesOfType(
      'Microsoft.Web/sites/basicPublishingCredentialsPolicies',
    );

    assert.equal(storage.properties.allowBlobPublicAccess, false);
    assert.equal(storage.properties.allowSharedKeyAccess, false);
    assert.equal(storage.properties.defaultToOAuthAuthentication, true);
    assert.equal(storage.properties.minimumTlsVersion, 'TLS1_2');
    assert.equal(storage.properties.supportsHttpsTrafficOnly, true);
    assert.equal(deploymentContainer.properties.publicAccess, 'None');
    assert.equal(functionApp.properties.httpsOnly, true);
    assert.equal(functionApp.properties.siteConfig.ftpsState, 'Disabled');
    assert.equal(functionApp.properties.siteConfig.minTlsVersion, '1.2');
    assert.equal(publishingPolicies.length, 2);
    assert.ok(
      publishingPolicies.every((policy) => policy.properties.allow === false),
    );
  });

  it('enables Key Vault RBAC and irreversible recovery protection', () => {
    const vault = oneResource('Microsoft.KeyVault/vaults');

    assert.deepEqual(vault.properties.accessPolicies, []);
    assert.equal(vault.properties.enablePurgeProtection, true);
    assert.equal(vault.properties.enableRbacAuthorization, true);
    assert.equal(vault.properties.enableSoftDelete, true);
  });

  it('grants only current runtime data-plane roles', () => {
    const templateText = JSON.stringify(compiledTemplate);
    const expectedRoleIds = [
      '0a9a7e1f-b9d0-4cc4-a60d-0319b160aaa3',
      '3913510d-42f4-4e42-8a64-420c390055eb',
      'b7e6dc6d-f1e8-4753-8033-0f276bb0955b',
    ];
    const roleAssignments = resourcesOfType(
      'Microsoft.Authorization/roleAssignments',
    );

    assert.equal(roleAssignments.length, 3);
    expectedRoleIds.forEach((roleId) =>
      assert.match(templateText, new RegExp(roleId)),
    );
    assert.doesNotMatch(templateText, /974c5e8b-45b9-4653-ba55-5f855dd0fb88/);
    assert.doesNotMatch(templateText, /4633458b-17de-408a-b874-0445c86b69e6/);
    const authorizationDeployment = resourcesOfType(
      'Microsoft.Resources/deployments',
    ).find(
      (deployment) => deployment.name === 'notification-platform-authorization',
    );
    assert.deepEqual(authorizationDeployment.properties.template.variables, {
      monitoringMetricsPublisherRoleId: '3913510d-42f4-4e42-8a64-420c390055eb',
      storageBlobDataOwnerRoleId: 'b7e6dc6d-f1e8-4753-8033-0f276bb0955b',
      storageTableDataContributorRoleId: '0a9a7e1f-b9d0-4cc4-a60d-0319b160aaa3',
    });

    const scopeForRole = (roleVariable) => {
      const matches = roleAssignments.filter((assignment) =>
        assignment.properties.roleDefinitionId.includes(
          `variables('${roleVariable}')`,
        ),
      );
      assert.equal(matches.length, 1);
      return matches[0].scope;
    };
    assert.equal(
      scopeForRole('storageTableDataContributorRoleId'),
      "[resourceId('Microsoft.Storage/storageAccounts', parameters('storageAccountName'))]",
    );
    assert.equal(
      scopeForRole('storageBlobDataOwnerRoleId'),
      "[resourceId('Microsoft.Storage/storageAccounts', parameters('storageAccountName'))]",
    );
    assert.equal(
      scopeForRole('monitoringMetricsPublisherRoleId'),
      "[resourceId('Microsoft.Insights/components', parameters('applicationInsightsName'))]",
    );
  });

  it('supports a caller-owned exact secret grant through the platform output', () => {
    const roleAssignments = resourcesOfType(
      'Microsoft.Authorization/roleAssignments',
      callerCompiledTemplate,
    );
    const secretRoleAssignments = roleAssignments.filter((assignment) =>
      assignment.properties.roleDefinitionId.includes(
        "variables('keyVaultSecretsUserRoleId')",
      ),
    );
    const secretRoleAssignment = secretRoleAssignments[0];

    assert.equal(roleAssignments.length, 4);
    assert.equal(secretRoleAssignments.length, 1);
    assert.ok(secretRoleAssignment);
    assert.equal(
      callerCompiledTemplate.variables.keyVaultSecretsUserRoleId,
      '4633458b-17de-408a-b874-0445c86b69e6',
    );
    const platformDeployment = resourcesOfType(
      'Microsoft.Resources/deployments',
      callerCompiledTemplate,
    ).find((deployment) => deployment.name === 'sample-notify-platform');
    assert.equal(
      platformDeployment.properties.template.outputs.platform.value
        .runtimeIdentityPrincipalId,
      "[reference('identity').outputs.principalId.value]",
    );
    assert.equal(
      secretRoleAssignment.scope,
      "[resourceId('Microsoft.KeyVault/vaults/secrets', variables('resourceNames').keyVault, 'application-secret')]",
    );
    assert.equal(
      secretRoleAssignment.properties.principalId,
      "[reference(resourceId('Microsoft.Resources/deployments', 'sample-notify-platform'), '2025-04-01').outputs.platform.value.runtimeIdentityPrincipalId]",
    );
    assert.equal(
      secretRoleAssignment.name,
      "[guid(resourceId('Microsoft.KeyVault/vaults/secrets', variables('resourceNames').keyVault, 'application-secret'), variables('runtimeIdentityResourceId'), variables('keyVaultSecretsUserRoleId'))]",
    );
    assert.doesNotMatch(secretRoleAssignment.name, /reference|list/i);
  });

  it('derives deterministic role-assignment names without runtime identity lookup', () => {
    const authorizationDeployment = resourcesOfType(
      'Microsoft.Resources/deployments',
    ).find(
      (deployment) => deployment.name === 'notification-platform-authorization',
    );
    assert.ok(authorizationDeployment);

    const identityResourceId =
      authorizationDeployment.properties.parameters.runtimeIdentityResourceId
        .value;
    assert.equal(
      identityResourceId,
      "[variables('runtimeIdentityResourceId')]",
    );
    assert.equal(
      compiledTemplate.variables.runtimeIdentityResourceId,
      "[resourceId('Microsoft.ManagedIdentity/userAssignedIdentities', parameters('resourceNames').runtimeIdentity)]",
    );
    assert.doesNotMatch(identityResourceId, /reference|list/i);
    assert.doesNotMatch(
      compiledTemplate.variables.runtimeIdentityResourceId,
      /reference|list/i,
    );

    const roleAssignments = resourcesOfType(
      'Microsoft.Authorization/roleAssignments',
    );
    for (const roleAssignment of roleAssignments) {
      assert.match(roleAssignment.name, /^\[guid\(/);
      assert.match(
        roleAssignment.name,
        /parameters\('runtimeIdentityResourceId'\)/,
      );
      assert.doesNotMatch(roleAssignment.name, /reference|list/i);
      assert.equal(
        roleAssignment.properties.principalId,
        "[parameters('runtimePrincipalId')]",
      );

      const roleVariableMatch =
        roleAssignment.properties.roleDefinitionId.match(
          /variables\('([^']+RoleId)'\)/,
        );
      assert.ok(roleVariableMatch);
      assert.match(
        roleAssignment.name,
        new RegExp(`variables\\('${roleVariableMatch[1]}'\\)`),
      );
    }
  });

  it('drops caller location before Application Insights rows are stored', () => {
    const rule = oneResource('Microsoft.Insights/dataCollectionRules');
    const [dataFlows] = rule.properties.copy;

    assert.equal(rule.kind, 'WorkspaceTransforms');
    assert.ok(!('condition' in rule));
    assert.equal(rule.location, "[parameters('location')]");
    // The rule only covers telemetry the component sends to its workspace.
    assert.equal(
      oneResource('Microsoft.Insights/components').properties
        .WorkspaceResourceId,
      workspaceId,
    );
    assert.equal(rule.name, "[parameters('dataCollectionRuleName')]");
    assert.equal(
      observability().properties.parameters.dataCollectionRuleName.value,
      "[parameters('resourceNames').dataCollectionRule]",
    );
    assert.deepEqual(rule.properties.destinations, {
      logAnalytics: [{ name: 'workspace', workspaceResourceId: workspaceId }],
    });
    assert.deepEqual(
      observabilityTemplate().variables.tablesWithCallerLocation,
      [
        'AppAvailabilityResults',
        'AppBrowserTimings',
        'AppDependencies',
        'AppEvents',
        'AppExceptions',
        'AppMetrics',
        'AppPageViews',
        'AppPerformanceCounters',
        'AppRequests',
        'AppTraces',
      ],
    );
    assert.equal(
      dataFlows.count,
      "[length(variables('tablesWithCallerLocation'))]",
    );
    assert.deepEqual(dataFlows.input, {
      streams: [
        "[format('Microsoft-Table-{0}', variables('tablesWithCallerLocation')[copyIndex('dataFlows')])]",
      ],
      destinations: ['workspace'],
      transformKql:
        'source | project-away ClientCity, ClientStateOrProvince, ClientCountryOrRegion',
    });
  });

  it('links the rule in a second workspace write, after the rule exists', () => {
    const { resources, variables } = observabilityTemplate();
    const firstWrite = resources.find(
      ({ type }) => type === 'Microsoft.OperationalInsights/workspaces',
    );
    const link = resources.find(
      ({ name }) => name === 'notification-platform-workspace-rule-link',
    );

    // Azure refuses a link when a workspace is created.
    assert.equal(firstWrite.properties, "[variables('workspaceProperties')]");
    assert.ok(
      !('defaultDataCollectionRuleResourceId' in variables.workspaceProperties),
    );

    assert.deepEqual(link.dependsOn, [ruleId]);
    assert.ok(!('condition' in link));
    // The second write repeats the first so it changes only the link.
    assert.deepEqual(link.properties.parameters, {
      location: { value: firstWrite.location },
      name: { value: firstWrite.name },
      properties: {
        value: `[union(variables('workspaceProperties'), createObject('defaultDataCollectionRuleResourceId', ${ruleId.slice(1, -1)}))]`,
      },
      tags: { value: firstWrite.tags },
    });
    assert.deepEqual(link.properties.template.resources, [
      {
        type: firstWrite.type,
        apiVersion: firstWrite.apiVersion,
        name: "[parameters('name')]",
        location: "[parameters('location')]",
        tags: "[parameters('tags')]",
        properties: "[parameters('properties')]",
      },
    ]);
  });

  it("keeps Application Insights tables for the caller's retention period", () => {
    const workspace = observabilityTemplate().resources.find(
      ({ type }) => type === 'Microsoft.OperationalInsights/workspaces',
    );
    const tables = oneResource(
      'Microsoft.OperationalInsights/workspaces/tables',
    );
    const period = "[parameters('logRetentionDays')]";
    // AppSystemEvents holds no location, so the location rule leaves it out.
    const names =
      "concat(variables('tablesWithCallerLocation'), createArray('AppSystemEvents'))";

    assert.ok(!('condition' in tables));
    assert.equal(tables.apiVersion, workspace.apiVersion);
    assert.deepEqual(tables.dependsOn, [workspaceId]);
    assert.deepEqual(tables.copy, {
      name: 'applicationInsightsTableRetention',
      count: `[length(${names})]`,
    });
    assert.equal(
      tables.name,
      `[format('{0}/{1}', parameters('logAnalyticsWorkspaceName'), ${names}[copyIndex()])]`,
    );
    assert.deepEqual(tables.properties, {
      retentionInDays: period,
      totalRetentionInDays: period,
    });
    assert.equal(workspace.properties, "[variables('workspaceProperties')]");
    assert.equal(
      observabilityTemplate().variables.workspaceProperties.retentionInDays,
      period,
    );
    assert.equal(
      observability().properties.parameters.logRetentionDays.value,
      "[parameters('security').logRetentionDays]",
    );
  });

  it('routes supported platform diagnostics to Log Analytics', () => {
    const diagnostics = resourcesOfType(
      'Microsoft.Insights/diagnosticSettings',
    );

    assert.equal(diagnostics.length, 3);
    assert.ok(
      diagnostics.every(
        (diagnostic) => typeof diagnostic.properties.workspaceId === 'string',
      ),
    );
  });
});
