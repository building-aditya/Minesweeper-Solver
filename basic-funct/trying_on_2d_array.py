"""
Minesweeper "proven cells only" solver for a generic 2D array.

Board format (list of lists):
    -1 or "F" / "#"  -> covered (flags are treated as covered, like solving.js)
    0..8             -> opened cell showing that number

solve(board) returns {(r, c): "safe" | "mine"} for every cell that is PROVEN.
Nothing is guessed. Returns None if the board is contradictory.
"""
import random
import time

SAFE, MINE = "safe", "mine"
NODE_LIMIT = 50_000      # max search steps per component
TIME_BUDGET = 0.5        # seconds


def is_open(v):
    return isinstance(v, int) and v >= 0


def neighbours(r, c, R, C):
    return [(r + dr, c + dc)
            for dr in (-1, 0, 1) for dc in (-1, 0, 1)
            if (dr or dc) and 0 <= r + dr < R and 0 <= c + dc < C]


# ---------------------------------------------------------------- constraints
def build_constraints(board, known):
    """Every opened number -> ({unknown cells}, mines still missing).
    Returns None if a number can't be satisfied."""
    R, C = len(board), len(board[0])
    cons = {}
    for r in range(R):
        for c in range(C):
            if not is_open(board[r][c]):
                continue
            need, cells = board[r][c], set()
            for n in neighbours(r, c, R, C):
                if is_open(board[n[0]][n[1]]):
                    continue
                if known.get(n) == MINE:
                    need -= 1
                elif n not in known:
                    cells.add(n)
            if need < 0 or need > len(cells):
                return None
            if not cells:
                continue
            key = frozenset(cells)
            if cons.get(key, need) != need:      # same cells, different counts
                return None
            cons[key] = need
    return list(cons.items())


# ---------------------------------------------------------------- fast rules
def simple_rules(cons, mines, safe):
    """All-safe, all-mines, and subset/overlap comparison of two numbers."""
    for cells, n in cons:
        if n == 0:
            safe |= cells
        if n == len(cells):
            mines |= cells

    for i, (A, a) in enumerate(cons):
        for B, b in cons[i + 1:]:
            if not (A & B):
                continue
            only_a, only_b = A - B, B - A
            d = b - a                      # sum(only_b) - sum(only_a) == d
            if d == len(only_b):
                mines |= only_b
                safe |= only_a
            if d == -len(only_a):
                mines |= only_a
                safe |= only_b


# --------------------------------------------------------------- exact rules
def components(cons):
    """Group constraints that share cells."""
    by_cell = {}
    for k, (cells, _) in enumerate(cons):
        for x in cells:
            by_cell.setdefault(x, []).append(k)
    seen, groups = set(), []
    for s in range(len(cons)):
        if s in seen:
            continue
        queue, seen = [s], seen | {s}
        for k in queue:
            for x in cons[k][0]:
                for j in by_cell[x]:
                    if j not in seen:
                        seen.add(j)
                        queue.append(j)
        groups.append([cons[k] for k in queue])
    return groups


def enumerate_component(group, deadline):
    """Backtrack over every valid layout of one component.
    Returns {cell: set of values seen (0/1)} or None if it ran out of budget.
    Returns {} if no valid layout exists (contradiction)."""
    cells = sorted({x for cs, _ in group for x in cs})
    # order cells so neighbours are close together -> earlier pruning
    order, seen = [], set()
    for start in cells:
        if start in seen:
            continue
        q = [start]; seen.add(start)
        for x in q:
            order.append(x)
            for cs, _ in group:
                if x in cs:
                    for u in cs:
                        if u not in seen:
                            seen.add(u); q.append(u)

    cons_of = {x: [i for i, (cs, _) in enumerate(group) if x in cs] for x in order}
    got = [0] * len(group)
    left = [len(cs) for cs, _ in group]
    layout, values = {}, {x: set() for x in order}
    nodes = 0

    def dfs(i):
        nonlocal nodes
        if i == len(order):
            for x, v in layout.items():
                values[x].add(v)
            return True
        nodes += 1
        if nodes > NODE_LIMIT or time.time() > deadline:
            raise TimeoutError
        x = order[i]
        found = False
        for v in (0, 1):
            ok = True
            for ci in cons_of[x]:
                got[ci] += v; left[ci] -= 1
                if got[ci] > group[ci][1] or got[ci] + left[ci] < group[ci][1]:
                    ok = False
            layout[x] = v
            if ok and dfs(i + 1):
                found = True
            for ci in cons_of[x]:
                got[ci] -= v; left[ci] += 1
        return found

    try:
        dfs(0)
    except TimeoutError:
        return None
    return values if any(values[order[0]]) or any(values[o] for o in order) else {}


