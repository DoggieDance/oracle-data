// Which pictures the scanner must know: one per distinct LOOK of a paper card face
// (same illustration + same frame treatment = same look; the printings behind a look are told apart later,
// on the device, by set symbol and collector line).
import { bulkCards } from '../scryfall-bulk.mjs';

const SKIP_LAYOUT = /^(art_series|front_card)$/;
// Rules inserts, checklists and theme cards: nobody sells them, and a mostly blank card resembles any blurry one.
const unsold = c => !c.tcgplayer_id && !c.tcgplayer_etched_id && !c.cardmarket_id && (/^(memorabilia|minigame|token)$/.test(c.set_type) || /\(cont'd\)/.test(c.name));
// The back every ordinary card has, under Scryfall's own number for it: the scanner has to know a card lying face down.
export const BACK = '0aeebaf5-8c7d-4636-9e82-8c27447861f7';
export async function looks() {
  const map = new Map();
  for await (const c of bulkCards()) {
    if (c.digital || !(c.games || []).includes('paper') || SKIP_LAYOUT.test(c.layout) || unsold(c) || /\(cont'd\)/.test(c.name)) continue;
    if (/^(missing|placeholder)$/.test(c.image_status || '')) continue;
    const faces = c.image_uris ? [c] : (c.card_faces || []);
    faces.forEach((f, i) => {
      if (!f.image_uris) return;
      const ill = f.illustration_id || c.illustration_id || f.image_uris.small;
      const key = [ill, c.frame, c.border_color, (c.frame_effects || []).filter(x => x !== 'legendary' && x !== 'enchantment').sort().join('+'), c.full_art ? 1 : 0, c.textless ? 1 : 0].join('|');
      let e = map.get(key);
      if (!e) map.set(key, e = { key, prints: [] });
      e.prints.push({ id: c.id, face: c.image_uris ? 0 : i, name: c.name, set: c.set, cn: c.collector_number, rel: c.released_at, hi: !!c.highres_image, mem: c.set_type === 'memorabilia' ? 1 : 0, st: c.set_type, layout: c.layout, lang: c.lang });
    });
  }
  for (const e of map.values()) {
    // the clearest scan stands for the look; the newest ordinary printing is the first guess at which one it is
    e.prints.sort((a, b) => (b.hi - a.hi) || (a.mem - b.mem) || b.rel.localeCompare(a.rel) || a.id.localeCompare(b.id));
    e.rep = e.prints[0];
  }
  const back = { id: BACK, face: 0, name: 'Card back', hi: true };
  return [...map.values(), { key: BACK, prints: [back], rep: back }];
}
export const imageUrl = (id, face, size) => id === BACK ? `https://backs.scryfall.io/${size}/${id[0]}/${id[1]}/${id}.jpg` : `https://cards.scryfall.io/${size}/${face ? 'back' : 'front'}/${id[0]}/${id[1]}/${id}.jpg`;
