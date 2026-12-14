"""
Minesweeper Solver Demo (2D Array Version)
==========================================
This script shows how a Minesweeper solver thinks, step by step,
using a plain 2D Python list (rows and columns) as the board.

Board symbols:
  -1     = Covered (unknown) cell
  0 to 8 = Opened cell showing how many mines are next to it

This is a standalone demo on 2D arrays — not connected to any website.
"""

import random
import time

# Safety limits so the backtracking step stays fast on huge boards
MAX_SEARCH_STEPS = 30000
TIME_LIMIT_SECONDS = 0.5


# ---------------------------------------------------------------------------
# 1. Helper Functions
# ---------------------------------------------------------------------------

def is_opened_number(value):
    """Return True if the cell holds an opened number (0 to 8)."""
    return isinstance(value, int) and value >= 0


def get_neighbors(row, col, total_rows, total_cols):
    """Return a list of (r, c) coordinates for all valid 8 neighbors."""
    neighbors = []
    for d_row in (-1, 0, 1):
        for d_col in (-1, 0, 1):
            # Skip the cell itself
            if d_row == 0 and d_col == 0:
                continue
            next_row = row + d_row
            next_col = col + d_col
            if 0 <= next_row < total_rows and 0 <= next_col < total_cols:
                neighbors.append((next_row, next_col))
    return neighbors


def print_board(board, known_mines, known_safe):
    """Print the 2D board cleanly with S (safe), M (mine), and # (unknown)."""
    for row in range(len(board)):
        line_parts = []
        for col in range(len(board[0])):
            value = board[row][col]
            pos = (row, col)
            if is_opened_number(value):
                line_parts.append("." if value == 0 else str(value))
            elif pos in known_mines:
                line_parts.append("M")
            elif pos in known_safe:
                line_parts.append("S")
            else:
                line_parts.append("#")
        print("  " + " ".join(line_parts))


# ---------------------------------------------------------------------------
# 2. Turning the 2D Board into Simple Clues (Rules)
# ---------------------------------------------------------------------------

def create_rules_from_board(board, known_mines, known_safe):
    """
    Look at every opened number on the board and create a clue ("rule").

    Each rule looks like:
        {"cells": [(r1, c1), (r2, c2), ...], "mines_needed": 1}
    Meaning: "Exactly 1 of these unknown cells must be a mine."

    Returns:
        A list of rules, or None if the board has an impossible contradiction.
    """
    total_rows = len(board)
    total_cols = len(board[0])
    rules_by_key = {}

    for row in range(total_rows):
        for col in range(total_cols):
            number = board[row][col]
            if not is_opened_number(number):
                continue

            mines_needed = number
            unknown_cells = []

            for n_row, n_col in get_neighbors(row, col, total_rows, total_cols):
                if is_opened_number(board[n_row][n_col]):
                    continue

                pos = (n_row, n_col)
                if pos in known_mines:
                    # We already proved this neighbor is a mine, so 1 fewer mine is left
                    mines_needed -= 1
                elif pos not in known_safe:
                    # Still unknown (we ignore cells already proven safe)
                    unknown_cells.append(pos)

            # Check for impossible numbers (too many mines or not enough cells)
            if mines_needed < 0 or mines_needed > len(unknown_cells):
                return None

            if len(unknown_cells) == 0:
                continue

            # Use a sorted tuple as a key so duplicate rules merge cleanly
            cell_key = tuple(sorted(unknown_cells))
            if cell_key in rules_by_key:
                if rules_by_key[cell_key]["mines_needed"] != mines_needed:
                    return None  # Two rules say different mine counts for the same cells
            else:
                rules_by_key[cell_key] = {
                    "cells": list(cell_key),
                    "mines_needed": mines_needed,
                }

    return list(rules_by_key.values())


# ---------------------------------------------------------------------------
# 3. Rule 1: Basic Counting (All Safe or All Mines)
# ---------------------------------------------------------------------------

