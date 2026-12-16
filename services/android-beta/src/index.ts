import { TableClient } from '@azure/data-tables';
import { app } from '@azure/functions';
import { ManagedIdentityCredential } from '@azure/identity';
import { expireRegistrations } from './expiry.ts';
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

app.timer('expire-registrations', {
  schedule: '0 37 3 * * *',
  handler: async () => {
    try {
      await expireRegistrations(table, new Date());
    } catch {
      // Azure SDK exceptions can include the request URL and entity key.
      throw new Error('Beta registration cleanup failed');
    }
  },
});
