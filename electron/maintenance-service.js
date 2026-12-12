// Remote maintenance status client. A missing/unreachable endpoint is fail-open,
// so an outage in the maintenance service cannot accidentally lock every user out.
'use strict';

function normalizeHttpsUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return '';
    return parsed.toString();
  } catch { return ''; }
}

function normalizeStatus(payload) {
  return {
    enabled: payload?.enabled === true,
    message: String(payload?.message || 'Beta Browser is temporarily unavailable for maintenance. Please come back later.').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 240),
    updatedAt: typeof payload?.updatedAt === 'string' ? payload.updatedAt.slice(0, 40) : null
  };
}

async function fetchMaintenanceStatus(statusUrl, timeoutMs = 2200) {
  const url = normalizeHttpsUrl(statusUrl);
  if (!url) return { configured: false, reachable: false, enabled: false, message: '', updatedAt: null };
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(Math.max(500, Math.min(5000, Number(timeoutMs) || 2200)))
    });
    if (!response.ok) throw new Error(`Maintenance service returned HTTP ${response.status}`);
    const body = await response.json();
    const status = normalizeStatus(body);
    return { configured: true, reachable: true, ...status };
  } catch (error) {
    return { configured: true, reachable: false, enabled: false, message: '', updatedAt: null, error: String(error.message || error).slice(0, 180) };
  }
}

async function setMaintenanceStatus(adminUrl, token, enabled, message, timeoutMs = 5000) {
  const url = normalizeHttpsUrl(adminUrl);
  const secret = String(token || '').trim();
  if (!url) return { ok: false, message: 'Configure maintenanceAdminUrl in update-config.json and deploy the maintenance service first.' };
  if (secret.length < 16 || secret.length > 512) return { ok: false, message: 'Enter the maintenance service admin token.' };
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ enabled: enabled === true, message: String(message || '').trim().slice(0, 240) }),
      redirect: 'error',
      signal: AbortSignal.timeout(Math.max(1000, Math.min(10000, Number(timeoutMs) || 5000)))
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) return { ok: false, message: String(data.message || `Maintenance service returned HTTP ${response.status}`).slice(0, 240) };
    return { ok: true, status: normalizeStatus(data.status || data) };
  } catch (error) {
    return { ok: false, message: String(error.message || error).slice(0, 240) };
  }
}

module.exports = { normalizeHttpsUrl, normalizeStatus, fetchMaintenanceStatus, setMaintenanceStatus };
