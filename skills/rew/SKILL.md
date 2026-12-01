---
name: rew
description: Reverse-engineer a website and rebuild it as plain code that moves like the original — layout, scroll choreography, hover and cursor reactions, page transitions — then prove it with gates at 390, 834 and 1440 px. Use when the user shares a site and wants it rebuilt, wants to know how its motion is built, or wants a rebuilt page checked against the original.
---

# rew: look at a site, rebuild it, prove it moves the same

You rebuild the structure and motion of a reference site, not its content. Text, photos and video become placeholders of the same size and timing. The original's assets and code are read for numbers, never copied.

All commands run from the rew workspace: `cd "$(rew where)"`. If `rew` is missing, install it first:

```bash
curl -fsSL https://raw.githubusercontent.com/2rami/rew/main/install.sh | sh
```

## 1. Look

```bash
rew add <url> [--note "pages, hovers or scenes that must match"]   # teardown + archive of the home page and up to 16 sub-pages
rew show <slug>                                                    # card, contact sheets, sub-page list with images
rew pull <slug> --dir /tmp/rew-src                                 # the original's HTML, CSS, JS to grep for curves and durations
```

Open every image `rew show` prints and look at it before writing code. `rew add` prints the slug.

## 2. Rebuild

```bash
rew brief <slug>
```

prints the brief. Follow it to the end: it points to `library/README.md` (the rules for a library entry) and lists the measuring commands. In short:

- one HTML page per recorded page type, in `library/<slug>/`
- every color and font in `library/<slug>/theme.css` as `--kf-*` variables, nowhere else
- motion with the measured curves, durations, delays and staggers; the original's open-source libraries in the same version under `library/_vendor/`
- the site's signature effect also as a reusable part in `library/_fx/<name>/`
- `meta.json` with page types, what each page is for, fidelity, and `gaps` for what you could not match and why

## 3. Prove

```bash
node tools/motion-probe.cjs --site <slug>     # every page, 390 / 834 / 1440, original and copy
rew check <slug>                              # the gates; exit 0 means done
```

Fix every blocking line and run `rew check` again. Accept a difference only when content causes it (placeholder text, a randomized original) and write the measured reason in that page's `accept.json`.

## Hands-off

`rew build <slug> --agent claude` (or `--agent codex`) runs the whole loop headless: brief, build, gate, fix, up to three fix rounds. `rew run --agents 2` builds everything queued.

## Rules

- The measuring tools let only GET requests through. Do not add form submissions or logins.
- Archives of originals stay in `_study/archive/` and are never committed or published.
- Before showing a rebuild anywhere, search it for the original's name and slogans and remove them.
