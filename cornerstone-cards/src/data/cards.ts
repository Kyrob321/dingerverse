// The made-up card game. Sets are generated from a seeded name generator.
import { Rng } from '../sim/rng';
import { SET_SIZE, RARITIES, Rarity } from './config';

export interface Faction { id: string; name: string; color: number; light: number; dark: number; motto: string }
export const FACTIONS: Faction[] = [
  { id: 'ember', name: 'Emberwake', color: 0xd9533b, light: 0xf3a08f, dark: 0x7a2416, motto: 'Keep the wick burning.' },
  { id: 'tide', name: 'Tidehollow', color: 0x3b7bd9, light: 0x9cc0f3, dark: 0x173f7a, motto: 'Light that sinks and rises.' },
  { id: 'moss', name: 'Mossmantle', color: 0x4f9e4a, light: 0xa8d9a2, dark: 0x22501f, motto: 'Slow glow, deep roots.' },
  { id: 'cinder', name: 'Cinderglass', color: 0xd9a63b, light: 0xf3d79c, dark: 0x7a5a16, motto: 'Every flame leaves a mirror.' },
  { id: 'night', name: 'Nightfin', color: 0x8a5bd9, light: 0xc7aef3, dark: 0x3f227a, motto: 'Lanterns are for the lost.' },
];

export interface CardDef { id: string; set: number; n: number; name: string; rarity: Rarity; faction: number; power: number }
export interface SetDef { idx: number; name: string; code: string; emblem: number; faction: number; cards: CardDef[] }

const SET_A = ['Hollow', 'Gilded', 'Drowned', 'Ashen', 'Wandering', 'Lantern', 'Hushed', 'Brambled', 'Glimmer', 'Sunken', 'Kindled', 'Starless', 'Tidal', 'Mirrored'];
const SET_B = ['Wick', 'Vigil', 'Ember', 'Reach', 'Moor', 'Tide', 'Hearth', 'Veil', 'Spire', 'Crossing', 'Gloam', 'Harbor', 'Thicket', 'Beacon'];
const SET_C = ['of the Low Lamps', 'Unlit', 'Rekindled', 'of Nine Wicks', 'Adrift', 'Ascendant', 'of Quiet Glass', 'Remembered', '', '', '', ''];

const SYL1 = ['Bra', 'Vel', 'Ost', 'Mir', 'Quen', 'Tal', 'Fen', 'Lor', 'Zir', 'Hal', 'Ondr', 'Pell', 'Ivo', 'Sar', 'Cael', 'Dun', 'Esk', 'Wyn', 'Gor', 'Yth'];
const SYL2 = ['wick', 'mere', 'ith', 'oran', 'elle', 'ast', 'umbra', 'ivel', 'osk', 'arin', 'eth', 'ula', 'ond', 'ira', 'avos', 'enn'];
const TITLES = ['Keeper', 'Lamplighter', 'Warden', 'Ferryman', 'Moth', 'Sentinel', 'Tinker', 'Oracle', 'Drifter', 'Herald', 'Glassblower', 'Scout', 'Hound', 'Owl', 'Eel', 'Stag', 'Wisp', 'Golem'];
const THINGS = ['Lantern', 'Wick', 'Spark', 'Flare', 'Glow', 'Shroud', 'Mirror', 'Tide', 'Ember', 'Bloom', 'Shard', 'Ward', 'Snuff', 'Kindling', 'Beacon', 'Ash'];
const VERBS = ['Rekindle', 'Douse', 'Gather', 'Signal', 'Drift', 'Shatter', 'Guide', 'Unveil', 'Smother', 'Refract', 'Summon', 'Wander'];

function cardName(r: Rng, rarity: Rarity): string {
  const roll = r.next();
  const person = () => r.pick(SYL1) + r.pick(SYL2);
  if (rarity === 'M') return `${person()}, the ${r.pick(['Last', 'First', 'Unlit', 'Endless', 'Hollow', 'Gilded'])} ${r.pick(TITLES)}`;
  if (roll < 0.35) return `${r.pick(SET_A)} ${r.pick(TITLES)}`;
  if (roll < 0.6) return `${r.pick(VERBS)} the ${r.pick(THINGS)}`;
  if (roll < 0.8) return `${person()}'s ${r.pick(THINGS)}`;
  return `${person()} ${r.pick(TITLES)}`;
}

const setCache = new Map<string, SetDef>();

/** Generate set `idx` for a given world seed. Pure and cached. */
export function getSet(worldSeed: string, idx: number): SetDef {
  const key = `${worldSeed}:${idx}`;
  const hit = setCache.get(key);
  if (hit) return hit;
  const r = Rng.from(worldSeed, 'set', idx);
  const c = r.pick(SET_C);
  const name = `${r.pick(SET_A)} ${r.pick(SET_B)}${c ? ' ' + c : ''}`.trim();
  const code = name.replace(/[^A-Z]/g, '').slice(0, 3).padEnd(3, 'X');
  const set: SetDef = { idx, name, code, emblem: r.int(0, 5), faction: idx % FACTIONS.length, cards: [] };
  const used = new Set<string>();
  let n = 0;
  for (const rar of RARITIES) {
    for (let i = 0; i < SET_SIZE[rar]; i++) {
      let nm = cardName(r, rar);
      let guard = 0;
      while (used.has(nm) && guard++ < 20) nm = cardName(r, rar);
      if (used.has(nm)) nm = `${nm} ${['II', 'III', 'IV'][guard % 3]}`;
      used.add(nm);
      // Power skews low: most cards are filler, a few are format staples.
      const p = r.next();
      const power = p < 0.3 ? 1 : p < 0.62 ? 2 : p < 0.84 ? 3 : p < 0.96 ? 4 : 5;
      set.cards.push({ id: `${idx}-${n}`, set: idx, n, name: nm, rarity: rar, faction: r.int(0, FACTIONS.length - 1), power });
      n++;
    }
  }
  setCache.set(key, set);
  return set;
}

export function cardById(worldSeed: string, id: string): CardDef | null {
  const [s, n] = id.split('-').map(Number);
  if (!Number.isInteger(s) || !Number.isInteger(n) || s < 0 || s > 64) return null;
  const set = getSet(worldSeed, s);
  return set.cards[n] ?? null;
}

export function cardsOfRarity(set: SetDef, r: Rarity): CardDef[] {
  return set.cards.filter((c) => c.rarity === r);
}
