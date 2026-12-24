# Game rules

<!--
  THIS FILE IS THE INPUT. Replace every section with the rules of the new game.
  It is the highest authority in the repository: where it disagrees with
  NON_FUNCTIONAL_REQUIREMENTS.md, DESIGN.md or a baseline decision, the rules win.

  After editing, run the new-game skill (Claude Code: /new-game) or follow
  "Bootstrapping a game" in AGENTS.md. It turns these rules into game.profile.json,
  regenerates the NFR, and records every override in DECISIONS.md.

  Write numbers as numbers. Mark anything you have not decided with TBD; the
  agent asks about TBDs instead of guessing.
-->

## 1. Summary

- **Name:** TBD
- **One-line pitch:** TBD
- **Inspired by:** TBD (show, episode, game; credit only, nothing copied)
- **Production domain:** TBD.aroncreates.com (one subdomain of aroncreates.com; defaults to `<slug>.aroncreates.com`)

## 2. Table

- **Players:** min TBD, max TBD
- **Spectators:** allowed? max TBD
- **TV board:** yes / no; max TVs per room TBD
- **Bots:** yes / no; how they play
- **AI agents (MCP):** allowed? yes / no

## 3. Flow and timing

- **Rounds:** TBD (and an absolute cap, if different)
- **Timing model:** `realtime` (continuous input, e.g. holds or reflexes) / `timed-rounds` (act until a deadline) / `turn-based` (one seat at a time)
- **Round length / deadlines:** TBD
- **Maximum game length:** TBD hours
- **Latency sensitivity:** how much does a 250 ms delay matter to fairness? (e.g. "bids are measured to the millisecond on the server")

## 4. Rules (authoritative)

Write the rules as you would explain them to a new player, then the exact numbers.

### 4.1 Setup

### 4.2 A round

### 4.3 Scoring, end and ranking (including ties)

### 4.4 Randomness

Is anything random? It must come from a seed so games replay exactly.

## 5. Hidden information

Who may see what, and when? List every piece of state and its viewers
(player, other players, host, spectator, TV, after the game). Write "none" if
everything is public.

| State | Owner sees | Others see | Spectators / TV see | Revealed when |
| --- | --- | --- | --- | --- |
| TBD | | | | |

## 6. Languages and presentation

- **Required languages:** en, hu (add/remove)
- **Optional languages:** ko
- **Same language for the whole table once a game starts?** yes / no
- **Generated English narration:** yes by default. Write one English caption per scene and generate matching clips. Other languages need localized captions, with recordings optional.
- **Animated How to Play walkthrough:** yes by default. Specify the first player action, one worked round and the scoring or ending to illustrate.
- **Must work with no internet on the LAN:** yes / no
- **Players can report problems, handled automatically up to a proposed fix?** yes by default (once hosted) / no
- **Visual mood:** a few words for DESIGN.md

## 7. Overrides of the baseline NFR

List any non-functional target the game needs to change, add or drop, with the
reason. The agent copies these into `game.profile.json` (`nfrOverrides` /
`nfrAdditions`) verbatim; they beat the baseline.

| NFR ID (or NEW) | Change | Reason |
| --- | --- | --- |
| | | |

## 8. Open questions

- TBD
