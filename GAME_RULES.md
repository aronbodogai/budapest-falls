# Game rules

Version 0.1, as built. Lines marked **(owner)** come from the owner. Everything else is a proposal to accept, change or delete. Numbers are tuned with bots only, not yet with people. Differences from draft 6 are listed in `DECISIONS.md`.

## 1. Summary

- **Name:** Budapest Falls (working name, not confirmed by the owner)
- **One-line pitch:** The city has fallen. Get across the real Budapest to the extraction point, and decide who you wait for. **(owner: zombies, real map, extraction)**
- **Inspired by:** Project Zomboid, Infection Free Zone (credit only, nothing copied)
- **Production domain:** budapest-falls.aroncreates.com, not live

## 2. Table

- **Players:** min 2, max 8. Only people the owner has allowed can play. **(owner)**
- **Spectators:** up to 8
- **TV board:** yes, top-down map with everyone's location **(owner)**
- **Bots:** yes, simple survivors, so a small table still works
- **AI agents (MCP):** yes, needed for automated playtests

## 3. Flow and timing

- **Rounds:** 12, plus up to 2 extraction rounds (cap 14)
- **Timing model:** `timed-rounds`. Turn-based **(owner)**, but everyone chooses at the same time, so nobody waits through seven other turns.
- **Round length:** 75 s to choose, about 25 s to resolve and tell on the TV. A round is 30 minutes in the story.
- **Game length:** about 25 minutes of rounds, 30 to 35 with the lobby and slow resolves
- **Latency sensitivity:** none

## 4. Rules

### 4.1 Setup

1. The board is central Budapest, about 11 x 6 km, divided into 877 playable hexes about 300 m across, a 4 minute walk. **(owner: smaller than 600 m)** Only places worth searching count: food, medicine, fuel, tools, weapons and outdoor gear. Half of the hexes have none and 9 in 10 have 5 or fewer; the busiest has 18. The phone lists the 3 best and the rest behind "more". Elsewhere you can still search homes for scraps. Streets, buildings, water and places come from real map data. **(owner: must be correct)**
2. Everyone starts at home, in a different part of the city. **(owner)** You pick a neighbourhood hex, never an address, because the TV shows it.
3. You pick one trait: Medic, Runner, Mechanic, Fighter, Scout or Talker. Each gives +2 to one kind of action.
4. You have 5 health, 6 inventory slots and 2 random household items.
5. Three possible extraction points are shown. The real one is announced in round 4.

### 4.2 A round

1. **Choose.** Tap an action or type or dictate one in your own words. **(owner)** If you use your own words, the phone shows how the game understood it ("Search the pharmacy, quietly") and you confirm.
2. **Actions:** Move, Search, Fight, Hide, Rest, Craft, Help or Trade, Signal.
3. **Move:** see "Movement" below.
4. **The Danube:** you can cross only at a bridge. Each bridge starts open, blocked or overrun. A blocked bridge takes one round to clear, without a roll. A crowbar or toolkit lets the whole group through at once.
5. **Search:** what you find depends on what is really there. Pharmacy: medicine. Petrol station: fuel. Grocery: food. Hardware shop: tools. Police or gun shop: weapons, and more zombies. Each place can be emptied.
6. **Resolve:** roll two dice, add your skill (+2 if your trait fits), your ready item (usually +1) and, in fights, +1 for each extra group member (up to +3). Subtract the danger of the hex. **10 or more:** success. **7 to 9:** success, but it costs you something (noise, health, an item or time). **6 or less:** trouble.
   - Example: the dice show 9, Medic +2, danger -1. Total 10: success.
   - A group rolls once, together. Any member's trait can count, but only one.
   - The phone shows the bonuses and the odds before you commit. Safe actions, such as walking up to 2 clear hexes or resting in a clear hex, need no roll.
   - The AI only turns your words into an action and tells the story afterwards. The bonuses, the danger and the dice belong to the game, so nobody can talk their way to a success.

   | Total bonus | Success | With a cost | Trouble |
   | --- | --- | --- | --- |
   | -1 | 8% | 33% | 58% |
   | 0 | 17% | 42% | 42% |
   | +1 | 28% | 44% | 28% |
   | +2 | 42% | 42% | 17% |
   | +3 | 58% | 33% | 8% |
   | +4 | 72% | 25% | 3% |

