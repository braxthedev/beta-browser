'use strict';

// Injected into website frames. A Shadow DOM keeps the controls isolated from
// site styles while pointer detection continues to work with YouTube overlays.
const PICTURE_IN_PICTURE_OVERLAY_SCRIPT = String.raw`(() => {
  const VERSION = 9;
  if (window.__betaBrowserVideoControls?.version === VERSION) return 'video-controls-already-installed';

  const doc = document;
  const videoElements = new Set();
  let activeVideo = null;
  let hideTimer = 0;
  let moveFrame = 0;
  let lastPointer = { x: -1, y: -1 };
  let config = {
    enabled: true, pipEnabled: true, fullscreenEnabled: true,
    buttonColor: '#283449', hoverColor: '#4b6385', shape: 'circle'
  };

  const host = doc.createElement('div');
  host.id = '__beta-browser-video-controls-host';
  host.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;z-index:2147483647!important;pointer-events:none!important;contain:none!important;display:block!important;';
  const root = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = [
    ':host{all:initial!important}',
    '#bar{position:fixed;z-index:2147483647;display:flex;align-items:center;gap:9px;padding:7px;border:1px solid rgba(255,255,255,.2);border-radius:999px;background:rgba(14,18,26,.76);box-shadow:0 10px 34px rgba(0,0,0,.36);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);pointer-events:auto;opacity:0;visibility:hidden;transform:translate(-50%,-12px) scale(.96);transition:opacity .16s ease,transform .18s cubic-bezier(.2,.8,.2,1),visibility .16s ease}',
    '#bar.visible{opacity:1;visibility:visible;transform:translate(-50%,0) scale(1)}',
    'button{all:initial;box-sizing:border-box;width:40px;height:40px;display:grid;place-items:center;cursor:pointer;color:#fff;background:var(--button-bg,#283449);border:1px solid rgba(255,255,255,.16);border-radius:50%;box-shadow:0 3px 12px rgba(0,0,0,.2);pointer-events:auto;transition:background .12s ease,transform .12s ease,border-radius .12s ease}',
    'button:hover{background:var(--button-hover,#4b6385);transform:translateY(-1px)}',
    'button[hidden]{display:none!important}',
    'button:focus-visible{outline:2px solid #fff;outline-offset:3px}',
    'button svg{width:19px;height:19px;display:block;stroke:currentColor;fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}',
    '#bar.shape-rounded button{border-radius:13px}',
    '#bar.shape-square button{border-radius:7px}',
    '#bar.shape-circle button{border-radius:50%}',
    '@media(prefers-reduced-motion:reduce){#bar,button{transition:none!important}}'
  ].join('\n');
  const bar = doc.createElement('div');
  bar.id = 'bar';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Beta Browser video controls');
  const pipButton = doc.createElement('button');
  pipButton.type = 'button';
  pipButton.id = 'pip';
  pipButton.title = 'Picture in Picture';
  pipButton.setAttribute('aria-label', 'Open video in Picture in Picture');
  pipButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"></rect><path d="M13 11h6v5h-6z" fill="currentColor" stroke="none"></path></svg>';
  const fullscreenButton = doc.createElement('button');
  fullscreenButton.type = 'button';
  fullscreenButton.id = 'fullscreen';
  fullscreenButton.title = 'Fullscreen video';
  fullscreenButton.setAttribute('aria-label', 'Show video fullscreen');
  fullscreenButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M3 16v3a2 2 0 0 0 2 2h3"></path></svg>';
  bar.append(pipButton, fullscreenButton);
  root.append(style, bar);
  (doc.documentElement || doc.body).appendChild(host);

  function updateSettings(next) {
    if (!next || typeof next !== 'object') return;
    config = {
      enabled: next.enabled !== false,
      pipEnabled: next.pipEnabled !== false,
      fullscreenEnabled: next.fullscreenEnabled !== false,
      buttonColor: /^#[0-9a-f]{6}$/i.test(String(next.buttonColor || '')) ? next.buttonColor : '#283449',
      hoverColor: /^#[0-9a-f]{6}$/i.test(String(next.hoverColor || '')) ? next.hoverColor : '#4b6385',
      shape: ['circle','rounded','square'].includes(next.shape) ? next.shape : 'circle'
    };
    bar.style.setProperty('--button-bg', config.buttonColor);
    bar.style.setProperty('--button-hover', config.hoverColor);
    bar.classList.remove('shape-circle','shape-rounded','shape-square');
    bar.classList.add('shape-' + config.shape);
    pipButton.hidden = !config.pipEnabled;
    fullscreenButton.hidden = !config.fullscreenEnabled;
    if (!config.enabled || (!config.pipEnabled && !config.fullscreenEnabled)) hide();
  }
  window.__betaBrowserUpdateVideoControls = updateSettings;
  window.__betaBrowserVideoControls = { version: VERSION, updateSettings };

  const observedRoots = new WeakSet();
  function registerVideo(video) {
    if (!(video instanceof HTMLVideoElement)) return;
    videoElements.add(video);
  }
  function observeVideoRoot(rootNode) {
    if (!rootNode || observedRoots.has(rootNode)) return;
    observedRoots.add(rootNode);
    try { observer.observe(rootNode, { childList: true, subtree: true }); } catch (_) { /* A detached shadow root can no longer be observed. */ }
  }
  function scanVideos(node = doc) {
    if (!node) return;
    try {
      if (node instanceof HTMLVideoElement) registerVideo(node);
      if (typeof node.querySelectorAll !== 'function') return;
      node.querySelectorAll('video').forEach(registerVideo);
      // YouTube (including Shorts) and other players often keep their media
      // element inside one or more open shadow roots. Discover and observe
      // those roots so videos added after navigation are also registered.
      node.querySelectorAll('*').forEach((element) => {
        if (!element.shadowRoot) return;
        observeVideoRoot(element.shadowRoot);
        scanVideos(element.shadowRoot);
      });
    } catch (_) { /* The site may detach a frame while scanning. */ }
  }
  function removeVideos(node) {
    if (!node) return;
    try {
      if (node instanceof HTMLVideoElement) videoElements.delete(node);
      if (typeof node.querySelectorAll === 'function') node.querySelectorAll('video').forEach((video) => videoElements.delete(video));
    } catch (_) { /* The site may detach a frame while pruning. */ }
  }
  const observer = new MutationObserver((records) => {
    // Only inspect video elements. Walking every element on media-heavy pages
    // was unnecessarily expensive and caused lag during dynamic player updates.
    for (const record of records) {
      record.addedNodes?.forEach(scanVideos);
      record.removedNodes?.forEach(removeVideos);
    }
  });
  observeVideoRoot(doc.documentElement || doc);
  scanVideos();
  doc.addEventListener('loadedmetadata', (event) => registerVideo(event.target), true);
  doc.addEventListener('play', (event) => { registerVideo(event.target); scanVideos(); if (event.target instanceof HTMLVideoElement) activeVideo = event.target; }, true);
  doc.addEventListener('playing', (event) => { registerVideo(event.target); scanVideos(); if (event.target instanceof HTMLVideoElement) activeVideo = event.target; }, true);
  doc.addEventListener('canplay', (event) => registerVideo(event.target), true);

  function visibleVideo(video) {
    if (!(video instanceof HTMLVideoElement) || !video.isConnected) return false;
    const rect = video.getBoundingClientRect();
    if (rect.width < 48 || rect.height < 32 || rect.bottom <= 0 || rect.right <= 0 || rect.top >= innerHeight || rect.left >= innerWidth) return false;
    const style = getComputedStyle(video);
    return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || 1) > 0.02;
  }
  function findVideoAtPoint(x, y, target, composedPath = []) {
    // Pointer events are often retargeted to a player host when the actual
    // media element lives inside an open shadow root. Inspect the composed
    // path first so YouTube/player wrappers do not hide the video from us.
    const pathVideo = composedPath.find((node) => node instanceof HTMLVideoElement);
    if (pathVideo && visibleVideo(pathVideo)) return pathVideo;
    if (target instanceof HTMLVideoElement && visibleVideo(target)) return target;
    const nearest = target?.closest?.('video');
    if (nearest && visibleVideo(nearest)) return nearest;
    try {
      for (const element of doc.elementsFromPoint?.(x, y) || []) {
        const hit = element instanceof HTMLVideoElement ? element : element?.closest?.('video');
        if (hit && visibleVideo(hit)) return hit;
        let shadowHost = element;
        while (shadowHost?.shadowRoot) {
          const nested = shadowHost.shadowRoot.elementFromPoint?.(x, y);
          const shadowVideo = nested instanceof HTMLVideoElement ? nested : nested?.closest?.('video');
          if (shadowVideo && visibleVideo(shadowVideo)) return shadowVideo;
          shadowHost = nested;
        }
      }
    } catch (_) { /* Fall through to the video registry. */ }
    let candidate = null;
    let candidateScore = -Infinity;
    for (const video of videoElements) {
      if (!video.isConnected) { videoElements.delete(video); continue; }
      const rect = video.getBoundingClientRect();
      if (rect.width < 48 || rect.height < 32) continue;
      if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom && visibleVideo(video)) {
        const area = rect.width * rect.height;
        const playing = !video.paused && !video.ended ? 1 : 0;
        const score = (playing * 1e12) + area;
        if (score > candidateScore) { candidate = video; candidateScore = score; }
      }
    }
    return candidate;
  }
  function hide() {
    clearTimeout(hideTimer);
    hideTimer = 0;
    activeVideo = null;
    bar.classList.remove('visible');
  }
  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      const point = lastPointer;
      const overBar = root.elementFromPoint?.(point.x, point.y) && bar.contains(root.elementFromPoint(point.x, point.y));
      const overVideo = activeVideo && visibleVideo(activeVideo) && (() => {
        const r = activeVideo.getBoundingClientRect();
        return point.x >= r.left && point.x <= r.right && point.y >= r.top && point.y <= r.bottom;
      })();
      if (!overBar && !overVideo) hide();
    }, 190);
  }
  function place(video) {
    if (!visibleVideo(video)) { hide(); return false; }
    const rect = video.getBoundingClientRect();
    const centerX = Math.max(75, Math.min(innerWidth - 75, rect.left + rect.width / 2));
    const top = Math.max(8, Math.min(innerHeight - 58, rect.top + 10));
    bar.style.left = Math.round(centerX) + 'px';
    bar.style.top = Math.round(top) + 'px';
    bar.classList.add('visible');
    return true;
  }
  function show(video) {
    if (!config.enabled || (!config.pipEnabled && !config.fullscreenEnabled) || !visibleVideo(video)) return;
    activeVideo = video;
    clearTimeout(hideTimer);
    hideTimer = 0;
    place(video);
  }
  let pendingPointer = { x: -1, y: -1, target: null, path: [] };
  function onPointerMove(event) {
    const path = event.composedPath?.() || [];
    for (const node of path) { if (node?.shadowRoot) scanVideos(node.shadowRoot); }
    pendingPointer = { x: event.clientX, y: event.clientY, target: event.target, path };
    lastPointer = { x: pendingPointer.x, y: pendingPointer.y };
    if (moveFrame) return;
    moveFrame = requestAnimationFrame(() => {
      moveFrame = 0;
      const point = pendingPointer;
      if (point.path.includes(host) || point.path.includes(bar) || point.path.includes(pipButton) || point.path.includes(fullscreenButton)) { clearTimeout(hideTimer); return; }
      const video = findVideoAtPoint(point.x, point.y, point.target, point.path);
      if (video) show(video); else scheduleHide();
    });
  }
  doc.addEventListener('pointermove', onPointerMove, true);
  doc.addEventListener('pointerdown', (event) => {
    scanVideos();
    const video = findVideoAtPoint(event.clientX, event.clientY, event.target, event.composedPath?.() || []);
    if (video) show(video);
  }, true);
  doc.addEventListener('pointerover', (event) => {
    const video = findVideoAtPoint(event.clientX || lastPointer.x, event.clientY || lastPointer.y, event.target, event.composedPath?.() || []);
    if (video) show(video);
  }, true);
  doc.addEventListener('pointerout', (event) => {
    const path = event.composedPath?.() || [];
    if (path.includes(host)) return;
    scheduleHide();
  }, true);
  bar.addEventListener('pointerenter', () => { clearTimeout(hideTimer); hideTimer = 0; });
  bar.addEventListener('pointerleave', scheduleHide);

  async function openPip() {
    const video = activeVideo;
    if (!video || !video.isConnected) throw new Error('The video is no longer available. Move the pointer over the video and try again.');
    if (typeof video.requestPictureInPicture !== 'function') {
      const presentation = video.webkitSetPresentationMode;
      if (typeof presentation === 'function') { presentation.call(video, 'picture-in-picture'); hide(); return; }
      throw new Error('This player does not expose a Picture-in-Picture video surface. The site may be using DRM, canvas rendering, or a protected embedded player.');
    }
    if (doc.pictureInPictureElement === video) {
      await doc.exitPictureInPicture();
      hide();
      return;
    }
    // Some sites mark their video as PiP-disabled even though Chromium supports
    // native PiP. Only an explicit click on Beta Browser's control overrides it.
    // Call requestPictureInPicture directly in this click handler so Chromium
    // still sees the user's transient activation.
    try {
      if (video.disablePictureInPicture || video.hasAttribute('disablepictureinpicture')) {
        video.disablePictureInPicture = false;
        video.removeAttribute('disablepictureinpicture');
      }
      if (video.readyState < 1 || !video.videoWidth || !video.videoHeight) {
        throw new Error('This YouTube video is still loading. Start playback, wait a moment, then try Picture in Picture again.');
      }
      await video.requestPictureInPicture();
      hide();
    } catch (error) {
      throw new Error(error?.message || 'Picture in Picture could not be opened for this video.');
    }
  }
  async function openFullscreen() {
    const video = activeVideo;
    if (!video || !video.isConnected) throw new Error('The video is no longer available.');
    if (doc.fullscreenElement) {
      await doc.exitFullscreen();
      return;
    }
    const moviePlayer = video.closest?.('#movie_player');
    const candidates = [
      video.closest?.('.html5-video-container'),
      moviePlayer,
      video.closest?.('ytd-player'),
      video,
      video.parentElement
    ].filter(Boolean);
    const youtubeFullscreen = moviePlayer?.querySelector?.('.ytp-fullscreen-button');
    let lastError = null;
    for (const candidate of candidates) {
      if (typeof candidate.requestFullscreen !== 'function') continue;
      try { await candidate.requestFullscreen({ navigationUI: 'hide' }); hide(); return; }
      catch (error) { lastError = error; }
    }
    if (youtubeFullscreen) {
      try { youtubeFullscreen.click(); hide(); return; } catch (error) { lastError = error; }
    }
    throw lastError || new Error('Fullscreen is not supported by this page.');
  }
  pipButton.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); openPip().catch((error) => { pipButton.title = error.message; }); });
  fullscreenButton.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); openFullscreen().catch((error) => { fullscreenButton.title = error.message; }); });
  doc.addEventListener('fullscreenchange', () => {
    if (doc.fullscreenElement && activeVideo) place(activeVideo);
  });
  doc.addEventListener('enterpictureinpicture', (event) => { if (event.target === activeVideo) hide(); }, true);
  doc.addEventListener('leavepictureinpicture', () => { if (activeVideo && visibleVideo(activeVideo)) place(activeVideo); }, true);
  addEventListener('resize', () => { if (activeVideo) place(activeVideo); }, { passive: true });
  addEventListener('scroll', () => { if (activeVideo) place(activeVideo); }, { passive: true, capture: true });
  updateSettings(config);
  return 'picture-in-picture-and-fullscreen-controls-ready';
})()`;

module.exports = { PICTURE_IN_PICTURE_OVERLAY_SCRIPT };
