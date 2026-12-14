/**
 * Minesweeper Solving Logic (Beginner-Friendly & Fast)
 * ====================================================
 * Works on a 2D array representing a minesweeperonline.com board:
 *   -1     = Covered (or flagged) cell
 *   0 to 8 = Opened cell showing how many mines are around it
 *
 * Returns an object:
 *   {
 *     safeCells:     [[row, col], ...],  // 100% guaranteed safe
 *     mineCells:     [[row, col], ...],  // 100% guaranteed mines
 *     contradiction: boolean             // true if board numbers clash
 *   }
 *
 * How it thinks (in order from fastest to deepest):
 *   1. Basic Rule:   If a number needs 0 mines -> all neighbors are safe.
 *                    If mines needed == unknown neighbors -> all are mines.
 *   2. Overlap Rule: Compare two nearby numbers that share unknown cells.
 *   3. Backtracking: On tough clusters, check if a cell can be both safe
 *                    and a mine. If only one choice works, it is guaranteed!
 */

'use strict';

// Limits keep the solver fast so your browser never freezes on big boards.
const SOLVER_TIME_LIMIT_MS = 80;
const SOLVER_MAX_STEPS = 30000;


/**
 * Return all valid neighbor cell IDs around (row, col).
 * A cell ID is a single number: row * totalCols + col.
 */
function getNeighborIds(row, col, totalRows, totalCols) {
  const neighbors = [];

  for (let dRow = -1; dRow <= 1; dRow++) {
    for (let dCol = -1; dCol <= 1; dCol++) {
      if (dRow === 0 && dCol === 0) {
        continue;
      }
      const nextRow = row + dRow;
      const nextCol = col + dCol;
      if (nextRow >= 0 && nextRow < totalRows && nextCol >= 0 && nextCol < totalCols) {
        neighbors.push(nextRow * totalCols + nextCol);
      }
    }
  }

  return neighbors;
}


/**
 * Turn every opened number on the board into a clue ("rule"):
 *   { cells: [cellId1, cellId2, ...], minesNeeded: number }
 *
 * Returns null if a number on the board is impossible (contradiction).
 */
function buildRules(board, cellStatus, totalRows, totalCols) {
  const rulesByKey = new Map();

  for (let row = 0; row < totalRows; row++) {
    for (let col = 0; col < totalCols; col++) {
      const number = board[row][col];
      if (number < 0) {
        continue; // Skip covered cells
      }

      let minesNeeded = number;
      const unknownCells = [];
      const neighbors = getNeighborIds(row, col, totalRows, totalCols);

      for (let i = 0; i < neighbors.length; i++) {
        const neighborId = neighbors[i];
        const nRow = Math.floor(neighborId / totalCols);
        const nCol = neighborId % totalCols;

        if (board[nRow][nCol] >= 0) {
          continue; // Already opened
        }

        if (cellStatus[neighborId] === 'mine') {
          minesNeeded--;
        } else if (cellStatus[neighborId] === 'unknown') {
          unknownCells.push(neighborId);
        }
      }

      // Check for impossible numbers
      if (minesNeeded < 0 || minesNeeded > unknownCells.length) {
        return null;
      }

      if (unknownCells.length === 0) {
        continue;
      }

      // Merge identical cell groups so we don't keep duplicate rules
      const key = unknownCells.join(',');
      if (rulesByKey.has(key)) {
        if (rulesByKey.get(key).minesNeeded !== minesNeeded) {
          return null; // Contradiction: same cells, different mine counts
        }
      } else {
        rulesByKey.set(key, { cells: unknownCells, minesNeeded: minesNeeded });
      }
    }
  }

  return Array.from(rulesByKey.values());
}


/**
 * Build a lookup table: cellId -> list of rule indices that mention that cell.
 */
function mapCellsToRules(rules) {
  const rulesForCell = new Map();

  for (let ruleIndex = 0; ruleIndex < rules.length; ruleIndex++) {
    const cells = rules[ruleIndex].cells;
    for (let i = 0; i < cells.length; i++) {
      const cellId = cells[i];
      if (!rulesForCell.has(cellId)) {
        rulesForCell.set(cellId, []);
      }
      rulesForCell.get(cellId).push(ruleIndex);
    }
  }

  return rulesForCell;
}


