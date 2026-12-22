# Generic Bicep modules

Reusable, environment-neutral Bicep modules belong here. Real environment compositions, parameters, identifiers, resource names, endpoints, and deployment evidence remain private.

## Temporary Android beta

[`android-beta.bicep`](android-beta.bicep) provisions independent Flex Consumption
compute, a managed identity and dedicated storage for the [registration service](../../services/android-beta/README.md).
The identity can manage host blobs and the signup table. Use fresh resource
names and an exact site hostname. The module outputs the Function App hostname.

## Minimal Functions platform

[`minimal-functions-platform.bicep`](minimal-functions-platform.bicep) is the only supported external seam for this platform. Its small interface hides identity, observability, storage, Key Vault, RBAC, Flex Consumption, app settings, and diagnostics orchestration under `internal/`. Callers must not reference internal modules directly.

Inputs:

- `location` — one Azure region for the platform.
- `resourceNames` — caller-approved names for Function App, plan, Storage, Key Vault, Log Analytics, Application Insights, data collection rule, runtime identity, and deployment container.
- `tags` — non-secret resource metadata.
- `runtime` — Node.js runtime name and supported version (`22` or `24`).
- `scale` — Flex Consumption memory (`512`, `2048`, or `4096` MB) and maximum scale-out (`1` through `1000`). No always-ready instances are created.
- `security` — Key Vault soft-delete and log retention periods. The log period covers the workspace and the Application Insights tables the component writes to; see [Changing log retention](#changing-log-retention). Other security controls are fixed invariants.
- `buildVersion` — non-secret build identifier exposed by `/health`.
- `fcm` — optional caller-supplied keyless federation settings: Entra assertion
  audience, Google workload identity provider resource, exact service-account
  email, FCM project ID, and the explicit `testSendEnabled` gate. Both FCM
  runtime and test sends are disabled by default; no Google key is accepted.
- `reminderDispatch` — optional Change Reminder dispatch settings: the `enabled`
  gate, the optional `subscriptionExpiryEnabled` gate, the signed Time-Zone Data
  Pack manifest URL and trusted keys JSON, and the APNs environment, topic, team
  ID, key ID and private key reference. Leave it unset and the module adds only
  `REMINDER_DISPATCH_ENABLED=false` and
  `REMINDER_SUBSCRIPTION_EXPIRY_ENABLED=false`. Expiry stays off until
  `subscriptionExpiryEnabled` is `true`; enable it only once dispatch can deliver
  the warning that comes first. Setting `reminderDispatch` adds the other seven
  settings, and makes the runtime identity resolve Key Vault
  references. A value set by hand is replaced at the next deployment, because the
  module owns the whole settings set. Enabled dispatch needs every field and the
  `fcm` values, because it composes FCM and APNs together. `fcm.enabled` does not
  gate dispatch. The private key field is a Key Vault reference, never the key,
  and needs the secret access described below. Grant that access before opting
  in, or refresh the reference afterwards: a failed reference stops dispatch on
  both platforms.

The module returns one `platform` object containing resource IDs, runtime identity identifiers, Function App host name, Key Vault URI, and deployment-container URI.

### Naming contract

Bicep validates current Azure minimum and maximum lengths and rejects unknown fields. Callers must also use valid Azure characters:

- Storage account: 3–24 lowercase letters or digits.
- Deployment container: 3–63 lowercase letters, digits, or single hyphens; start and end with alphanumeric.
- Function App: 2–60 alphanumeric characters or hyphens; start and end with alphanumeric.
- Key Vault: 3–24 alphanumeric characters or hyphens; start with a letter and end with alphanumeric.
- Log Analytics workspace: 4–63 alphanumeric characters or hyphens; start and end with alphanumeric.
- Data collection rule: 1–64 characters, the limit Azure enforces. Azure documents no character rule for it, so keep to alphanumeric characters and hyphens.
- Function plan, Application Insights, and runtime identity use Azure limits enforced at the interface; this module recommends lowercase alphanumeric names with hyphens for consistent portable compositions.

Global names remain caller responsibility. Module never generates names or embeds environment identifiers.

### Security invariants

- One user-assigned managed identity handles Function host storage, package deployment storage, and authenticated Application Insights publishing. Its principal ID is returned in `platform.runtimeIdentityPrincipalId` for caller-owned permissions.
- Storage shared-key authorization, public blob access, cross-tenant replication, and insecure transport are disabled. Deployment container remains private.
- Runtime receives Storage Blob Data Owner, Storage Table Data Contributor, and Monitoring Metrics Publisher. Queue access remains absent until a queue trigger or equivalent requirement exists.
- Key Vault uses Azure RBAC, soft delete, and purge protection; module provisions no secret values.
- Function App requires HTTPS/TLS 1.2, disables FTP and remote debugging, and denies FTP and SCM basic publishing credentials.
- FCM workload federation values remain caller-supplied and
  `FCM_RUNTIME_ENABLED` maps `fcm.enabled` to canonical lowercase `true` or
  `false`. `FCM_TEST_SEND_ENABLED` maps the optional `fcm.testSendEnabled` to a
  separate default-off gate for the owner-controlled Change Reminder test
  endpoint.
- Function App logs, Key Vault audit events, and supported platform metrics route to Log Analytics. Application Insights local authentication is disabled.
- Application Insights works out a city, state and country from each caller's IP address and has no setting to stop it. A data collection rule on the workspace drops those three columns from every Application Insights table the component writes to, so they are stored empty. [Deploying the location rule](#deploying-the-location-rule) covers its limits.

Public endpoints remain enabled for this minimal stack. Private networking requires a separate module or deliberate extension because it changes Flex Consumption routing and deployment-storage requirements.

### Deploying the location rule

Azure documents little of this. It is what test deployments showed on 22 December 2026, so check again if a deployment behaves differently.

- Azure refuses the rule's link when a workspace is created, so each deployment writes the workspace, then the rule, then the workspace again with the link. The first write omits the link. On a later deployment Azure kept the link through that write, and every deployment ends by setting it. If Azure stopped keeping it, rows arriving between the two writes, and until the rule took effect again, would keep their location.
- A new workspace stored no location once its first deployment finished. A workspace already receiving telemetry kept storing it for 15 minutes after the rule was first linked; Microsoft says a new rule can take up to an hour. Rows stored before then keep their location until they age out.
- A workspace restored after deletion refused the rule for a minute or two, so the first deployment after a restore failed with `InvalidOutputTable` and the second succeeded. Once the module also set table retention, the first deployment after a restore succeeded in four tests of four. The reason is not known, so be ready for either. A workspace deleted with its link in place also refused Application Insights telemetry until some minutes after the rule was back.
- A deployment that deleted the rule also cleared the workspace's link, and telemetry kept arriving.

### Changing log retention

`security.logRetentionDays` sets the workspace's period. It also sets the retention and total retention of the eleven Application Insights tables the component writes to: the ten the location rule covers, and `AppSystemEvents`. `AppGenAIContent`, which this platform never writes to, is left alone.

Microsoft's [retention page](https://learn.microsoft.com/en-us/azure/azure-monitor/logs/data-retention-configure) gives the first point below. Test deployments on 22 December 2026 showed the rest.

- Shortening a table's period does not remove rows at once. Microsoft says Azure waits 30 days before removing them, and that a workspace set to 30 days might keep rows for 31.
- Left alone, the tables followed a workspace set to 120 days and stayed at 90 days under a workspace set to 30. So the module changes what is kept only for a period below 90 days.
- Every what-if lists the eleven tables as modified, because it compares `plan` and `schema` values that Azure sets and the module does not. Only a change to `retentionInDays` or `totalRetentionInDays` is real.
- A deployment stack that deleted the tables it no longer managed returned them to Azure's default, 90 days under a 30-day workspace. One that detached them left the period as set.

## Caller-owned secret access

This is a breaking contract change: the module does not grant its runtime
identity `Key Vault Secrets User` at vault scope. Applications that do not read
secrets need no Key Vault role. Callers that do need a secret should create the
assignment at the exact secret scope and use the supported runtime principal
output. The referenced secret must already be provisioned by the caller. A
complete sanitized caller is in
[`infra/tests/sanitized-caller.bicep`](../tests/sanitized-caller.bicep).

```bicep
resource callerVault 'Microsoft.KeyVault/vaults@2023-07-01' existing = {
  name: resourceNames.keyVault
}

resource applicationSecret 'Microsoft.KeyVault/vaults/secrets@2023-07-01' existing = {
  parent: callerVault
  name: 'application-secret'
}

var keyVaultSecretsUserRoleId = '4633458b-17de-408a-b874-0445c86b69e6'
var runtimeIdentityResourceId = resourceId(
  'Microsoft.ManagedIdentity/userAssignedIdentities',
  resourceNames.runtimeIdentity
)

resource applicationSecretAccess 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(applicationSecret.id, runtimeIdentityResourceId, keyVaultSecretsUserRoleId)
  scope: applicationSecret
  properties: {
    principalId: platform.outputs.platform.runtimeIdentityPrincipalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId(
      'Microsoft.Authorization/roleDefinitions',
      keyVaultSecretsUserRoleId
    )
  }
}
```

For an existing deployment, review removal of the old vault-wide assignment
separately. First deploy each required secret-scoped assignment and verify the
application's reads. Then explicitly revoke the old broad assignment after
those checks, and re-check reads after revocation and RBAC propagation. An
incremental deployment or deployment-stack detach does not automatically
remove a role assignment that the earlier module version created.

References: [secure Flex Consumption Bicep quickstart](https://learn.microsoft.com/azure/azure-functions/functions-create-first-function-bicep), [Flex Consumption plan](https://learn.microsoft.com/azure/azure-functions/flex-consumption-plan), [identity-based host storage](https://learn.microsoft.com/azure/azure-functions/functions-reference#connecting-to-host-storage-with-an-identity), and [Azure naming rules](https://learn.microsoft.com/azure/azure-resource-manager/management/resource-name-rules).
