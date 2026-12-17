'use strict';
const byId = (id) => document.getElementById(id);
let ready = false;
window.externalAppPrompt.onDetails((details) => {
  byId('app-name').textContent = `Open ${details.appName}?`;
  byId('site-name').textContent = `${details.origin} wants to open ${details.associatedApp || details.appName}. Windows will hand this link to the app registered for this link type.`;
  byId('url-preview').textContent = `${details.protocol}: ${details.urlPreview}`;
  ready = true;
});
function respond(open) { if (!ready) return; window.externalAppPrompt.respond(open, byId('remember').checked); }
byId('open').addEventListener('click', () => respond(true));
byId('cancel').addEventListener('click', () => respond(false));
byId('x').addEventListener('click', () => respond(false));
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') respond(false); });
