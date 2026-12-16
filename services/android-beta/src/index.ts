import { TableClient } from '@azure/data-tables';
import { app } from '@azure/functions';
import { ManagedIdentityCredential } from '@azure/identity';
import { registrationHandler } from './registration.ts';

const account = process.env.AzureWebJobsStorage__accountName;
const clientId = process.env.AzureWebJobsStorage__clientId;
if (!account || !clientId)
  throw new Error('Missing beta storage configuration');
const table = new TableClient(
  `https://${account}.table.core.windows.net`,
  'AndroidBeta',
  new ManagedIdentityCredential({ clientId }),
);

app.http('register', {
  methods: ['POST'],
  route: 'android-beta',
  authLevel: 'anonymous',
  handler: registrationHandler(process.env.BETA_SITE_ORIGIN ?? '', table),
});
