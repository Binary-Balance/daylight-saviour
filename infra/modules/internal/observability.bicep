targetScope = 'resourceGroup'

param applicationInsightsName string
param dataCollectionRuleName string
param location string
param logAnalyticsWorkspaceName string
param logRetentionDays int
param tags object

// Every Application Insights table with a city, state and country column.
var tablesWithCallerLocation = [
  'AppAvailabilityResults'
  'AppBrowserTimings'
  'AppDependencies'
  'AppEvents'
  'AppExceptions'
  'AppMetrics'
  'AppPageViews'
  'AppPerformanceCounters'
  'AppRequests'
  'AppTraces'
]

resource logAnalyticsWorkspace 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: logAnalyticsWorkspaceName
  location: location
  tags: tags
  properties: {
    // The rule needs the workspace's ID and the workspace needs the rule's, so
    // this side is built from the name to avoid a cycle.
    defaultDataCollectionRuleResourceId: resourceId(
      'Microsoft.Insights/dataCollectionRules',
      dataCollectionRuleName
    )
    features: {
      enableLogAccessUsingOnlyResourcePermissions: true
    }
    publicNetworkAccessForIngestion: 'Enabled'
    publicNetworkAccessForQuery: 'Enabled'
    retentionInDays: logRetentionDays
    sku: {
      name: 'PerGB2018'
    }
  }
}

// Application Insights works out a city, state and country from each caller's
// IP address and has no setting to stop it. This drops them before a row is
// stored. A dropped column is stored empty.
resource callerLocationRemoval 'Microsoft.Insights/dataCollectionRules@2023-03-11' = {
  name: dataCollectionRuleName
  location: location
  kind: 'WorkspaceTransforms'
  tags: tags
  properties: {
    destinations: {
      logAnalytics: [
        {
          name: 'workspace'
          workspaceResourceId: logAnalyticsWorkspace.id
        }
      ]
    }
    dataFlows: [
      for table in tablesWithCallerLocation: {
        streams: ['Microsoft-Table-${table}']
        destinations: ['workspace']
        transformKql: 'source | project-away ClientCity, ClientStateOrProvince, ClientCountryOrRegion'
      }
    ]
  }
}

resource applicationInsights 'Microsoft.Insights/components@2020-02-02' = {
  name: applicationInsightsName
  location: location
  kind: 'web'
  tags: tags
  properties: {
    Application_Type: 'web'
    DisableLocalAuth: true
    IngestionMode: 'LogAnalytics'
    publicNetworkAccessForIngestion: 'Enabled'
    publicNetworkAccessForQuery: 'Enabled'
    WorkspaceResourceId: logAnalyticsWorkspace.id
  }
}

output applicationInsightsConnectionString string = applicationInsights.properties.ConnectionString
output applicationInsightsId string = applicationInsights.id
output logAnalyticsWorkspaceId string = logAnalyticsWorkspace.id
