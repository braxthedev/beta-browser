export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/status') return new Response('Not found', { status: 404 });
    const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
    if (request.method === 'GET') {
      const current = await env.MAINTENANCE_KV.get('status', 'json') || {
        enabled: false,
        message: 'Beta Browser can\'t be opened due to maintenance. Please come back later.',
        updatedAt: null
      };
      return new Response(JSON.stringify(current), { headers });
    }
    if (request.method !== 'POST') return new Response(JSON.stringify({ ok: false, message: 'Method not allowed.' }), { status: 405, headers });
    const auth = request.headers.get('authorization') || '';
    const supplied = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!env.ADMIN_TOKEN || supplied.length !== env.ADMIN_TOKEN.length || supplied !== env.ADMIN_TOKEN) {
      return new Response(JSON.stringify({ ok: false, message: 'Unauthorized.' }), { status: 401, headers });
    }
    let body;
    try { body = await request.json(); } catch { return new Response(JSON.stringify({ ok: false, message: 'Invalid JSON.' }), { status: 400, headers }); }
    const status = {
      enabled: body.enabled === true,
      message: String(body.message || 'Beta Browser can\'t be opened due to maintenance. Please come back later.').replace(/[\u0000-\u001f]/g, ' ').slice(0, 240),
      updatedAt: new Date().toISOString()
    };
    await env.MAINTENANCE_KV.put('status', JSON.stringify(status));
    return new Response(JSON.stringify({ ok: true, status }), { headers });
  }
};
