"""
Minesweeper Solver Demo (2D Array Version)
==========================================
This script shows how a Minesweeper solver thinks, step by step,
using a plain 2D Python list (rows and columns) as the board.

Board symbols:
  -1     = Covered (unknown) cell
  0 to 8 = Opened cell showing how many mines are next to it

Zero external libraries needed — pure Python only.
"""

# Safety limit so Rule 3 (backtracking) stops quickly on huge boards
MAX_SEARCH_STEPS = 20000


# ---------------------------------------------------------------------------
# 1. Helper Functions
# ---------------------------------------------------------------------------

def is_opened_number(value):
    """Return True if the cell holds an opened number (0 to 8)."""
    return value >= 0


def get_neighbors(row, col, total_rows, total_cols):
    """Return a list of (r, c) coordinates for all valid 8 neighbors."""
    neighbors = []
    for d_row in (-1, 0, 1):
        for d_col in (-1, 0, 1):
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
                    # We already proved this neighbor is a mine
                    mines_needed -= 1
                elif pos not in known_safe:
                    # Still unknown
                    unknown_cells.append(pos)

            # Check for impossible numbers
            if mines_needed < 0 or mines_needed > len(unknown_cells):
                return None

            if len(unknown_cells) == 0:
                continue

            # Merge duplicate rules that cover the exact same cells
            cell_key = tuple(sorted(unknown_cells))
            if cell_key in rules_by_key:
                if rules_by_key[cell_key]["mines_needed"] != mines_needed:
                    return None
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
      - If a rule needs 0 mines -> every cell in it is SAFE.
      - If mines_needed == number of cells -> every cell in it is a MINE.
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
      Rule A: [X, Y]    needs 1 mine
      Rule B: [X, Y, Z] needs 2 mines
      Extra mines in B = 2 - 1 = 1, and Z is the 1 extra cell in B -> Z is a MINE!
    """
    new_mines = set()
    new_safe = set()

    for i in range(len(rules)):
        rule_a = rules[i]
        set_a = set(rule_a["cells"])

        for j in range(i + 1, len(rules)):
            rule_b = rules[j]
            set_b = set(rule_b["cells"])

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
# 5. Rule 3: Backtracking (For Harder Patterns)
# ---------------------------------------------------------------------------

def group_connected_rules(rules):
    """
    Split rules into small independent groups that don't touch each other.
    """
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

        groups.append([rules[idx] for idx in queue])

    return groups


def solve_group_by_backtracking(group):
    """
    Try valid mine (1) and safe (0) placements for one connected group.
    If a cell is 0 in EVERY valid layout -> it is guaranteed SAFE.
    If a cell is 1 in EVERY valid layout -> it is guaranteed a MINE.
    """
    cell_set = set()
    for rule in group:
        cell_set.update(rule["cells"])
    cells = sorted(cell_set)

    rules_touching_cell = {cell: [] for cell in cells}
    for rule_idx, rule in enumerate(group):
        for cell in rule["cells"]:
            rules_touching_cell[cell].append(rule_idx)

    mines_placed = [0] * len(group)
    cells_remaining = [len(rule["cells"]) for rule in group]

    current_choice = {}
    seen_values = {cell: set() for cell in cells}
    tracker = {"steps": 0, "limit_reached": False, "found_valid_layout": False}

    def try_cell(step_index):
        if tracker["limit_reached"]:
            return

        if step_index == len(cells):
            tracker["found_valid_layout"] = True
            for cell, value in current_choice.items():
                seen_values[cell].add(value)
            return

        tracker["steps"] += 1
        if tracker["steps"] > MAX_SEARCH_STEPS:
            tracker["limit_reached"] = True
            return

        cell = cells[step_index]

        for value in (0, 1):
            still_possible = True
            for rule_idx in rules_touching_cell[cell]:
                mines_placed[rule_idx] += value
                cells_remaining[rule_idx] -= 1
                target = group[rule_idx]["mines_needed"]

                if mines_placed[rule_idx] > target or mines_placed[rule_idx] + cells_remaining[rule_idx] < target:
                    still_possible = False

            current_choice[cell] = value
            if still_possible:
                try_cell(step_index + 1)

            for rule_idx in rules_touching_cell[cell]:
                mines_placed[rule_idx] -= value
                cells_remaining[rule_idx] += 1

    try_cell(0)

    if tracker["limit_reached"]:
        return set(), set(), False

    if not tracker["found_valid_layout"]:
        return set(), set(), True  # Contradiction

    new_mines = set()
    new_safe = set()
    for cell, values in seen_values.items():
        if values == {0}:
            new_safe.add(cell)
        elif values == {1}:
            new_mines.add(cell)

    return new_mines, new_safe, False


def apply_backtracking_rule(rules):
    """Run backtracking on each independent group of rules."""
    all_mines = set()
    all_safe = set()

    for group in group_connected_rules(rules):
        mines, safe, contradiction = solve_group_by_backtracking(group)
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
        or (None, None) if the board is contradictory.
    """
    known_mines = set()
    known_safe = set()
    round_number = 1

    while True:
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
            new_mines, new_safe, contradiction = apply_backtracking_rule(rules)
            rule_used = "Rule 3 (Backtracking Search)"
            if contradiction:
                return None, None

        # Stop when no new guaranteed cells are found
        if not new_mines and not new_safe:
            break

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
# 7. Demo on 2D Array Boards
# ---------------------------------------------------------------------------

def run_demo():
    """Walk through clear 2D array examples step by step."""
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
    assert mines == {(0, 0), (0, 2)} and safe == {(0, 1)}
    print(f"Final result -> Mines: {sorted(mines)}, Safe: {sorted(safe)}\n")

    print("=== DEMO 2: Classic 1-2-2-1 Pattern on a 2D Array ===")
    board_1221 = [
        [-1, -1, -1, -1],
        [ 1,  2,  2,  1],
        [ 0,  0,  0,  0],
    ]
    print("Starting 2D board:")
    print_board(board_1221, set(), set())
    print()

    mines, safe = solve_board(board_1221, show_steps=True)
    assert mines == {(0, 1), (0, 2)} and safe == {(0, 0), (0, 3)}
    print(f"Final result -> Mines: {sorted(mines)}, Safe: {sorted(safe)}\n")

    print("=== DEMO 3: Multi-Step 5x5 2D Array Board ===")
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
    assert mines == {(0, 1), (0, 3), (2, 2)}
    assert safe == {(0, 0), (0, 2), (0, 4), (1, 0), (1, 4)}
    print(f"Final result -> Mines: {sorted(mines)}, Safe: {sorted(safe)}\n")

    # Quick check for impossible boards
    assert solve_board([[-1, 9, -1]]) == (None, None)
    print("All 2D board demos passed!")


if __name__ == "__main__":
    run_demo()
