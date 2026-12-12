(() => {
  const $ = (id) => document.getElementById(id);
  let current = null;
  function render(status) {
    current = status || {};
    $('message').textContent = current.message || 'Beta Browser can\'t be opened right now due to maintenance. Please come back later.';
    const scope = current.localEnabled && current.remoteEnabled ? 'Local and global maintenance active' : current.localEnabled ? 'Maintenance active on this PC only' : 'Global maintenance active';
    $('scope').textContent = scope;
    $('local-unlock').classList.toggle('visible', current.localEnabled === true);
    $('global-unlock').classList.toggle('visible', current.remoteEnabled === true && current.remoteConfigured === true);
  }
  async function refresh() {
    $('check').disabled = true;
    $('check').textContent = 'Checking…';
    try {
      const status = await window.betaMaintenance.refresh();
      render(status);
      if (!status?.active) $('message').textContent = 'Maintenance has ended. Restarting Beta Browser…';
    } catch (error) { $('error').textContent = error.message || 'Could not check maintenance status.'; }
    finally { $('check').disabled = false; $('check').textContent = 'Check again'; }
  }
  $('check').addEventListener('click', refresh);
  $('restart').addEventListener('click', () => window.betaMaintenance.restart());
  $('close').addEventListener('click', () => window.betaMaintenance.close());
  $('disable-global').addEventListener('click', async () => {
    $('global-error').textContent = '';
    const button = $('disable-global'); button.disabled = true;
    try {
      const result = await window.betaMaintenance.disableGlobal($('global-token').value);
      if (!result?.ok) $('global-error').textContent = result?.message || 'Could not disable worldwide maintenance.';
    } catch (error) { $('global-error').textContent = error.message || 'Could not contact the maintenance service.'; }
    finally { button.disabled = false; }
  });
  $('disable-local').addEventListener('click', async () => {
    $('error').textContent = '';
    const result = await window.betaMaintenance.disableLocal($('admin-code').value);
    if (!result?.ok) { $('error').textContent = result?.message || 'Could not disable local maintenance.'; return; }
  });
  window.betaMaintenance.getStatus().then(render).catch((error) => { $('message').textContent = error.message || 'Maintenance status unavailable.'; });
  window.betaMaintenance.onStatus(render);
})();
