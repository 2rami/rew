<div align="center">

# rew

**Reverse-engineer any website.**

Section by section: the layout, the scroll choreography, the hover and cursor reactions.
Measured against the original, rebuilt as plain code, and gated at three screen widths.

English | [한국어](i18n/README_ko.md)

![Runs in Claude Code and Codex](https://img.shields.io/badge/runs%20in-Claude%20Code%20%7C%20Codex-8A2BE2)
![Node](https://img.shields.io/badge/node-%E2%89%A520-339933)
![Playwright](https://img.shields.io/badge/measures%20with-Playwright-2EAD33)
[![MIT license](https://img.shields.io/badge/license-MIT-f4c430)](LICENSE)

<img src="docs/assets/demo.gif" width="900" alt="Left: the original site scrolling. Right: the rew rebuild scrolling on the same schedule, with placeholders instead of the original's text and photos.">

Left: the original. Right: the rebuild, scrolled on the same schedule. [Full video](docs/assets/demo.mp4)

</div>

## Quick start

rew is built for coding agents. In Claude Code, Codex or any agent that can run commands, say:

```text
Install https://github.com/2rami/rew, then rebuild https://example.com
```

Or install it yourself, one line:

```bash
curl -fsSL https://raw.githubusercontent.com/2rami/rew/main/install.sh | sh
```

It clones rew into `~/.rew`, installs Playwright if it is missing, fetches GSAP, and links the `rew` command and the agent skill into Claude Code and Codex. Then:

```bash
rew add https://example.com      # tear down and archive the home page and up to 16 sub-pages
rew build example-com            # a headless agent rebuilds it and fixes until every gate passes
rew check example-com            # run the gates yourself, any time
```

As an agent plugin:

```bash
# Claude Code
claude plugin marketplace add 2rami/rew
claude plugin install rew@rew

# Codex
codex plugin marketplace add 2rami/rew
codex plugin add rew@rew
```

## What you get

Give rew a site. It hands back:

- **A rebuilt copy, page by page.** The home page plus up to 16 sub-pages, one per page type (about, works list, a works detail, news, recruit, contact ...). Text becomes placeholders of the same length, photos and videos become placeholders of the same size and timing.
- **The motion, re-timed to the original.** Scroll-scrubbed timelines, pins, split text, marquees, loaders, page transitions, cursor followers, canvas and WebGL reactions. Curves, durations, delays and staggers are compared as numbers, not eyeballed.
- **One `theme.css`.** Every color and font lives there and nowhere else, so the rebuild can be re-skinned in one file. A linter enforces it.
- **Reusable motion parts.** The effects worth keeping are pulled out into `library/_fx/<name>/` with a demo and options.
- **An honest `meta.json`.** What was matched, what was approximated and why (`gaps`), how faithful the result is, how long it took.

## The first run

Six weeks on one Mac mini, up to six agents at a time (Oct 22 to Dec 1, 2026):

| | |
|---|---:|
| Sites rebuilt and gated | **1,193** |
| Pages | **5,198** |
| Reusable motion parts | **2,565** |
| Agent runs | **1,614** |
| Sites that could not be built | 16 (origin offline or blocking) |

Candidates came from Web Design Clip, Awwwards, CSS Design Awards, Land-book and recent.design.

## How it works

<img src="docs/assets/flow.svg" width="900" alt="rew pipeline: URL, teardown, archive, agent rebuild, gate at 390, 834 and 1440 px with lines to fix fed back to the agent, then the library. A conductor keeps several agents busy.">

1. **Collect.** `_study/grow.py` pulls candidates from design galleries and keeps the ones the teardown can open.
2. **Tear down.** `tools/teardown.cjs` measures what needs no human eye (stack, fonts, type scale, color, motion values) and prints scroll contact sheets at 1440 and 390 px. The result is a card per site.
3. **Archive.** `_study/archive.cjs` records every response while scrolling the home page and up to 16 sub-pages into a HAR. `_study/replay.cjs` brings the site back offline, so the original can change or disappear mid-build.
4. **Rebuild.** One agent takes one or two sites and follows [`_study/library-brief.md`](_study/library-brief.md): read the card and the sheets, rebuild page by page, extract motion parts, record gaps.
5. **Gate.** When the agent reports done, the gates run (`rew check`): `motion-probe --gate --full` on every page at 390, 834 and 1440 px, `cursor-sweep --gate` for cursor-only reactions, `library-lint` for the theme rule, `library-fx-check` for the new parts. Failing lines go back to the agent as a to-do list. Only a clean gate closes the site.
6. **Conduct.** `rew run --agents N` keeps N headless agents busy over the queue. The fleet conductor that built the first run, `_study/library-run.py`, also waits out usage limits instead of stopping, hands sites from a closed agent to the next one, nudges agents that forget to report, and pushes each finished site to a library API; it drives agents through the author's terminal, kasaterm.

More in [docs/how-it-works.md](docs/how-it-works.md).

## Measuring motion

The core idea: two pages that look the same in a screenshot can move completely differently. rew records motion over time and compares the numbers.

```bash
# the original
node tools/motion-probe.cjs https://example.com/ --to example/index
# your copy (local files are served over http by the tool)
node tools/motion-probe.cjs library/example/index.html --to example/index
# the comparison: a table plus an image with both curves overlaid
node tools/motion-probe.cjs --compare example/index --width 1440
```

| Tool | What it catches |
|---|---|
| `tools/motion-probe.cjs` | Scroll motion by scroll position, cursor motion by distance to the cursor: curve, duration, delay, stagger |
| `tools/cursor-sweep.cjs` | Reactions that exist only while the cursor moves: particle drag, ripples, trails |
| `tools/interact.cjs` | Every hover and click state on a page, before and after, on one sheet |
| `tools/compare.cjs` | Several pages on the same scroll schedule, side by side, as video |
| `tools/library-lint.cjs` | Colors and fonts that leaked out of `theme.css` |

The measuring tools only let GET requests through, so nothing is ever submitted to the site you measure.

## Commands

| Command | What it does |
|---|---|
| `rew add <url> [--note "..."]` | Tear down and archive a site, put it in the queue |
| `rew show <slug>` | The card, contact sheets and sub-page list to look at |
| `rew pull <slug>` | Unpack the archived original (HTML, CSS, JS, fonts) to read |
| `rew replay <slug>` | Open the archived original offline |
| `rew brief <slug>` | The build brief an agent follows |
| `rew check <slug> [--measure]` | The gates; exit 0 means done |
| `rew build <slug> [--agent claude\|codex]` | Headless rebuild, then up to three fix rounds |
| `rew run [--agents 2]` | Build everything queued, N at a time |
| `rew grow [--batch 11]` | Collect candidates from design galleries |

## Requirements

- Node 20 or newer
- Python 3.9 or newer
- Claude Code or Codex for `rew build`
- ffmpeg for `compare.cjs` videos

`rew setup` (run by the installer) installs Playwright globally if it is missing, uses an installed Google Chrome when Playwright's own browser is not available, makes a small venv for Pillow if your Python lacks it, and fetches GSAP into `_shared/vendor/gsap/`.

## Repository layout

```
bin/rew      the command
_study/      collector, archiver, fleet conductor, build brief for agents
tools/       teardown, measuring and gating tools, browser slot limiter
library/     how the library is read and served: USE.md, pick.mjs, serve.mjs, the format of a site and of a motion part
_shared/     wireframe styles shared by rebuilt pages
docs/        how it works
skills/rew/  agent skill
```

Rebuilt sites, archives, teardown cards and measurements are not in this repository.

## Use responsibly

rew is for studying how good sites are built: layout, rhythm and motion. Archives of originals stay on your machine and are never committed. Rebuilds keep the original's structure, proportions and timing; check them for leftover names before showing them anywhere, and swap in your own content and assets before anything ships. Respect the terms of the sites you measure.

## License

[MIT](LICENSE). Third-party code keeps its own license.
