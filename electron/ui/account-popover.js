'use strict';
const bridge = window.betaAccountPopover;
const $ = (id) => document.getElementById(id);
const card = $('account-card');
function render(data = {}) {
  const theme = data.themeColors && typeof data.themeColors === 'object' ? data.themeColors : {};
  const fallbacks = { accent: '#7d9bc9', background: '#171b21', surface: '#1e242c', surface2: '#272f39', text: '#e8edf3', muted: '#9aa5b2' };
  for (const key of Object.keys(fallbacks)) {
    const color = /^#[0-9a-f]{6}$/i.test(String(theme[key] || '')) ? theme[key] : fallbacks[key];
    document.documentElement.style.setProperty(`--popup-${key}`, color);
  }
  $('account-name').textContent = data.name || 'Veyro Account';
  $('account-email').textContent = data.email || 'Local profile';
  $('account-description').textContent = data.description || 'Add a short description to your Veyro Account profile.';
  $('account-credits').textContent = `${Number(data.credits) || 0} C`;
  $('account-level').textContent = String(Number(data.level) || 1);
  $('avatar').style.background = /^#[0-9a-f]{6}$/i.test(String(data.avatarColor || '')) ? data.avatarColor : '#7d9bc9';
  const image = $('avatar-image');
  const safeDataUrl = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(String(data.avatarDataUrl || '')) && data.avatarDataUrl.length <= 1500000;
  image.hidden = !safeDataUrl;
  image.style.display = safeDataUrl ? 'block' : 'none';
  image.removeAttribute('src');
  $('avatar-initial').hidden = safeDataUrl;
  $('avatar-initial').style.display = safeDataUrl ? 'none' : 'inline';
  if (safeDataUrl) image.src = data.avatarDataUrl;
}
bridge.onData(render);
card.addEventListener('mouseenter', () => bridge.hover(true));
card.addEventListener('mouseleave', () => bridge.hover(false));
$('open-profile').addEventListener('click', () => bridge.openProfile());
window.addEventListener('beforeunload', () => bridge.hover(false));