def apply_basic_rule(rules):
    """
    Simplest Minesweeper logic:
      - If a rule needs 0 mines -> every unknown cell in it is SAFE.
      - If a rule needs as many mines as it has cells -> every cell is a MINE.

    Returns (new_mines, new_safe).
    """
    new_mines = set()
    new_safe = set()

    for rule in rules:
        cells = rule["cells"]
        needed = rule["mines_needed"]

        if needed == 0:
            for cell in cells:
                new_safe.add(cell)
        elif needed == len(cells):
            for cell in cells:
                new_mines.add(cell)

    return new_mines, new_safe


# ---------------------------------------------------------------------------
# 4. Rule 2: Comparing Two Overlapping Clues
# ---------------------------------------------------------------------------

def apply_overlap_rule(rules):
    """
    Compare pairs of rules that share some cells.

    Example (classic 1-2 pattern):
      Rule A: cells [X, Y]    need 1 mine
      Rule B: cells [X, Y, Z] need 2 mines
      Difference = 2 - 1 = 1 extra mine, and Z is the 1 extra cell in B!
      Therefore Z MUST be a mine.

    More generally:
      only_a = cells in A but not in B
      only_b = cells in B but not in A
      diff = B.mines_needed - A.mines_needed
        - If diff == len(only_b): all cells in only_b are MINES, and all in only_a are SAFE.
        - If diff == -len(only_a): all cells in only_a are MINES, and all in only_b are SAFE.

    Returns (new_mines, new_safe).
    """
    new_mines = set()
    new_safe = set()

    for i in range(len(rules)):
        rule_a = rules[i]
        set_a = set(rule_a["cells"])

        for j in range(i + 1, len(rules)):
            rule_b = rules[j]
            set_b = set(rule_b["cells"])

            # Only compare rules that actually share at least one cell
            if set_a.isdisjoint(set_b):
                continue

            only_in_a = set_a - set_b
            only_in_b = set_b - set_a
            diff = rule_b["mines_needed"] - rule_a["mines_needed"]

            if diff == len(only_in_b):
                new_mines.update(only_in_b)
                new_safe.update(only_in_a)
            elif diff == -len(only_in_a):
                new_mines.update(only_in_a)
                new_safe.update(only_in_b)

    return new_mines, new_safe


# ---------------------------------------------------------------------------
# 5. Rule 3: Exact Backtracking (For Harder Patterns)
# ---------------------------------------------------------------------------

def group_connected_rules(rules):
    """
    Split rules into separate groups that do not touch each other.
    Solving small independent groups is much faster than solving the whole board at once.
    """
    # Map each cell to the list of rule indices that mention it
    rules_for_cell = {}
    for index, rule in enumerate(rules):
        for cell in rule["cells"]:
            if cell not in rules_for_cell:
                rules_for_cell[cell] = []
            rules_for_cell[cell].append(index)

    visited_rules = set()
    groups = []

    for start_index in range(len(rules)):
        if start_index in visited_rules:
            continue

        # Breadth-first search to collect all connected rules
        queue = [start_index]
        visited_rules.add(start_index)
        pos = 0

        while pos < len(queue):
            current_index = queue[pos]
            pos += 1
            for cell in rules[current_index]["cells"]:
                for neighbor_rule_index in rules_for_cell[cell]:
                    if neighbor_rule_index not in visited_rules:
                        visited_rules.add(neighbor_rule_index)
                        queue.append(neighbor_rule_index)

        group = [rules[idx] for idx in queue]
        groups.append(group)

    return groups


