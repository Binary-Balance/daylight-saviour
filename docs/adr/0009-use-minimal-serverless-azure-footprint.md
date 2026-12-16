---
status: accepted
---

# Use a minimal serverless Azure footprint

MVP Azure infrastructure will comprise one 512 MB Flex Consumption Function App with no always-ready instances, one Storage account for signed data packs and Table entities, one Key Vault for APNs private material and other secrets, Application Insights, managed identities, and least-privilege RBAC. FCM authorization uses keyless workload identity federation from the Azure runtime identity. HTTP functions manage installation-scoped subscriptions; a five-minute timer determines due zone/reminder combinations from the active data pack and dispatches directly through APNs and FCM.

Temporary [Android beta recruitment](../../services/android-beta/README.md) uses a separate, removable Function App, identity and Storage account. This keeps volunteer contact details and operator access separate from the app’s reminder subscriptions, credentials and data packs.

## Consequences

- Subscriptions share one fixed partition with one row per installation, so a Home Time Zone change updates that row in place. Dispatch queries only subscriptions in due zones.
- A dispatch ledger keyed by installation, zone, Change Event, and reminder timing makes timer execution idempotent.
- Ledger state distinguishes pending, provider-accepted, uncertain, permanently failed, and expired dispatches. The timer retries transient failures only during the reminder's 12-hour Delivery Window.
- Expired or permanently failed dispatches feed an Azure Monitor alert without storing or logging full push tokens.
- A scheduled retention task removes dispatch-ledger and operational entities older than 30 days. Dispatch promptly removes subscriptions whose providers report permanently invalid tokens.
- No Cosmos DB, SQL, Service Bus, Durable Functions, API Management, Front Door, always-on compute, Kubernetes, or user identity service is introduced for MVP.
- Scaling or abuse evidence may justify adding infrastructure later, but speculative components are excluded.
