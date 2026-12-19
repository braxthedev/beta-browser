# Veyro global accounts and marketplace status

## What is included in this source package

- Veyro Account profiles, wallet balances, creator listings and purchases are still stored in the local Electron profile.
- The Veyro Shop includes built-in items, creator package import/export, search, sorting, category filters and item-detail purchase dialogs. Creator theme listings can embed a validated local image.
- The Cloudflare Worker under `cloud/maintenance-worker` only provides the global maintenance status endpoint. It is not an account, identity, wallet or marketplace backend.

## What is required for genuinely global accounts and shop listings

A public desktop client cannot safely create globally shared accounts or balances using local JSON files. A hosted service must own identity, authentication, catalogue records, purchase transactions and wallet ledgers. The service also needs a database, deployment, abuse controls, backups, privacy terms and a secure sign-in/verification flow.

Do not treat the current local credits as money or as a server-authoritative balance. Do not publish API secrets inside `browser-config.json`, `update-config.json`, the Electron renderer, or a public GitHub repository.

This package deliberately does not pretend that global account sync is active. The next implementation step is to choose and deploy the hosted account/database service, then wire its authenticated API into Electron's main process using OS-protected token storage. Until that is done, accounts and shop purchases remain local or transferable only through exported `.betashop.json` packages.