/**
 * Rule 1: Basic Counting.
 *   - 0 mines needed -> all cells in the rule are SAFE.
 *   - minesNeeded equals number of cells -> all cells in the rule are MINES.
 */
function applyBasicRule(rules, foundMines, foundSafe) {
  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i];

    if (rule.minesNeeded === 0) {
      for (let j = 0; j < rule.cells.length; j++) {
        foundSafe.add(rule.cells[j]);
      }
    } else if (rule.minesNeeded === rule.cells.length) {
      for (let j = 0; j < rule.cells.length; j++) {
        foundMines.add(rule.cells[j]);
      }
    }
  }
}


/**
 * Rule 2: Overlap Comparison.
 * Compare nearby rules that share at least one cell.
 * Example (1-2 pattern):
 *   Rule A: [X, Y]    needs 1 mine
 *   Rule B: [X, Y, Z] needs 2 mines
 *   Diff = 2 - 1 = 1 extra mine, and Z is the 1 extra cell -> Z is a MINE!
 */
function applyOverlapRule(rules, foundMines, foundSafe) {
  const rulesForCell = mapCellsToRules(rules);

  for (let indexA = 0; indexA < rules.length; indexA++) {
    const ruleA = rules[indexA];

    // Collect only rules that share at least one cell with ruleA (keeps it fast)
    const nearbyRuleIndices = new Set();
    for (let i = 0; i < ruleA.cells.length; i++) {
      const cellId = ruleA.cells[i];
      const touching = rulesForCell.get(cellId);
      for (let j = 0; j < touching.length; j++) {
        if (touching[j] > indexA) {
          nearbyRuleIndices.add(touching[j]);
        }
      }
    }

    for (const indexB of nearbyRuleIndices) {
      const ruleB = rules[indexB];

      const onlyInA = [];
      for (let i = 0; i < ruleA.cells.length; i++) {
        if (!ruleB.cells.includes(ruleA.cells[i])) {
          onlyInA.push(ruleA.cells[i]);
        }
      }

      const onlyInB = [];
      for (let i = 0; i < ruleB.cells.length; i++) {
        if (!ruleA.cells.includes(ruleB.cells[i])) {
          onlyInB.push(ruleB.cells[i]);
        }
      }

      const mineDiff = ruleB.minesNeeded - ruleA.minesNeeded;

      if (mineDiff === onlyInB.length) {
        for (let i = 0; i < onlyInB.length; i++) foundMines.add(onlyInB[i]);
        for (let i = 0; i < onlyInA.length; i++) foundSafe.add(onlyInA[i]);
      } else if (mineDiff === -onlyInA.length) {
        for (let i = 0; i < onlyInA.length; i++) foundMines.add(onlyInA[i]);
        for (let i = 0; i < onlyInB.length; i++) foundSafe.add(onlyInB[i]);
      }
    }
  }
}


/**
 * Group rules into separate connected islands so backtracking runs on small pieces.
 */
function groupConnectedRules(rules) {
  const rulesForCell = mapCellsToRules(rules);
  const visited = new Set();
  const groups = [];

  for (let start = 0; start < rules.length; start++) {
    if (visited.has(start)) {
      continue;
    }

    const queue = [start];
    const groupCells = new Set();
    visited.add(start);

    for (let pos = 0; pos < queue.length; pos++) {
      const rule = rules[queue[pos]];
      for (let i = 0; i < rule.cells.length; i++) {
        const cellId = rule.cells[i];
        groupCells.add(cellId);

        const connected = rulesForCell.get(cellId);
        for (let j = 0; j < connected.length; j++) {
          const nextRuleIndex = connected[j];
          if (!visited.has(nextRuleIndex)) {
            visited.add(nextRuleIndex);
            queue.push(nextRuleIndex);
          }
        }
      }
    }

    const groupRules = [];
    for (let i = 0; i < queue.length; i++) {
      groupRules.push(rules[queue[i]]);
    }

    groups.push({
      cells: Array.from(groupCells),
      rules: groupRules
    });
  }

  return groups;
}


/**
 * Try to find ONE valid mine layout (0 = safe, 1 = mine) for a group of rules.
 * Optionally forces one cell (`forcedCellIndex`) to `forcedValue` (0 or 1).
 *
 * Returns:
 *   - Array of 0/1 values (a valid layout was found)
 *   - 'impossible' (no valid layout exists)
 *   - 'timeout' (hit step/time limit, so we cannot be sure)
 */
