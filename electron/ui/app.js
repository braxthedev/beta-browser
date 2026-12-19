'use strict';

const api = window.betaBrowser;
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

let appState = null;
const chromeOverlayReasons = new Set();
function setChromeOverlay(reason, open) {
  if (open) chromeOverlayReasons.add(reason);
  else chromeOverlayReasons.delete(reason);
  api.setChromeOverlayOpen(chromeOverlayReasons.size > 0);
}
function renderUpdateWelcome(notice) {
  const layer = $('#update-welcome-layer');
  if (!layer) return;
  if (!notice || !notice.to) {
    // Continue fades the dialog before releasing the page view. Keep it above
    // the native webpage surface during that short transition.
    if (layer.classList.contains('is-visible')) return;
    layer.classList.add('hidden');
    setChromeOverlay('update-welcome', false);
    return;
  }
  setChromeOverlay('update-welcome', true);
  $('#update-welcome-from').textContent = notice.from ? `v${notice.from}` : 'Previous version';
  $('#update-welcome-to').textContent = `v${notice.to}`;
  $('#update-welcome-copy').textContent = `Veyro ${notice.to} is installed. Your tabs, profile and settings are ready.`;
  layer.classList.remove('hidden');
  requestAnimationFrame(() => layer.classList.add('is-visible'));
}


let activePanel = null;
let draggedTabId = null;
let toastTimer = null;
let updatePromptVersion = '';
let dismissedUpdateVersion = '';
let updateDownloadStarted = false;
function showUpdatePrompt(entry) {
  if (!entry || !['available', 'downloading', 'downloaded'].includes(entry.type)) return;
  const layer = $('#update-prompt-layer');
  if (!layer) return;
  updatePromptVersion = String(entry.version || '').trim();
  if (entry.type === 'available' && dismissedUpdateVersion === updatePromptVersion) return;
  if (entry.type === 'available' && updateDownloadStarted) return;
  const ready = entry.type === 'downloaded' || appState?.updateDownloaded === true;
  const downloading = entry.type === 'downloading' || updateDownloadStarted;
  $('#update-prompt-status').textContent = ready ? 'READY TO INSTALL' : downloading ? 'DOWNLOADING UPDATE' : 'UPDATE AVAILABLE';
  $('#update-prompt-title').textContent = ready
    ? `Veyro ${updatePromptVersion || ''} is ready.`.trim()
    : `Veyro ${updatePromptVersion || 'has a new version'} is available.`;
  $('#update-prompt-copy').textContent = ready
    ? 'The update is downloaded. Restart Veyro to install it automatically.'
    : downloading ? 'Downloading quietly in the background. You can keep browsing.' : 'Download this update in the background. Veyro will stay open while it downloads.';
  $('#update-prompt-progress').classList.toggle('hidden', ready || !downloading);
  $('#update-prompt-download').classList.toggle('hidden', ready || downloading);
  $('#update-prompt-install').classList.toggle('hidden', !ready);
  if (ready) $('#update-prompt-progress-fill').style.width = '100%';
  layer.classList.remove('hidden');
  setChromeOverlay('update-prompt', true);
}
function hideUpdatePrompt() {
  if (updatePromptVersion && !appState?.updateDownloaded) dismissedUpdateVersion = updatePromptVersion;
  $('#update-prompt-layer')?.classList.add('hidden');
  setChromeOverlay('update-prompt', false);
}