7. **Noise:** loud actions raise the danger in that hex and pull hordes 2 hexes closer.
8. **Night** falls in round 8: the infection spreads twice as fast, Hide +2.

**Movement**

- Everyone picks a destination in secret, at the same time. When the timer ends, all moves happen together on the TV.
- The phone lights up every hex you can reach: 4 on foot, 6 with a bike, 10 with a car and 1 fuel. You tap one and the phone picks the shortest route that avoids known zombies.
- Moving up to 2 hexes still allows a quiet second action. Further than that uses the whole round.
- The Danube can be crossed only at a bridge that is open.
- Zombies stop you: if you enter an infected hex, your move ends there and you must fight, hide or run next round.
- **Groups choose too (owner).** Every member picks a destination. Members who pick the same place travel together at the slowest member's speed. Anyone who picks another place leaves the group before the move.
- The phone shows your group's picks live and warns you if you are about to split, so you can still change your mind.
- If you pick nothing, you stay where you are. A group that leaves without you has split from you.
- The path decides nothing in secret: if two moves cross, the players pass each other and can group up next round if they end in the same hex or the next one.

**Events on the way (owner)**

- Every hex you enter can start an event: 8% by day, 15% at night. Walking 4 hexes gives 28% by day and 48% at night. Going further is riskier.
- At most one event per move, and a group shares it. If you had none for 2 rounds in a row, your next move always has one.
- You get 2 or 3 choices with their odds, or say your own idea. One choice is always safe and needs no roll. You have 20 seconds; if you do not answer, you take the safe one.
- All events in a round are answered at the same time, so they add at most 20 seconds a round. With 4 players or groups walking every round, expect about 25 in a game.
- Then you finish your move. Trouble can end it early.
- The game picks the event from a list that fits the real hex: bridge, park, tram line, station, shop street, hills, homes. The AI writes the story for it. If the AI is slow, a prepared text is used.
- First events: hurt tram driver, dog that follows you, locked pharmacy with a light on, looters, crying child on a balcony, car alarm, abandoned city bike, metro entrance with voices, soldier's radio, burning kiosk, thermal bath with survivors, old lady with goulash, power cut, collapsed scaffolding, a supply crate from the air, someone who claims to know another player's secret.
- Events never reveal a real secret goal or bite.

**Asking the AI (owner)**

- Any time while choosing, you can type or dictate a question about your surroundings, your situation, your items or the rules. 2 questions a round, free, and only you see the answer.
- The AI is given only what your own character knows. It never receives other bags, secret goals, bites or hidden hordes, so it cannot leak them.
- It explains and calculates. It does not change the game, and it says so when it does not know.

**Items (owner: big variety, Hungarian flavour)**

- Each item has one clear effect. The first 18 are drawn: goulash, lángos, Túró Rudi, kolbász, pogácsa, pickle jar, medicine, pálinka, hot paprika, soda siphon, bogrács, crowbar, tote bag, market bag, hiking backpack, city bike, fuel, rope.
- Next: Unicum, fröccs, pörkölt, töltött káposzta, rétes, mákos guba, szalonna, garlic string, honey, tram bell, thermal bath towel, chess set, rolling pin, fishing rod, vizsla whistle, Trabant key, flare, walkie-talkie, first aid book, sewing kit, headlamp, padlock.
- Version 0.1 has 48 items. What you find still depends on the real place you search.

**Inventory (owner: shown on the phone)**

