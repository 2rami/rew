# How rew works

rew turns a URL into a rebuilt, gated library entry. Every stage writes files the next stage reads, so any stage can be stopped and resumed.

## 1. Collect: `_study/grow.py`

Pulls candidates from design galleries (Web Design Clip categories, Awwwards, CSS Design Awards, Land-book, recent.design), runs the teardown on each and keeps the ones that open. Finished steps are skipped, so a stopped run picks up where it left off.

```bash
python3 _study/grow.py --batch 11 [--sources wdc,aww,cssda,landbook,recent] [--no-run]
```

A single site goes straight to the front of the queue with `_study/intake.py <url> [--note "pages, hovers or scenes that must match"]`.

## 2. Tear down: `tools/teardown.cjs`

Measures what needs no human eye: stack, fonts, type scale, colors, motion values as written in CSS and JS. Prints scroll contact sheets at 1440 and 390 px so the agent can judge the layout axes.

```bash
node tools/teardown.cjs https://example.com --out _study/teardown/<slug>
```

## 3. Archive: `_study/archive.cjs`

Scrolls the home page (desktop and phone), then follows menu and footer links: one page per menu branch (up to 9), one detail per list, 16 pages at most. Every response is kept in a HAR, so `_study/replay.cjs <slug>` brings the site back without the network. Requests that were not recorded are blocked on replay.

Archives are copies of other people's sites. They live in `_study/archive/` and are never committed.

## 4. Rebuild: an agent and a brief

The conductor hands one or two sites to an agent with [`_study/library-brief.md`](../_study/library-brief.md). The brief is plain Markdown, so any coding agent can follow it. The rules that matter most:

- Rebuild page by page, one page per recorded page type.
- Keep layout, rhythm, motion and hand reactions; replace text, photos and video with placeholders of the same size and timing.
- Put every color and font in `theme.css` using the `--kf-*` variables.
- Pull the site's signature motion out as a part in `library/_fx/<name>/` (format in [`library/_fx/README.md`](../library/_fx/README.md)).
- Stop at 180 minutes per site and write what is missing in `meta.json` `gaps`, with the reason.

The entry format is described in [`library/README.md`](../library/README.md).

## 5. Gate

When the agent reports done, the conductor runs:

| Gate | Command | Blocks when |
|---|---|---|
| Motion, every page, three widths | `node tools/motion-probe.cjs --gate <slug> --full` | curves, durations, delays or staggers differ from the original beyond tolerance at 390, 834 or 1440 px |
| Cursor-only reactions | `node tools/cursor-sweep.cjs --gate <slug>` | a reaction that exists only while the cursor moves is missing |
| Theme rule | `node tools/library-lint.cjs <slug>` and `--fx` | a color or font is set outside `theme.css` |
| New parts | `node tools/library-fx-check.cjs <name>` | the demo or an empty target logs a console warning or error |

Failing lines go back to the agent. Differences that cannot be fixed because of the content (placeholder text cannot shrink like the original glyphs, the original is randomized on every load) are accepted per page with a measured reason in `accept.json`. If the original is gone, the card is marked unreachable and the gate skips it.

## 6. Conduct

### `rew build` and `rew run`

```bash
rew build <slug> --agent claude      # or --agent codex
rew run --agents 2
```

`rew build` gives the brief to a headless agent (`claude -p` or `codex exec`) in the workspace, runs the gates when the agent stops, and resumes the same session with the blocking lines, up to three rounds. `rew run` does that for every queued site, N at a time. The gates are the same functions the fleet conductor uses.

### The fleet conductor: `_study/library-run.py`

This is what built the first 1,193 sites. It drives long-lived agents in panes of kasaterm, the author's agent terminal, so it needs kasaterm; `rew run` is the portable path.

```bash
python3 _study/library-run.py --target 6 --interval 120
```

- Keeps `--target` agents working, each on one or two sites.
- Waits for free memory and disk before starting another agent; browser jobs share a few slots through `tools/browser-slot.sh`.
- On a usage limit, keeps waiting instead of stopping, and starts no new agents until the limit clears.
- Gives the sites of a closed agent to the next agent with a resume note, so finished work is not redone.
- Nudges an agent that went idle without reporting.
- Pushes each closed site to the library API (`tools/library-api-deploy.sh`, skipped when `REW_API_HOST` is empty).
- Logs to `_study/library-run.log` and exits with 「할 일이 없다 — 끝」 when the queue is empty.

## Serving the library

`library/serve.mjs` serves the library to agents on a private network, and `library/pick.mjs` filters sites and sections locally with the same commands. How an agent should pick and assemble sections is in [`library/USE.md`](../library/USE.md).