let updateProgress = null;
let currentFind = '';
let adminUnlocked = false;
let adminInfo = null;
let shopFilter = 'all';
let shopSearch = '';
let shopSort = 'featured';
let settingsExpanded = false;
let quickAccessExpanded = true;
let speedTestRunning = false;
let speedTestProgress = null;
let pendingProfileAvatarDataUrl = null;
const PRELOADED_PROFILE_AVATARS = {"avatar1":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAADtElEQVR4nO2cPW4UQRCFy4gz4IMAkQNEys8RyBASSBwAyTmxhQQSIuMI/KQWMVzEXMIEaNB6mZ2dn+qqV/3eF9krbU93va9renalPTk7v7g2Qcut7AmIXCQAORKAHAlAjgQgRwKQIwHIuZ09gSh+f/2y+D13njxtMBMsuhVgTeDHxuhRiK4E8Ah97vi9yFBegNahz7luZRnKCpAV/BjDXCqKUPIpACn8XVDnNUWpDlChwNW6QZkOUCH8XarMF74DVCnkGBW6AXQHqBz+LsjrgBUAuWhrQF0PpACoxdoK4rrgBEAskido64MSAK04rUBaJ4wASEWJAGW9EAKgFCMahHVDCCDySBcAYRdkkr3+VAGyF49CZh3SO4DIJU0A7f6bZNVDHYCcFAG0+8fJqIs6ADnhAmj3TxNdH3UAckIF0O6fR2Sd1AHIkQDkhAmg9r+MqHqpA5AjAciRAORIAHJCBNABcB0RdVMHIEcCkCMByJEA5EgAcqB/H+DXh+fZU3Dj3stP2VMYRR2AHAlAjgQgB/oMsIT7r97d+P/n+9clrxFNFx1gP5hDr6FfI4PyAkyF4BVQxDWyKC+A2IYEIEcCkFNegKmTuNcpPeIaWZQXwGw8BO9gIq6RQTefA0SE0UPg+3TRAcR6JAA5EoAcCUCOBCBHApAjAciRAORIAHIkADkSgJxuvgsY+Pj287+/X7x5VmbsLE7Ozi+usydhZvb98anbWC2CajHmo29XLuNsAeYW0KoYu8FljrEPQvhmQB1gwKsTjIW2dOd6jDEGSvhmgAKYtZXA7HiIa983B6TwzUAFMGsvwVJ6DN8MWACzdgfDJfR04BsDWgAzXwkGjsng/YiHGr5ZAQHM2kgQBXL4ZkCPgVOgF/EQFeZd5pPAoZgVukGF4AegBbi6/PHfa3cvEybiwOnDB9lTGAVKgLHAe2F/bShCpAvQc+hT7K47U4Y0AViDH2OoRYYI4QIo+MNkiBD6GKjw5xFZpzABFP4yourV/Bag4NcTcUto2gEUvg8t69hMAIXvS6t6NhFA4behRV1LfBkk2uEugHZ/W7zr6yqAwo/Bs85uAij8WLzqrTMAOS4CaPfn4FF3dQByNgug3Z/L1vqrA5AjAcjZJIDaPwZbclAHIEcCkCMByFktgO7/WKzNQx2AHAlAjgQgRwKQIwHIkQDkSAByJAA5EoCc1QKg/MKF+MvaPNQByJEA5EgAcjYJoHMABltyUAcgRwKQs1kA3QZy2Vp/dQByXARQF8jBo+5/AGMuTUehfFgPAAAAAElFTkSuQmCC","avatar2":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAADrUlEQVR4nO2cMW4UQRBFy4hjcAyESJEIDSK1Fq5BiCxCruAQkFMEDpFIEeIY3MMEaNB61Z7dmamu+tX/v8heaXu667+u6dmV9uxyd3VrgpYH2RMQuUgAciQAORKAHAlAjgQgRwKQ8zB7AlHc/Pq4+D3nT950mAkWwwqwJvBjY4woxFACeIR+6vijyFBegN6hn3LdyjKUFSAr+BbTXCqKUPIpACn8fVDnNUepDlChwNW6QZkOUCH8farMF74DVClkiwrdALoDVA5/H+R1wAqAXLQ1oK4HUgDUYm0FcV1wAiAWyRO09UEJgFacXiCtE0YApKJEgLJeCAFQihENwrohBBB5pAuAsAsyyV5/qgDZi0chsw7pHUDkkiaAdv9dsuqhDkBOigDa/W0y6qIOQE64ANr980TXRx2AnFABtPtPI7JO6gDkSABywgRQ+19GVL3UAciRAORIAHIkADkhAugAuI6IuqkDkCMByJEA5EgAciQAOdC/D/D5/bPsKbixe/cjewpN1AHIkQDkSAByoM8AS3jx4fud/7+9fV7yGtEM0QEOg7nvNfRrZFBegLkQvAKKuEYW5QUQ25AA5EgAcsoLMHcS9zqlR1wji/ICmLVD8A4m4hoZDPM5QEQYIwR+yBAdQKxHApAjAciRAORIAHIkADkSgBwJQI4EIEcCkCMByBnmu4CJr9e////98uJxmbGzOLvcXd1mT8LM7OL8j9tYPYLqMeb1zSOXcbYAcwvoVYz94DLHOAQhfDOgDjDh1QlaoS3duR5jtEAJ3wxQALO+EpgdD3Ht+04BKXwzUAHM+kuwlBHDNwMWwKzfwXAJIx34WkALYOYrwcQxGbwf8VDDNysggFkfCaJADt8M6DFwDvQi3keFeZf5JHAqZoVuUCH4CWgBvvz81HgtYSIOvHr6OnsKTaAEaAU+CodrQxEiXYCRQ59jf92ZMqQJwBp8i6kWGSKEC6Dg7ydDhNDHQIV/GpF1ChNA4S8jql7dbwEKfj0Rt4SuHUDh+9Czjt0EUPi+9KpnFwEUfh961LXEl0GiH+4CaPf3xbu+rgIo/Bg86+wmgMKPxaveOgOQ4yKAdn8OHnVXByBnswDa/blsrb86ADkSgJxNAqj9Y7AlB3UAciQAORKAnNUC6P6Pxdo81AHIkQDkSAByJAA5EoAcCUCOBCBHApAjAchZLQDKL1yIf6zNQx2AHAlAjgQgZ5MAOgdgsCUHdQByJAA5mwXQbSCXrfVXByDHRQB1gRw86v4Xd6s/NzbUf5QAAAAASUVORK5CYII=","avatar3":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAADtElEQVR4nO2cPY4TQRCFaxH34AKQI6RNkSBB2owEYgIHwB02AwICYkiISUAiRULkcAFOsgRokNe0f2amuupVv/dFu5bc013v65oeW/LZxeXmygQtN7InIHKRAORIAHIkADkSgBwJQI4EIOdm9gSi+P3x6+z33Hp8v8NMsBhWgCWBHxtjRCGGEsAj9FPHH0WG8gL0Dv2U61aWoawAWcG3mOZSUYSSTwFI4W+DOq9DlOoAFQpcrRuU6QAVwt+mynzhO0CVQrao0A2gO0Dl8LdBXgesAMhFWwLqeiAFQC3WWhDXBScAYpE8QVsflABoxekF0jphBEAqSgQo64UQAKUY0SCsG0IAkUe6AAi7IJPs9acKkL14FDLrkN4BRC5pAmj3XyerHuoA5KQIoN3fJqMu6gDkhAug3X+Y6PqoA5ATKoB2/2lE1kkdgBwJQE6YAGr/84iqlzoAORKAHAlAjgQgJ0QAHQCXEVE3dQByJAA5EoAcCUCOBCAH+vcBPr99mT0FNx5uXmVPoYk6ADkSgBwJQA70GWAO58/fX/v/25unJa8RzRAdYDeYfa+hXyOD8gIcCsEroIhrZFFeALEOCUCOBCCnvACHTuJep/SIa2RRXgCzdgjewURcI4NhPgeICGOEwHcZogOI5UgAciQAORKAHAlAjgQgRwKQIwHIkQDkSAByJAA5w3wXMPHh9ad/fz958ajM2FmcXVxurrInYWb27t4dt7F6BNVjzGfff7qMswaYW0CvYmwHlznGLgjhmwF1gAmvTtAKbe7O9RijBUr4ZoACmPWVwOx4iEvfdwpI4ZuBCmDWX4K5jBi+GbAAZv0OhnMY6cDXAloAM18JJo7J4P2Ihxq+WQEBzPpIEAVy+GZAj4GHQC/iPirMu8wngVMxK3SDCsFPQAvw68uP/147b7xWgdsP7mZPoQmUAK3AR2F3bShCpAswcuiH2F53pgxpArAG32KqRYYI4QIo+P1kiBD6GKjwTyOyTmECKPx5RNWr+y1AwS8n4pbQtQMofB961rGbAArfl1717CKAwu9Dj7qW+DJI9MNdAO3+vnjX11UAhR+DZ53dBFD4sXjVW2cAclwE0O7PwaPu6gDkrBZAuz+XtfVXByBHApCzSgC1fwzW5KAOQI4EIEcCkLNYAN3/sViahzoAORKAHAlAjgQgRwKQIwHIkQDkSAByJAA5iwVA+YUL8ZeleagDkCMByJEA5KwSQOcADNbkoA5AjgQgZ7UAug3ksrb+6gDkuAigLpCDR93/AOWBSlXXP3OqAAAAAElFTkSuQmCC","avatar4":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAADtElEQVR4nO2cvYpUQRCFa8XnMPYBzBfBQDAQNjQxE2VzEYwF8QUUMxPzCRYMBNncBzD2RdZArsyOPT/33uqqU33OF+0OTN/uOl/X7TsDc7a5vLgxQcud7AmIXCQAORKAHAlAjgQgRwKQIwHIuZs9gSjeXP+e/Z735/c6zASLYQVYEvixMUYUYigBPEI/dfxRZCgvQO/QT7luZRnKCpAVfItpLhVFKPkUgBT+NqjzOkSpDlChwNW6QZkOUCH8barMF74DVClkiwrdALoDVA5/G+R1wAqAXLQloK4HUgDUYq0FcV1wAiAWyRO09UEJgFacXiCtE0YApKJEgLJeCAFQihENwrohBBB5pAuAsAsyyV5/qgDZi0chsw7pHUDkkiaAdv9tsuqhDkBOigDa/W0y6qIOQE64ANr9h4mujzoAOaECaPefRmSd1AHIkQDkhAmg9j+PqHqpA5AjAciRAORIAHJCBNABcBkRdVMHIEcCkCMByJEA5EgAcqB/H+D7hxfZU3Dj0evP2VNoog5AjgQgRwKQA30GmMPDt19u/f/j3fOS14hmiA6wG8y+19CvkUF5AQ6F4BVQxDWyKC+AWIcEIEcCkFNegEMnca9TesQ1sigvgFk7BO9gIq6RwTCfA0SEMULguwzRAcRyJAA5EoAcCUCOBCBHApAjAciRAORIAHIkADkSgJxhvguY+Ppp8+/vZy+flhk7i7PN5cVN9iTMzB48eew2Vo+geoz58+qbyzhrgLkF9CrGdnCZY+yCEL4ZUAeY8OoErdDm7lyPMVqghG8GKIBZXwnMjoe49H2ngBS+GagAZv0lmMuI4ZsBC2DW72A4h5EOfC2gBTDzlWDimAzej3io4ZsVEMCsjwRRIIdvBvQYeAj0Iu6jwrzLfBI4FbNCN6gQ/AS0AB+vf/3/Yuu1Arw6v589hSZQAjQDH4TdtaEIkS7AyKEfYnvdmTKkCcAafIupFhkihAug4PeTIULoY6DCP43IOoUJoPDnEVWv7rcABb+ciFtC1w6g8H3oWcduAih8X3rVs4sACr8PPepa4ssg0Q93AbT7++JdX1cBFH4MnnV2E0Dhx+JVb50ByHERQLs/B4+6qwOQs1oA7f5c1tZfHYAcCUDOKgHU/jFYk4M6ADkSgBwJQM5iAXT/x2JpHuoA5EgAciQAORKAHAlAjgQgRwKQIwHIkQDkLBYA5RcuxF+W5qEOQI4EIEcCkLNKAJ0DMFiTgzoAORKAnNUC6DaQy9r6qwOQ4yKAukAOHnX/A9+CQ5ZP/ShtAAAAAElFTkSuQmCC","avatar5":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAADuklEQVR4nO2cPW4UQRCFy4irICIkOAAkBCSkjpAzCJGMxDGQCAghc+IDkDhwAgcAiQhxGBOgQev17Oz8VFe96ve+aLXS9nTX+7qmZ1fak9PzyxsTtNzLnoDIRQKQIwHIkQDkSAByJAA5EoCc+9kTiOL310+LP/Pw5dsGM8GiWwHWBH5sjB6F6EoAj9Dnjt+LDOUFaB36nOtWlqGsAFnBjzHMpaIIJZ8CkMLfBXVeU5TqABUKXK0blOkAFcLfpcp84TtAlUKOUaEbQHeAyuHvgrwOWAGQi7YG1PVACoBarK0grgtOAMQieYK2PigB0IrTCqR1wgiAVJQIUNYLIQBKMaJBWDeEACKPdAEQdkEm2etPFSB78Shk1iG9A4hc0gTQ7r9NVj3UAchJEUC7f5yMuqgDkBMugHb/NNH1UQcgJ1QA7f55RNZJHYAcCUBOmABq/8uIqpc6ADkSgBwJQI4EICdEAB0A1xFRN3UAciQAORKAHAlAjgQgB/r/AT6/e5o9BTfefPyePYVR1AHIkQDkSAByoM8ASzj7cvsee/Ha//wQcY1ouugA+8Eceg/9GhmUF2AqBK+AIq6RRXkBxDYkADkSgJzyAkydxL1O6RHXyKK8AGbjIXgHE3GNDLr5HiAijB4C36eLDiDWIwHIkQDkSAByJAA5EoAcCUCOBCBHApAjAciRAOR081vAwLerX/9fP3vxqMzYWZycnl/eZE/CzOz9g59uY7UIqsWYH/48dhlnCzC3gFbF2A0uc4x9EMI3A+oAA16dYCy0pTvXY4wxUMI3AxTArK0EZsdDXPu5OSCFbwYqgFl7CZbSY/hmwAKYtTsYLqGnA98Y0AKY+UowcEwG70c81PDNCghg1kaCKJDDNwN6DJwCvYiHqDDvMt8EDsWs0A0qBD8ALcCP64s77726TpjIYu6eMZ48P0uYx3GgBBgLvBf214YiRLoAPYc+xe66M2VIE4A1+DGGWmSIEC6Agj9Mhgihj4EKfx6RdQoTQOEvI6pezW8BCn49EbeEph1A4fvQso7NBFD4vrSqZxMBFH4bWtS1xI9Boh3uAmj3t8W7vq4CKPwYPOvsJoDCj8Wr3joDkOMigHZ/Dh51VwcgZ7MA2v25bK2/OgA5EoCcTQKo/WOwJQd1AHIkADkSgJzVAuj+j8XaPNQByJEA5EgAciQAORKAHAlAjgQgRwKQIwHIWS0Ayj9ciH+szUMdgBwJQI4EIGeTADoHYLAlB3UAciQAOZsF0G0gl631Vwcgx0UAdYEcPOr+F39QQWkOU2aCAAAAAElFTkSuQmCC"};

let removeProfileAvatar = false;

const betaExploreSteps = [
  { title: 'Welcome to Veyro', copy: 'This short tour introduces the main areas and the settings that help you make the browser yours.', tip: 'Use Next to continue. Skip tour is always available.', panel: null },
  { title: 'Rewards and progress', copy: 'Rewards is where you can see your level, XP and available browser rewards.', tip: 'Select Rewards in the left sidebar whenever you want to check progress.', panel: 'rewards' },
  { title: 'Your rewards overview', copy: 'The rewards page explains your current progress and the ways to earn more XP.', tip: 'Check the descriptions before claiming a reward.', panel: 'rewards' },
  { title: 'Beta Shop', copy: 'Browse themes, appearance packs and other supported browser add-ons in one place.', tip: 'Use the category and search controls to narrow the list.', panel: 'shop' },
  { title: 'Your library', copy: 'Items you add to the library can be reviewed from the Shop page.', tip: 'Installed items and available items are shown separately.', panel: 'shop' },
  { title: 'Browser tools', copy: 'Open built-in tools such as speed test and offline utilities here.', tip: 'Only use tools when you need them; they do not need setup.', panel: 'tools' },
  { title: 'Quick access', copy: 'Your quick access area keeps frequently used pages close by.', tip: 'You can collapse this section to make more room.', panel: null },
  { title: 'Settings, made clearer', copy: 'Settings contains browser behavior, appearance, privacy and update preferences.', tip: 'The settings page is grouped into named sections with short explanations.', panel: 'settings' },
  { title: 'General settings', copy: 'Choose what happens when the browser starts and how tabs are restored.', tip: 'Restore previous tabs is useful if you regularly continue where you left off.', panel: 'settings', focus: 'general' },
  { title: 'Appearance', copy: 'Change the browser theme, interface font, button shape and sidebar sizing.', tip: 'Try a theme first; you can always switch back.', panel: 'mods' },
  { title: 'Home page', copy: 'Personalize the new tab page with a background, greeting and useful widgets.', tip: 'Large media backgrounds may use more memory.', panel: 'settings', focus: 'home' },
  { title: 'Bookmarks', copy: 'Save useful pages and choose how your bookmarks are arranged.', tip: 'The bookmarks bar can be switched on or off in Settings.', panel: 'bookmarks' },
  { title: 'Privacy controls', copy: 'Review site permissions for notifications, camera, microphone and location.', tip: 'Allow access only for sites you trust.', panel: 'settings', focus: 'privacy' },
  { title: 'Video and playback', copy: 'Find video-related browser preferences and picture-in-picture options.', tip: 'Picture-in-picture availability can depend on the website.', panel: 'settings', focus: 'video' },
  { title: 'Workspaces', copy: 'Keep different groups of tabs organized for separate tasks.', tip: 'A workspace helps keep unrelated browsing apart.', panel: 'workspaces' },
  { title: 'Extensions', copy: 'Review supported extensions and add-ons installed in this browser.', tip: 'Only install add-ons from sources you trust.', panel: 'extensions' },
  { title: 'Downloads', copy: 'Find files you have downloaded and open their containing folder.', tip: 'Check file names and sources before opening downloads.', panel: 'downloads' },
  { title: 'History', copy: 'Review recently visited pages stored in this browser profile.', tip: 'History controls are available from the History section.', panel: 'history' },
  { title: 'Your Veyro Account profile', copy: 'Your profile page contains the display name and profile details currently saved in this browser.', tip: 'This build labels local profile data clearly; it is not an online synced account.', panel: 'profile' },
  { title: 'Updates', copy: 'Check the installed version and review update settings.', tip: 'Keep automatic update checks enabled to hear about new releases.', panel: 'updates' },
  { title: 'Quick commands', copy: 'The command bar can open browser sections and run shortcuts without searching through menus.', tip: 'Try /help or /settings from the command bar.', panel: null },
  { title: 'You are ready to explore', copy: 'That is the tour. You can revisit Veyro Explore any time from the Help area in Settings.', tip: 'Enjoy making Veyro your own.', panel: null }
];
const betaExploreVoices = [
  "Hey! I'm Bit. I'll show you around Veyro, one easy step at a time.",
  "Rewards live here. Tap this when you want to check your XP, level and credits.",
  "This page is your progress board. Have a look around; there's no rush.",
  "Welcome to the Shop! This is where you can browse ways to change your browser.",
  "Anything you add can be found in your library, so you don't have to hunt for it.",
  "Need a handy extra? The Tools section keeps useful browser utilities together.",
  "Quick access is your little shortcut shelf. Keep the pages you use most nearby.",
  "Settings is organised into sections, so you can find things without guessing.",
  "Start with General. These choices control the everyday behaviour of your browser.",
  "This is where the browser gets its personality: themes, colours and other details.",
  "Make the Home page feel like yours. You can change its look whenever you like.",
  "Save a page you like and you'll be able to find it again in Bookmarks.",
  "A quick privacy check is always worth it. Only allow site access when you trust it.",
  "For videos, these settings help you control playback and picture-in-picture.",
  "Workspaces help keep different projects and groups of tabs tidy.",
  "Extensions can add features. Stick to add-ons you recognise and trust.",
  "Your downloads are collected here. Check the source before opening a file.",
  "History helps you find a page you visited earlier.",
  "Your profile details are shown here. In this build, profile data stays on this device.",
  "This page shows your version and update options.",
  "Quick commands are shortcuts for people who like using the keyboard.",
  "That's the tour! You're all set. You can replay this guide from Settings whenever you need me."
];
let betaExploreIndex = 0;
function positionBetaExploreCard() {
  const card = $('.beta-explore-dialog');
  if (!card) return;
  card.classList.remove('beta-explore-shift-left', 'beta-explore-shift-top');
  const target = $('.beta-explore-highlight');
  if (!target) return;
  const targetRect = target.getBoundingClientRect();
  const cardRect = card.getBoundingClientRect();
  const overlaps = !(cardRect.right < targetRect.left || cardRect.left > targetRect.right || cardRect.bottom < targetRect.top || cardRect.top > targetRect.bottom);
  if (!overlaps) return;
  if (targetRect.left > window.innerWidth * 0.52) card.classList.add('beta-explore-shift-left');
  else if (targetRect.top > window.innerHeight * 0.52) card.classList.add('beta-explore-shift-top');
  else card.classList.add('beta-explore-shift-left');
}
window.addEventListener('resize', () => {
  if (!$('#beta-explore-layer')?.classList.contains('hidden')) positionBetaExploreCard();
});
function showBetaExplore(index = 0) {
  betaExploreIndex = Math.max(0, Math.min(betaExploreSteps.length - 1, index));
  const step = betaExploreSteps[betaExploreIndex];
  if (step.panel && step.panel !== activePanel) openPanel(step.panel);
  const layer = $('#beta-explore-layer');
  layer.classList.remove('hidden');
  $('#beta-explore-progress').textContent = `${betaExploreIndex + 1} / ${betaExploreSteps.length}`;
  $('#beta-explore-progress-fill').style.width = `${((betaExploreIndex + 1) / betaExploreSteps.length) * 100}%`;
  $('#beta-explore-kicker').textContent = `VEYRO EXPLORE · STEP ${betaExploreIndex + 1}`;
  $('#beta-explore-title').textContent = step.title;
  $('#beta-explore-copy').textContent = step.copy;
  $('#beta-explore-voice').textContent = betaExploreVoices[betaExploreIndex] || "I'm Bit. Let's take a look around.";
  $('#beta-explore-tip').textContent = step.tip;
  $('#beta-explore-back').disabled = betaExploreIndex === 0;
  $('#beta-explore-next').innerHTML = betaExploreIndex === betaExploreSteps.length - 1 ? 'Finish <span aria-hidden="true">✓</span>' : 'Next <span aria-hidden="true">→</span>';
  document.querySelectorAll('.beta-explore-highlight').forEach((node) => node.classList.remove('beta-explore-highlight'));
  const selector = step.panel === 'rewards' ? '[data-panel="rewards"]' : step.panel === 'shop' ? '[data-panel="shop"]' : step.panel === 'tools' ? '[data-panel="tools"]' : step.panel === 'settings' ? '#settings-toggle' : step.panel === 'mods' ? '[data-panel="mods"]' : step.panel === 'workspaces' ? '[data-panel="workspaces"]' : step.panel === 'extensions' ? '[data-panel="extensions"]' : step.panel === 'downloads' ? '[data-panel="downloads"]' : step.panel === 'history' ? '[data-panel="history"]' : step.panel === 'profile' ? '#beta-account-button' : step.panel === 'updates' ? '[data-panel="updates"]' : null;
  if (selector) document.querySelector(selector)?.classList.add('beta-explore-highlight');
  positionBetaExploreCard();
  if (step.focus && step.panel === 'settings') setTimeout(() => document.querySelector(`[data-settings-jump="${step.focus}"]`)?.click(), 180);
}
function closeBetaExplore(completed = false) {
  $('#beta-explore-layer')?.classList.add('hidden');
  document.querySelectorAll('.beta-explore-highlight').forEach((node) => node.classList.remove('beta-explore-highlight'));
  $('#beta-explore-dialog')?.classList.remove('beta-explore-shift-left', 'beta-explore-shift-top');
  try { localStorage.setItem('betaExploreSeen', '1'); } catch { }
  if (completed) toast('Veyro Explore complete. You can revisit it from Settings.', 'success');
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function formatDate(value) {
  try { return new Date(value).toLocaleString(); } catch { return ''; }
}

function formatBytes(bytes) {
  const amount = Number(bytes) || 0;
  if (amount < 1024) return `${amount} B`;
  if (amount < 1024 * 1024) return `${(amount / 1024).toFixed(1)} KB`;
  if (amount < 1024 * 1024 * 1024) return `${(amount / 1024 / 1024).toFixed(1)} MB`;
  return `${(amount / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function toast(message, kind = 'info') {
  const region = $('#toast-region');
  const item = document.createElement('div');
  item.className = `toast ${kind}`;
  item.textContent = message;
  region.appendChild(item);
  setTimeout(() => item.remove(), 3700);
}

let activeConfirmation = null;

function confirmAction(title, message, options = {}) {
  const layer = $('#confirm-layer');
  const titleNode = $('#confirm-title');
  const messageNode = $('#confirm-message');
  const accept = $('#confirm-accept');
  const cancel = $('#confirm-cancel');
  if (!layer || !titleNode || !messageNode || !accept || !cancel) {
    toast('The confirmation window could not be opened. No action was performed.', 'error');
    return Promise.resolve(false);
  }

  if (activeConfirmation) activeConfirmation(false);
  titleNode.textContent = String(title || 'Confirm action');
  messageNode.textContent = String(message || 'Are you sure you want to continue?');
  accept.textContent = String(options.confirmLabel || 'Continue');
  accept.classList.toggle('danger', !!options.danger);
  layer.classList.remove('hidden');
  layer.setAttribute('aria-hidden', 'false');
  setChromeOverlay('confirmation', true);

  return new Promise((resolve) => {
    let settled = false;
    const previousFocus = document.activeElement;
    const settle = (result) => {
      if (settled) return;
      settled = true;
      accept.removeEventListener('click', onAccept);
      cancel.removeEventListener('click', onCancel);
      layer.removeEventListener('click', onLayerClick);
      document.removeEventListener('keydown', onKeyDown, true);
      layer.classList.add('hidden');
      layer.setAttribute('aria-hidden', 'true');
      activeConfirmation = null;
      setChromeOverlay('confirmation', false);
      if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus();
      resolve(!!result);
    };
    const onAccept = () => settle(true);
    const onCancel = () => settle(false);
    const onLayerClick = (event) => { if (event.target === layer) settle(false); };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); settle(false); return; }
      if (event.key === 'Enter' && document.activeElement !== cancel) { event.preventDefault(); settle(true); }
      if (event.key === 'Tab') {
        event.preventDefault();
        (document.activeElement === cancel ? accept : cancel).focus();
      }
    };
    activeConfirmation = settle;
    accept.addEventListener('click', onAccept);
    cancel.addEventListener('click', onCancel);
    layer.addEventListener('click', onLayerClick);
    document.addEventListener('keydown', onKeyDown, true);
    window.requestAnimationFrame(() => cancel.focus());
  });
}

function currentTab() {
  return appState?.tabs?.find((tab) => tab.id === appState.activeTabId) || null;
}

function updateTabScrollControls() {
  const list = $('#tab-list');
  const strip = $('#tab-strip');
  const left = $('#tabs-scroll-left');
  const right = $('#tabs-scroll-right');
  if (!list || !strip || !left || !right) return;
  const vertical = document.body.classList.contains('tabs-left') || document.body.classList.contains('tabs-right');
  const total = vertical ? list.scrollHeight : list.scrollWidth;
  const visible = vertical ? list.clientHeight : list.clientWidth;
  const offset = vertical ? list.scrollTop : list.scrollLeft;
  const overflow = total > visible + 4;
  strip.classList.toggle('has-overflow', overflow);
  left.disabled = !overflow || offset <= 2;
  right.disabled = !overflow || offset + visible >= total - 2;
  left.title = vertical ? 'Scroll tabs up' : 'Scroll tabs left';
  right.title = vertical ? 'Scroll tabs down' : 'Scroll tabs right';
}

function listScrollBy(list, left, top) { list.scrollBy({ left, top, behavior: appState?.settings?.reduceMotion ? 'auto' : 'smooth' }); window.setTimeout(updateTabScrollControls, 220); }

function scrollTabs(direction) {
  const list = $('#tab-list');
  if (!list) return;
  const vertical = document.body.classList.contains('tabs-left') || document.body.classList.contains('tabs-right');
  const distance = Math.max(180, (vertical ? list.clientHeight : list.clientWidth) * 0.72) * direction;
  list.scrollBy(vertical ? { top: distance, behavior: 'smooth' } : { left: distance, behavior: 'smooth' });
  window.setTimeout(updateTabScrollControls, 220);
}

function openCommandBar() {
  const layer = $('#command-layer');
  const input = $('#command-input');
  if (!layer || !input) return;
  layer.classList.remove('hidden');
  setChromeOverlay('command-bar', true);
  input.value = '';
  input.focus();
  renderCommandSuggestions('');
}

const COMMANDS = [
  ['/help', 'Show available commands'], ['/home', 'Open Beta Home'], ['/newtab', 'Open a new tab'], ['/settings', 'Open Beta Settings'],
  ['/market', 'Open Veyro Market'], ['/creator', 'Open Veyro Creator'], ['/extensions', 'Open Beta Extensions'], ['/offline', 'Open offline games'],
  ['/speedtest', 'Run the network speed test'], ['/downloads', 'Open downloads'], ['/bookmarks', 'Open bookmarks'], ['/history', 'Open history'],
  ['/rewards', 'Open rewards'], ['/workspaces', 'Manage workspaces'], ['/reload', 'Reload the current page'], ['/back', 'Go back'], ['/forward', 'Go forward']
];

function renderCommandSuggestions(query) {
  const target = $('#command-suggestions');
  if (!target) return;
  const text = String(query || '').trim().toLowerCase();
  const matches = COMMANDS.filter(([command, description]) => !text || command.includes(text) || description.toLowerCase().includes(text)).slice(0, 7);
  target.replaceChildren();
  for (const [command, description] of matches) {
    const chip = document.createElement('button');
    chip.type = 'button'; chip.className = 'command-suggestion'; chip.textContent = command; chip.title = description;
    chip.addEventListener('click', () => { $('#command-input').value = command; runCommand(command); });
    target.appendChild(chip);
  }
}

function closeCommandBar() { $('#command-layer')?.classList.add('hidden'); setChromeOverlay('command-bar', false); }

function runCommand(raw) {
  const command = String(raw || '').trim().split(/\s+/)[0].toLowerCase();
  closeCommandBar();
  const routes = { '/home': 'home', '/settings': 'settings', '/market': 'shop', '/creator': 'creator', '/extensions': 'extensions', '/downloads': 'downloads', '/bookmarks': 'bookmarks', '/history': 'history', '/rewards': 'rewards', '/workspaces': 'workspaces', '/speedtest': 'tools', '/offline': 'offline' };
  if (command === '/help') { openCommandBar(); $('#command-input').value = '/'; renderCommandSuggestions('/'); toast(COMMANDS.map((item) => item[0]).join('  '), 'info'); return; }
  if (routes[command]) {
    const target = routes[command];
    if (target === 'home') openPanel('home');
    else if (target === 'offline') openPanel('offline');
    else openPanel(target, command === '/speedtest' ? 'speed-test' : null);
    return;
  }
  if (command === '/newtab') api.createTab('beta://newtab');
  else if (command === '/reload') currentTab()?.loading ? api.stop() : api.reload();
  else if (command === '/back') api.goBack();
  else if (command === '/forward') api.goForward();
  else toast('Unknown command. Type /help to see available commands.', 'warning');
}

function applyGlobalWallpaper() {
  const settings = appState?.settings || {};
  const mode = ['preset','solid','gradient','image','video'].includes(settings.homeBackgroundMode) ? settings.homeBackgroundMode : 'preset';
  const root = document.documentElement;
  const layer = $('#app-wallpaper-layer');
  const image = $('#app-wallpaper-image');
  const video = $('#app-wallpaper-video');
  if (!layer || !image || !video) return;
  const validColor = (value, fallback) => /^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : fallback;
  root.style.setProperty('--wallpaper-solid', validColor(settings.homeBackgroundColor, '#171c26'));
  root.style.setProperty('--wallpaper-gradient-start', validColor(settings.homeGradientStart, '#34425f'));
  root.style.setProperty('--wallpaper-gradient-end', validColor(settings.homeGradientEnd, '#111722'));
  const angle = [0,45,90,135,180,225,270,315].includes(Number(settings.homeGradientAngle)) ? Number(settings.homeGradientAngle) : 135;
  root.style.setProperty('--wallpaper-gradient-angle', `${angle}deg`);
  document.body.dataset.appWallpaperMode = mode;
  document.body.dataset.appWallpaperStyle = ['mist','dawn','sage','lavender','midnight','sky','coast','aurora','ember','clouds'].includes(settings.homeBackground) ? settings.homeBackground : 'mist';
  const mediaUrl = appState?.homeBackgroundMediaUrl || '';
  const mediaType = settings.homeBackgroundMediaType || '';
  image.removeAttribute('src'); video.pause(); video.removeAttribute('src'); video.load();
  const useImage = mode === 'image' && mediaType === 'image' && mediaUrl.startsWith('file:');
  const useVideo = mode === 'video' && mediaType === 'video' && mediaUrl.startsWith('file:');
  if (useImage) image.src = mediaUrl;
  if (useVideo) {
    video.src = mediaUrl;
    video.play().catch(() => {});
  }
  layer.classList.toggle('has-image', useImage);
  layer.classList.toggle('has-video', useVideo);
  layer.classList.toggle('has-wallpaper', useImage || useVideo);
}

function applyAppearance() {
  if (!appState) return;
  applyGlobalWallpaper();
  const settings = appState.settings || {};
  const theme = (appState.themes || []).find((item) => item.id === settings.theme) || (appState.themes || []).find((item) => item.id === 'soft-midnight') || appState.themes?.[0];
  if (theme?.colors) {
    document.documentElement.style.setProperty('--accent', theme.colors.accent || '#8c7cff');
    document.documentElement.style.setProperty('--bg', theme.colors.background || '#0c0d16');
    document.documentElement.style.setProperty('--surface', theme.colors.surface || '#151724');
    document.documentElement.style.setProperty('--surface2', theme.colors.surface2 || '#1d2031');
    document.documentElement.style.setProperty('--text', theme.colors.text || '#f2f3ff');
    document.documentElement.style.setProperty('--muted', theme.colors.muted || '#9399b4');
    document.documentElement.style.setProperty('--window-bg', theme.colors.background || '#171b21');
    document.documentElement.style.setProperty('--chrome-shadow', `color-mix(in srgb, ${theme.colors.accent || '#7d9bc9'} 12%, transparent)`);
  }
  document.documentElement.dataset.activeTheme = settings.theme || 'soft-midnight';
  const themeBackdrop = theme?.backgroundImageDataUrl && /^data:image\/(png|jpeg|webp);base64,/.test(theme.backgroundImageDataUrl) ? `url(\"${theme.backgroundImageDataUrl}\")` : 'none';
  document.documentElement.style.setProperty('--theme-background-image', themeBackdrop);
  const appWallpaperLayer = $('#app-wallpaper-layer');
  if (appWallpaperLayer) { if (theme?.backgroundImageDataUrl && /^data:image\/(png|jpeg|webp);base64,/.test(theme.backgroundImageDataUrl)) appWallpaperLayer.style.backgroundImage = `linear-gradient(rgba(8,10,16,.48),rgba(8,10,16,.62)),url(\"${theme.backgroundImageDataUrl}\")`; else appWallpaperLayer.style.removeProperty('background-image'); }
  document.documentElement.style.setProperty('--button-bg', appState.settings?.buttonColor || '#34445a');
  document.documentElement.style.setProperty('--button-hover', appState.settings?.buttonHoverColor || '#435875');
  document.documentElement.style.setProperty('--sidebar-width', `${Number(settings.sidebarWidth) || 174}px`);
  document.documentElement.style.setProperty('--button-radius', settings.buttonShape === 'pill' ? '999px' : settings.buttonShape === 'square' ? '5px' : '10px');
  document.documentElement.style.setProperty('--font-family', settings.uiFont && settings.uiFont !== 'System UI' ? `\"${settings.uiFont}\", sans-serif` : '\"Segoe UI Variable\", \"Segoe UI\", Inter, system-ui, sans-serif');
  document.body.classList.toggle('compact-tabs', !!settings.compactTabs);
  document.body.dataset.bookmarkLayout = settings.bookmarkLayout || 'comfortable';
  $('#bookmarks-bar').classList.toggle('hidden', !settings.showBookmarksBar);
  renderBookmarksBar();
  document.body.classList.toggle('reduce-motion', !!settings.reduceMotion);
  document.body.classList.toggle('sidebar-right', settings.sidebarSide === 'right');
  document.body.classList.remove('tabs-top', 'tabs-bottom', 'tabs-left', 'tabs-right');
  document.body.classList.add(`tabs-${settings.tabPosition || 'top'}`);
  $('#app-version').textContent = appState.version || '0.9.0';
  $('#workspace-name').textContent = appState.workspaces?.find((item) => item.id === appState.activeWorkspaceId)?.name || 'Personal';
  $('#update-dot').classList.toggle('hidden', !appState.updateDownloaded);
  $('#sidebar-level').textContent = String(appState.rewards?.level || 1);
  renderBetaAccountWidget();
  const isBookmarked = !!currentTab() && appState.bookmarks?.some((item) => item.url === currentTab().url);
  $('#bookmark-current').classList.toggle('saved', !!isBookmarked);
  $('#bookmark-current').title = isBookmarked ? 'Remove bookmark' : 'Add bookmark';
}

function isSafeProfileAvatar(value) {
  return typeof value === 'string' && value.length <= 1500000 && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

function profileAvatarMarkup(profile, className = 'profile-avatar') {
  const name = String(profile?.displayName || 'Veyro Account');
  const avatar = isSafeProfileAvatar(profile?.avatarDataUrl)
    ? `<img src="${escapeHtml(profile.avatarDataUrl)}" alt="Profile picture">`
    : `<span>${escapeHtml((name.trim().charAt(0) || 'B').toUpperCase())}</span>`;
  return `<div class="${className}" style="--profile-avatar-color:${escapeHtml(profile?.avatarColor || '#7d9bc9')}">${avatar}</div>`;
}

function renderBetaAccountWidget() {
  const profile = appState?.betaAccount || {};
  const hasProfile = !!profile.id;
  const name = hasProfile ? (profile.displayName || 'Veyro Account') : 'Veyro Account';
  const avatar = $('#beta-account-avatar');
  if (avatar) {
    avatar.replaceChildren();
    avatar.style.background = profile.avatarColor || 'var(--accent)';
    if (isSafeProfileAvatar(profile.avatarDataUrl)) {
      const image = document.createElement('img');
      image.src = profile.avatarDataUrl;
      image.alt = '';
      avatar.appendChild(image);
    } else avatar.textContent = (name.trim().charAt(0) || 'B').toUpperCase();
  }
  if ($('#beta-account-name')) $('#beta-account-name').textContent = name;
  if ($('#beta-account-subtitle')) $('#beta-account-subtitle').textContent = hasProfile ? 'Local profile' : 'Create profile';
  if ($('#beta-account-button')) $('#beta-account-button').title = hasProfile ? `Open ${name}'s Veyro Account profile` : 'Create a local Veyro Account profile';
}

function renderBookmarksBar() {
  const bar = $('#bookmarks-items');
  if (!bar || !appState) return;
  bar.replaceChildren();
  for (const item of (appState.bookmarks || []).slice(0, 12)) {
    const button = document.createElement('button');
    button.className = 'bookmark-chip';
    button.type = 'button';
    button.title = `${item.title || item.url}\n${item.url}`;
    button.textContent = item.title || item.url;
    button.addEventListener('click', () => api.openUrl(item.url, false));
    bar.appendChild(button);
  }
}

function renderQuickAccessSidebar() {
  const target = $('#quick-access-items');
  if (!target || !appState) return;
  target.replaceChildren();
  const items = (appState.bookmarks || []).slice(0, 6);
  for (const item of items) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'side-item quick-access-link';
    button.title = `${item.title || item.url}\n${item.url}`;
    const icon = document.createElement('span');
    icon.className = 'side-icon quick-access-icon';
    if (item.favicon && /^https?:|^data:/i.test(item.favicon)) {
      const image = document.createElement('img');
      image.src = item.favicon;
      image.alt = '';
      image.onerror = () => { icon.textContent = String(item.title || item.url || 'W').trim().charAt(0).toUpperCase() || 'W'; };
      icon.appendChild(image);
    } else {
      try { icon.textContent = new URL(item.url).hostname.replace(/^www\./, '').charAt(0).toUpperCase() || 'W'; }
      catch { icon.textContent = String(item.title || 'W').trim().charAt(0).toUpperCase() || 'W'; }
    }
    const label = document.createElement('span');
    label.className = 'quick-access-label';
    label.textContent = item.title || item.url;
    button.append(icon, label);
    button.addEventListener('click', () => api.openUrl(item.url, false));
    target.appendChild(button);
  }
  const manage = document.createElement('button');
  manage.type = 'button';
  manage.className = 'side-item quick-access-manage';
  const manageIcon = document.createElement('span');
  manageIcon.className = 'side-icon';
  manageIcon.textContent = items.length ? '+' : 'BK';
  const manageLabel = document.createElement('span');
  manageLabel.textContent = items.length ? 'Manage shortcuts' : 'Add a bookmark';
  manage.append(manageIcon, manageLabel);
  manage.addEventListener('click', () => openPanel('bookmarks'));
  target.appendChild(manage);
}

function renderTabs() {
  if (!appState) return;
  const list = $('#tab-list');
  const previousScroll = list.scrollLeft;
  const previousScrollTop = list.scrollTop;
  list.replaceChildren();
  const visibleTabs = (appState.tabs || []).filter((tab) => tab.workspaceId === appState.activeWorkspaceId);
  for (const tab of visibleTabs) {
    const button = document.createElement('div');
    button.className = `tab ${tab.id === appState.activeTabId ? 'active' : ''}`;
    button.draggable = true;
    button.dataset.tabId = tab.id;
    button.title = `${tab.title || 'New Tab'}\n${tab.url || ''}`;
    const favicon = document.createElement('span');
    favicon.className = `tab-favicon${tab.loading ? ' loading' : ''}`;
    if (!tab.loading && tab.favicon && /^https?:|^data:/i.test(tab.favicon)) {
      const image = document.createElement('img');
      image.src = tab.favicon;
      image.alt = '';
      image.onerror = () => { favicon.textContent = tab.pinned ? 'P' : 'B'; };
      favicon.appendChild(image);
    } else if (!tab.loading) {
      favicon.textContent = tab.pinned ? 'P' : 'B';
    }
    const title = document.createElement('span');
    title.className = 'tab-title';
    title.textContent = tab.title || 'New Tab';
    const close = document.createElement('button');
    close.className = 'tab-close';
    close.type = 'button';
    close.title = 'Close tab';
    close.textContent = 'x';
    close.addEventListener('click', (event) => { event.stopPropagation(); api.closeTab(tab.id); });
    button.append(favicon, title, close);
    button.addEventListener('click', () => api.activateTab(tab.id));
    button.addEventListener('dragstart', (event) => {
      draggedTabId = tab.id;
      button.classList.add('dragging');
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', tab.id);
    });
    button.addEventListener('dragend', () => { draggedTabId = null; button.classList.remove('dragging'); });
    button.addEventListener('dragover', (event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; });
    button.addEventListener('drop', (event) => {
      event.preventDefault();
      const source = draggedTabId || event.dataTransfer.getData('text/plain');
      if (!source || source === tab.id) return;
      const ordered = visibleTabs.map((item) => item.id);
      const from = ordered.indexOf(source);
      const to = ordered.indexOf(tab.id);
      if (from < 0 || to < 0) return;
      ordered.splice(from, 1);
      ordered.splice(to, 0, source);
      const others = (appState.tabs || []).filter((item) => item.workspaceId !== appState.activeWorkspaceId).map((item) => item.id);
      api.reorderTabs([...ordered, ...others]);
    });
    list.appendChild(button);
  }
  list.scrollLeft = previousScroll;
  list.scrollTop = previousScrollTop;
  requestAnimationFrame(() => {
    updateTabScrollControls();
    const active = list.querySelector('.tab.active');
    if (active) {
      const vertical = document.body.classList.contains('tabs-left') || document.body.classList.contains('tabs-right');
      const rect = active.getBoundingClientRect();
      const parent = list.getBoundingClientRect();
      const outside = vertical ? (rect.top < parent.top || rect.bottom > parent.bottom) : (rect.left < parent.left || rect.right > parent.right);
      if (outside) active.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: appState.settings?.reduceMotion ? 'auto' : 'smooth' });
    }
  });
  const canNavigate = !!currentTab();
  $('#go-back').disabled = !canNavigate || !currentTab()?.canGoBack;
  $('#go-forward').disabled = !canNavigate || !currentTab()?.canGoForward;
  $('#reload-page').title = currentTab()?.loading ? 'Stop loading' : 'Reload page';
  $('#reload-page').setAttribute('aria-label', currentTab()?.loading ? 'Stop loading' : 'Reload page');
  $('#address-input').value = currentTab()?.url === 'beta://newtab' ? '' : (currentTab()?.url || '');
  $('#address-input').placeholder = currentTab()?.url === 'beta://newtab' ? 'Search or enter an address' : 'Search or enter an address';
  const isBookmarked = !!currentTab() && appState.bookmarks?.some((item) => item.url === currentTab().url);
  $('#bookmark-current').classList.toggle('saved', !!isBookmarked);
  $('#bookmark-current').title = isBookmarked ? 'Remove bookmark' : 'Add bookmark';
}

function renderHomeSurface() {
  // Home is rendered by electron/ui/newtab.html in the active Chromium tab.
  // Never paint a second shell-native copy over or instead of that page.
  $('#home-surface')?.classList.add('hidden');
  $('#web-content')?.classList.remove('home-active');
}

function render() {
  if (!appState) return;
  applyAppearance();
  renderTabs();
  renderHomeSurface();
  $$('.side-item[data-panel]').forEach((button) => button.classList.toggle('active', activePanel === button.dataset.panel || (!activePanel && button.dataset.panel === 'home')));
  $('#settings-toggle')?.classList.toggle('active', settingsExpanded || activePanel === 'settings');
  $('#settings-toggle')?.setAttribute('aria-expanded', String(settingsExpanded));
  $('#settings-subnav')?.classList.toggle('hidden', !settingsExpanded);
  $('#quick-access-toggle')?.setAttribute('aria-expanded', String(quickAccessExpanded));
  $('#quick-access-items')?.classList.toggle('hidden', !quickAccessExpanded);
  renderQuickAccessSidebar();
  if (activePanel) renderPanel();
}

function openPanel(panel, focus = null) {
  const routes = {
    home: 'beta://newtab', settings: 'beta://settings', shop: 'beta://shop', creator: 'beta://creator',
    extensions: 'beta://extensions', mods: 'beta://mods', bookmarks: 'beta://bookmarks', history: 'beta://history',
    downloads: 'beta://downloads', workspaces: 'beta://workspaces', rewards: 'beta://rewards', tools: 'beta://tools',
    admin: 'beta://admin', updates: 'beta://updates', offline: 'beta://offline', profile: 'beta://profile'
  };
  const route = routes[String(panel || '').toLowerCase()];
  if (!route) { toast('That Beta page is not available.', 'error'); return; }
  // Built-in Beta pages open in the currently selected tab, like normal navigation.
  api.openBetaPage(route, focus ? { panelFocus: focus } : {}).then((id) => {
    if (!id) toast('Could not open that Beta page.', 'error');
  }).catch((error) => toast(`Could not open Beta page: ${error.message}`, 'error'));
}

function displayPanel(panel, focus = null) {
  activePanel = panel;
  $('#panel-overlay').classList.remove('hidden');
  $('#page-placeholder').classList.add('hidden');
  api.setPanelOpen(true);
  if (panel === 'admin' && adminUnlocked) api.getAdminInfo().then((info) => { adminInfo = info; if (activePanel === 'admin') renderPanel(); });
  render();
  scheduleContentBounds();
  if (focus === 'speed-test') setTimeout(() => $('#speed-test-card')?.scrollIntoView({ behavior: appState?.settings?.reduceMotion ? 'auto' : 'smooth', block: 'center' }), 160);
}

function closePanel() {
  const tab = currentTab();
  if (tab?.internalPage) {
    // Close the built-in page overlay and return to the page that was already
    // loaded in this same tab. Do not close the user's browser tab.
    api.setPanelPage(null);
    return;
  }
  activePanel = null;
  $('#panel-overlay').classList.add('hidden');
  api.setPanelOpen(false);
  render();
  scheduleContentBounds();
}

function panelHeader(title, eyebrow = 'VEYRO') {
  $('#panel-title').textContent = title;
  $('#panel-eyebrow').textContent = eyebrow;
}

function card(content, extra = '') {
  return `<section class="panel-card ${extra}">${content}</section>`;
}

function showShopItemDetails(item) {
  const price = Math.max(0, Number(item.priceCredits) || 0);
  const owned = (appState.marketplace?.purchases || []).some((entry) => entry.listingId === item.id);
  const own = item.sellerId === (appState.betaAccount?.id || 'local-user') || item.sellerId === 'local-user';
  const euro = (price / 1000).toFixed(2);
  const layer = document.createElement('div');
  layer.className = 'shop-detail-backdrop';
  layer.innerHTML = `<section class="shop-detail-modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(item.name)} details"><button class="shop-detail-close" aria-label="Close">×</button><div class="shop-detail-art">${item.type === 'theme' ? '<span>V</span><small>THEME PREVIEW</small>' : `<span>${escapeHtml(String(item.type || 'item').slice(0,2).toUpperCase())}</span>`}</div><div class="shop-detail-body"><div class="shop-detail-kicker">${escapeHtml(String(item.type || 'creation').replace('-', ' ').toUpperCase())} · ${item.source === 'built-in' ? 'VEYRO PICK' : 'CREATOR ITEM'}</div><h2>${escapeHtml(item.name)}</h2><p class="shop-detail-creator">Created by <strong>${escapeHtml(item.sellerName || 'Veyro creator')}</strong></p><p>${escapeHtml(item.description || 'A community creation for Veyro.')}</p><div class="shop-detail-meta"><span>${price ? `${price.toLocaleString()} C · EUR ${euro}` : 'FREE'}</span><span>${owned ? 'In your library' : 'Instant access after adding'}</span></div><div class="shop-detail-actions">${own ? `<button class="action-button" data-action="export-shop-item" data-id="${escapeHtml(item.id)}">Export creation</button>` : owned ? '<button class="action-button" disabled>Already in library</button>' : `<button class="action-button" data-action="buy-shop-item" data-id="${escapeHtml(item.id)}">${price ? `Get for ${price.toLocaleString()} C` : 'Add to library — Free'}</button>`}<button class="action-button subtle" data-shop-close>Close</button></div><small class="shop-detail-note">Purchases in this build use local profile credits. Online shared listings and synced purchases require the hosted Veyro marketplace service.</small></div></section>`;
  layer.addEventListener('click', (event) => { if (event.target === layer || event.target.closest('.shop-detail-close,[data-shop-close]')) layer.remove(); });
  layer.addEventListener('keydown', (event) => { if (event.key === 'Escape') layer.remove(); });
  $('#panel-content').append(layer);
  layer.querySelector('.shop-detail-close')?.focus();
}

function renderPanel() {
  if (!appState || !activePanel) return;
  const target = $('#panel-content');
  let html = '';
  if (activePanel === 'settings') {
    panelHeader('Settings', 'MAKE IT YOURS');
    const settings = appState.settings || {};
    const selectRow = (key, label, description, options, value) => `<div class="form-row"><div class="form-label"><strong>${label}</strong><small>${description}</small></div><select data-setting="${key}">${options.map(([v, t]) => `<option value="${v}" ${String(v) === String(value) ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`;
    const toggleRow = (key, label, description, value) => `<div class="form-row"><div class="form-label"><strong>${label}</strong><small>${description}</small></div><button class="switch ${value ? 'on' : ''}" data-setting-toggle="${key}" aria-pressed="${!!value}" title="Toggle ${label}"></button></div>`;
    const colorRow = (key, label, description, value, fallback) => `<div class="form-row"><div class="form-label"><strong>${label}</strong><small>${description}</small></div><input class="color-input" type="color" data-setting="${key}" value="${escapeHtml(/^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : fallback)}" aria-label="${label}"></div>`;
    const settingsNav = `<nav class="settings-nav"><button data-settings-jump="general">General</button><button data-settings-jump="appearance">Appearance</button><button data-settings-jump="home">Home page</button><button data-settings-jump="bookmarks">Bookmarks</button><button data-settings-jump="privacy">Privacy</button><button data-settings-jump="video">Video</button><button data-settings-jump="updates">Updates</button></nav>`;
    html += settingsNav;
    html += card(`<div class="settings-welcome-row"><div><span class="eyebrow">NEED A HAND?</span><h2>New to Veyro?</h2><p>Take a guided tour of the main features, settings and rewards. You can skip it at any time.</p></div><button class="action-button" data-action="start-beta-explore">Start Veyro Explore</button></div>`, "settings-help-card");
    html += `<div id="settings-general">${card(`<h2>General</h2><p>Choose the browser basics that should stay the same every time you open Veyro.</p>
      ${toggleRow('restoreSession', 'Restore previous tabs', 'Automatically save and reopen your tabs and workspaces after closing Veyro.', settings.restoreSession !== false)}
      <div class="form-row"><div class="form-label"><strong>Default browser</strong><small>${appState.isDefaultBrowser ? 'Veyro is currently your default browser.' : 'Make web links from other apps open in Veyro.'}</small></div><button class="action-button" data-action="make-default-browser">${appState.isDefaultBrowser ? 'Already default' : 'Make default'}</button></div>
      <div class="form-row"><div class="form-label"><strong>Startup page</strong><small>Use beta://newtab or a secure https:// address.</small></div><input id="start-page-url" class="text-input" maxlength="500" value="${escapeHtml(settings.startPage || 'beta://newtab')}" placeholder="beta://newtab"></div>
      <div style="margin-top:8px"><button class="action-button" data-action="save-start-page">Save startup page</button></div>`)}</div>`;
    const savedSessions = Array.isArray(appState.savedSessions) ? appState.savedSessions : [];
    html += card(`<h2>Saved tab sessions</h2><p>Save a named set of tabs and workspaces, then restore it whenever you need it. Veyro also keeps your most recent session automatically.</p><form id="save-session-form" class="inline-form"><input id="save-session-name" class="text-input" maxlength="40" placeholder="Name this session" required><button class="action-button" type="submit">Save open tabs</button></form>${savedSessions.length ? savedSessions.map((item) => `<div class="list-item"><div class="list-icon">TB</div><div class="list-item-main"><strong>${escapeHtml(item.name)}</strong><small>${(item.tabs || []).length} tabs - ${escapeHtml(formatDate(item.savedAt))}</small></div><button class="action-button" data-action="restore-session" data-id="${escapeHtml(item.id)}">Restore</button><button class="action-button danger" data-action="delete-session" data-id="${escapeHtml(item.id)}">Delete</button></div>`).join('') : '<div class="empty-state">No named sessions saved yet.</div>'}`);
    html += `<div id="settings-appearance">${card(`<h2>Appearance & layout</h2><p>Fine-tune the browser layout, type and motion.</p>
      ${selectRow('tabPosition', 'Tab position', 'Put your tabs on any side of the window.', [['top','Top'],['bottom','Bottom'],['left','Left'],['right','Right']], settings.tabPosition || 'top')}
      ${selectRow('sidebarSide', 'Sidebar position', 'Move the browser sidebar.', [['left','Left'],['right','Right']], settings.sidebarSide || 'left')}
      ${selectRow('theme', 'Color theme', 'Choose one of the built-in or imported themes.', (appState.themes || []).map((t) => [t.id, t.name]), settings.theme || 'soft-midnight')}
      ${selectRow('appIcon', 'Veyro app icon', 'Switch the app and taskbar icon whenever you like.', [['veyro','Veyro Original'],['ocean','Ocean Glow'],['violet','Violet Glow'],['aurora','Aurora'],['sunset','Sunset']], settings.appIcon || 'veyro')}
      ${selectRow('uiFont', 'Interface font', 'Choose a font installed on most Windows PCs.', [['System UI','System UI'],['Segoe UI','Segoe UI'],['Arial','Arial'],['Georgia','Georgia'],['Verdana','Verdana'],['Tahoma','Tahoma'],['Consolas','Consolas'],['Trebuchet MS','Trebuchet MS']], settings.uiFont || 'System UI')}
      ${colorRow('buttonColor', 'Button color', 'Set the background color of primary browser buttons.', settings.buttonColor, '#34445a')}
      ${colorRow('buttonHoverColor', 'Button hover color', 'Set the color shown when hovering over buttons.', settings.buttonHoverColor, '#435875')}
      ${toggleRow('compactTabs', 'Compact tabs', 'Use shorter tabs to fit more pages.', settings.compactTabs)}
      ${toggleRow('reduceMotion', 'Reduce animations', 'Reduce interface movement.', settings.reduceMotion)}`)}</div>`;
    html += `<div id="settings-video">${card(`<h2>Video hover controls</h2><p>Show Veyro's floating controls when your pointer is over a video. These controls are injected into supported page frames and use the website's native video APIs.</p>
      ${toggleRow('videoControlsEnabled', 'Enable video toolbar', 'Show Veyro controls when hovering over a supported video.', settings.videoControlsEnabled !== false)}
      ${toggleRow('videoPipEnabled', 'Picture in Picture button', 'Open the video in a separate floating player when the website allows PiP.', settings.videoPipEnabled !== false)}
      ${toggleRow('videoFullscreenEnabled', 'Fullscreen button', 'Enter video fullscreen and hide the browser interface until fullscreen ends.', settings.videoFullscreenEnabled !== false)}
      ${selectRow('videoButtonShape', 'Video button shape', 'Choose circular, rounded or square controls.', [['circle','Circle'],['rounded','Rounded'],['square','Square']], settings.videoButtonShape || 'circle')}
      ${colorRow('videoButtonColor', 'Video button color', 'Background color of the floating controls.', settings.videoButtonColor, '#283449')}
      ${colorRow('videoButtonHoverColor', 'Video button hover color', 'Color when pointing at a floating control.', settings.videoButtonHoverColor, '#4b6385')}`)}</div>`;
    html += `<div id="settings-home">${card(`<h2>Veyro Search & Home Appearance</h2><p>Make Veyro Search yours. Choose a preset, solid color, gradient, or a personal image/video wallpaper from your PC. Local wallpapers are copied into your Veyro profile so updates won't remove them.</p>
      ${selectRow('homeBackgroundMode', 'Background type', 'Choose how your new-tab background is rendered.', [['preset','Preset atmosphere'],['solid','Solid color'],['gradient','Gradient'],['image','Image from this PC'],['video','Video from this PC']], settings.homeBackgroundMode || 'preset')}
      <div class="home-bg-mode-group" data-home-bg-mode-group="preset">${selectRow('homeBackground', 'Preset atmosphere', 'Choose a built-in lighting style.', [['mist','Soft mist'],['dawn','Warm dawn'],['sage','Sage garden'],['lavender','Lavender'],['midnight','Midnight'],['sky','Open sky'],['coast','Coastal blue'],['aurora','Aurora glow'],['ember','Ember dusk'],['clouds','Cloud layers']], settings.homeBackground || 'mist')}</div>
      <div class="home-bg-mode-group" data-home-bg-mode-group="solid">${colorRow('homeBackgroundColor', 'Background color', 'Choose any solid homepage color.', settings.homeBackgroundColor, '#171c26')}</div>
      <div class="home-bg-mode-group" data-home-bg-mode-group="gradient">${colorRow('homeGradientStart', 'Gradient start', 'First gradient color.', settings.homeGradientStart, '#34425f')}${colorRow('homeGradientEnd', 'Gradient end', 'Second gradient color.', settings.homeGradientEnd, '#111722')}${selectRow('homeGradientAngle', 'Gradient direction', 'Choose the gradient angle.', [['0','Left to right'],['45','Diagonal ↘'],['90','Top to bottom'],['135','Diagonal ↙'],['180','Right to left'],['225','Diagonal ↖'],['270','Bottom to top'],['315','Diagonal ↗']], settings.homeGradientAngle || 135)}</div>
      <div class="home-bg-mode-group" data-home-bg-mode-group="image"> <div class="form-row"><div class="form-label"><strong>Homepage image</strong><small>PNG, JPG, WebP or GIF · up to 25 MB. ${settings.homeBackgroundMediaType === 'image' && settings.homeBackgroundMedia ? 'An image is selected.' : 'Choose an image from your computer.'}</small></div><button class="action-button" data-action="choose-home-background-image">Choose image</button></div></div>
      <div class="home-bg-mode-group" data-home-bg-mode-group="video"><div class="form-row"><div class="form-label"><strong>Homepage video</strong><small>MP4, WebM or M4V · up to 150 MB. Muted loop playback.</small></div><button class="action-button" data-action="choose-home-background-video">Choose video</button></div></div>
      <div class="form-row"><div class="form-label"><strong>Selected wallpaper</strong><small>${escapeHtml(settings.homeBackgroundMedia || 'Using built-in background')}</small></div><button class="action-button subtle" data-action="clear-home-background">Reset wallpaper</button></div>
      <div class="form-row"><div class="form-label"><strong>Greeting name</strong><small>Optional name shown on the home page.</small></div><input class="text-input" data-setting-text="homeGreeting" maxlength="32" value="${escapeHtml(settings.homeGreeting || '')}" placeholder="Leave blank for a neutral greeting"></div>
      ${toggleRow('homeShowClock', 'Show live clock', 'Display the local time and date.', settings.homeShowClock !== false)}
      ${toggleRow('homeShowBookmarks', 'Show quick bookmarks', 'Display your saved shortcuts on the new tab.', settings.homeShowBookmarks !== false)}
      ${toggleRow('homeShowRecent', 'Show recently visited', 'Show local history cards with site icons when available.', settings.homeShowRecent !== false)}
      ${selectRow('homeRecentCount', 'Recent page count', 'How many recent sites to display.', [['4','4 pages'],['6','6 pages'],['8','8 pages'],['10','10 pages'],['12','12 pages']], settings.homeRecentCount || 6)}`)}</div>`;
    html += `<div id="settings-bookmarks">${card(`<h2>Bookmark organization</h2><p>Choose how your saved pages are arranged. You can rename bookmarks and place them in folders from the Bookmarks section.</p>
      ${selectRow('bookmarkLayout', 'Bookmark layout', 'Choose comfortable, compact or grid rows.', [['comfortable','Comfortable'],['compact','Compact'],['grid','Grid']], settings.bookmarkLayout || 'comfortable')}
      ${selectRow('bookmarkSort', 'Bookmark sorting', 'Choose the default order.', [['manual','Manual order'],['name','Name A-Z'],['recent','Recently added']], settings.bookmarkSort || 'manual')}
      ${toggleRow('showBookmarksBar', 'Show bookmarks bar', 'Display bookmarks below the address bar.', settings.showBookmarksBar)}`)}</div>`;
    html += `<div id="settings-privacy">${card(`<h2>Privacy & site permissions</h2><p>Choose what websites can ask this browser to access.</p>
      ${toggleRow('doNotTrack', 'Send Do Not Track', 'Ask websites not to track this browser. Websites may ignore it.', settings.doNotTrack !== false)}
      ${toggleRow('allowNotifications', 'Allow notifications', 'Allow websites to request desktop notifications.', settings.allowNotifications)}
      ${toggleRow('allowCameraMicrophone', 'Allow camera and microphone', 'Allow websites to request camera or microphone access.', settings.allowCameraMicrophone)}
      ${toggleRow('allowLocation', 'Allow location access', 'Allow websites to request location.', settings.allowLocation)}
      ${toggleRow('allowExternalAppLinks', 'Open installed desktop apps', 'Allow links such as Roblox Player, Steam, Discord, Spotify and other registered app links. Veyro asks before opening a new app link from each website.', settings.allowExternalAppLinks !== false)}
      <div class="form-row"><div class="form-label"><strong>Clear cookies and site data</strong><small>Sign out of websites and clear stored site data.</small></div><button class="action-button danger" data-action="clear-cookies">Clear site data</button></div>`)}</div>`;
    html += `<div id="settings-updates">${card(`<h2>Updates</h2><p>Veyro checks for updates automatically when its release service is connected.</p>
      ${toggleRow('autoCheckUpdates', 'Automatic update checks', 'Check for new releases on startup and periodically.', settings.autoCheckUpdates !== false)}
      <div class="form-row"><div class="form-label"><strong>Browser version</strong><small>${escapeHtml(appState.version || 'Unknown')}</small></div><button class="action-button" data-action="check-updates">Check now</button></div>`)}</div>`;
  } else if (activePanel === 'rewards') {
    panelHeader('Rewards & Level', 'YOUR BETA PROFILE');
    const rewards = appState.rewards || {};
    const daily = rewards.daily || {};
    const todayDate = new Date();
    const todayKey = `${todayDate.getFullYear()}-${String(todayDate.getMonth() + 1).padStart(2, '0')}-${String(todayDate.getDate()).padStart(2, '0')}`;
    const claimedDaily = rewards.lastDailyClaim === todayKey;
    const searches = Math.min(3, Number(daily.searches) || 0);
    const progress = Number(rewards.progress) || 0;
    html += `<section class="reward-hero"><div class="reward-level"><span class="reward-level-mark">LV</span><div><small>YOUR LEVEL</small><strong>Level ${Number(rewards.level) || 1}</strong></div></div><div class="reward-xp"><div class="reward-xp-copy"><strong>${Number(rewards.currentXp) || 0} / ${Number(rewards.nextLevelXp) || 100} XP</strong><span>${progress}% to next level</span></div><div class="progress-track"><span style="width:${progress}%"></span></div></div><div class="reward-wallet"><small>YOUR BALANCE</small><strong>${Number(rewards.credits) || 0} <span>C</span></strong><em>10 C = EUR 0.01</em></div></section>`;
    html += card(`<h2>Daily check-in</h2><p>Claim your fixed daily reward. Your streak increases when you check in on consecutive days. Every new level also grants +20 credits.</p><div class="reward-row"><div><strong>+10 credits  -  +25 XP</strong><small>${Number(rewards.streak) || 0} day streak</small></div><button class="action-button" data-action="claim-daily" ${claimedDaily ? 'disabled' : ''}>${claimedDaily ? 'Claimed today' : 'Claim daily reward'}</button></div>`);
    html += card(`<h2>Daily search challenge</h2><p>Use Veyro search on three occasions today. There is one fixed reward per day.</p><div class="quest-progress"><div class="quest-numbers"><strong>${searches}/3 searches</strong><span>+15 credits  -  +30 XP, plus +5 XP on each of your first 3 searches</span></div><div class="progress-track"><span style="width:${searches / 3 * 100}%"></span></div></div><div class="reward-row"><small>${daily.searchRewardClaimed ? 'Reward claimed for today.' : searches >= 3 ? 'Challenge complete. Claim your reward.' : 'Progress is saved on this device.'}</small><button class="action-button" data-action="claim-search" ${searches < 3 || daily.searchRewardClaimed ? 'disabled' : ''}>${daily.searchRewardClaimed ? 'Claimed' : 'Claim bonus'}</button></div>`);
    const explored = Math.min(5, Array.isArray(daily.visitedHosts) ? daily.visitedHosts.length : 0);
    html += card(`<h2>Daily explore challenge</h2><p>Visit five different websites today. Each of the first five unique sites also gives +2 XP.</p><div class="quest-progress"><div class="quest-numbers"><strong>${explored}/5 different sites</strong><span>+5 credits  -  +15 XP bonus</span></div><div class="progress-track"><span style="width:${explored / 5 * 100}%"></span></div></div><div class="reward-row"><small>${daily.exploreRewardClaimed ? 'Reward earned today.' : 'The bonus is added automatically when you reach five sites.'}</small><span class="log-type">${daily.exploreRewardClaimed ? 'Completed' : 'In progress'}</span></div>`);
    html += card(`<h2>Credits & top-ups</h2><p>Credits are an in-app points balance. The displayed conversion is 10 C = EUR 0.01 (1,000 C = EUR 1.00). Real-money top-ups are not enabled in this local build.</p><div class="reward-row"><div><strong>Buy credits</strong><small>Payments are not connected. No card details are collected.</small></div><button class="action-button subtle" disabled title="Payment provider not configured">Coming later</button></div>`);
    if (rewards.ledger?.length) html += card(`<h2>Wallet activity</h2>${rewards.ledger.slice(0, 12).map((item) => `<div class="list-item"><div class="list-icon">${Number(item.delta) >= 0 ? '+' : '-'}</div><div class="list-item-main"><strong>${escapeHtml(item.reason)}</strong><small>${formatDate(item.createdAt)}</small></div><strong class="ledger-delta ${Number(item.delta) >= 0 ? 'positive' : 'negative'}">${Number(item.delta) > 0 ? '+' : ''}${Number(item.delta)} C</strong></div>`).join('')}`);
  } else if (activePanel === 'shop') {
    panelHeader('Veyro Shop', 'DISCOVER • CUSTOMIZE • CREATE');
    const market = appState.marketplace || { listings: [], purchases: [] };
    const purchases = new Set((market.purchases || []).map((item) => item.listingId));
    const query = shopSearch.trim().toLowerCase();
    const listings = (market.listings || []).filter((item) => (shopFilter === 'all' || item.type === shopFilter) && (!query || `${item.name} ${item.description || ''} ${item.sellerName || ''}`.toLowerCase().includes(query)));
    listings.sort((a, b) => shopSort === 'price-low' ? (Number(a.priceCredits) || 0) - (Number(b.priceCredits) || 0) : shopSort === 'price-high' ? (Number(b.priceCredits) || 0) - (Number(a.priceCredits) || 0) : shopSort === 'name' ? a.name.localeCompare(b.name) : Number(Boolean(b.featured)) - Number(Boolean(a.featured)) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    const categoryButton = (id, label) => `<button class="filter-chip ${shopFilter === id ? 'selected' : ''}" data-shop-filter="${id}">${label}</button>`;
    html += card(`<div class="shop-wallet-line"><div><small>YOUR WALLET</small><strong>${Number(appState.rewards?.credits) || 0} C</strong><span>10 C = EUR 0.01</span></div><button class="action-button subtle" data-action="open-rewards">Rewards & balance</button></div><p>Discover community themes, wallpapers, avatars, app icons, sounds, fonts, widgets and browser tools. Items in this build are stored in this browser profile; creator packages can be exported and shared as .betashop.json files. A hosted account and marketplace service is still required for cross-device accounts, shared listings and server-side wallets.</p><div class="shop-controls"><input id="shop-search" class="text-input" type="search" placeholder="Search the shop..." value="${escapeHtml(shopSearch)}" aria-label="Search shop items"><select id="shop-sort" aria-label="Sort shop items"><option value="featured" ${shopSort === 'featured' ? 'selected' : ''}>Featured</option><option value="price-low" ${shopSort === 'price-low' ? 'selected' : ''}>Price: low to high</option><option value="price-high" ${shopSort === 'price-high' ? 'selected' : ''}>Price: high to low</option><option value="name" ${shopSort === 'name' ? 'selected' : ''}>Name</option></select></div><div class="filter-row">${categoryButton('all','All')}${categoryButton('theme','Themes')}${categoryButton('font','Fonts')}${categoryButton('tool','Tools')}${categoryButton('mod','Mods')}${categoryButton('extension','Extensions')}${categoryButton('wallpaper','Wallpapers')}${categoryButton('avatar','Avatars')}${categoryButton('app-icon','App icons')}${categoryButton('sound','Sounds')}${categoryButton('widget','Widgets')}</div>`);
    if (listings.length) {
      html += `<div class="shop-grid">${listings.map((item) => {
        const owned = purchases.has(item.id);
        const own = item.sellerId === (appState.betaAccount?.id || 'local-user') || item.sellerId === 'local-user';
        const price = Math.max(0, Number(item.priceCredits) || 0);
        const euro = (price / 1000).toFixed(2);
        const kind = ({ theme: 'TH', font: 'Aa', tool: 'TL', mod: 'MD', extension: 'EX' })[item.type] || 'IT';
        return `<article class="shop-card shop-card-open" role="button" tabindex="0" data-shop-open="${escapeHtml(item.id)}"><div class="shop-card-top"><span class="shop-kind">${kind} ${escapeHtml(item.type)}</span><strong>${price === 0 ? 'Free' : `${price.toLocaleString()} C`}</strong></div><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.description || 'Community item')}</p><div class="shop-card-footer"><small>by ${escapeHtml(item.sellerName || 'Community creator')}  -  ${price === 0 ? 'Free' : `EUR ${euro}`}</small>${own ? `<button class="action-button subtle" data-action="export-shop-item" data-id="${escapeHtml(item.id)}">Export</button>` : owned ? `<button class="action-button subtle" disabled>Owned</button>` : `<button class="action-button" data-action="buy-shop-item" data-id="${escapeHtml(item.id)}">${price ? 'Get item' : 'Add free'}</button>`}</div></article>`;
      }).join('')}</div>`;
    } else html += `<div class="empty-state"><strong>${query ? 'No matching items' : 'No items in this category yet'}</strong>${query ? 'Try a different search term.' : 'Try another category or open Veyro Creator to publish your first creation.'}</div>`;
    html += card(`<h2>Create for Veyro</h2><p>Create themes, layout mods, safe browser add-ons and tools in your creator workspace.</p><button class="action-button" data-action="open-creator">Open Veyro Creator</button>`);
  } else if (activePanel === 'creator') {
    panelHeader('Veyro Creator', 'YOUR CREATOR DASHBOARD');
    const market = appState.marketplace || { listings: [], purchases: [] };
    const purchases = new Set((market.purchases || []).map((item) => item.listingId));
    const profile = appState.betaAccount || {};
    const myListings = (market.listings || []).filter((item) => item.sellerId === profile.id || item.sellerId === 'local-user');
    html += card(`<h2>Developer Hub · Creator studio</h2><p>Create Veyro themes with your own PC images, font presets, layout mods, safe add-ons and browser tools. Publishing costs a fixed 100 C fee after validation succeeds.</p>
      ${profile.id ? `<div class="profile-identity"><div class="profile-avatar">${isSafeProfileAvatar(profile.avatarDataUrl) ? `<img src="${escapeHtml(profile.avatarDataUrl)}" alt="">` : escapeHtml((profile.displayName || 'B').charAt(0).toUpperCase())}</div><div><strong>${escapeHtml(profile.displayName)}</strong><small>${escapeHtml(profile.email)} - local creator profile</small></div></div>` : `<div class="creator-fee-note">Create your Veyro Account profile before publishing. Your profile is currently stored on this device; online account sync is not configured in this build. <button class="action-button subtle" type="button" data-action="open-account">Set up Veyro Account</button></div>`}
      <form id="publish-item-form" class="creator-form">
        <div class="form-row"><div class="form-label"><strong>Creation type</strong><small>Choose what you are publishing.</small></div><select id="market-item-type"><option value="theme">Theme</option><option value="font">Font preset</option><option value="tool">Browser tool</option><option value="mod">Browser mod</option><option value="extension">Safe add-on</option></select></div>
        <div class="form-row"><div class="form-label"><strong>Creator name</strong><small>Shown on your local store listing.</small></div><input id="market-creator-name" class="text-input" maxlength="40" required value="${escapeHtml(profile.displayName || 'Local creator')}"></div>
        <div class="form-row"><div class="form-label"><strong>Name</strong><small>Shown in Beta Shop.</small></div><input id="market-item-name" class="text-input" maxlength="42" required value="My creation"></div>
        <div class="form-row"><div class="form-label"><strong>Description</strong><small>Tell people what makes it useful.</small></div><input id="market-item-description" class="text-input" maxlength="180" value="A custom Veyro creation."></div>
        <div class="form-row"><div class="form-label"><strong>Store price</strong><small>Price other local profiles pay to add the package. Free is allowed.</small></div><input id="market-item-price" class="text-input" type="number" min="0" max="100000" step="10" value="0"></div>
        <div class="creator-type-fields" id="creator-theme-fields"><div class="form-row"><div class="form-label"><strong>Theme background image</strong><small>Choose a JPG, PNG or WebP image from your PC (max 1.2 MB).</small></div><input id="market-theme-image" type="file" accept="image/png,image/jpeg,image/webp" class="text-input"></div><div class="form-row"><div class="form-label"><strong>Accent</strong><small>Main highlight color.</small></div><input id="market-accent" type="color" class="color-input" value="#8799ba"></div><div class="form-row"><div class="form-label"><strong>Background</strong><small>Main background color.</small></div><input id="market-background" type="color" class="color-input" value="#181c24"></div><div class="form-row"><div class="form-label"><strong>Surface</strong><small>Panels and controls.</small></div><input id="market-surface" type="color" class="color-input" value="#242b35"></div></div>
        <div class="creator-type-fields hidden" id="creator-font-fields"><div class="form-row"><div class="form-label"><strong>Font family</strong><small>Uses an installed system font.</small></div><select id="market-font-family"><option>System UI</option><option>Segoe UI</option><option>Arial</option><option>Georgia</option><option>Verdana</option><option>Tahoma</option><option>Consolas</option><option>Trebuchet MS</option></select></div></div>
        <div class="creator-type-fields hidden" id="creator-tool-fields"><div class="form-row"><div class="form-label"><strong>Tool type</strong><small>Choose a supported built-in tool.</small></div><select id="market-tool-type"><option value="word-counter">Word Counter</option><option value="case-converter">Text Case Converter</option><option value="reading-checklist">Reading Checklist</option></select></div></div>
        <div class="creator-type-fields hidden" id="creator-mod-fields"><div class="form-row"><div class="form-label"><strong>Tab density</strong><small>Sets the browser tab height.</small></div><select id="market-mod-density"><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></div><div class="form-row"><div class="form-label"><strong>Sidebar width</strong><small>Sets the browser sidebar width.</small></div><select id="market-mod-sidebar"><option value="154">Narrow</option><option value="174" selected>Default</option><option value="194">Wide</option><option value="214">Extra wide</option><option value="234">Maximum</option></select></div><div class="form-row"><div class="form-label"><strong>Button shape</strong><small>Changes browser interface button corners.</small></div><select id="market-mod-shape"><option value="rounded">Rounded</option><option value="pill">Pill</option><option value="square">Square</option></select></div></div>
        <div class="creator-type-fields hidden" id="creator-extension-fields"><div class="form-row"><div class="form-label"><strong>Add-on feature</strong><small>Safe, data-only add-ons. No uploaded JavaScript is executed.</small></div><select id="market-extension-feature"><option value="quick-link">Quick link shortcut</option><option value="reading-checklist">Reading checklist</option><option value="word-counter">Word counter</option><option value="case-converter">Text case converter</option></select></div><div id="creator-quicklink-fields"><div class="form-row"><div class="form-label"><strong>Shortcut name</strong><small>Displayed in Quick access.</small></div><input id="market-extension-title" class="text-input" maxlength="50" value="My shortcut"></div><div class="form-row"><div class="form-label"><strong>Website URL</strong><small>Secure HTTPS address.</small></div><input id="market-extension-url" class="text-input" type="url" placeholder="https://example.com"></div></div></div>
        <button class="action-button" type="submit" ${profile.id ? '' : 'disabled'}>Publish creation - ${Number(appState.creatorPublishingFee ?? 100)} C</button>
        <p class="creator-fee-note">The ${Number(appState.creatorPublishingFee ?? 100)} C publishing fee is deducted only after the item passes validation. Creator Store listings are local and exportable; public online distribution and payouts need the hosted store service.</p>
      </form>
      <div class="shop-share-actions"><button class="action-button subtle" data-action="import-shop-item">Import creator package</button><span>Packages are declarative JSON; they cannot contain executable scripts.</span></div>`);
    html += card(`<h2>My published creations</h2><p>${myListings.length} listing(s) saved in this browser profile. Your creations can be exported as shareable .betashop.json packages.</p>${myListings.length ? myListings.map((item) => `<div class="list-item"><div class="list-icon">${escapeHtml(item.type.slice(0,2).toUpperCase())}</div><div class="list-item-main"><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.type)} · ${Number(item.priceCredits) || 0} C store price</small></div><button class="action-button subtle" data-action="export-shop-item" data-id="${escapeHtml(item.id)}">Export</button></div>`).join('') : '<div class="empty-state">Your published creations will appear here.</div>'}`);
    html += card(`<h2>My library</h2><p>${purchases.size} item(s) in your library. Imported packages remain local to this device unless you export and share them.</p>${market.purchases?.length ? market.purchases.map((item) => { const listing = market.listings.find((entry) => entry.id === item.listingId); return listing ? `<div class="list-item"><div class="list-icon">OK</div><div class="list-item-main"><strong>${escapeHtml(listing.name)}</strong><small>${escapeHtml(listing.type)} · ${Number(item.priceCredits) || 0} C</small></div><span class="log-type">Owned</span></div>` : ''; }).join('') : '<div class="empty-state">Items you add to your library will appear here.</div>'}`);
  } else if (activePanel === 'profile') {
    panelHeader('Veyro Account', 'YOUR PROFILE');
    const profile = appState.betaAccount || {};
    if (profile.id) {
      html += card(`<div class="profile-identity"><div class="profile-avatar">${isSafeProfileAvatar(profile.avatarDataUrl) ? `<img src="${escapeHtml(profile.avatarDataUrl)}" alt="">` : escapeHtml((profile.displayName || 'B').charAt(0).toUpperCase())}</div><div><strong>${escapeHtml(profile.displayName)}</strong><small>${escapeHtml(profile.email)}</small></div></div><div class="form-row"><div class="form-label"><strong>Credits</strong><small>Local creator wallet</small></div><strong>${Number(appState.rewards?.credits) || 0} C</strong></div><div class="form-row"><div class="form-label"><strong>Level</strong><small>Earn XP through supported browser rewards</small></div><strong>${Number(appState.rewards?.level) || 1}</strong></div><div class="creator-fee-note">This is a local Veyro Account profile stored on this computer. Your email has not been verified and this profile is not synced to a cloud account. Online sign-in and cross-device sync need the Veyro Account service.</div>`);
    } else {
      html += card(`<h2>Create your Veyro Account profile</h2><p>Use a display name and email address to identify your creator profile on this device. This is a local profile, not a verified online login.</p>`);
    }
    const effectiveAvatar = pendingProfileAvatarDataUrl !== null ? pendingProfileAvatarDataUrl : (removeProfileAvatar ? '' : (profile.avatarDataUrl || ''));
    const avatarPreview = isSafeProfileAvatar(effectiveAvatar) ? `<img src="${escapeHtml(effectiveAvatar)}" alt="Profile picture preview">` : `<span>${escapeHtml((profile.displayName || 'B').charAt(0).toUpperCase())}</span>`;
    html += card(`<h2>${profile.id ? 'Edit profile' : 'Profile details'}</h2><form id="beta-profile-form"><div class="profile-editor-avatar-row"><div class="profile-avatar profile-avatar-editor" id="beta-profile-avatar-preview" style="--profile-avatar-color:${escapeHtml(profile.avatarColor || '#7d9bc9')}">${avatarPreview}</div><div class="profile-picture-fields"><label class="form-label" for="beta-profile-avatar-preset"><strong>Profile picture</strong><small>Choose a built-in avatar or upload your own image.</small></label><select id="beta-profile-avatar-preset" class="text-input"><option value="">Keep current picture</option><option value="avatar1">Blue portrait</option><option value="avatar2">Violet portrait</option><option value="avatar3">Green portrait</option><option value="avatar4">Warm portrait</option><option value="avatar5">Indigo portrait</option></select><input id="beta-profile-picture" class="text-input profile-picture-input" type="file" accept="image/png,image/jpeg,image/webp"><button id="beta-profile-remove-avatar" class="action-button subtle" type="button">Remove picture</button></div></div><div class="form-row"><div class="form-label"><strong>Display name</strong><small>Name shown on creator listings.</small></div><input id="beta-profile-name" class="text-input" maxlength="40" required value="${escapeHtml(profile.displayName || '')}" placeholder="Your display name"></div><div class="form-row"><div class="form-label"><strong>Email address</strong><small>Used as a local profile label. No verification email is sent in this build.</small></div><input id="beta-profile-email" class="text-input" type="email" maxlength="254" required value="${escapeHtml(profile.email || '')}" placeholder="you@example.com"></div><button class="action-button" type="submit">${profile.id ? 'Save profile' : 'Create local profile'}</button></form>`);
    
  } else if (activePanel === 'tools') {
    panelHeader('Browser tools', 'SMALL UTILITIES');
    const installed = new Set(appState.marketplace?.installedTools || []);
    const tools = [
      { id: 'word-counter', name: 'Word Counter', description: 'Count words and characters in your text.' },
      { id: 'case-converter', name: 'Text Case', description: 'Convert text to sentence, upper or lower case.' },
      { id: 'reading-checklist', name: 'Reading Checklist', description: 'Keep a small local list of things to read.' }
    ].filter((item) => installed.has(item.id));
    const network = appState.networkTest || {};
    const metric = (label, value, unit) => `<div class="speed-metric"><small>${label}</small><strong>${value}</strong><span>${unit}</span></div>`;
    html += `<section id="speed-test-card" class="panel-card speed-test-card"><div class="speed-test-heading"><div><div class="eyebrow">NETWORK QUALITY</div><h2>Internet speed test</h2><p>Measure latency, jitter, download and upload using Cloudflare's nearby measurement edge.</p></div><span class="speed-provider">Cloudflare</span></div><div class="speed-metrics">${metric('Ping', network.pingMs != null ? network.pingMs : '--', 'ms')}${metric('Jitter', network.jitterMs != null ? network.jitterMs : '--', 'ms')}${metric('Download', network.downloadMbps != null ? network.downloadMbps : '--', 'Mbps')}${metric('Upload', network.uploadMbps != null ? network.uploadMbps : '--', 'Mbps')}${metric('Probe loss', network.packetLossPct != null ? `${network.packetLossPct}%` : '--', 'HTTP probes')}</div><div class="speed-progress-wrap ${speedTestRunning ? '' : 'hidden'}"><div class="progress-track"><span id="speed-test-progress-bar" style="width:${Number(speedTestProgress?.percent) || 0}%"></span></div><small id="speed-test-status">${escapeHtml(speedTestProgress?.message || 'Preparing test...')}</small></div><div class="speed-test-actions"><button class="action-button" data-action="run-speed-test" ${speedTestRunning ? 'disabled' : ''}>${speedTestRunning ? 'Testing...' : 'Start speed test'}</button><button class="action-button subtle ${speedTestRunning ? '' : 'hidden'}" data-action="cancel-speed-test">Cancel</button><small>${network.testedAt ? `Last tested ${escapeHtml(formatDate(network.testedAt))}` : 'No test has been run yet'}</small></div><p class="speed-disclosure">The test sends about 8 MB down and 2 MB up to Cloudflare. Results are estimates and can vary with Wi-Fi signal, other network activity and server routing.</p></section>`;
    html += card(`<h2>Quick text tools</h2><p>These tools run locally inside Veyro and do not upload text.</p><textarea id="browser-tool-text" class="tool-textarea" placeholder="Paste or type text here..."></textarea><div class="tool-results" id="browser-tool-results">Word count and character count will appear here.</div><div class="tool-action-row"><button class="action-button" data-action="count-words">Count words</button><button class="action-button subtle" data-action="convert-upper">UPPERCASE</button><button class="action-button subtle" data-action="convert-lower">lowercase</button><button class="action-button subtle" data-action="convert-title">Title Case</button></div>`);
    if (installed.has('reading-checklist')) html += card(`<h2>Reading checklist</h2><p>A small checklist saved locally in your browser profile.</p><form id="checklist-form" class="inline-form"><input id="checklist-title" class="text-input" maxlength="120" placeholder="Add something to read" required><button class="action-button" type="submit">Add item</button></form>${(appState.toolsChecklist || []).map((item) => `<div class="list-item"><input type="checkbox" data-checklist-toggle="${escapeHtml(item.id)}" ${item.done ? 'checked' : ''}><div class="list-item-main"><strong class="${item.done ? 'checklist-done' : ''}">${escapeHtml(item.title)}</strong><small>${formatDate(item.createdAt)}</small></div><button class="action-button danger" data-action="checklist-remove" data-id="${escapeHtml(item.id)}">x</button></div>`).join('') || '<div class="empty-state">Your reading list is empty.</div>'}`);
    if (tools.length) html += card(`<h2>Your installed tools</h2>${tools.map((item) => `<div class="list-item"><div class="list-icon">TL</div><div class="list-item-main"><strong>${item.name}</strong><small>${item.description}</small></div><span class="log-type">Installed</span></div>`).join('')}`);
    else html += `<div class="empty-state"><strong>No shop tools installed yet</strong>Visit the Shop to add free or community-created tools.</div>`;
  } else if (activePanel === 'mods') {
    panelHeader('Appearance & Theme Studio', 'MAKE IT COMFORTABLE');
    const selected = appState.settings?.theme || 'soft-midnight';
    html += `<div class="panel-grid">${(appState.themes || []).map((theme) => `<button class="theme-card ${theme.id === selected ? 'selected' : ''}" data-theme-id="${escapeHtml(theme.id)}"><div class="theme-preview" style="background:linear-gradient(135deg,${escapeHtml(theme.colors.background)},${escapeHtml(theme.colors.surface)} 58%,${escapeHtml(theme.colors.accent)})"><span></span><span></span><span></span></div><strong>${escapeHtml(theme.name)}</strong><small>${escapeHtml(theme.description || 'Theme pack')}</small></button>`).join('')}</div>`;
    html += card(`<h2>Import a theme</h2><p>Import a safe JSON .veyrotheme file. Theme packs customize colors and layout without running executable code.</p><div style="margin-top:13px"><button class="action-button" data-action="import-theme">Import theme file</button> <button class="action-button subtle" data-action="export-theme">Export active theme</button></div>`);
    html += card(`<h2>Create your own design</h2><p>Save a personal color theme to your local appearance library.</p>
      <div class="form-row"><div class="form-label"><strong>Theme name</strong><small>Choose a label for your design.</small></div><input id="custom-theme-name" class="text-input" maxlength="32" value="My Veyro Theme"></div>
      <div class="form-row"><div class="form-label"><strong>Accent color</strong><small>Buttons, focus and highlights.</small></div><input id="theme-accent" class="color-input" type="color" value="#7d9bc9"></div>
      <div class="form-row"><div class="form-label"><strong>Background</strong><small>Main browser background.</small></div><input id="theme-background" class="color-input" type="color" value="#171b21"></div>
      <div class="form-row"><div class="form-label"><strong>Panel color</strong><small>Cards, toolbar and sidebar.</small></div><input id="theme-surface" class="color-input" type="color" value="#1e242c"></div>
      <div style="margin-top:13px"><button class="action-button" data-action="save-custom-theme">Save and apply theme</button></div>`);
  } else if (activePanel === 'extensions') {
    panelHeader('Extensions', 'ADD YOUR TOOLS');
    html += card(`<h2>Extension compatibility</h2><p>Veyro can load <strong>unpacked Chromium extensions</strong> from a folder. Electron supports only a subset of the Chrome Extensions APIs; some extensions and background features will not work. This build does not yet display extension action popups in the toolbar. A .crx or Chrome Web Store install is not supported by this loader.</p><div style="margin-top:14px"><button class="action-button" data-action="install-extension">+ Load unpacked extension folder</button></div>`);
    if (appState.extensions?.length) {
      html += card(`<h2>Installed extensions</h2>${appState.extensions.map((item) => `<div class="list-item"><div class="list-icon">EX</div><div class="list-item-main"><strong>${escapeHtml(item.name)}</strong><small>Version ${escapeHtml(item.version || '?')}  -  ${escapeHtml(item.id)}</small></div><button class="action-button danger" data-action="remove-extension" data-id="${escapeHtml(item.id)}">Remove</button></div>`).join('')}`);
    } else html += `<div class="empty-state"><strong>No extensions installed</strong>Load an unpacked extension folder to add compatible extensions.</div>`;
    html += `<div class="panel-heading">Extension folder</div>${card(`<p>Installed extension folders are remembered and loaded again when Veyro starts. They are stored by path on this computer.</p>`)}`;
  } else if (activePanel === 'downloads') {
    panelHeader('Downloads', 'FILES FROM YOUR BROWSER');
    html += `<div class="panel-card"><div style="display:flex;justify-content:space-between;align-items:center;gap:12px"><div><h2>Download manager</h2><p>Files are saved to your Windows Downloads folder in a Veyro subfolder.</p></div><button class="action-button subtle" data-action="open-downloads-folder">Open folder</button></div></div>`;
    if (appState.downloads?.length) {
      html += card(`<div style="display:flex;justify-content:space-between;align-items:center"><h2>Recent downloads</h2><button class="action-button subtle" data-action="clear-downloads">Clear finished</button></div>${appState.downloads.map((item) => {
        const percent = item.totalBytes > 0 ? Math.min(100, Math.round(item.receivedBytes / item.totalBytes * 100)) : 0;
        return `<div class="list-item"><div class="list-icon">DL</div><div class="list-item-main"><strong>${escapeHtml(item.filename)}</strong><small>${escapeHtml(item.status)}  -  ${formatBytes(item.receivedBytes)} / ${formatBytes(item.totalBytes)}</small>${item.status === 'downloading' ? `<div class="progress-track"><span style="width:${percent}%"></span></div>` : ''}</div>${item.status === 'downloading' ? `<button class="action-button danger" data-action="cancel-download" data-id="${escapeHtml(item.id)}">Cancel</button>` : `<button class="action-button" data-action="open-download" data-id="${escapeHtml(item.id)}">Open</button><button class="action-button subtle" data-action="show-download" data-id="${escapeHtml(item.id)}">Show</button>`}</div>`;
      }).join('')}`);
    } else html += `<div class="empty-state"><strong>No downloads yet</strong>Downloads will appear here with progress and file actions.</div>`;
  } else if (activePanel === 'bookmarks') {
    panelHeader('Bookmarks', 'YOUR SAVED PLACES');
    html += card(`<h2>Bookmark folders</h2><p>Organize your saved pages. Add your own folders or move any bookmark to a different one.</p><form id="bookmark-folder-form" class="inline-form"><input id="bookmark-folder-name" class="text-input" maxlength="32" placeholder="New folder name" required><button class="action-button" type="submit">Add folder</button></form><div class="folder-chips">${(appState.bookmarkFolders || ['General']).map((folder) => `<span class="folder-chip">${escapeHtml(folder)}</span>`).join('')}</div>`);
    const bookmarks = [...(appState.bookmarks || [])];
    if (appState.settings?.bookmarkSort === 'name') bookmarks.sort((a, b) => String(a.title).localeCompare(String(b.title)));
    else if (appState.settings?.bookmarkSort === 'recent') bookmarks.sort((a, b) => new Date(b.addedAt || 0) - new Date(a.addedAt || 0));
    if (bookmarks.length) html += card(`<h2>Saved bookmarks</h2>${bookmarks.map((item) => `<div class="bookmark-editor" data-bookmark-row="${escapeHtml(item.id)}"><div class="list-icon">BK</div><div class="bookmark-editor-fields"><input class="text-input bookmark-title-input" maxlength="80" value="${escapeHtml(item.title || '')}" aria-label="Bookmark name"><small>${escapeHtml(item.url)}</small><select class="bookmark-folder-select" aria-label="Bookmark folder">${(appState.bookmarkFolders || ['General']).map((folder) => `<option value="${escapeHtml(folder)}" ${(item.folder || 'General') === folder ? 'selected' : ''}>${escapeHtml(folder)}</option>`).join('')}</select></div><button class="action-button subtle" data-action="save-bookmark" data-id="${escapeHtml(item.id)}">Save</button><button class="action-button subtle" data-action="open-url" data-url="${escapeHtml(item.url)}">Open</button><button class="action-button danger" data-action="remove-bookmark" data-url="${escapeHtml(item.url)}">x</button></div>`).join('')}`);
    else html += `<div class="empty-state"><strong>No bookmarks yet</strong>Use the star beside the address bar to save your first page.</div>`;
  } else if (activePanel === 'history') {
    panelHeader('History', 'RECENTLY VISITED');
    if (appState.history?.length) html += card(`<div style="display:flex;justify-content:space-between;align-items:center"><h2>Recent pages</h2><button class="action-button danger" data-action="clear-history">Clear history</button></div>${appState.history.slice(0, 100).map((item) => `<div class="list-item"><div class="list-icon">HI</div><div class="list-item-main"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.url)}  -  ${escapeHtml(formatDate(item.visitedAt))}</small></div><button class="action-button subtle" data-action="open-url" data-url="${escapeHtml(item.url)}">Open</button></div>`).join('')}`);
    else html += `<div class="empty-state"><strong>Your history is empty</strong>Pages you visit will be listed here.</div>`;
  } else if (activePanel === 'workspaces') {
    panelHeader('Workspaces', 'KEEP YOUR TABS IN THEIR PLACE');
    html += card(`<h2>Your spaces</h2><p>Separate browsing into Personal, Gaming, Work, or any workspace you create.</p>${(appState.workspaces || []).map((item) => {
      const count = (appState.tabs || []).filter((tab) => tab.workspaceId === item.id).length;
      return `<div class="list-item"><div class="list-icon" style="color:${escapeHtml(item.color)}">WS</div><div class="list-item-main"><strong>${escapeHtml(item.name)}</strong><small>${count} open tab${count === 1 ? '' : 's'}</small></div>${item.id === appState.activeWorkspaceId ? '<span class="log-type">ACTIVE</span>' : `<button class="action-button" data-action="switch-workspace" data-id="${escapeHtml(item.id)}">Switch</button>`}</div>`;
    }).join('')}`);
    html += card(`<h2>Create a workspace</h2><div class="form-row"><div class="form-label"><strong>Workspace name</strong><small>Up to 28 characters.</small></div><input id="new-workspace-name" class="text-input" maxlength="28" placeholder="e.g. School"></div><div style="margin-top:12px"><button class="action-button" data-action="create-workspace">Create workspace</button></div>`);
  } else if (activePanel === 'updates') {
    panelHeader('Updates & release log', 'STAY CURRENT');
    const logs = appState.updateLogs || [];
    const latestAvailableUpdate = logs.find((entry) => entry?.type === 'available');
    html += card(`<div style="display:flex;align-items:center;justify-content:space-between;gap:12px"><div><h2>Veyro ${escapeHtml(appState.version || '')}</h2><p>${appState.updateDownloaded ? 'A new version is downloaded and ready to install.' : appState.updaterReady ? 'Automatic update checks are enabled.' : 'Update checks are not yet connected to a published GitHub release repository.'}</p></div><div style="display:flex;gap:7px;flex-wrap:wrap"><button class="action-button" data-action="check-updates">Check now</button>${latestAvailableUpdate && !appState.updateDownloaded ? '<button class="action-button" data-action="download-update">Download update</button>' : ''}${appState.updateDownloaded ? '<button class="action-button" data-action="install-update">Restart to update</button>' : ''}</div></div>${updateProgress !== null ? `<div class="progress-track"><span style="width:${Math.max(0, Math.min(100, updateProgress))}%"></span></div><small style="display:block;color:var(--muted);margin-top:6px">Downloading update: ${Math.round(updateProgress)}%</small>` : ''}`);
    html += card(`<div style="display:flex;justify-content:space-between;align-items:center"><h2>Update activity</h2><span class="log-type">${logs.length} ENTRIES</span></div>${logs.length ? logs.map((entry) => `<div class="log-line"><time>${escapeHtml(formatDate(entry.timestamp))}</time><span class="log-type">${escapeHtml(entry.type)}</span><span class="log-message">${escapeHtml(entry.message)}</span></div>`).join('') : '<div class="empty-state">No update activity yet.</div>'}`);
    html += `<div class="panel-heading">What is automated?</div>${card(`<p>Installed builds can check for GitHub releases on launch and every configured interval. When a release is found, Veyro asks before downloading. Accepted updates download in the background; choose Restart to update when ready. Veyro logs checks, available versions, download progress, errors and installation readiness here. A release repository must be configured and published before this can contact your own updater feed.</p>`)}`;
  } else if (activePanel === 'admin') {
    panelHeader('Admin dashboard', 'LOCAL ADMINISTRATION');
    if (!adminUnlocked) {
      html += card(`<h2>Protected controls</h2><p>Enter the local access code to open browser diagnostics and maintenance tools.</p><form id="admin-login-form" class="admin-login-form"><input id="admin-access-code" class="text-input" type="password" maxlength="80" autocomplete="current-password" placeholder="Admin access code" aria-label="Admin access code" required><button class="action-button" type="submit">Unlock dashboard</button></form><p class="admin-code-note">This code only gates local Veyro controls. It does not grant Windows administrator privileges.</p>`);
    } else {
      const info = adminInfo || {};
      html += `<div class="admin-metrics"><div class="admin-metric"><strong>${Number(info.openTabs) || 0}</strong><span>Open tabs</span></div><div class="admin-metric"><strong>${Number(info.bookmarks) || 0}</strong><span>Bookmarks</span></div><div class="admin-metric"><strong>${Number(info.extensions) || 0}</strong><span>Extensions</span></div><div class="admin-metric"><strong>${Number(info.credits ?? appState.rewards?.credits) || 0} C</strong><span>Shop test wallet</span></div></div>`;
      html += card(`<h2>Shop testing wallet</h2><p>Add local test credits to verify shop purchases, balances and save persistence. This does not charge money or create real currency.</p><div class="admin-credit-row"><label class="form-label" for="admin-credit-amount"><strong>Credits to add</strong><small>Choose between 1 and 50,000 credits.</small></label><input id="admin-credit-amount" class="text-input" type="number" min="1" max="50000" step="1" value="1000"><button class="action-button" type="button" data-action="admin-add-credits">Add test credits</button></div><small class="admin-code-note">Every test grant is saved in the wallet history with the reason Admin test credit grant.</small>`);
      html += card(`<h2>Application diagnostics</h2><div class="form-row"><div class="form-label"><strong>Chromium</strong><small>Browser rendering engine</small></div><span class="log-type">${escapeHtml(info.chromium || 'Unknown')}</span></div><div class="form-row"><div class="form-label"><strong>Electron</strong><small>Desktop runtime</small></div><span class="log-type">${escapeHtml(info.electron || 'Unknown')}</span></div><div class="form-row"><div class="form-label"><strong>Node.js</strong><small>Main-process runtime</small></div><span class="log-type">${escapeHtml(info.node || 'Unknown')}</span></div><div class="form-row"><div class="form-label"><strong>Platform</strong><small>Operating system and architecture</small></div><span class="log-type">${escapeHtml(info.platform || '')}  -  ${escapeHtml(info.arch || '')}</span></div><div class="form-row"><div class="form-label"><strong>Profile folder</strong><small>Local browser settings and saved session</small></div><button class="action-button subtle" data-action="admin-action" data-id="open-profile">Open folder</button></div><div class="form-row"><div class="form-label"><strong>Application logs</strong><small>Startup and updater diagnostic logs</small></div><button class="action-button subtle" data-action="admin-action" data-id="open-logs">Open logs</button></div>`);
      const maintenance = info.maintenance || {};
      html += card(`<h2>Browser availability</h2><p>Local maintenance disables Veyro on this PC only. Existing tabs and profile data are kept. It takes effect immediately and can be reversed from the maintenance screen with the admin access code.</p><div class="form-row"><div class="form-label"><strong>This PC</strong><small>${maintenance.localEnabled ? 'Local maintenance is enabled.' : 'Browser is enabled on this PC.'}</small></div><button class="action-button ${maintenance.localEnabled ? '' : 'danger'}" data-action="admin-local-maintenance" data-enabled="${maintenance.localEnabled ? 'false' : 'true'}">${maintenance.localEnabled ? 'Enable browser here' : 'Disable browser here'}</button></div><div class="form-row"><div class="form-label"><strong>Worldwide maintenance</strong><small>${maintenance.statusUrlConfigured ? (maintenance.remoteEnabled ? 'Global maintenance is active.' : 'Remote status service is configured.') : 'Not configured yet. Deploy the included Cloudflare Worker and set its URL in update-config.json.'}</small></div><span class="log-type">${maintenance.statusUrlConfigured ? (maintenance.remoteReachable ? 'CONNECTED' : 'UNREACHABLE') : 'NOT CONFIGURED'}</span></div><label class="form-label" for="global-maintenance-token"><strong>Global admin token</strong><small>Cloudflare Worker secret. Used for this request only; never saved by Veyro.</small></label><input id="global-maintenance-token" class="text-input" type="password" autocomplete="off" placeholder="Paste maintenance admin token"><label class="form-label" for="global-maintenance-message"><strong>Maintenance message</strong><small>Shown to users while global maintenance is enabled.</small></label><input id="global-maintenance-message" class="text-input" maxlength="240" value="Veyro can't be opened due to maintenance. Please come back later."><div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px"><button class="action-button danger" data-action="admin-global-maintenance" data-enabled="true" ${maintenance.statusUrlConfigured && maintenance.adminUrlConfigured ? '' : 'disabled'}>Enable worldwide</button><button class="action-button" data-action="admin-global-maintenance" data-enabled="false" ${maintenance.statusUrlConfigured && maintenance.adminUrlConfigured ? '' : 'disabled'}>Disable worldwide</button></div><p class="admin-code-note">Worldwide maintenance requires the hosted status endpoint. The included cloud/maintenance-worker folder contains the deployable service. Versions older than 0.8.0 do not check this status.</p>`);
      html += card(`<h2>Local maintenance tools</h2><p>Clear browser cache, browsing history and update logs, or reset preferences. Resetting preferences does not remove saved tabs or bookmarks.</p><div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px"><button class="action-button" data-action="admin-action" data-id="clear-cache">Clear browser cache</button><button class="action-button" data-action="admin-action" data-id="clear-history">Clear history</button><button class="action-button" data-action="admin-action" data-id="clear-update-logs">Clear update logs</button><button class="action-button danger" data-action="admin-action" data-id="reset-settings">Reset preferences</button></div>`);
      html += card(`<div style="display:flex;align-items:center;justify-content:space-between;gap:12px"><div><h2>Admin session</h2><p>Dashboard access ends when you lock it or close Veyro.</p></div><button class="action-button subtle" data-action="admin-lock">Lock dashboard</button></div>`);
      html += `<p class="admin-code-note">Local access-code protection is a convenience lock, not strong security. Anyone who can inspect or modify this source project can change the code.</p>`;
    }
  } else {
    panelHeader('Veyro', 'ABOUT');
    html += card(`<h2>Veyro ${escapeHtml(appState.version || '')}</h2><p>A customizable Chromium desktop browser with workspaces, theme mods, extension loading, saved sessions and an automatic update framework.</p><div style="margin-top:14px"><button class="action-button" data-action="check-updates">Check for updates</button><button class="action-button subtle" data-action="devtools" style="margin-left:7px">Developer tools</button></div>`);
    html += card(`<h2>Browser engine</h2><p>Veyro is powered by Electron and Chromium. Its interface and features are inspired by several browsers; it does not combine the Chromium, Gecko and other engines into one engine.</p>`);
  }
  target.innerHTML = html;
  if (activePanel === 'settings') { const mode = appState.settings?.homeBackgroundMode || 'preset'; document.querySelectorAll('[data-home-bg-mode-group]').forEach((node) => { node.classList.toggle('hidden', node.dataset.homeBgModeGroup !== mode); }); }
}

