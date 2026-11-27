// Minesweeper helper for minesweeperonline.com
// GREEN = cell is certainly safe, RED = cell is certainly a mine.
// Only proven cells are shown (no guessing).
(() => {
  'use strict';

  const BUDGET_MS = 100;     // max thinking time per board change
  const MAX_NODES = 50000;   // max search steps per single search

  let cells = [];            // cells[r][c] = DOM element
  let lastSig = '';

  // ---------------------------------------------------------------- DOM ----

  function loadCells() {
    const first = document.getElementById('1_1');
    if (!first) { cells = []; return; }

    // reuse the cache while the board is unchanged
    if (cells.length && cells[0][0] === first && first.isConnected &&
        !document.getElementById(`${cells.length + 1}_1`) &&
        !document.getElementById(`1_${cells[0].length + 1}`)) return;

    cells = [];
    for (let r = 1; document.getElementById(`${r}_1`); r++) {
      const row = [];
      for (let c = 1; document.getElementById(`${r}_${c}`); c++) {
        row.push(document.getElementById(`${r}_${c}`));
      }
      cells.push(row);
    }
  }

  // number 0-8 for opened cells, -1 for covered (or flagged) cells
  function readValues() {
    return cells.flat().map(el => {
      const m = /\bopen(\d)\b/.exec(el.className);
      return m ? +m[1] : -1;
    });
  }

  function gameOver() {
    const face = document.getElementById('face');
    return !!document.querySelector('.bombdeath') ||
           !!face && /facewin|facedead/.test(face.className);
  }

  function paint(state) {
    cells.flat().forEach((el, i) => {
      el.classList.toggle('solver-mine', state?.[i] === 1);
      el.classList.toggle('solver-safe', state?.[i] === 2);
    });
  }

  function addStyles() {
    if (document.getElementById('solver-style')) return;
    const s = document.createElement('style');
    s.id = 'solver-style';
    s.textContent = `
      .solver-mine { box-shadow: inset 0 0 0 100px rgba(235,0,0,.5) !important; }
      .solver-safe { box-shadow: inset 0 0 0 100px rgba(0,210,0,.6) !important; }`;
    document.head.appendChild(s);
  }

  // ------------------------------------------------------------- SOLVER ----
  // state[i]: 0 = unknown, 1 = mine, 2 = safe.  Returns null if the board
  // is contradictory (e.g. unexpected cell classes).

  function solve(val, R, C) {
    const N = R * C;
    const state = new Uint8Array(N);
    const deadline = Date.now() + BUDGET_MS;

    const around = Array.from({ length: N }, (_, i) => {
      const r = (i / C) | 0, c = i % C, out = [];
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) {
          const y = r + dr, x = c + dc;
          if ((dr || dc) && y >= 0 && y < R && x >= 0 && x < C) out.push(y * C + x);
        }
      return out;
    });

    // Each opened number gives: "exactly `mines` of these unknown `cells` are mines".
    function constraints() {
      const seen = new Map();
      for (let i = 0; i < N; i++) {
        if (val[i] < 0) continue;
        let mines = val[i];
        const cs = [];
        for (const j of around[i]) {
          if (val[j] >= 0) continue;
          if (state[j] === 1) mines--;
          else if (state[j] === 0) cs.push(j);
        }
        if (mines < 0 || mines > cs.length) return null;
        if (!cs.length) continue;
        const key = cs.join();                       // cells are in ascending order
        if (seen.has(key) && seen.get(key).mines !== mines) return null;
        seen.set(key, { cells: cs, mines });
      }
      return [...seen.values()];
    }

    // constraint index lists per cell
    function byCellMap(cons) {
      const m = new Map();
      cons.forEach((c, k) => c.cells.forEach(x => {
        if (!m.has(x)) m.set(x, []);
        m.get(x).push(k);
      }));
      return m;
    }

    // Fast rules: all-safe, all-mines, and comparing two overlapping numbers.
    function simpleRules(cons, mines, safe) {
      for (const c of cons) {
        if (c.mines === 0) c.cells.forEach(x => safe.add(x));
        if (c.mines === c.cells.length) c.cells.forEach(x => mines.add(x));
      }
      const byCell = byCellMap(cons);
      cons.forEach((A, a) => {
        const partners = new Set(A.cells.flatMap(x => byCell.get(x)));
        for (const b of partners) {
          if (b <= a) continue;
          const B = cons[b];
          const onlyA = A.cells.filter(x => !B.cells.includes(x));
          const onlyB = B.cells.filter(x => !A.cells.includes(x));
          // sum(onlyB) - sum(onlyA) = B.mines - A.mines
          const d = B.mines - A.mines;
          if (d === onlyB.length) { onlyB.forEach(x => mines.add(x)); onlyA.forEach(x => safe.add(x)); }
          if (d === -onlyA.length) { onlyA.forEach(x => mines.add(x)); onlyB.forEach(x => safe.add(x)); }
        }
      });
    }

    // Group constraints that share cells.
    function components(cons) {
      const byCell = byCellMap(cons);
      const done = new Set(), out = [];
      cons.forEach((_, s) => {
        if (done.has(s)) return;
        const queue = [s], vars = new Set();
        done.add(s);
        for (let h = 0; h < queue.length; h++)
          for (const x of cons[queue[h]].cells) {
            vars.add(x);
            for (const k of byCell.get(x)) if (!done.has(k)) { done.add(k); queue.push(k); }
          }
        out.push({ vars: [...vars], cs: queue.map(k => cons[k]) });
      });
      return out;
    }

    // Exact rule: a cell is forced if NO valid mine layout gives it the other value.
    // Returns true on contradiction.
    function exactRules(cons, mines, safe) {
      for (const { vars, cs } of components(cons)) {
        const k = vars.length;
        const index = new Map(vars.map((v, i) => [v, i]));
        const cv = cs.map(c => c.cells.map(x => index.get(x)));      // vars per constraint
        const vc = vars.map(() => []);                               // constraints per var
        cv.forEach((vs, ci) => vs.forEach(v => vc[v].push(ci)));

        // Find ONE valid layout (optionally forcing `start` to `want`).
        // -> Int8Array layout | null (impossible) | undefined (ran out of budget)
        const search = (start, want) => {
          const order = [start], seen = new Uint8Array(k);
          seen[start] = 1;
          for (let h = 0; h < order.length; h++)
            for (const ci of vc[order[h]])
              for (const u of cv[ci]) if (!seen[u]) { seen[u] = 1; order.push(u); }

          const layout = new Int8Array(k);
          const got = new Int16Array(cs.length);
          const left = Int16Array.from(cv, v => v.length);
          let nodes = 0, aborted = false;

          const dfs = step => {
            if (step === k) return true;
            if (++nodes > MAX_NODES || (nodes % 256 === 0 && Date.now() > deadline)) {
              aborted = true;
              return false;
            }
            const v = order[step];
            const forced = v === start && want >= 0;
            for (let x = forced ? want : 0; x <= (forced ? want : 1); x++) {
              let ok = true;
              for (const ci of vc[v]) {
                got[ci] += x; left[ci]--;
                if (got[ci] > cs[ci].mines || got[ci] + left[ci] < cs[ci].mines) ok = false;
              }
              layout[v] = x;
              if (ok && dfs(step + 1)) return true;
              for (const ci of vc[v]) { got[ci] -= x; left[ci]++; }
              if (aborted) return false;
            }
            return false;
          };

          return dfs(0) ? layout : aborted ? undefined : null;
        };

        const first = search(0, -1);
        if (first === null) return true;
        if (first === undefined) continue;

        const seenVal = new Uint8Array(k);            // bit 1: seen safe, bit 2: seen mine
        const mark = l => l.forEach((x, i) => { seenVal[i] |= x ? 2 : 1; });
        mark(first);

        for (let i = 0; i < k; i++) {
          if (seenVal[i] === 3) continue;
          const want = seenVal[i] & 1 ? 1 : 0;        // the value not seen yet
          const layout = search(i, want);
          if (layout === undefined) continue;         // unproven -> say nothing
          if (layout) mark(layout);
          else (want ? safe : mines).add(vars[i]);    // other value impossible
        }
      }
      return false;
    }

    // Repeat until nothing new is found.
    while (Date.now() < deadline) {
      const cons = constraints();
      if (!cons) return null;

      const mines = new Set(), safe = new Set();
      simpleRules(cons, mines, safe);
      if (!mines.size && !safe.size && exactRules(cons, mines, safe)) return null;
      if (!mines.size && !safe.size) break;
      if ([...mines].some(x => safe.has(x))) return null;

      mines.forEach(x => { state[x] = 1; });
      safe.forEach(x => { state[x] = 2; });
    }
    return state;
  }

  // --------------------------------------------------------------- MAIN ----

  function tick() {
    try {
      addStyles();
      const face = document.getElementById('face');
      if (face && face.classList.contains('faceooh')) return;   // mouse is held down

      loadCells();
      if (!cells.length) return;

      if (gameOver()) { paint(null); lastSig = ''; return; }

      const val = readValues();
      const sig = val.join();
      if (sig === lastSig) return;                              // nothing changed
      lastSig = sig;

      if (val.every(v => v < 0)) { paint(null); return; }       // before first click

      const state = solve(val, cells.length, cells[0].length);
      if (!state) console.warn('[solver] board looks inconsistent');
      paint(state);
    } catch (e) {
      console.error('[solver]', e);
    }
  }

  document.addEventListener('mouseup', () => setTimeout(tick, 20), true);
  setInterval(tick, 200);
})();