- **Your bag is private (owner).** Nobody else sees it, not even your group. Others see only your ready item, because your character is holding it.
- 6 slots, one item in each. A full bag means leaving something behind.
- **Bags give more space (owner):** tote bag +1, market bag +2, hiking backpack +3. You can wear one at a time. Found in homes, sports shops and markets.
- One item can be ready, and only that one adds its bonus. Changing it is free at the start of a round.
- Using one item each round is free and does not cost your action.
- Swapping inside a group is free. Each person offers one item, sees only what is offered, and must accept. You can swap only inside a group.
- Dropped items stay in the hex and anyone can pick them up. If you die, your whole bag stays there too.

**The infection gets worse every round (owner)**

- The game starts with 6 outbreaks of 4 hexes each, 1 to 4 zombies in a hex, never close to a player's home.
- **It grows.** After every round each horde gains 1 zombie, up to 9.
- **It spreads.** After every round it takes 8 new hexes per infection level, next to hexes it already holds, and twice as many at night. It prefers busy areas, measured by how many shops and other places are really there. It can cross the river only at bridges.
- **Infection level:** 1 in rounds 1 to 3, 2 in rounds 4 to 6, 3 in rounds 7 to 9, 4 in rounds 10 to 12, 5 in rounds 13 and 14. The level is also the strength of the AI's twists.
- **Danger** of a hex is its horde divided by 3, rounded up, and at least 1.
- **Players can slow it.** Winning a fight removes 3 zombies; at 0 the hex is clear, but it can be infected again.
- Soldiers hold the extraction hex and the 6 around it, so they cannot be infected. Their danger is 0 in round 12, 1 in round 13 and 3 in round 14.
- Simulated 120 times on the real map with 300 m hexes, with nobody fighting back: 3% of the city infected in round 1, 9% in round 6, 24% in round 10, 46% in round 13 and 55% in round 14.

**Bites (owner)**

- If an action ends in trouble in a hex with zombies, roll one die: on 1 or 2 you are bitten.
- You die 4 rounds later. Medicine buys 2 more rounds, once. There is no cure.
- Only you know. In your last 2 rounds, anyone in your hex hears you cough.
- When you are bitten you may swap your secret goal for "Get out infected".
- You can still board the helicopter and score your 10 points, but an infected survivor does not add to the shared bonus. That gives the others a reason to look for bites.
- If you die of a bite, a horde of 1 appears in your hex and you become a radio operator.

**Attacking a player**

- You must be in the same hex, in a group or not. Both roll 2d6 with fight bonuses. The loser loses 2 health; a surprise attack from inside a group costs 3.
- The TV says who died, never who did it. The dead player learns the truth at the end.

**Groups**

9. Survivors in the same hex or the next one can form a group; both must accept. Phones then show the other members beside your own character. **(owner)**
10. A group acts together and is stronger. **(owner)** Each extra member gives +1 in combat, up to +3, and one member's trait counts for all.
11. The price: a group moves at its slowest member's speed and makes 1 more noise from 3 members up.
12. Anyone may leave at the start of a round.

**Twists**

13. After rounds 2, 4, 6, 8 and 10 the AI director reads the state of the game and picks one twist. **(owner)** It chooses a type, a place and a strength from a fixed list, then writes the story for it. It cannot kill a player, give out points or change the rules.
14. Twist types: horde moves, bridge changes, supply drop, survivor in need, weather, blackout, radio message, extraction delayed or moved nearby, something from a player's past.
15. If the AI does not answer within 6 seconds, the game draws a prepared twist instead.

**Death**

16. At 0 health you are down. Someone in your hex or the next one can save you in the next round with medicine. Otherwise you die.
17. Dead players become radio operators: each round they reveal 7 hexes (one and its neighbours) to one living player. They still earn the shared bonus, so they still care.

### 4.3 Scoring