function scheduleContentBounds() {
  requestAnimationFrame(() => {
    const rect = $('#web-content').getBoundingClientRect();
    api.setContentBounds({ x: rect.left, y: rect.top, width: rect.width, height: rect.height });
  });
}

async function updateSetting(key, value) {
  const ok = await api.setSetting(key, value);
  if (!ok) toast('Could not save this setting.', 'error');
}

async function unlockAdmin() {
  const input = $('#admin-access-code');
  const result = await api.verifyAdmin(input?.value || '');
  if (!result?.ok) {
    toast(result?.message || 'Access code was not accepted.', 'error');
    if (input) { input.value = ''; input.focus(); }
    return;
  }
  adminUnlocked = true;
  adminInfo = await api.getAdminInfo();
  renderPanel();
  toast('Admin dashboard unlocked for this session.', 'success');
}

async function runAdminAction(action) {
  const confirmations = {
    'reset-settings': ['Reset preferences?', 'Return browser preferences to their defaults? Saved tabs, bookmarks and history will remain.', 'Reset preferences'],
    'clear-history': ['Clear browsing history?', 'Delete all browsing history saved in this Veyro profile?', 'Clear history'],
    'clear-update-logs': ['Clear update logs?', 'Delete the locally saved update activity log?', 'Clear logs']
  };
  const confirmation = confirmations[action];
  if (confirmation && !(await confirmAction(confirmation[0], confirmation[1], { confirmLabel: confirmation[2], danger: true }))) return;
  const result = await api.adminAction(action);
  if (!result?.ok) {
    toast(result?.message || 'That admin action could not be completed.', 'error');
    return;
  }
  if (result.info) adminInfo = result.info;
  if (action === 'start-beta-explore') { showBetaExplore(0); return; }
  if (action === 'reset-settings') toast('Browser preferences reset.', 'success');
  else if (action === 'clear-cache') toast('Browser cache cleared.', 'success');
  else if (action === 'clear-history') toast('Browsing history cleared.', 'success');
  else if (action === 'clear-update-logs') toast('Update logs cleared.', 'success');
  if (action === 'reset-settings') appState.settings = result.settings || appState.settings;
  if (action === 'clear-history') appState.history = [];
  if (action === 'clear-update-logs') appState.updateLogs = [];
  if (result.refresh) appState = await api.getState();
  renderPanel();
  applyAppearance();
}