function findOneValidLayout(group, forcedCellIndex, forcedValue, deadlineMs) {
  const totalCells = group.cells.length;
  const totalRules = group.rules.length;

  // Map global cellId -> local index 0..totalCells-1
  const localIndexByCellId = new Map();
  for (let i = 0; i < totalCells; i++) {
    localIndexByCellId.set(group.cells[i], i);
  }

  // Convert each rule's cells to local indices, and list rules touching each cell
  const ruleLocalCells = [];
  const rulesTouchingCell = [];
  for (let i = 0; i < totalCells; i++) {
    rulesTouchingCell.push([]);
  }

  for (let r = 0; r < totalRules; r++) {
    const localList = [];
    const globalCells = group.rules[r].cells;
    for (let i = 0; i < globalCells.length; i++) {
      const localIdx = localIndexByCellId.get(globalCells[i]);
      localList.push(localIdx);
      rulesTouchingCell[localIdx].push(r);
    }
    ruleLocalCells.push(localList);
  }

  // Order cells starting from forcedCellIndex and expanding to neighbors
  // so constraints trigger early pruning during search.
  const order = [forcedCellIndex];
  const addedToOrder = new Array(totalCells).fill(false);
  addedToOrder[forcedCellIndex] = true;

  for (let pos = 0; pos < order.length; pos++) {
    const current = order[pos];
    const touching = rulesTouchingCell[current];
    for (let i = 0; i < touching.length; i++) {
      const ruleCells = ruleLocalCells[touching[i]];
      for (let j = 0; j < ruleCells.length; j++) {
        const neighborIdx = ruleCells[j];
        if (!addedToOrder[neighborIdx]) {
          addedToOrder[neighborIdx] = true;
          order.push(neighborIdx);
        }
      }
    }
  }

  const layout = new Array(totalCells).fill(0);
  const minesPlaced = new Array(totalRules).fill(0);
  const cellsRemaining = [];
  for (let r = 0; r < totalRules; r++) {
    cellsRemaining.push(ruleLocalCells[r].length);
  }

  let steps = 0;
  let timedOut = false;

  function tryStep(step) {
    if (step === totalCells) {
      return true; // Every cell was placed without breaking any rule!
    }

    steps++;
    if (steps > SOLVER_MAX_STEPS || (steps % 256 === 0 && Date.now() > deadlineMs)) {
      timedOut = true;
      return false;
    }

    const cellIdx = order[step];
    const isForced = (cellIdx === forcedCellIndex && forcedValue !== null);
    const minChoice = isForced ? forcedValue : 0;
    const maxChoice = isForced ? forcedValue : 1;

    for (let choice = minChoice; choice <= maxChoice; choice++) {
      let validSoFar = true;
      const touching = rulesTouchingCell[cellIdx];

      for (let i = 0; i < touching.length; i++) {
        const ruleIdx = touching[i];
        minesPlaced[ruleIdx] += choice;
        cellsRemaining[ruleIdx]--;

        const target = group.rules[ruleIdx].minesNeeded;
        if (minesPlaced[ruleIdx] > target || minesPlaced[ruleIdx] + cellsRemaining[ruleIdx] < target) {
          validSoFar = false;
        }
      }

      layout[cellIdx] = choice;
      if (validSoFar && tryStep(step + 1)) {
        return true;
      }

      // Undo before trying the next value
      for (let i = 0; i < touching.length; i++) {
        const ruleIdx = touching[i];
        minesPlaced[ruleIdx] -= choice;
        cellsRemaining[ruleIdx]++;
      }

      if (timedOut) {
        return false;
      }
    }

    return false;
  }

  if (tryStep(0)) {
    return layout;
  }
  if (timedOut) {
    return 'timeout';
  }
  return 'impossible';
}


/**
 * Rule 3: Exact Backtracking Check.
 * Finds one valid layout, then tests whether any cell is forced because
 * its opposite value (safe vs mine) has NO valid layout at all.
 *
 * Returns true if the board has a contradiction.
 */