def solve_group_by_backtracking(group, deadline):
    """
    Try every valid way to place mines (1) or safe (0) in one connected group.
    If a cell ALWAYS gets 0 in every valid layout -> it is guaranteed SAFE.
    If a cell ALWAYS gets 1 in every valid layout -> it is guaranteed a MINE.

    Returns:
      - (new_mines, new_safe, has_contradiction)
    """
    # Collect all unique cells in this group in a deterministic order
    cell_set = set()
    for rule in group:
        cell_set.update(rule["cells"])
    cells = sorted(cell_set)

    # For fast checking during recursion, track which rules touch each cell
    rules_touching_cell = {cell: [] for cell in cells}
    for rule_idx, rule in enumerate(group):
        for cell in rule["cells"]:
            rules_touching_cell[cell].append(rule_idx)

    # Track how many mines we placed so far and how many unknown cells remain per rule
    mines_placed = [0] * len(group)
    cells_remaining = [len(rule["cells"]) for rule in group]

    current_choice = {}
    seen_values = {cell: set() for cell in cells}
    tracker = {"steps": 0, "timed_out": False, "found_valid_layout": False}

    def try_cell(step_index):
        if tracker["timed_out"]:
            return

        # Base case: all cells in this group have been assigned 0 or 1
        if step_index == len(cells):
            tracker["found_valid_layout"] = True
            for cell, value in current_choice.items():
                seen_values[cell].add(value)
            return

        tracker["steps"] += 1
        if tracker["steps"] > MAX_SEARCH_STEPS or time.time() > deadline:
            tracker["timed_out"] = True
            return

        cell = cells[step_index]

        # Try 0 (safe) and 1 (mine)
        for value in (0, 1):
            still_possible = True
            for rule_idx in rules_touching_cell[cell]:
                mines_placed[rule_idx] += value
                cells_remaining[rule_idx] -= 1
                target = group[rule_idx]["mines_needed"]

                # Prune early if we placed too many mines or can't reach target anymore
                if mines_placed[rule_idx] > target or mines_placed[rule_idx] + cells_remaining[rule_idx] < target:
                    still_possible = False

            current_choice[cell] = value
            if still_possible:
                try_cell(step_index + 1)

            # Undo choices before trying the next value
            for rule_idx in rules_touching_cell[cell]:
                mines_placed[rule_idx] -= value
                cells_remaining[rule_idx] += 1

    try_cell(0)

    # If we hit the step or time limit, we cannot prove anything from this incomplete search
    if tracker["timed_out"]:
        return set(), set(), False

    if not tracker["found_valid_layout"]:
        return set(), set(), True  # Contradiction!

    new_mines = set()
    new_safe = set()
    for cell, values in seen_values.items():
        if values == {0}:
            new_safe.add(cell)
        elif values == {1}:
            new_mines.add(cell)

    return new_mines, new_safe, False


def apply_backtracking_rule(rules, deadline):
    """Run backtracking on each independent group of rules."""
    all_mines = set()
    all_safe = set()

    for group in group_connected_rules(rules):
        mines, safe, contradiction = solve_group_by_backtracking(group, deadline)
        if contradiction:
            return set(), set(), True
        all_mines.update(mines)
        all_safe.update(safe)

    return all_mines, all_safe, False


# ---------------------------------------------------------------------------
# 6. Main Solver Loop
# ---------------------------------------------------------------------------

def solve_board(board, show_steps=False):
    """
    Solve as much of a 2D Minesweeper board as possible without guessing.

    Args:
        board: 2D list of ints (-1 for covered, 0..8 for opened numbers).
        show_steps: If True, prints each deduction round to the console.

    Returns:
        (known_mines, known_safe) sets of (row, col) tuples,
        or (None, None) if the board is contradictory/impossible.
    """
    known_mines = set()
    known_safe = set()
    deadline = time.time() + TIME_LIMIT_SECONDS
    round_number = 1

    while time.time() < deadline:
        rules = create_rules_from_board(board, known_mines, known_safe)
        if rules is None:
            return None, None

        # Step A: Try Rule 1 (Basic Counting)
        new_mines, new_safe = apply_basic_rule(rules)
        rule_used = "Rule 1 (Basic Counting)"

        # Step B: If Rule 1 found nothing, try Rule 2 (Overlap Comparison)
        if not new_mines and not new_safe:
            new_mines, new_safe = apply_overlap_rule(rules)
            rule_used = "Rule 2 (Overlap Comparison)"

        # Step C: If still nothing, try Rule 3 (Backtracking)
        if not new_mines and not new_safe:
            new_mines, new_safe, contradiction = apply_backtracking_rule(rules, deadline)
            rule_used = "Rule 3 (Backtracking Search)"
            if contradiction:
                return None, None

        # Stop when none of the rules can find any new guaranteed cells
        if not new_mines and not new_safe:
            break

        # Sanity check: a cell cannot be both a mine and safe
        if not new_mines.isdisjoint(new_safe):
            return None, None

        known_mines.update(new_mines)
        known_safe.update(new_safe)

        if show_steps:
            print(f"Round {round_number} -> {rule_used}:")
            if new_mines:
                print(f"  Found mines: {sorted(new_mines)}")
            if new_safe:
                print(f"  Found safe:  {sorted(new_safe)}")
            print_board(board, known_mines, known_safe)
            print()

        round_number += 1

    return known_mines, known_safe