async function runNetworkSpeedTest() {
  if (speedTestRunning) return;
  speedTestRunning = true;
  speedTestProgress = { stage: 'starting', percent: 0, message: 'Preparing connection test...' };
  renderPanel();
  try {
    const result = await api.runSpeedTest();
    if (result?.ok) {
      appState.networkTest = result;
      toast('Speed test complete.', 'success');
    } else if (result?.cancelled) {
      toast('Speed test cancelled.', 'info');
    } else {
      toast(result?.message || 'Speed test failed. Check your connection.', 'error');
    }
  } catch (error) {
    toast(`Speed test failed: ${error.message}`, 'error');
  } finally {
    speedTestRunning = false;
    speedTestProgress = null;
    if (activePanel === 'tools') renderPanel();
  }
}

function updateSpeedTestProgress(payload) {
  speedTestProgress = payload || null;
  const wrapper = $('.speed-progress-wrap');
  const bar = $('#speed-test-progress-bar');
  const status = $('#speed-test-status');
  if (wrapper) wrapper.classList.toggle('hidden', !speedTestRunning);
  if (bar) bar.style.width = `${Math.max(0, Math.min(100, Number(payload?.percent) || 0))}%`;
  if (status) status.textContent = String(payload?.message || 'Testing connection...');
}

