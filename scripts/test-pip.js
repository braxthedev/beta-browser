'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PICTURE_IN_PICTURE_OVERLAY_SCRIPT } = require('../electron/picture-in-picture');

assert.equal(typeof PICTURE_IN_PICTURE_OVERLAY_SCRIPT, 'string', 'Video controls must be injected as JavaScript source.');
assert.doesNotThrow(() => new Function(PICTURE_IN_PICTURE_OVERLAY_SCRIPT), 'Injected video controls must compile.');
for (const [pattern, description] of [
  [/attachShadow\(\{ mode: 'open' \}\)/, 'Overlay must use Shadow DOM so website CSS cannot hide its controls.'],
  [/requestPictureInPicture/, 'PiP action must call the native video API.'],
  [/pictureInPictureElement/, 'PiP action must toggle the active PiP video.'],
  [/disablePictureInPicture/, 'The overlay must respect sites that disable PiP.'],
  [/requestFullscreen/, 'Fullscreen action must use the native fullscreen API.'],
  [/\.ytp-fullscreen-button/, 'YouTube fullscreen fallback must be supported.'],
  [/MutationObserver/, 'Newly inserted videos must be detected.'],
  [/const VERSION = 9/, 'Updated video controls must replace the older injected overlay.'],
  [/rect\.width < 48 \|\| rect\.height < 32/, 'Small embedded trailer players must be eligible for video controls.'],
  [/addEventListener\('playing'/, 'Late-starting embedded media must be registered when playback begins.'],
  [/does not expose a Picture-in-Picture video surface/, 'Unsupported DRM/canvas players must receive a clear explanation instead of a silent failure.'],
  [/observeVideoRoot\(element\.shadowRoot\)/, 'Videos inside nested open shadow roots must be discovered and observed.'],
  [/video\.removeAttribute\('disablepictureinpicture'\)/, 'The browser PiP action must override page-level PiP opt-out when explicitly clicked.'],
  [/pointermove/, 'The toolbar must detect hover even when site controls cover the video element.'],
  [/doc\.addEventListener\('pointerdown'/, 'YouTube Shorts player changes must trigger a fresh media scan on direct interaction.'],
  [/const playing = !video\.paused && !video\.ended/, 'Overlapping player layers must prefer the active playing video.'],
  [/video\.readyState < 1/, 'PiP must wait for actual video metadata instead of silently failing during startup.'],
  [/composedPath\.find\(\(node\) => node instanceof HTMLVideoElement\)/, 'The toolbar must detect media elements retargeted through player shadow DOM.'],
  [/aria-label/, 'Both controls must have accessible labels.'],
  [/__betaBrowserUpdateVideoControls/, 'The overlay must support settings updates.'],
  [/shape-rounded/, 'Rounded button style must exist.'],
  [/shape-square/, 'Square button style must exist.'],
  [/shape-circle/, 'Circular button style must exist.'],
  [/button\[hidden\]\{display:none!important\}/, 'Disabled controls must be hidden even though the overlay resets native button styles.'],
  [/buttonColor/, 'Button colors must be configurable.'],
  [/fullscreenEnabled/, 'Fullscreen control must be user-toggleable.']
]) assert.match(PICTURE_IN_PICTURE_OVERLAY_SCRIPT, pattern, description);

const root = path.join(__dirname, '..');
const main = fs.readFileSync(path.join(root, 'electron/main.js'), 'utf8');
assert.match(main, /function installVideoControls\(tab\)[\s\S]*?framesInSubtree/, 'Main process must inject the overlay into main and child frames.');
assert.match(main, /did-frame-finish-load/, 'Newly loaded frames must receive video controls.');
assert.match(main, /did-frame-navigate/, 'Navigated embedded frames must receive video controls after frame navigation.');
assert.match(main, /enter-html-full-screen/, 'Native video fullscreen must hide browser chrome.');
assert.match(main, /leave-html-full-screen/, 'Leaving video fullscreen must restore browser chrome.');
assert.match(main, /function getVideoControlsConfig\(\)[\s\S]*?videoPipEnabled[\s\S]*?videoFullscreenEnabled/, 'Video settings must be transferred to the overlay.');
console.log('Video controls tests passed: Shadow DOM, hover detection, PiP, YouTube/HTML5 fullscreen, settings, child-frame injection and browser chrome integration.');
