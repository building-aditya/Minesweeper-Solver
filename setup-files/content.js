/**
 * Minesweeper Online Page Connector
 * ==================================
 * Connects solvinglogic.js to the live board on minesweeperonline.com.
 *
 * Performance design:
 *   - Watches the game container with MutationObserver (no constant polling!).
 *   - Caches the DOM grid and skips solving if the board hasn't changed.
 *   - Respects popup toggle switches immediately via browser storage events.
 */

'use strict';

// Works in both Firefox (`browser`) and Chromium (`chrome`)
const extAPI = typeof browser !== 'undefined' ? browser : chrome;

const DEFAULT_SETTINGS = {
  hintsEnabled: true,
  showSafe: true,
  showMines: true,
  hideFlaggedMines: false
};

let settings = Object.assign({}, DEFAULT_SETTINGS);
let cellElements = [];      // 2D array: cellElements[row][col] = DOM <div>
let lastBoardSignature = '';
let lastSolution = { safeCells: [], mineCells: [], contradiction: false };
let updateTimerId = null;
let boardObserver = null;


// ---------------------------------------------------------------------------
// 1. Reading the Board from minesweeperonline.com
// ---------------------------------------------------------------------------

/**
 * Find and cache all visible square <div> elements (IDs like "1_1", "1_2", ...).
 */
function loadBoardCells() {
  const firstCell = document.getElementById('1_1');
  if (!firstCell || firstCell.style.display === 'none') {
    cellElements = [];
    return;
  }

  // Reuse cached elements if the board size and DOM nodes haven't changed
  if (cellElements.length > 0 && cellElements[0][0] === firstCell && firstCell.isConnected) {
    const extraRow = document.getElementById((cellElements.length + 1) + '_1');
    const extraCol = document.getElementById('1_' + (cellElements[0].length + 1));
    const hasExtraRow = extraRow && extraRow.style.display !== 'none';
    const hasExtraCol = extraCol && extraCol.style.display !== 'none';

    if (!hasExtraRow && !hasExtraCol) {
      return;
    }
  }

  cellElements = [];
  for (let row = 1; ; row++) {
    const rowStart = document.getElementById(row + '_1');
    if (!rowStart || rowStart.style.display === 'none') {
      break;
    }

    const rowList = [];
    for (let col = 1; ; col++) {
      const cell = document.getElementById(row + '_' + col);
      if (!cell || cell.style.display === 'none') {
        break;
      }
      rowList.push(cell);
    }
    cellElements.push(rowList);
  }
}


/**
 * Convert a square's CSS class into a number:
 *   0..8 = opened number
 *   -1   = covered, flagged, or question-marked
 */
function readCellValue(element) {
  const match = /\bopen([0-8])\b/.exec(element.className);
  if (match) {
    return Number(match[1]);
  }
  return -1;
}


/**
 * Build a 2D number array from the current DOM board.
 */
function readBoardArray() {
  const board = [];
  for (let r = 0; r < cellElements.length; r++) {
    const rowValues = [];
    for (let c = 0; c < cellElements[r].length; c++) {
      rowValues.push(readCellValue(cellElements[r][c]));
    }
    board.push(rowValues);
  }
  return board;
}


/**
 * Check if the current game is still playing, won, or lost.
 */
function getGameStatus() {
  const face = document.getElementById('face');
  if (document.querySelector('.bombdeath') || (face && face.classList.contains('facedead'))) {
    return 'lost';
  }
  if (face && face.classList.contains('facewin')) {
    return 'won';
  }
  return 'playing';
}


// ---------------------------------------------------------------------------
// 2. Drawing and Clearing Highlights
// ---------------------------------------------------------------------------

/**
 * Remove all green/red hint classes from the board.
 */
function clearAllHighlights() {
  for (let r = 0; r < cellElements.length; r++) {
    for (let c = 0; c < cellElements[r].length; c++) {
      cellElements[r][c].classList.remove('solver-safe', 'solver-mine');
    }
  }
  if (boardObserver) {
    boardObserver.takeRecords(); // Ignore class changes we just made ourselves
  }
}


/**
 * Apply green (safe) and red (mine) classes according to user settings.
 */
function paintHighlights(solution) {
  clearAllHighlights();

  if (!settings.hintsEnabled || !solution || solution.contradiction) {
    return;
  }

  if (settings.showSafe) {
    for (let i = 0; i < solution.safeCells.length; i++) {
      const row = solution.safeCells[i][0];
      const col = solution.safeCells[i][1];
      if (cellElements[row] && cellElements[row][col]) {
        cellElements[row][col].classList.add('solver-safe');
      }
    }
  }

  if (settings.showMines) {
    for (let i = 0; i < solution.mineCells.length; i++) {
      const row = solution.mineCells[i][0];
      const col = solution.mineCells[i][1];
      const cell = cellElements[row] && cellElements[row][col];
      if (!cell) {
        continue;
      }

      // Optionally hide red highlight if the player already flagged this mine
      if (settings.hideFlaggedMines && cell.classList.contains('bombflagged')) {
        continue;
      }
      cell.classList.add('solver-mine');
    }
  }

  if (boardObserver) {
    boardObserver.takeRecords(); // Ignore class changes we just made ourselves
  }
}


// ---------------------------------------------------------------------------
// 3. Updating the Solver (Only When Needed)
// ---------------------------------------------------------------------------