function startStartupIntro() {
  const intro = $('#startup-intro');
  const lockup = $('#intro-lockup');
  const targetBrand = document.querySelector('#titlebar .brand');
  if (!intro || !lockup || intro.dataset.started === 'true') return;
  intro.dataset.started = 'true';
  setChromeOverlay('startup-intro', true);
  const reduced = !!appState?.settings?.reduceMotion;
  const status = $('#intro-status');
  if (status) status.textContent = 'Your browser is ready';

  let finished = false;
  let introFailsafe = null;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (introFailsafe) window.clearTimeout(introFailsafe);
    intro.classList.add('is-leaving');
    window.setTimeout(() => {
      intro.remove();
      setChromeOverlay('startup-intro', false);
    }, reduced ? 80 : 440);
  };
  // Animation must never keep the page view detached if a transition is
  // interrupted by a resize, renderer throttle, or a failed animation frame.
  introFailsafe = window.setTimeout(finish, reduced ? 260 : 3900);

  if (reduced) {
    lockup.classList.add('is-expanded');
    window.setTimeout(finish, 180);
    return;
  }

  // First show the actual ICO by itself. The wordmark then appears to its
  // right, making the icon slide left exactly as the title is revealed.
  window.setTimeout(() => lockup.classList.add('is-expanded'), 430);
  window.setTimeout(() => {
    const target = targetBrand?.getBoundingClientRect();
    const current = lockup.getBoundingClientRect();
    if (target && target.width > 0) {
      // Freeze the current visual position, then FLIP-move the lockup into the
      // real titlebar brand slot. The titlebar underneath uses the same ICO.
      lockup.style.left = `${current.left}px`;
      lockup.style.top = `${current.top}px`;
      lockup.style.width = `${current.width}px`;
      lockup.style.height = `${current.height}px`;
      lockup.style.transform = 'none';
      lockup.getBoundingClientRect();
      intro.classList.add('is-docking');
      lockup.classList.add('is-docking');
      requestAnimationFrame(() => {
        lockup.style.left = `${target.left}px`;
        lockup.style.top = `${target.top}px`;
        lockup.style.width = `${target.width}px`;
        lockup.style.height = `${target.height}px`;
      });
      window.setTimeout(finish, 820);
    } else {
      finish();
    }
  }, 1850);
}

