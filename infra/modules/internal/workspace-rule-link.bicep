targetScope = 'resourceGroup'

param location string
param name string
param properties object
param tags object

resource logAnalyticsWorkspace 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: name
  location: location
  tags: tags
  properties: properties
}