# ---------------------------------------------------------------------------
# 7. Demo & Self-Tests on 2D Array Boards
# ---------------------------------------------------------------------------

def run_demo():
    """Walk through two clear 2D array examples step by step."""
    print("=== DEMO 1: Classic 1-2-1 Pattern on a 2D Array ===")
    board_121 = [
        [-1, -1, -1],
        [ 1,  2,  1],
        [ 0,  0,  0],
    ]
    print("Starting 2D board (# = covered, . = 0):")
    print_board(board_121, set(), set())
    print()

    mines, safe = solve_board(board_121, show_steps=True)
    print(f"Final result -> Mines: {sorted(mines)}, Safe: {sorted(safe)}\n")

    print("=== DEMO 2: Multi-Step 5x5 2D Array Board ===")
    board_5x5 = [
        [-1, -1, -1, -1, -1],
        [-1,  2,  3,  2, -1],
        [ 0,  1, -1,  1,  0],
        [ 0,  1,  1,  1,  0],
        [ 0,  0,  0,  0,  0],
    ]
    print("Starting 2D board:")
    print_board(board_5x5, set(), set())
    print()

    mines, safe = solve_board(board_5x5, show_steps=True)
    print(f"Final result -> Mines: {sorted(mines)}, Safe: {sorted(safe)}\n")


def run_tests():
    """Verify accuracy on hand-crafted boards and 300 random 2D boards."""
    # Test 1: Classic 1-2-1
    mines, safe = solve_board([
        [-1, -1, -1],
        [ 1,  2,  1],
        [ 0,  0,  0],
    ])
    assert mines == {(0, 0), (0, 2)}
    assert safe == {(0, 1)}

    # Test 2: 1-2-2-1 pattern
    mines, safe = solve_board([
        [-1, -1, -1, -1],
        [ 1,  2,  2,  1],
        [ 0,  0,  0,  0],
    ])
    assert mines == {(0, 1), (0, 2)}
    assert safe == {(0, 0), (0, 3)}

    # Test 3: Contradictory board (number 9 is impossible with max 8 neighbors)
    mines, safe = solve_board([
        [-1,  9, -1],
    ])
    assert mines is None and safe is None

    # Test 4: 300 random boards to confirm 0 wrong deductions
    rng = random.Random(42)
    rows, cols = 9, 9
    total_proven = 0
    total_covered = 0

    for _ in range(300):
        # Create hidden mine layout
        true_mines = [[rng.random() < 0.17 for _ in range(cols)] for _ in range(rows)]
        # Reveal roughly half of the non-mine cells
        board = [[-1] * cols for _ in range(rows)]
        for r in range(rows):
            for c in range(cols):
                if not true_mines[r][c] and rng.random() < 0.5:
                    count = 0
                    for nr, nc in get_neighbors(r, c, rows, cols):
                        if true_mines[nr][nc]:
                            count += 1
                    board[r][c] = count

        found_mines, found_safe = solve_board(board)
        assert found_mines is not None, "Valid board was marked contradictory!"

        for r, c in found_mines:
            assert true_mines[r][c] is True, f"False mine at {(r, c)}"
        for r, c in found_safe:
            assert true_mines[r][c] is False, f"False safe at {(r, c)}"

        total_proven += len(found_mines) + len(found_safe)
        total_covered += sum(1 for row in board for val in row if val == -1)

    print(f"All tests passed! Proven {total_proven} of {total_covered} covered cells with 0 mistakes.")


if __name__ == "__main__":
    run_demo()
    run_tests()