async function handlePanelAction(event) {
  const removeAvatarButton = event.target.closest('#beta-profile-remove-avatar');
  if (removeAvatarButton) {
    pendingProfileAvatarDataUrl = '';
    removeProfileAvatar = true;
    const preview = $('#beta-profile-avatar-preview');
    if (preview) { preview.replaceChildren(); const initial = document.createElement('span'); initial.textContent = ($('#beta-profile-name')?.value?.trim()?.[0] || 'B').toUpperCase(); preview.appendChild(initial); }
    const input = $('#beta-profile-picture'); if (input) input.value = '';
    return;
  }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  const id = button.dataset.id;
  const url = button.dataset.url;
  switch (action) {
    case 'claim-daily': api.claimDailyReward().then((result) => toast(result?.ok ? 'Daily reward claimed: +10 C and +25 XP.' : (result?.message || 'Already claimed.'), result?.ok ? 'success' : 'info')); break;
    case 'claim-search': api.claimSearchReward().then((result) => toast(result?.ok ? 'Search challenge reward claimed: +15 C and +30 XP.' : (result?.message || 'Complete the challenge first.'), result?.ok ? 'success' : 'info')); break;
    case 'open-rewards': openPanel('rewards'); break;
    case 'open-creator': openPanel('creator'); break;
    case 'open-account': openPanel('profile'); break;
    case 'choose-home-background-image': api.chooseHomeBackground('image').then((result) => { if (result?.ok) toast('Homepage image saved.', 'success'); else if (!result?.cancelled) toast(result?.message || 'Could not select that image.', 'error'); }); break;
    case 'choose-home-background-video': api.chooseHomeBackground('video').then((result) => { if (result?.ok) toast('Homepage video saved.', 'success'); else if (!result?.cancelled) toast(result?.message || 'Could not select that video.', 'error'); }); break;
    case 'clear-home-background': api.clearHomeBackground().then((ok) => { if (ok) toast('Homepage wallpaper reset.', 'success'); }); break;
    case 'make-default-browser': api.setDefaultBrowser().then(async (result) => { appState = await api.getState(); renderPanel(); if (result?.ok) toast('Veyro is your default browser.', 'success'); else if (result?.needsWindowsSettings) toast('Choose Veyro in Windows Settings > Apps > Default apps to finish.', 'warning'); else toast(result?.message || 'Could not set the default browser.', 'error'); }).catch((error) => toast(`Default-browser setup failed: ${error.message}`, 'error')); break;
    case 'run-speed-test': runNetworkSpeedTest(); break;
    case 'cancel-speed-test': api.cancelSpeedTest(); break;
    case 'restore-session': confirmAction('Restore saved tabs?', 'This replaces the currently open tabs and workspaces with the saved session.', { confirmLabel: 'Restore session', danger: false }).then(async (ok) => { if (!ok) return; const result = await api.restoreSession(id); if (result?.ok) { closePanel(); toast(`Restored ${result.restored} tabs.`, 'success'); } else toast(result?.message || 'Could not restore that session.', 'error'); }); break;
    case 'delete-session': confirmAction('Delete saved session?', 'This only removes the saved snapshot. It does not close your current tabs.', { confirmLabel: 'Delete session', danger: true }).then(async (ok) => { if (!ok) return; const removed = await api.deleteSession(id); if (removed) { appState = await api.getState(); renderPanel(); toast('Saved session deleted.', 'success'); } }); break;
    case 'buy-shop-item': api.buyMarketplaceItem(id).then((result) => { if (result?.ok) document.querySelector('.shop-detail-backdrop')?.remove(); toast(result?.message || (result?.ok ? 'Added to your library.' : 'Could not add that item.'), result?.ok ? 'success' : 'error'); }); break;
    case 'export-shop-item': api.exportMarketplaceItem(id).then((ok) => { if (ok) toast('Creator package exported.', 'success'); }); break;
    case 'import-shop-item': api.importMarketplaceItem().then((ok) => { if (ok) toast('Creator package added to the shop.', 'success'); }); break;
    case 'count-words': { const text = $('#browser-tool-text')?.value || ''; const words = text.trim() ? text.trim().split(/\s+/).length : 0; const chars = text.length; $('#browser-tool-results').textContent = `${words} words  -  ${chars} characters`; break; }
    case 'convert-upper': { const input = $('#browser-tool-text'); if (input) input.value = input.value.toLocaleUpperCase(); break; }
    case 'convert-lower': { const input = $('#browser-tool-text'); if (input) input.value = input.value.toLocaleLowerCase(); break; }
    case 'convert-title': { const input = $('#browser-tool-text'); if (input) input.value = input.value.toLocaleLowerCase().replace(/(^|[.!?]\s+)([a-z])/g, (_m, a, b) => a + b.toLocaleUpperCase()); break; }
    case 'checklist-remove': api.checklistRemove(id); break;
    case 'install-extension': api.chooseExtension(); break;
    case 'remove-extension': api.removeExtension(id); break;
    case 'import-theme': api.importTheme(); break;
    case 'export-theme': api.exportTheme(); break;
    case 'save-custom-theme': {
      const theme = {
        name: $('#custom-theme-name')?.value || 'My Veyro Theme',
        colors: {
          accent: $('#theme-accent')?.value || '#7d9bc9',
          background: $('#theme-background')?.value || '#171b21',
          surface: $('#theme-surface')?.value || '#1e242c',
          surface2: '#272f39', text: '#e8edf3', muted: '#9aa5b2'
        }
      };
      api.saveTheme(theme).then((result) => { if (result) toast('Theme saved and applied.', 'success'); });
      break;
    }
    case 'open-downloads-folder': api.openDownloadsFolder(); break;
    case 'clear-downloads': api.clearDownloads(); break;
    case 'cancel-download': api.cancelDownload(id); break;
    case 'open-download': api.openDownload(id); break;
    case 'show-download': api.showDownload(id); break;
    case 'open-url': api.openUrl(url, true); closePanel(); break;
    case 'remove-bookmark': api.removeBookmark(url); break;
    case 'save-bookmark': { const row = button.closest('[data-bookmark-row]'); api.updateBookmark(id, { title: row?.querySelector('.bookmark-title-input')?.value || '', folder: row?.querySelector('.bookmark-folder-select')?.value || 'General' }).then((ok) => toast(ok ? 'Bookmark updated.' : 'Could not save bookmark.', ok ? 'success' : 'error')); break; }
    case 'clear-history': confirmAction('Clear browsing history?', 'Delete all browsing history saved in this Veyro profile?', { confirmLabel: 'Clear history', danger: true }).then((ok) => { if (ok) api.clearHistory(); }); break;
    case 'switch-workspace': api.switchWorkspace(id); closePanel(); break;
    case 'create-workspace': {
      const input = $('#new-workspace-name');
      api.createWorkspace(input?.value || 'New workspace').then((result) => { if (result) toast(`Created ${result.name}`, 'success'); });
      break;
    }
    case 'save-start-page': {
      const value = $('#start-page-url')?.value?.trim() || 'beta://newtab';
      api.setSetting('startPage', value).then((ok) => toast(ok ? 'Startup page saved.' : 'Use beta://newtab or a secure https:// address.', ok ? 'success' : 'error'));
      break;
    }
    case 'check-updates': button.disabled = true; api.checkUpdates().finally(() => { button.disabled = false; }); break;
    case 'download-update': button.disabled = true; api.downloadUpdate().finally(() => { button.disabled = false; }); break;
    case 'install-update': api.installUpdate(); break;
    case 'clear-cookies': confirmAction('Clear site data?', 'This removes cookies and stored website data. You may be signed out of websites.', { confirmLabel: 'Clear site data', danger: true }).then((ok) => { if (ok) api.clearCookies(); }); break;
    case 'devtools': api.toggleDevTools(); break;
    case 'admin-action': runAdminAction(id).catch((error) => toast(`Admin action failed: ${error.message}`, 'error')); break;
    case 'admin-local-maintenance': {
      const enabled = button.dataset.enabled === 'true';
      const result = await api.setLocalMaintenance(enabled);
      if (!result?.ok) toast(result?.message || 'Could not change local maintenance.', 'error');
      else { toast(result.message || 'Local maintenance updated.', 'success'); if (!enabled) { adminInfo = await api.getAdminInfo(); renderPanel(); } }
      break;
    }
    case 'admin-global-maintenance': {
      const enabled = button.dataset.enabled === 'true';
      const token = $('#global-maintenance-token')?.value || '';
      const message = $('#global-maintenance-message')?.value || '';
      button.disabled = true;
      try {
        const result = await api.setGlobalMaintenance({ enabled, token, message });
        if (!result?.ok) toast(result?.message || 'Global maintenance could not be updated.', 'error');
        else { toast(enabled ? 'Worldwide maintenance enabled.' : 'Worldwide maintenance disabled.', 'success'); }
      } finally { button.disabled = false; }
      break;
    }
    case 'admin-add-credits': {
      const amount = Number($('#admin-credit-amount')?.value);
      api.addTestCredits(amount).then(async (result) => {
        if (!result?.ok) { toast(result?.message || 'Could not add test credits.', 'error'); return; }
        appState = await api.getState();
        adminInfo = result.info || adminInfo;
        renderPanel();
        toast(`Added ${result.amount.toLocaleString()} test credits. Balance saved.`, 'success');
      }).catch((error) => toast(`Credit test failed: ${error.message}`, 'error'));
      break;
    }
    case 'admin-lock':
      api.lockAdmin();
      adminUnlocked = false;
      adminInfo = null;
      renderPanel();
      toast('Admin dashboard locked.', 'info');
      break;
  }
}

