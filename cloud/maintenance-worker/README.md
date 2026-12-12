# Beta Browser global maintenance service

This optional Cloudflare Worker provides one worldwide maintenance status for Beta Browser 0.8.0 and newer. It is not active until you deploy it and configure the endpoint in `update-config.json`.

## Deploy

1. Create a Cloudflare Workers KV namespace.
2. Replace the placeholder KV namespace `id` in `wrangler.toml`.
3. Run `npx wrangler secret put ADMIN_TOKEN` and enter a long random token. Keep it private.
4. From this folder, run `npx wrangler deploy`.
5. Copy the deployed Worker URL and add `/status` to it.
6. In the project root `update-config.json`, set both `maintenanceStatusUrl` and `maintenanceAdminUrl` to that HTTPS URL.
7. Publish the next browser release. All installs of 0.8.0+ will check the status at startup and every 60 seconds.

The Admin Dashboard's Worldwide Maintenance controls send the token entered for that action directly to the Worker. Beta Browser does not store it. GET requests are public and return only the enabled flag, user-facing message and update timestamp. POST requests require `Authorization: Bearer <ADMIN_TOKEN>`.

If the Worker is unreachable, clients fail open and allow the browser to start. This avoids an outage in the maintenance service locking all users out. Earlier Beta Browser releases do not implement this check.