def exact_rules(cons, mines, safe, deadline):
    """A cell is forced if it has the same value in EVERY valid layout.
    Returns True on contradiction."""
    for group in components(cons):
        values = enumerate_component(group, deadline)
        if values is None:          # budget exceeded -> prove nothing here
            continue
        if not values:
            return True
        for x, seen in values.items():
            if seen == {0}:
                safe.add(x)
            elif seen == {1}:
                mines.add(x)
    return False


# ----------------------------------------------------------------------- main
def solve(board):
    board = [[v if is_open(v) else -1 for v in row] for row in board]
    known, deadline = {}, time.time() + TIME_BUDGET

    while time.time() < deadline:
        cons = build_constraints(board, known)
        if cons is None:
            return None
        mines, safe = set(), set()
        simple_rules(cons, mines, safe)
        if not mines and not safe:                 # only pay for exact when needed
            if exact_rules(cons, mines, safe, deadline):
                return None
        if not mines and not safe:
            break
        if mines & safe:
            return None
        known.update({x: MINE for x in mines})
        known.update({x: SAFE for x in safe})
    return known


# ---------------------------------------------------------------------- tests
def parse(text):
    """'#'/'F' = covered, digits = opened, '.' = opened 0."""
    return [[-1 if ch in "#F" else 0 if ch == "." else int(ch) for ch in row]
            for row in text.split()]


def show(board, known):
    out = []
    for r, row in enumerate(board):
        line = ""
        for c, v in enumerate(row):
            if is_open(v):
                line += str(v) if v else "."
            else:
                line += {SAFE: "S", MINE: "M"}.get(known.get((r, c)), "#")
        out.append(line)
    print("\n".join(out))


def hand_tests():
    # classic 1-2-1: the 2 is safe-neighbour pattern -> outer covered cells are mines
    b = parse("""
        ###
        121
        ...
    """)
    k = solve(b)
    show(b, k); print()
    assert k == {(0, 0): MINE, (0, 1): SAFE, (0, 2): MINE}

    # contradictory board
    assert solve(parse("#1#\n#9#")) is None
    print("hand tests passed\n")


def random_test(rounds=300, R=9, C=9, density=0.17, seed=1):
    """Soundness check: every deduction must agree with the real mine layout."""
    rng = random.Random(seed)
    proven = total_cov = 0
    for _ in range(rounds):
        mine = [[rng.random() < density for _ in range(C)] for _ in range(R)]
        board = [[-1] * C for _ in range(R)]
        for r in range(R):
            for c in range(C):
                if not mine[r][c] and rng.random() < 0.5:
                    board[r][c] = sum(mine[y][x] for y, x in neighbours(r, c, R, C))
        known = solve(board)
        assert known is not None, "valid board reported as contradictory"
        for (r, c), v in known.items():
            assert (v == MINE) == mine[r][c], f"wrong deduction at {(r, c)}"
        proven += len(known)
        total_cov += sum(v == -1 for row in board for v in row)
    print(f"random test passed: {proven} proven cells out of {total_cov} covered, 0 wrong")


if __name__ == "__main__":
    hand_tests()
    random_test()