- Extracted: **10 points** to that player. **(owner)**
- Every extracted survivor: **3 points to everyone**, dead or alive. **(owner)**
- One personal secret goal: **10 points**, or **15 for a hard one**, as much as escaping or more. **(owner)**
- Goals for 10: carry two medicines out, visit a real place, bring a stranger's keepsake home, be the last to board.
- Goals for 15: **get out infected** without being found out, or **kill a player** before extraction ("Zoé is your ex"). If someone or something else kills them first, you get nothing. **(owner)**
- At most one kill goal per game, only with 4 or more players. You may refuse a goal once and draw another, and the host can switch kill goals off.
- The helicopter lands in round 12 and leaves after round 14. Boarding gets harder each round, and anyone waiting on board may lose 1 health: 2 in 6 in round 12, 4 in 6 in round 13. Survivors inside vote each round: leave or wait. A tie means wait.
- Why 10 and 3: waiting for a friend who will surely make it is worth it only while your own added risk is below 3 / 13, about 23%. If your secret goal also depends on getting out, the limit falls to 3 / 23, about 13%. That is meant to be an uncomfortable choice.
- Tie: more people helped, then more health, then shared win.

### 4.4 Randomness

All dice, loot and starting states come from a seed. AI answers are saved in the action log as inputs, so a finished game replays exactly without asking the AI again.

## 5. Hidden information

| State | Owner sees | Others see | Spectators / TV see | Revealed when |
| --- | --- | --- | --- | --- |
| Location | yes | yes | yes **(owner)** | always |
| Inventory | yes **(owner)** | no **(owner)**, only your ready item | only your ready item | end of game |
| A bite | yes | no, a cough in the last 2 rounds | no | end of game |
| Questions to the AI | yes | no | no | never |
| Health | exact | group: exact, others: hurt or fine | hurt or fine | always |
| Chosen action | yes | group members | only "ready" | resolve |
| Secret goal | yes | no | no | end of game |
| Infected area and city percentage | yes | yes | yes | always |
| Exact horde size | within 2 hexes | same rule | hordes of 6 or more | when scouted |

## 6. Languages and presentation

- **Required languages:** en, hu
- **Same language for the whole table:** yes
- **Must work with no internet on the LAN:** yes, with buttons and prepared twists only
- **Visual mood:** dark emergency-services map, amber roads, cold river, red only for zombies

## 7. Overrides of the baseline NFR

| NFR ID (or NEW) | Change | Reason |
| --- | --- | --- |
| NFR-SEC-6 | Login collects an email address, handled by Cloudflare Access; the game stores only the display name | Section 2: invited people only |
| NFR-MCP-8 | Access guards browser play too, not only `/mcp` | Section 2 |
| NEW | AI output is checked against a fixed schema and the list of legal moves; the engine decides every result | Section 4.2, rule 13 |
| NEW | Player text sent to the AI is treated as data, never as instructions | Section 4.2, rule 1 |
| NEW | "© OpenStreetMap contributors, Overture Maps Foundation" is visible on the TV map | Map data licence |

## 8. Later: seasons (owner)

Seasonal items and map events, switched on by date or by the host. Not in the first version.

- **Christmas market:** stalls on Vörösmarty tér and by the Basilica. Good loot, big crowds, so a large horde. Items: kürtőskalács, mulled wine, gingerbread, string of lights, bejgli.
- **Football night:** a match at Puskás Aréna. The crowd leaves at a known round and becomes a moving horde, so extraction is somewhere else. Items: scarf, flare, drum, sunflower seeds.
- **New Year:** fireworks at midnight pull every horde to the river.
- **20 August:** fireworks and closed bridges.
- **Summer:** festival on the islands, long daylight, night falls later.

## 9. Open questions

- Players can now kill each other. May they also rob each other?
- Is 30 to 35 minutes right, or should it fill an evening?
- Central Budapest only (as drafted), or the whole city?
- How dark or funny should the narrator be?
