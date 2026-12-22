targetScope = 'resourceGroup'

param applicationInsightsName string
param dataCollectionRuleName string
param location string
param logAnalyticsWorkspaceName string
param logRetentionDays int
param tags object

// Every Application Insights table that carries a city, state and country
// and takes its rows straight from the component.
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

var workspaceProperties = {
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

resource logAnalyticsWorkspace 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: logAnalyticsWorkspaceName
  location: location
  tags: tags
  properties: workspaceProperties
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

// Azure refuses the link when a workspace is created, and the rule must exist
// before it is linked, so the workspace is written a second time. On a later
// deployment the first write omits the link. Azure kept it when tested in
// December 2026, and this write sets it again either way.
module callerLocationRemovalLink './workspace-rule-link.bicep' = {
  name: 'notification-platform-workspace-rule-link'
  params: {
    location: location
    name: logAnalyticsWorkspaceName
    properties: union(workspaceProperties, {
      defaultDataCollectionRuleResourceId: callerLocationRemoval.id
    })
    tags: tags
  }
}

// Application Insights tables ignore a workspace retention below 90 days, so
// each is told the period itself. AppSystemEvents has no location columns but
// keeps its rows as long. Total retention is set too, so long-term retention
// cannot outlast the period.
resource applicationInsightsTableRetention 'Microsoft.OperationalInsights/workspaces/tables@2023-09-01' = [
  for table in concat(tablesWithCallerLocation, ['AppSystemEvents']): {
    parent: logAnalyticsWorkspace
    name: table
    properties: {
      retentionInDays: logRetentionDays
      totalRetentionInDays: logRetentionDays
    }
  }
]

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
