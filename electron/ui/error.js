(() => {
  'use strict';
  const params = new URLSearchParams(window.location.search);
  document.getElementById('error-title').textContent = params.get('title') || 'The browser could not start';
  document.getElementById('message').textContent = params.get('message') || 'An unexpected error occurred.';
  document.getElementById('logs').textContent = params.get('logs') || 'Logs folder is unavailable.';
  document.getElementById('restart').addEventListener('click', () => window.betaError.restart());
  document.getElementById('close').addEventListener('click', () => window.betaError.close());
})();