function bindPageInputProxy() {
  const proxy = $('#page-input-proxy');
  const region = $('#web-content');
  if (!proxy || !region) return;
  const modifiersFor = (event) => {
    const modifiers = [];
    if (event.shiftKey) modifiers.push('shift');
    if (event.ctrlKey) modifiers.push('control');
    if (event.altKey) modifiers.push('alt');
    if (event.metaKey) modifiers.push('meta');
    return modifiers;
  };
  const positionFor = (event) => {
    const rect = region.getBoundingClientRect();
    return { x: Math.round(event.clientX - rect.left), y: Math.round(event.clientY - rect.top) };
  };
  let pendingMove = null;
  let moveFrame = 0;
  const send = (type, event, extra = {}) => {
    const point = positionFor(event);
    api.forwardPageInput({ type, ...point, modifiers: modifiersFor(event), ...extra });
  };
  proxy.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    pendingMove = { event, point: positionFor(event), modifiers: modifiersFor(event) };
    if (moveFrame) return;
    moveFrame = requestAnimationFrame(() => {
      moveFrame = 0;
      if (!pendingMove) return;
      api.forwardPageInput({ type: 'mouseMove', ...pendingMove.point, modifiers: pendingMove.modifiers });
      pendingMove = null;
    });
  }, { passive: true });
  proxy.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse') return;
    event.preventDefault();
    try { proxy.setPointerCapture(event.pointerId); } catch { }
    const buttons = ['left', 'middle', 'right'];
    send('mouseDown', event, { button: buttons[event.button] || 'left', clickCount: Math.max(1, event.detail || 1) });
  });
  proxy.addEventListener('pointerup', (event) => {
    if (event.pointerType !== 'mouse') return;
    event.preventDefault();
    const buttons = ['left', 'middle', 'right'];
    send('mouseUp', event, { button: buttons[event.button] || 'left', clickCount: Math.max(1, event.detail || 1) });
    try { proxy.releasePointerCapture(event.pointerId); } catch { }
  });
  proxy.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') send('mouseLeave', event);
  });
  proxy.addEventListener('pointercancel', (event) => {
    if (event.pointerType !== 'mouse') return;
    const buttons = ['left', 'middle', 'right'];
    send('mouseUp', event, { button: buttons[event.button] || 'left', clickCount: 1 });
  });
  proxy.addEventListener('wheel', (event) => {
    event.preventDefault();
    send('mouseWheel', event, { deltaX: event.deltaX, deltaY: event.deltaY });
  }, { passive: false });
  proxy.addEventListener('contextmenu', (event) => event.preventDefault());
}

