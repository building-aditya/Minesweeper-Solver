# Minesweeper Solver

A browser extension that analyzes a live Minesweeper Online board and highlights cells that can be proven safe or are guaranteed mines. It uses Minesweeper rules and constrained backtracking rather than random guessing.

![Browser Extension](https://img.shields.io/badge/extension-Chrome%20%7C%20Firefox-blue)
![Manifest](https://img.shields.io/badge/manifest-v3-green)

## Features

- Highlights guaranteed safe cells in green
- Highlights guaranteed mines in red
- Rescans the board on demand
- Uses counting, overlapping-clue, and backtracking deductions
- Shows board size and live safe/mine counts in a popup dashboard
- Supports separate toggles for safe cells, mines, and flagged mines
- Works with Chromium-based browsers and Firefox

## How It Works

The extension reads the visible Minesweeper Online board and converts it into a 2D array:

- `-1` means a covered or unknown cell
- `0` to `8` means an opened number

It then makes deductions in three stages:

1. **Basic counting** finds all-safe or all-mine clues.
2. **Overlap comparison** compares nearby clue groups.
3. **Backtracking** evaluates valid mine layouts for difficult connected groups and reports only cells with a guaranteed result.

The solver does not guess. If no cell can be proved safe or mined, it leaves the board unchanged.

## Installation

### Chrome and Chromium-based browsers

1. Download or clone this repository.
2. Open `chrome://extensions/`.
3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select the `setup-files` directory.

### Firefox

1. Download or clone this repository.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on**.
4. Select `setup-files/manifest.json`.

> Firefox temporary add-ons remain installed until the browser session is closed or reloaded through `about:debugging`.

## Usage

1. Open [Minesweeper Online](https://minesweeperonline.com/).
2. Start a new game.
3. Click the Minesweeper Solver extension icon.
4. Turn **Show Hints** on.
5. Use the optional settings to show safe cells, show mines, or suppress red highlights on already flagged cells.
6. Click **Re-scan Board** to force a fresh analysis.

Green cells are guaranteed safe. Red cells are guaranteed mines. If the board has no currently provable moves, the counts will remain zero until the board provides enough information.

## Standalone Python Demo

The repository includes a dependency-free Python implementation for testing the solver on 2D arrays.

```bash
python3 basic-funct/trying_on_2d_array.py
```

The demo prints several solving examples and verifies them with assertions.

## Project Structure

```text
Minesweeper-Solver/
├── setup-files/
│   ├── manifest.json       # Browser extension manifest
│   ├── content.js          # Reads and annotates the live board
│   ├── solvinglogic.js     # Counting and backtracking solver
│   ├── popup.html/js/css   # Extension dashboard
│   ├── styles.css          # Board highlight styles
│   └── icon.svg
├── basic-funct/
│   └── trying_on_2d_array.py
└── README.md
```

## Limitations

- The extension is designed specifically for Minesweeper Online.
- It can only prove moves when the current board contains enough information.
- An inherently ambiguous board may require a guess even after backtracking.
- Search is split into connected groups and limited to 20,000 steps per solver pass to keep the interface responsive.