function applyBacktrackingRule(rules, foundMines, foundSafe, deadlineMs) {
  const groups = groupConnectedRules(rules);

  for (let g = 0; g < groups.length; g++) {
    const group = groups[g];
    const totalCells = group.cells.length;

    const firstLayout = findOneValidLayout(group, 0, null, deadlineMs);
    if (firstLayout === 'impossible') {
      return true; // Contradiction
    }
    if (firstLayout === 'timeout') {
      continue;
    }

    // Track whether we have seen each cell be safe (0) or a mine (1)
    const seenSafe = new Array(totalCells).fill(false);
    const seenMine = new Array(totalCells).fill(false);

    function recordLayout(layout) {
      for (let i = 0; i < totalCells; i++) {
        if (layout[i] === 0) {
          seenSafe[i] = true;
        } else {
          seenMine[i] = true;
        }
      }
    }

    recordLayout(firstLayout);

    // For any cell that has only been seen as one value so far, test the opposite
    for (let i = 0; i < totalCells; i++) {
      if (seenSafe[i] && seenMine[i]) {
        continue; // Can be both safe and mine, so we cannot be sure
      }

      const oppositeValue = seenSafe[i] ? 1 : 0;
      const result = findOneValidLayout(group, i, oppositeValue, deadlineMs);

      if (result === 'timeout') {
        continue; // Ran out of time, so don't guess
      }

      if (result === 'impossible') {
        // The opposite choice is impossible, so the first choice is guaranteed!
        if (oppositeValue === 1) {
          foundSafe.add(group.cells[i]);
        } else {
          foundMines.add(group.cells[i]);
        }
      } else {
        recordLayout(result);
      }
    }
  }

  return false;
}


/**
 * Main Entry Point: Solve a 2D Minesweeper board.
 *
 * @param {number[][]} board - 2D array (-1 = covered, 0..8 = opened number)
 * @returns {{ safeCells: number[][], mineCells: number[][], contradiction: boolean }}
 */
function solveMinesweeperBoard(board) {
  const totalRows = board.length;
  const totalCols = totalRows > 0 ? board[0].length : 0;
  const totalCells = totalRows * totalCols;

  const cellStatus = new Array(totalCells).fill('unknown');
  const deadlineMs = Date.now() + SOLVER_TIME_LIMIT_MS;

  while (Date.now() < deadlineMs) {
    const rules = buildRules(board, cellStatus, totalRows, totalCols);
    if (rules === null) {
      return { safeCells: [], mineCells: [], contradiction: true };
    }

    const newMines = new Set();
    const newSafe = new Set();

    // 1. Try simple rules first (very fast)
    applyBasicRule(rules, newMines, newSafe);
    applyOverlapRule(rules, newMines, newSafe);

    // 2. Only use backtracking if simple rules found nothing new
    if (newMines.size === 0 && newSafe.size === 0) {
      const hasContradiction = applyBacktrackingRule(rules, newMines, newSafe, deadlineMs);
      if (hasContradiction) {
        return { safeCells: [], mineCells: [], contradiction: true };
      }
    }

    // 3. Stop if no new deductions were made
    if (newMines.size === 0 && newSafe.size === 0) {
      break;
    }

    // Check for any impossible overlap between safe and mine sets
    for (const cellId of newMines) {
      if (newSafe.has(cellId)) {
        return { safeCells: [], mineCells: [], contradiction: true };
      }
    }

    // Save newly discovered mines and safe cells for the next round
    for (const cellId of newMines) {
      cellStatus[cellId] = 'mine';
    }
    for (const cellId of newSafe) {
      cellStatus[cellId] = 'safe';
    }
  }

  // Convert flat cell IDs back into [row, col] coordinates
  const safeCells = [];
  const mineCells = [];

  for (let id = 0; id < totalCells; id++) {
    const row = Math.floor(id / totalCols);
    const col = id % totalCols;

    if (cellStatus[id] === 'safe') {
      safeCells.push([row, col]);
    } else if (cellStatus[id] === 'mine') {
      mineCells.push([row, col]);
    }
  }

  return { safeCells: safeCells, mineCells: mineCells, contradiction: false };
}

// Make available to content.js in browser and to Node.js for testing
if (typeof window !== 'undefined') {
  window.solveMinesweeperBoard = solveMinesweeperBoard;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { solveMinesweeperBoard };
}