function bindEvents() {
  $('#update-prompt-later')?.addEventListener('click', hideUpdatePrompt);
  $('#update-prompt-download')?.addEventListener('click', async () => {
    updateDownloadStarted = true;
    showUpdatePrompt({ type: 'downloading', version: updatePromptVersion });
    const ok = await api.downloadUpdate();
    if (!ok) { updateDownloadStarted = false; toast('The update could not be downloaded. Check your connection and try again.', 'warning'); }
  });
  $('#update-prompt-install')?.addEventListener('click', () => api.installUpdate());
  $('#update-welcome-continue')?.addEventListener('click', async () => {
    const button = $('#update-welcome-continue');
    button.disabled = true;
    try {
      await api.dismissUpdateWelcome();
      const layer = $('#update-welcome-layer');
      layer?.classList.remove('is-visible');
      window.setTimeout(() => {
        layer?.classList.add('hidden');
        setChromeOverlay('update-welcome', false);
      }, 260);
    } catch (error) {
      toast(`Could not save update confirmation: ${error.message}`, 'error');
    } finally {
      button.disabled = false;
    }
  });

  bindPageInputProxy();
  $('#startup-skip')?.addEventListener('click', async () => {
    $('#startup-loader-status').textContent = 'Opening your workspace…';
    const ok = await api.skipStartup();
    if (ok) hideStartupLoader('manual-skip');
  });
  $('#startup-retry')?.addEventListener('click', async () => {
    const button = $('#startup-retry');
    button.disabled = true;
    $('#startup-loader-status').textContent = 'Retrying browser startup…';
    $('#startup-loader')?.classList.remove('can-recover');
    const ok = await api.retryStartup();
    if (!ok) { button.disabled = false; $('#startup-loader')?.classList.add('can-recover'); $('#startup-loader-status').textContent = 'Could not restart loading. You can skip to the browser.'; }
  });
  $('#add-tab').addEventListener('click', () => api.createTab('beta://newtab'));
  $('#tabs-scroll-left').addEventListener('click', () => scrollTabs(-1));
  $('#tabs-scroll-right').addEventListener('click', () => scrollTabs(1));
  $('#tab-list').addEventListener('scroll', updateTabScrollControls, { passive: true });
  $('#tab-list').addEventListener('wheel', (event) => {
    const vertical = document.body.classList.contains('tabs-left') || document.body.classList.contains('tabs-right');
    const delta = vertical ? event.deltaY : (Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY);
    if (Math.abs(delta) > 0) { event.preventDefault(); listScrollBy($('#tab-list'), vertical ? 0 : delta, vertical ? delta : 0); }
  }, { passive: false });
  $('#command-form').addEventListener('submit', (event) => { event.preventDefault(); runCommand($('#command-input').value); });
  $('#command-input').addEventListener('input', () => renderCommandSuggestions($('#command-input').value));
  $('#command-layer').addEventListener('click', (event) => { if (event.target === $('#command-layer')) closeCommandBar(); });
  $('#command-suggestions').addEventListener('click', (event) => { const chip = event.target.closest('.command-suggestion'); if (chip) { $('#command-input').value = chip.textContent; runCommand(chip.textContent); } });
  $('#go-back').addEventListener('click', () => api.goBack());
  $('#go-forward').addEventListener('click', () => api.goForward());
  $('#reload-page').addEventListener('click', () => currentTab()?.loading ? api.stop() : api.reload());
  $('#home-page').addEventListener('click', () => api.home());
  const addressForm = $('#address-form');
  const addressInput = $('#address-input');
  const expandAddress = () => { addressForm.classList.add('is-expanded'); addressInput.focus(); addressInput.select(); };
  $('#address-expand').addEventListener('click', expandAddress);
  addressForm.addEventListener('submit', (event) => { event.preventDefault(); const value = addressInput.value; api.navigate(value); addressInput.blur(); });
  addressInput.addEventListener('focus', () => { addressForm.classList.add('is-expanded'); addressInput.select(); });
  addressInput.addEventListener('blur', () => { if (!addressInput.value.trim()) addressForm.classList.remove('is-expanded'); });
  $('#bookmark-current').addEventListener('click', async () => {
    const tab = currentTab();
    if (!tab) return;
    const existing = appState.bookmarks?.some((item) => item.url === tab.url);
    if (existing) {
      await api.removeBookmark(tab.url);
      toast('Bookmark removed.', 'success');
    } else {
      const result = await api.addBookmark();
      if (result) toast('Bookmark saved.', 'success');
    }
  });
  $('#main-menu-button').addEventListener('click', () => openPanel('settings'));
  $('#beta-account-button').addEventListener('click', () => openPanel('profile'));
  const accountMenu = $('#beta-account-menu');
  accountMenu.addEventListener('pointerenter', () => {
    const rect = $('#beta-account-button').getBoundingClientRect();
    api.showAccountPopover({ x: rect.x, y: rect.y, width: rect.width, height: rect.height });
  });
  accountMenu.addEventListener('pointerleave', () => api.hideAccountPopover());
  $('#find-close').addEventListener('click', () => closeFindBar());
  $('#find-input').addEventListener('input', () => { currentFind = $('#find-input').value; if (currentFind) api.findInPage(currentFind); else api.stopFind(); });
  $('#panel-close').addEventListener('click', closePanel);
  $('#beta-explore-next').addEventListener('click', () => betaExploreIndex >= betaExploreSteps.length - 1 ? closeBetaExplore(true) : showBetaExplore(betaExploreIndex + 1));
  $('#beta-explore-back').addEventListener('click', () => showBetaExplore(betaExploreIndex - 1));
  $('#beta-explore-skip').addEventListener('click', () => closeBetaExplore(false));
  $('#settings-toggle').addEventListener('click', () => {
    settingsExpanded = !settingsExpanded;
    render();
  });
  $('#quick-access-toggle').addEventListener('click', () => { quickAccessExpanded = !quickAccessExpanded; render(); });
  $('#minimize-window').addEventListener('click', () => api.windowMinimize());
  $('#maximize-window').addEventListener('click', () => api.windowToggleMaximize());
  $('#close-window').addEventListener('click', () => api.windowClose());
  $$('.side-item[data-panel]').forEach((button) => button.addEventListener('click', () => openPanel(button.dataset.panel)));
  $('#panel-content').addEventListener('click', handlePanelAction);
  $('#panel-content').addEventListener('submit', async (event) => {
    if (event.target?.id === 'save-session-form') {
      event.preventDefault();
      const name = $('#save-session-name')?.value || '';
      const result = await api.saveSession(name);
      if (result?.ok) { appState.savedSessions = result.savedSessions || []; renderPanel(); toast('Tabs saved as a named session.', 'success'); }
      else toast(result?.message || 'Could not save this session.', 'error');
    } else if (event.target?.id === 'publish-item-form') {
      event.preventDefault();
      const type = $('#market-item-type')?.value || 'theme';
      let payload = {};
      if (type === 'theme') { const image = $('#market-theme-image')?.files?.[0]; let backgroundImageDataUrl = ''; if (image) { if (image.size > 1.2 * 1024 * 1024) { toast('Theme images must be 1.2 MB or smaller.', 'error'); return; } backgroundImageDataUrl = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result || '')); reader.onerror = reject; reader.readAsDataURL(image); }); } payload = { colors: { accent: $('#market-accent')?.value, background: $('#market-background')?.value, surface: $('#market-surface')?.value, surface2: '#2a303b', text: '#eef1f6', muted: '#9aa4b2' }, backgroundImageDataUrl }; }
      else if (type === 'font') payload = { fontFamily: $('#market-font-family')?.value };
      else if (type === 'tool') payload = { toolType: $('#market-tool-type')?.value };
      else if (type === 'mod') payload = { tabDensity: $('#market-mod-density')?.value, sidebarWidth: Number($('#market-mod-sidebar')?.value), buttonShape: $('#market-mod-shape')?.value };
      else if (type === 'extension') {
        const feature = $('#market-extension-feature')?.value || 'quick-link';
        payload = feature === 'quick-link' ? { feature, title: $('#market-extension-title')?.value, url: $('#market-extension-url')?.value } : { feature };
      }
      const result = await api.publishMarketplaceItem({ type, sellerName: $('#market-creator-name')?.value, name: $('#market-item-name')?.value, description: $('#market-item-description')?.value, priceCredits: $('#market-item-price')?.value, payload });
      if (result?.ok) { toast(`Published to your local Veyro Shop. ${result.publishingFee || 100} C publishing fee charged. Export the package to share it.`, 'success'); appState = await api.getState(); renderPanel(); }
      else toast(result?.message || 'Could not publish that item.', 'error');
    } else if (event.target?.id === 'checklist-form') {
      event.preventDefault();
      const input = $('#checklist-title');
      const ok = await api.checklistAdd(input?.value || '');
      if (ok) { input.value = ''; toast('Added to your reading checklist.', 'success'); }
    } else if (event.target?.id === 'bookmark-folder-form') {
      event.preventDefault();
      const input = $('#bookmark-folder-name');
      const result = await api.createBookmarkFolder(input?.value || '');
      if (result) { toast(`Folder "${result}" created.`, 'success'); renderPanel(); }
      else toast('Enter a folder name first.', 'warning');
    } else if (event.target?.id === 'beta-profile-form') {
      event.preventDefault();
      const result = await api.saveLocalProfile({
        displayName: $('#beta-profile-name')?.value,
        email: $('#beta-profile-email')?.value,
        description: $('#beta-profile-description')?.value,
        avatarDataUrl: pendingProfileAvatarDataUrl,
        removeAvatar: removeProfileAvatar
      });
      if (result?.ok) {
        pendingProfileAvatarDataUrl = null;
        removeProfileAvatar = false;
        appState = await api.getState();
        render();
        toast(result.welcomeCredits ? `Local Veyro Account profile saved. You received ${result.welcomeCredits} C welcome credits.` : 'Local Veyro Account profile saved.', 'success');
      }
      else toast(result?.message || 'Could not save your profile.', 'error');
    } else if (event.target?.id === 'admin-login-form') {
      event.preventDefault();
      unlockAdmin().catch((error) => toast(`Admin login failed: ${error.message}`, 'error'));
    }
  });
  $('#panel-content').addEventListener('input', (event) => {
    if (event.target?.id === 'shop-search') {
      shopSearch = event.target.value;
      const cursor = event.target.selectionStart;
      renderPanel();
      const next = $('#shop-search');
      if (next) { next.focus(); next.setSelectionRange(cursor, cursor); }
    }
  });
  $('#panel-content').addEventListener('change', async (event) => {
    if (event.target?.id === 'shop-sort') { shopSort = event.target.value; renderPanel(); return; }
    if (event.target?.id === 'beta-profile-avatar-preset') {
      const preset = PRELOADED_PROFILE_AVATARS[event.target.value];
      if (!preset) return;
      pendingProfileAvatarDataUrl = preset; removeProfileAvatar = false;
      const preview = $('#beta-profile-avatar-preview');
      if (preview) { preview.replaceChildren(); const image = document.createElement('img'); image.src = preset; image.alt = 'Profile picture preview'; preview.appendChild(image); }
      return;
    }
    if (event.target?.id === 'beta-profile-picture') {
      const file = event.target.files?.[0];
      if (!file) return;
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 1024 * 1024) {
        event.target.value = '';
        toast('Choose a PNG, JPEG or WebP image smaller than 1 MB.', 'warning');
        return;
      }
      try {
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Could not read that image.'));
          reader.readAsDataURL(file);
        });
        if (!isSafeProfileAvatar(dataUrl)) throw new Error('That image format is not supported.');
        pendingProfileAvatarDataUrl = dataUrl;
        removeProfileAvatar = false;
        const preview = $('#beta-profile-avatar-preview');
        if (preview) { preview.replaceChildren(); const image = document.createElement('img'); image.src = dataUrl; image.alt = 'Profile picture preview'; preview.appendChild(image); }
      } catch (error) { toast(error.message || 'Could not load the profile picture.', 'error'); }
      return;
    }
    const checklistToggle = event.target.closest('[data-checklist-toggle]');
    if (checklistToggle) await api.checklistToggle(checklistToggle.dataset.checklistToggle, checklistToggle.checked);
    const setting = event.target.dataset.setting;
    if (setting) { await updateSetting(setting, event.target.value); if (setting === 'homeBackgroundMode') document.querySelectorAll('[data-home-bg-mode-group]').forEach((node) => node.classList.toggle('hidden', node.dataset.homeBgModeGroup !== event.target.value)); }
    const textSetting = event.target.dataset.settingText;
    if (textSetting) await updateSetting(textSetting, event.target.value);
    if (event.target.id === 'market-item-type') {
      $('#creator-theme-fields')?.classList.toggle('hidden', event.target.value !== 'theme');
      $('#creator-font-fields')?.classList.toggle('hidden', event.target.value !== 'font');
      $('#creator-tool-fields')?.classList.toggle('hidden', event.target.value !== 'tool');
      $('#creator-mod-fields')?.classList.toggle('hidden', event.target.value !== 'mod');
      $('#creator-extension-fields')?.classList.toggle('hidden', event.target.value !== 'extension');
    }
    if (event.target.id === 'market-extension-feature') $('#creator-quicklink-fields')?.classList.toggle('hidden', event.target.value !== 'quick-link');
  });
  $('#panel-content').addEventListener('click', async (event) => {
    const settingsJump = event.target.closest('[data-settings-jump]');
    if (settingsJump) { $('#settings-' + settingsJump.dataset.settingsJump)?.scrollIntoView({ behavior: appState.settings?.reduceMotion ? 'auto' : 'smooth', block: 'start' }); return; }
    const shopItem = event.target.closest('[data-shop-open]');
    if (shopItem && !event.target.closest('[data-action]')) {
      const item = (appState.marketplace?.listings || []).find((entry) => entry.id === shopItem.dataset.shopOpen);
      if (item) showShopItemDetails(item);
      return;
    }
    const filter = event.target.closest('[data-shop-filter]');
    if (filter) { shopFilter = filter.dataset.shopFilter; renderPanel(); return; }
    const themeCard = event.target.closest('[data-theme-id]');
    if (themeCard) await updateSetting('theme', themeCard.dataset.themeId);
    const toggle = event.target.closest('[data-setting-toggle]');
    if (toggle) {
      const key = toggle.dataset.settingToggle;
      await updateSetting(key, !appState.settings[key]);
    }
  });
  let rightShiftTimer = null;
  window.addEventListener('keydown', (event) => {
    if (event.code === 'ShiftRight' && !event.repeat) { clearTimeout(rightShiftTimer); rightShiftTimer = setTimeout(openCommandBar, 2000); }
    if (event.ctrlKey && ['l', 'k'].includes(event.key.toLowerCase())) { event.preventDefault(); expandAddress(); }
    else if (event.key === '/' && !event.ctrlKey && !event.altKey && !event.metaKey && !['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName) && !document.activeElement?.isContentEditable) { event.preventDefault(); expandAddress(); }
    else if (event.ctrlKey && event.key.toLowerCase() === 't') { event.preventDefault(); api.createTab('beta://newtab'); }
    else if (event.ctrlKey && event.key.toLowerCase() === 'w') { event.preventDefault(); api.closeTab(appState.activeTabId); }
    else if (event.ctrlKey && event.key.toLowerCase() === 'f') { event.preventDefault(); showFindBar(); }
    else if (event.key === 'Escape' && activePanel) closePanel();
  });
  window.addEventListener('keyup', (event) => { if (event.code === 'ShiftRight') { clearTimeout(rightShiftTimer); rightShiftTimer = null; } });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !$('#command-layer').classList.contains('hidden')) { event.preventDefault(); closeCommandBar(); } }, true);
  const observer = new ResizeObserver(() => { scheduleContentBounds(); updateTabScrollControls(); });
  observer.observe($('#web-content'));
  window.addEventListener('resize', scheduleContentBounds);
}

function showFindBar() {
  $('#find-bar').classList.remove('hidden');
  $('#find-input').focus();
  $('#find-input').select();
}
function closeFindBar() {
  $('#find-bar').classList.add('hidden');
  $('#find-input').value = '';
  currentFind = '';
  api.stopFind();
}

let startupRecoveryTimer = null;
let startupFailsafeTimer = null;
function hideStartupLoader(reason = 'ready') {
  if (startupRecoveryTimer) clearTimeout(startupRecoveryTimer);
  if (startupFailsafeTimer) clearTimeout(startupFailsafeTimer);
  startupRecoveryTimer = null;
  startupFailsafeTimer = null;
  const loader = $('#startup-loader');
  if (!loader) return;
  loader.classList.add('is-hidden');
  loader.setAttribute('aria-hidden', 'true');
  const status = $('#startup-loader-status');
  if (status) status.textContent = reason === 'timeout' ? 'Opening your workspace…' : 'Workspace ready';
  $('#startup-loader-actions')?.classList.remove('visible');
  setChromeOverlay('startup-loader', false);
}

function consumeState(next) {
  if (!next) return;
  appState = next;
  applyGlobalWallpaper();
  document.body.classList.toggle('has-internal-panel', !!currentTab()?.internalPage);
  if (next.startupLoading === false) hideStartupLoader('ready');
  renderUpdateWelcome(next.pendingUpdateNotice);
  const latestUpdate = (next.updateLogs || []).find((entry) => entry?.type === 'downloaded' || entry?.type === 'available');
  if (next.updateDownloaded && latestUpdate?.type === 'downloaded') showUpdatePrompt(latestUpdate);
  else if (latestUpdate?.type === 'available' && !next.updateDownloaded) showUpdatePrompt(latestUpdate);
  const active = currentTab();
  if (active?.internalPage) activePanel = active.internalPage;
  else if (activePanel && activePanel !== 'home') activePanel = null;
  render();
}

async function init() {
  setChromeOverlay('startup-loader', true);
  bindEvents();
  api.onState(consumeState);
  api.onTabs((payload) => {
    if (!appState) return;
    appState.tabs = payload.tabs || [];
    appState.activeTabId = payload.activeTabId;
    appState.activeWorkspaceId = payload.activeWorkspaceId;
    const active = currentTab();
    activePanel = active?.internalPage || null;
    document.body.classList.toggle('has-internal-panel', !!activePanel);
    // The real webpage is a native WebContentsView underneath the transparent
    // browser chrome. Never leave an opaque placeholder over that viewport.
    $('#page-placeholder').classList.add('hidden');
    $('#page-placeholder').setAttribute('aria-hidden', 'true');
    if (activePanel) { $('#panel-overlay').classList.remove('hidden'); api.setPanelOpen(true); }
    else { $('#panel-overlay').classList.add('hidden'); api.setPanelOpen(false); }
    renderTabs();
    renderHomeSurface();
    applyAppearance();
    if (activePanel) renderPanel();
  });
  api.onDownload((download) => {
    if (!appState) return;
    const index = appState.downloads.findIndex((item) => item.id === download.id);
    if (index >= 0) appState.downloads[index] = download;
    else appState.downloads.unshift(download);
    if (activePanel === 'downloads') renderPanel();
  });
  api.onUpdate((entry) => {
    if (entry.type === 'downloading') { updateDownloadStarted = true; showUpdatePrompt({ type: 'downloading', version: updatePromptVersion }); }
    if (entry.type === 'progress') {
      updateProgress = entry.percent;
      const fill = $('#update-prompt-progress-fill');
      if (fill) fill.style.width = `${Math.max(0, Math.min(100, Number(entry.percent) || 0))}%`;
    } else if (entry.type === 'downloaded') { updateProgress = null; updateDownloadStarted = false; }
    if (appState && entry.logs) appState.updateLogs = entry.logs;
    if (appState && entry.updateDownloaded !== undefined) appState.updateDownloaded = entry.updateDownloaded;
    if (entry.type === 'available' || entry.type === 'downloaded') showUpdatePrompt(entry);
    if (activePanel === 'updates') renderPanel();
  });
  api.onToast((item) => toast(item.message, item.kind));
  api.onSpeedTestProgress((payload) => updateSpeedTestProgress(payload));
  api.onStartIntro(() => startStartupIntro());
  api.onLoadingComplete((payload) => hideStartupLoader(payload?.reason || 'ready'));
  startupRecoveryTimer = window.setTimeout(() => {
    const loader = $('#startup-loader');
    if (!loader || loader.classList.contains('is-hidden')) return;
    loader.classList.add('can-recover');
    const status = $('#startup-loader-status');
    if (status) status.textContent = 'Still preparing? You can skip or retry startup.';
  }, 4000);
  // Renderer-side fail-safe mirrors the main-process ten-second timeout. Even if
  // the IPC completion event is lost, the loading overlay cannot trap the user.
  startupFailsafeTimer = window.setTimeout(() => hideStartupLoader('timeout'), 10000);
  api.onPageInfo((info) => {
    if (!appState) return;
    const tab = appState.tabs.find((item) => item.id === info.id);
    if (tab) Object.assign(tab, info);
    if (info.id === appState.activeTabId) {
      $('#address-input').value = info.url === 'beta://newtab' ? '' : info.url;
      $('#go-back').disabled = !info.canGoBack;
      $('#go-forward').disabled = !info.canGoForward;
      $('#page-status').textContent = info.loading ? 'Loading...' : 'Ready';
      $('#reload-page').title = info.loading ? 'Stop loading' : 'Reload page';
      $('#reload-page').setAttribute('aria-label', info.loading ? 'Stop loading' : 'Reload page');
    }
    renderTabs();
  });
  // Focus and panel events originate from browser-page keyboard shortcuts.
  api.onFocusAddress(() => { $('#address-input').focus(); $('#address-input').select(); });
  api.onFocusFind(showFindBar);
  api.onCommandBar(openCommandBar);
  api.onClosePanel(() => { activePanel = null; $('#panel-overlay').classList.add('hidden'); api.setPanelOpen(false); render(); });
  api.onOpenPanel((payload) => displayPanel(payload?.panel || 'downloads', payload?.focus || null));
  api.onWindowState(({ maximized } = {}) => {
    const button = $('#maximize-window');
    if (!button) return;
    button.textContent = maximized ? 'R' : '[]';
    button.title = maximized ? 'Restore' : 'Maximize';
    button.setAttribute('aria-label', button.title);
  });
  $('#titlebar').addEventListener('dblclick', (event) => {
    if (event.target.closest('button, #tab-strip, #window-controls')) return;
    api.windowToggleMaximize();
  });
  const initial = await api.getState();
  consumeState(initial);
  scheduleContentBounds();
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  api.signalUiReady();
  let exploreSeen = false; try { exploreSeen = localStorage.getItem('betaExploreSeen') === '1'; } catch { }
  if (!exploreSeen) window.setTimeout(() => showBetaExplore(0), 900);
}

init().catch((error) => {
  console.error('[Beta UI] Initialization failed:', error);
  toast(`Browser UI error: ${error.message}`, 'error');
  const intro = $('#startup-intro');
  if (intro) { intro.classList.add('is-leaving'); window.setTimeout(() => intro.remove(), 500); }
  // Never strand the native webpage behind a stale startup overlay if a
  // secondary UI widget failed to initialize. The browser shell remains usable
  // for basic page rendering/navigation while the error is visible.
  try { api.signalUiReady(); } catch (signalError) { console.error('[Beta UI] Could not signal fallback readiness:', signalError); }
});
