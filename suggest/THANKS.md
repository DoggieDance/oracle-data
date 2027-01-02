# Thanks

What the deck suggestions know comes from these sources:

- **[Scryfall](https://scryfall.com)**: the cards, and the community's card tags (its free bulk downloads).
- **[phase.rs](https://github.com/phase-rs/phase)**: a free Magic rules engine that reads card texts into rules. `expert/facts.json.gz` was made from two independent readings of every card, ORACLE's own (`reader/`, `flow/read.js`) and the one in phase.rs' public card data. Where both agreed the reading was kept, where they differed it was checked. Its licence is below.
- **[Commander Spellbook](https://commanderspellbook.com)**: the known combos (through the app's `combos-min.json`).
- The plans of the commanders, the ratings, the short lines and the needs of cards in `expert/` were written by an AI (Claude) from the cards' texts, and checked in blind comparisons.

ORACLE is unofficial fan content. Magic: The Gathering is property of Wizards of the Coast.

## Licence of phase.rs

MIT License

Copyright (c) 2024-2026 phase.rs contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
