/**
 * Popup Dashboard Controller
 * ==========================
 * Controls the toggle switches and displays live board stats
 * from the active minesweeperonline.com tab.
 */

'use strict';

const extAPI = typeof browser !== 'undefined' ? browser : chrome;

const DEFAULT_SETTINGS = {
  hintsEnabled: true,
  showSafe: true,
  showMines: true,
  hideFlaggedMines: false
};

// Grab HTML elements
const hintsEnabledCheckbox = document.getElementById('hintsEnabled');
const showSafeCheckbox = document.getElementById('showSafe');
const showMinesCheckbox = document.getElementById('showMines');
const hideFlaggedCheckbox = document.getElementById('hideFlaggedMines');

const optionsCard = document.getElementById('optionsCard');
const statusBadge = document.getElementById('statusBadge');
const boardSizeText = document.getElementById('boardSize');
const safeCountText = document.getElementById('safeCount');
const mineCountText = document.getElementById('mineCount');
const siteMessage = document.getElementById('siteMessage');
const rescanBtn = document.getElementById('rescanBtn');
const openSiteBtn = document.getElementById('openSiteBtn');


/**
 * Send a message to the active browser tab's content script.
 * Calls callback(null) if the active tab is not minesweeperonline.com.
 */
function sendToActiveTab(message, callback) {
  if (typeof browser !== 'undefined' && browser.tabs) {
    browser.tabs.query({ active: true, currentWindow: true }).then(function (tabs) {
      if (!tabs || tabs.length === 0) {
        callback(null);
        return;
      }
      browser.tabs.sendMessage(tabs[0].id, message).then(
        function (response) { callback(response); },
        function () { callback(null); }
      );
    });
  } else if (typeof chrome !== 'undefined' && chrome.tabs) {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      if (!tabs || tabs.length === 0) {
        callback(null);
        return;
      }
      chrome.tabs.sendMessage(tabs[0].id, message, function (response) {
        if (chrome.runtime.lastError) {
          callback(null);
        } else {
          callback(response);
        }
      });
    });
  }
}


/**
 * Update the visual state of the popup based on whether hints are ON or OFF.
 */
function updateToggleUI(hintsOn) {
  if (hintsOn) {
    statusBadge.textContent = 'Active';
    statusBadge.className = 'badge badge-on';
    optionsCard.classList.remove('card-dimmed');
  } else {
    statusBadge.textContent = 'Paused';
    statusBadge.className = 'badge badge-off';
    optionsCard.classList.add('card-dimmed');
  }
}


/**
 * Update the Live Board Status card from the content script response.
 */
function updateStatsUI(status) {
  if (!status || !status.connected) {
    boardSizeText.textContent = '--';
    safeCountText.textContent = '0';
    mineCountText.textContent = '0';
    siteMessage.textContent = 'Open minesweeperonline.com to see live hints.';
    rescanBtn.disabled = true;
    return;
  }

  rescanBtn.disabled = false;
  boardSizeText.textContent = status.rows > 0 ? (status.rows + ' × ' + status.cols) : '--';
  safeCountText.textContent = String(status.safeCount || 0);
  mineCountText.textContent = String(status.mineCount || 0);

  if (!hintsEnabledCheckbox.checked) {
    siteMessage.textContent = 'Hints are turned off.';
  } else if (status.gameStatus === 'won') {
    siteMessage.textContent = 'You won the game!';
  } else if (status.gameStatus === 'lost') {
    siteMessage.textContent = 'Game over — click the smiley face to restart.';
  } else if (status.safeCount === 0 && status.mineCount === 0) {
    siteMessage.textContent = 'Click any cell (or no guaranteed moves yet).';
  } else {
    siteMessage.textContent = 'Connected to minesweeperonline.com';
  }
}


/**
 * Read saved settings from browser storage (works in both Firefox and Chrome).
 */
function getStoredSettings(callback) {
  if (typeof browser !== 'undefined' && browser.storage) {
    browser.storage.local.get(DEFAULT_SETTINGS).then(callback);
  } else if (typeof chrome !== 'undefined' && chrome.storage) {
    chrome.storage.local.get(DEFAULT_SETTINGS, callback);
  }
}


/**
 * Save a single setting and refresh the live stats shortly after.
 */
function saveSetting(key, value) {
  const update = {};
  update[key] = value;

  function afterSave() {
    updateToggleUI(hintsEnabledCheckbox.checked);
    setTimeout(refreshStatus, 60);
  }

  if (typeof browser !== 'undefined' && browser.storage) {
    browser.storage.local.set(update).then(afterSave);
  } else if (typeof chrome !== 'undefined' && chrome.storage) {
    chrome.storage.local.set(update, afterSave);
  }
}


function refreshStatus() {
  sendToActiveTab({ type: 'GET_STATUS' }, function (response) {
    updateStatsUI(response);
  });
}


// Load saved settings when the popup opens
getStoredSettings(function (stored) {
  const settings = Object.assign({}, DEFAULT_SETTINGS, stored);

  hintsEnabledCheckbox.checked = settings.hintsEnabled;
  showSafeCheckbox.checked = settings.showSafe;
  showMinesCheckbox.checked = settings.showMines;
  hideFlaggedCheckbox.checked = settings.hideFlaggedMines;

  updateToggleUI(settings.hintsEnabled);
  refreshStatus();
});

// Listen for switch changes
hintsEnabledCheckbox.addEventListener('change', function () {
  saveSetting('hintsEnabled', hintsEnabledCheckbox.checked);
});

showSafeCheckbox.addEventListener('change', function () {
  saveSetting('showSafe', showSafeCheckbox.checked);
});

showMinesCheckbox.addEventListener('change', function () {
  saveSetting('showMines', showMinesCheckbox.checked);
});

hideFlaggedCheckbox.addEventListener('change', function () {
  saveSetting('hideFlaggedMines', hideFlaggedCheckbox.checked);
});

// Manual Re-scan button
rescanBtn.addEventListener('click', function () {
  sendToActiveTab({ type: 'RESCAN_BOARD' }, function (response) {
    updateStatsUI(response);
  });
});

// Open minesweeperonline.com in a new tab
openSiteBtn.addEventListener('click', function () {
  extAPI.tabs.create({ url: 'https://minesweeperonline.com/' });
});