function updateSolver(forceRun) {
  try {
    // Pause while the user is holding the mouse button down (smiley shows "ooh")
    const face = document.getElementById('face');
    if (face && face.classList.contains('faceooh')) {
      return;
    }

    loadBoardCells();
    if (cellElements.length === 0) {
      return;
    }

    // If hints are turned OFF, clear highlights and skip solving completely
    if (!settings.hintsEnabled) {
      clearAllHighlights();
      lastBoardSignature = '';
      lastSolution = { safeCells: [], mineCells: [], contradiction: false };
      return;
    }

    const status = getGameStatus();
    if (status !== 'playing') {
      clearAllHighlights();
      lastBoardSignature = '';
      lastSolution = { safeCells: [], mineCells: [], contradiction: false };
      return;
    }

    const board = readBoardArray();

    // Check if the board is completely unopened (before first click)
    let hasAnyOpenedCell = false;
    let signatureParts = [];
    for (let r = 0; r < board.length; r++) {
      signatureParts.push(board[r].join(','));
      if (!hasAnyOpenedCell) {
        for (let c = 0; c < board[r].length; c++) {
          if (board[r][c] >= 0) {
            hasAnyOpenedCell = true;
            break;
          }
        }
      }
    }

    if (!hasAnyOpenedCell) {
      clearAllHighlights();
      lastBoardSignature = '';
      lastSolution = { safeCells: [], mineCells: [], contradiction: false };
      return;
    }

    // Include flag status in signature only when hideFlaggedMines is enabled
    let signature = signatureParts.join('|');
    if (settings.hideFlaggedMines) {
      let flagSig = '';
      for (let r = 0; r < cellElements.length; r++) {
        for (let c = 0; c < cellElements[r].length; c++) {
          flagSig += cellElements[r][c].classList.contains('bombflagged') ? '1' : '0';
        }
      }
      signature += '#' + flagSig;
    }

    // Skip solving if nothing changed since the last run
    if (!forceRun && signature === lastBoardSignature) {
      return;
    }

    lastBoardSignature = signature;
    lastSolution = window.solveMinesweeperBoard(board);
    paintHighlights(lastSolution);
  } catch (error) {
    console.error('[Minesweeper Solver]', error);
  }
}


/**
 * Debounce rapid DOM updates (like flood-filling empty 0 cells) into one solve pass.
 */
function scheduleUpdate(delayMs) {
  if (updateTimerId !== null) {
    clearTimeout(updateTimerId);
  }
  updateTimerId = setTimeout(function () {
    updateTimerId = null;
    updateSolver(false);
  }, delayMs);
}


/**
 * Watch #game for class changes instead of polling with setInterval.
 */
function startWatchingBoard() {
  const gameContainer = document.getElementById('game') || document.body;

  if (boardObserver) {
    boardObserver.disconnect();
  }

  boardObserver = new MutationObserver(function (mutations) {
    // Ignore class mutations caused by our own highlight classes
    for (let i = 0; i < mutations.length; i++) {
      const target = mutations[i].target;
      if (target && target.id && target.id.indexOf('_') !== -1) {
        scheduleUpdate(20);
        return;
      }
      if (target && target.id === 'face') {
        scheduleUpdate(20);
        return;
      }
    }
  });

  boardObserver.observe(gameContainer, {
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'style'],
    childList: true
  });

  // Also check right after any mouse click finishes
  document.addEventListener('mouseup', function () {
    scheduleUpdate(25);
  }, true);
}


// ---------------------------------------------------------------------------
// 4. Settings & Communication with Popup Dashboard
// ---------------------------------------------------------------------------

function loadSettings() {
  if (typeof browser !== 'undefined' && browser.storage) {
    browser.storage.local.get(DEFAULT_SETTINGS).then(function (stored) {
      settings = Object.assign({}, DEFAULT_SETTINGS, stored);
      updateSolver(true);
    });
  } else if (typeof chrome !== 'undefined' && chrome.storage) {
    chrome.storage.local.get(DEFAULT_SETTINGS, function (stored) {
      settings = Object.assign({}, DEFAULT_SETTINGS, stored);
      updateSolver(true);
    });
  }
}

// React immediately when user flips a switch in the popup dashboard
extAPI.storage.onChanged.addListener(function (changes, areaName) {
  if (areaName !== 'local') {
    return;
  }

  let changed = false;
  for (const key in DEFAULT_SETTINGS) {
    if (changes[key]) {
      settings[key] = changes[key].newValue;
      changed = true;
    }
  }

  if (changed) {
    // Re-paint immediately if hints were toggled; run solver if turning ON
    if (settings.hintsEnabled && lastSolution && lastBoardSignature) {
      paintHighlights(lastSolution);
    } else {
      updateSolver(true);
    }
  }
});

// Answer requests from the popup dashboard (live stats or manual re-scan)
extAPI.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (!message || !message.type) {
    return;
  }

  if (message.type === 'GET_STATUS') {
    loadBoardCells();
    const rows = cellElements.length;
    const cols = rows > 0 ? cellElements[0].length : 0;

    sendResponse({
      connected: true,
      rows: rows,
      cols: cols,
      gameStatus: getGameStatus(),
      safeCount: lastSolution ? lastSolution.safeCells.length : 0,
      mineCount: lastSolution ? lastSolution.mineCells.length : 0,
      hintsEnabled: settings.hintsEnabled
    });
  } else if (message.type === 'RESCAN_BOARD') {
    updateSolver(true);
    const rows = cellElements.length;
    const cols = rows > 0 ? cellElements[0].length : 0;

    sendResponse({
      connected: true,
      rows: rows,
      cols: cols,
      gameStatus: getGameStatus(),
      safeCount: lastSolution ? lastSolution.safeCells.length : 0,
      mineCount: lastSolution ? lastSolution.mineCells.length : 0,
      hintsEnabled: settings.hintsEnabled
    });
  }
});

// Start up
startWatchingBoard();
loadSettings();
