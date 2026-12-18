[![make.fun · best-card-game-20261218-0000](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![rank](https://make.fun/badge/best-card-game-20261218-0000/Tuapaaas/lantern-court-duel/rank.svg)](https://make.fun/bounty/best-card-game-20261218-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![reward](https://make.fun/badge/best-card-game-20261218-0000/Tuapaaas/lantern-court-duel/reward.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)

# 🏮 Lantern Court — Duel of Four Suits

A complete, fully offline card duel against the Keeper of Lanterns, built for
make.fun's **Make the best card game** bounty. Four original suits chase each
other in a cycle, court cards carry named abilities, lanterns are a spendable
resource you can bank, and the trump suit rotates as the duel deepens.

![The duel table](screenshots/1-play.jpg)

## The suits

> 🔥 **Ember** beats 🌿 **Thorn** beats ✦ **Star** beats 🌊 **Tide** beats 🔥 **Ember**

A card whose suit beats the rival's gains **+3 power**. One suit is **trump**
(+2 power) and trump rotates every four clashes.

## How to play

1. Pick a difficulty on the title screen — 🌙 Gentle, 🏮 Keeper, or ⚔ Ruthless —
   then **Enter the Court**.
2. You and the Keeper each hold five cards and a 44-card deck. Both start with
   24 ♥ life (the Keeper's varies by mood).
3. Every card costs 🏮 lanterns (top-right of the card). You refill each turn
   and can bank up to 6, so saving for a court card is a real decision.
   Unaffordable cards dim; trump-suit cards glow gold.
4. Play a card by clicking it or pressing **1–5**. The Keeper answers, and the
   clash resolves: power = value + suit bonus + trump bonus + Kindle chain
   (repeating your previous suit) + ability effects. The loser takes damage
   equal to the difference (minimum 1); the winner scores a trick.
5. Court cards (value 9–12) carry abilities: 🔥 burn, 🛡 shield, 🩸 drain,
   🃏 draw, 💚 mend, and ✖2 double suit bonus. Read the line on each card.
6. Reduce the Keeper to 0 ♥ — or hold more life when the decks run dry.

The Court Chronicle narrates every clash, damage numbers float from the
losing card, and all sound is synthesised with WebAudio (**M** mutes).
No network, no external fonts or libraries, no storage — just open and play.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
```

Or simply open `game/index.html` in a browser. Deterministic screenshot
states live at `?shot=title`, `?shot=play`, `?shot=win`, and `?shot=loss`.

## Layout

- `game/` — the game itself (`index.html`, `style.css`, `game.js`)
- `screenshots/` — title, table, victory, and defeat captures
- `main.ts` — dossier builder entrypoint (`MAKEFUN_OUTPUT_DIR` aware)
- `serve.ts` — tiny local static server
- `vendor/makefun-game.ts` — vendored make.fun dossier library

## License

MIT — see [LICENSE](LICENSE).
