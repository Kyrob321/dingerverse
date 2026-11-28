// All game content lives here. Tweak freely: names, numbers, colours.
// "My pick" values from the overnight build; change anytime.

export const TITLE = 'DINGERVERSE';

// ---------- PLANETS ----------
// gravity: multiplier on 9.8 m/s². fence: centre-field distance in feet.
// target: [round 1, boss] feet. Rises planet by planet (Kyle, round 19). Moon/Brain Freeze rides carry farther,
// so their targets sit lower against what you can score there than Magma's or the Black Hole's.
export const PLANETS = [
  {
    id: 'city', name: 'NEON DOWNTOWN', short: 'DOWNTOWN',
    blurb: 'Rooftop ballpark. Smash skyscraper glass for bonus feet.',
    gravity: 1.0, fence: 400, outs: 7, target: [3500, 5000],
    sky: ['#ff6a2b', '#ffd23d'], fog: '#ff9a4a', ground: '#25c26e', dirt: '#d9823b',
    accent: '#1f6bff', stand: '#1f6bff', world: 'city',
    pitcher: { name: 'MAYOR HEATCHECK', skin: 'q', tone: '#c98e5a', jersey: '#1f6bff', pitches: ['heater', 'change'], speed: 1.0 },
    boss: { name: 'THE COMMISSIONER', skin: 'j', tone: '#8a5a3a', jersey: '#111111', pitches: ['heater', 'change'], speed: 1.12 },
  },
  {
    id: 'moon', name: 'LUNAR LEAGUE', short: 'THE MOON',
    blurb: 'One-sixth gravity. Hang time for days. Watch for satellites.',
    gravity: 0.32, fence: 520, outs: 7, target: [6000, 8000],
    sky: ['#05060f', '#1b2a6b'], fog: '#1b2a6b', ground: '#c9ccd6', dirt: '#8f93a3',
    accent: '#ffe600', stand: '#3a3f55', world: 'moon',
    pitcher: { name: 'COSMO CRATER', skin: 'h', tone: '#9de05a', jersey: '#ffffff', pitches: ['heater', 'change'], speed: 0.95 },
    boss: { name: 'THE MOONLORD', skin: 'g', tone: '#6ed3ff', jersey: '#ffe600', pitches: ['heater', 'change'], speed: 1.08 },
  },
  {
    id: 'lava', name: 'MAGMA BOWL', short: 'MAGMA',
    blurb: 'Volcanoes launch your ball sky-high. Do not touch the lava.',
    gravity: 0.9, fence: 430, outs: 7, target: [7000, 9500],
    sky: ['#2a0505', '#ff3d00'], fog: '#7a1500', ground: '#3a2a26', dirt: '#ff6a00',
    accent: '#ffe600', stand: '#5a1a10', world: 'lava',
    pitcher: { name: 'MAGMO', skin: 'k', tone: '#ff5a1f', jersey: '#2a1410', pitches: ['heater', 'change'], speed: 1.08 },
    boss: { name: 'MOLTEN MAMA', skin: 'e', tone: '#ffb300', jersey: '#2a1410', pitches: ['heater', 'change'], speed: 1.15 },
  },
  {
    id: 'ice', name: 'BRAIN FREEZE PARK', short: 'BRAIN FREEZE',
    blurb: 'Giant ice-cream towers. Balls bounce off the frozen stuff.',
    gravity: 0.8, fence: 440, outs: 7, target: [9000, 12000],
    sky: ['#1f8dff', '#a8ecff'], fog: '#9fe2ff', ground: '#cdf2ff', dirt: '#ff7eb6',
    accent: '#ff2d6f', stand: '#00a3d9', world: 'ice',
    pitcher: { name: 'BRRRTHOLOMEW', skin: 'n', tone: '#e6f7ff', jersey: '#ff2d6f', pitches: ['heater', 'change'], speed: 1.05 },
    boss: { name: 'THE ABOMINABLE ACE', skin: 'c', tone: '#ffffff', jersey: '#00a3d9', pitches: ['heater', 'change'], speed: 1.18 },
  },
  {
    id: 'void', name: 'EVENT HORIZON', short: 'BLACK HOLE',
    blurb: 'The final stadium. Gravity wells bend everything. Wormholes!',
    gravity: 0.6, fence: 470, outs: 7, target: [12000, 16000],
    sky: ['#000000', '#00e0c6'], fog: '#00303a', ground: '#101418', dirt: '#00e0c6',
    accent: '#ff3df0', stand: '#1a1f28', world: 'void',
    pitcher: { name: 'NULL', skin: 'r', tone: '#222222', jersey: '#00e0c6', pitches: ['heater', 'change'], speed: 1.12 },
    boss: { name: 'THE SINGULARITY', skin: 'l', tone: '#000000', jersey: '#ff3df0', pitches: ['heater', 'change'], speed: 1.22 },
  },
];

// ---------- PITCHES ----------
// mph: base speed. brk: [x, y] break in metres at the plate (x + = toward batter's side).
// col: tint so you can read the pitch early.
export const PITCHES = {
  heater: { name: 'FASTBALL', mph: 94, brk: [0.05, 0.1],  col: '#ffffff' },
  change: { name: 'CHANGEUP', mph: 80, brk: [0.1, -0.18], col: '#ffd84a' },
  bomb:   { name: 'BOMB',     mph: 70, brk: [0.0, -0.1],  col: '#222222', bomb: true }, // Bomb Squad mini-game only
};

// ---------- DIFFICULTY (title screen / pause menu) ----------
// pace: pitch travel-time factor (lower = slower). win: timing-window multiplier. ret: aim-ring size. zone: share of pitches in the zone.
export const DIFFS = {
  rookie:  { name: 'ROOKIE',   pace: 0.52, win: 1.35, ret: 1.18, zone: 0.86 },
  pro:     { name: 'PRO',      pace: 0.65, win: 1.0,  ret: 1.0,  zone: 0.74 },
  allstar: { name: 'ALL-STAR', pace: 0.82, win: 0.82, ret: 0.88, zone: 0.62 },
};
export const DIFF_ORDER = ['rookie', 'pro', 'allstar'];

// ---------- CREWS (fantasy brawler teams, Blitz-Bowl flavour, all original) ----------
// stats are 1..5. power → exit velo, eye → reticle size, timing → perfect window, turbo → ride boost meter
export const CREWS = [
  { id: 'bone', name: 'BONECRUSHERS', slugger: 'GRUNKA "THE GUT"', price: 0, skin: 'o',
    blurb: 'Big green bruisers. Swing first, think never.',
    skin2: '#79c84a', jersey: '#ff5a1f', trim: '#111111', helmet: '#ff5a1f',
    stats: { power: 5, eye: 2, timing: 3, turbo: 3 }, perk: 'Every 3rd swing is a MEGA SWING (+12 mph).' },
  { id: 'iron', name: 'SALTY DOGS', slugger: 'CAPTAIN ONE-EYE', price: 0, skin: 'p',
    blurb: 'Pirates. Only need one eye to see a hanging curve.',
    jersey: '#2b56ff', trim: '#ffd23d', helmet: '#2b56ff',
    stats: { power: 3, eye: 5, timing: 3, turbo: 2 }, perk: 'Contact ring 25% bigger.' },
  { id: 'rattle', name: 'GRAVE SHIFT', slugger: 'LURCH McGRAW', price: 400, skin: 'l',
    blurb: 'Zombies in suits. Slow walkers, perfect timing.',
    jersey: '#1b5e3a', trim: '#b6ff5c', helmet: '#111111',
    stats: { power: 3, eye: 3, timing: 5, turbo: 3 }, perk: 'Perfect-timing window doubled.' },
  { id: 'chrome', name: 'CHROME CYCLONES', slugger: 'UNIT 7-DINGER', price: 700, skin: 'g',
    blurb: 'Robots with jet boosters bolted on. Turbo forever.',
    jersey: '#8a93a6', trim: '#ff2d6f', helmet: '#c7d0dc',
    stats: { power: 4, eye: 3, timing: 3, turbo: 5 }, perk: 'Ride turbo refills 2× faster.' },
  { id: 'nana', name: 'GRAMPS SQUAD', slugger: 'GRANDPA GRAND SLAM', price: 1200, skin: 'i',
    blurb: 'Retired. Undefeated. Will tell you about it.',
    jersey: '#cfe3ff', trim: '#ff7eb6', helmet: '#cfe3ff',
    stats: { power: 4, eye: 4, timing: 4, turbo: 4 }, perk: 'All stats 4. Big Head Mode is always on.' },
  { id: 'gator', name: 'CRASH TEST CREW', slugger: 'DUMMY #1', price: 1800, skin: 'd',
    blurb: 'Built to take hits. Built to give them harder.',
    jersey: '#ffc61a', trim: '#111111', helmet: '#ffc61a',
    stats: { power: 5, eye: 3, timing: 4, turbo: 4 }, perk: 'Homers start the ride 15% faster.' },
  { id: 'ninja', name: 'SHADOW LEAGUE', slugger: 'SILENT STEVE', price: 2600, skin: 'r',
    blurb: 'You never see the swing. You just hear the crack.',
    jersey: '#22222e', trim: '#ff2d2d', helmet: '#22222e',
    stats: { power: 4, eye: 5, timing: 5, turbo: 3 }, perk: 'Bullet Time on every pitch.' },
];

// ---------- PERKS (pick 1 of 3 between rounds) ----------
export const PERKS = [
  { id: 'rubber', name: 'RUBBER BALL', icon: 'ball', desc: 'Your ball bounces off buildings instead of slowing down.' },
  { id: 'wrecking', name: 'WRECKING BALL', icon: 'boom', desc: 'Smash straight through anything. Every smash pays double.' },
  { id: 'magnet', name: 'COIN MAGNET', icon: 'mag', desc: 'Coins and rings get pulled toward your ball.' },
  { id: 'barrel', name: 'FAT BARREL', icon: 'bat', desc: 'Contact reticle +30% bigger.' },
  { id: 'slowmo', name: 'BULLET TIME', icon: 'eye', desc: 'Pitches slow down for the last few feet.' },
  { id: 'fuse', name: 'SHORT FUSE', icon: 'fire', desc: 'Go NUCLEAR after 2 homers in a row instead of 3.' },
  { id: 'twin', name: 'TWIN DINGER', icon: 'two', desc: 'Perfect-swing homers score a ghost twin: +50% distance.' },
  { id: 'jet', name: 'JET ENGINE', icon: 'jet', desc: 'Turbo meter +60%.' },
  { id: 'extra', name: 'EXTRA LIFE', icon: 'plus', desc: '+2 outs every round.' },
  { id: 'moonshoes', name: 'MOON SHOES', icon: 'moon', desc: 'Gravity −25% on every planet.' },
  { id: 'gold', name: 'GOLD GLOVE', icon: 'coin', desc: '+50% coins.' },
  { id: 'cards', name: 'CARD SHARK', icon: 'card', desc: 'Challenge cards are worth +50%.' },
];

// ---------- CHALLENGE CARDS (Blitz Bowl-style: 3 face-up, complete for bonus) ----------
// test(ev, round): ev is the event that just happened (hit or ride result). Return true when complete.
export const CHALLENGES = [
  { id: 'smash5', name: 'GLASS JAW', text: 'Smash 5+ things in one ride', pts: 400, test: e => e.type === 'ride' && e.smashes >= 5 },
  { id: 'smash12', name: 'DEMOLITION DAY', text: 'Smash 12+ things in one ride', pts: 800, test: e => e.type === 'ride' && e.smashes >= 12 },
  { id: 'oppo', name: 'GO OPPO', text: 'Homer to the opposite field', pts: 300, test: e => e.type === 'hr' && e.spray > 12 },
  { id: 'pull', name: 'YANK IT', text: 'Pull a homer down the line', pts: 300, test: e => e.type === 'hr' && e.spray < -18 },
  { id: 'center', name: 'STRAIGHTAWAY', text: 'Homer to dead center', pts: 250, test: e => e.type === 'hr' && Math.abs(e.spray) < 6 },
  { id: 'change', name: 'WAIT ON IT', text: 'Homer off a changeup', pts: 300, test: e => e.type === 'hr' && e.pitch === 'change' },
  { id: 'heat', name: 'CATCH UP TO IT', text: 'Homer off a fastball', pts: 250, test: e => e.type === 'hr' && e.pitch === 'heater' },
  { id: 'perfect', name: 'PAINT IT', text: 'Land a PERFECT swing', pts: 200, test: e => e.type === 'hr' && e.perfect },
  { id: 'back2', name: 'BACK-TO-BACK', text: '2 homers in a row', pts: 300, test: (e, r) => e.type === 'hr' && r.streak >= 2 },
  { id: 'back4', name: 'NO DOUBTERS', text: '4 homers in a row', pts: 750, test: (e, r) => e.type === 'hr' && r.streak >= 4 },
  { id: 'nuke', name: 'GO NUCLEAR', text: 'Hit a homer while NUCLEAR', pts: 450, test: e => e.type === 'hr' && e.nuclear },
  { id: 'ev115', name: 'LASER SHOW', text: 'Exit velo 115+ mph', pts: 350, test: e => e.type === 'hr' && e.ev >= 115 },
  { id: 'long1000', name: 'PASSPORT', text: 'One homer of 1,000+ ft', pts: 450, test: e => e.type === 'ride' && e.total >= 1000 },
  { id: 'long2000', name: 'CALL NASA', text: 'One homer of 2,000+ ft', pts: 900, test: e => e.type === 'ride' && e.total >= 2000 },
  { id: 'rings4', name: 'RING LEADER', text: 'Fly through 4 rings in one ride', pts: 400, test: e => e.type === 'ride' && e.rings >= 4 },
  { id: 'coins15', name: 'MONEY BALL', text: 'Grab 15 coins in one ride', pts: 350, test: e => e.type === 'ride' && e.coins >= 15 },
  { id: 'noturbo', name: 'NO HANDS', text: 'Ride 700+ ft without turbo', pts: 450, test: e => e.type === 'ride' && !e.usedTurbo && e.total >= 700 },
  { id: 'flip3', name: 'BAT FLIP KING', text: 'Bat flip with 3+ spins', pts: 300, test: e => e.type === 'flip' && e.spins >= 3 },
  { id: 'launch40', name: 'SKY SCRAPER', text: 'Homer with a 40°+ launch', pts: 300, test: e => e.type === 'hr' && e.la >= 40 },
  { id: 'liner', name: 'FROZEN ROPE', text: 'Homer with a launch under 22°', pts: 400, test: e => e.type === 'hr' && e.la < 22 },
];

// ---------- SHOP ----------
// Bats: wood textures from ambientCG (CC0); swing trails use Kenney's Particle Pack (CC0). bonus = +2 mph exit velo per point.
export const BATS = [
  { id: 'ash', name: 'CLASSIC ASH', price: 0, glow: null, bonus: 0, desc: 'Real ash grain and black grip tape. Old school.' },
  { id: 'candy', name: 'CANDY CANE', price: 300, glow: null, bonus: 0, desc: 'Peppermint stripes. Shoots red and white stars.' },
  { id: 'gold', name: 'GOLDEN LUMBER', price: 500, glow: '#ffe600', bonus: 1, desc: 'Polished gold. Sprays gold sparkles on the swing.' },
  { id: 'maple', name: 'MIDNIGHT MAPLE', price: 700, glow: null, bonus: 1, desc: 'Dark glossy maple with gold bands.' },
  { id: 'neon', name: 'NEON TUBE', price: 900, glow: '#00e0ff', bonus: 1, desc: 'A glowing light tube. Leaves a cyan streak.' },
  { id: 'lava', name: 'MAGMA CLUB', price: 1400, glow: '#ff7a00', bonus: 2, desc: 'Molten rock that drips fire through the zone.' },
  { id: 'ice', name: 'ICICLE', price: 1900, glow: '#7ee7ff', bonus: 2, desc: 'Solid ice. Swings a blizzard.' },
  { id: 'saber', name: 'PLASMA SABER', price: 2400, glow: '#ff3df0', bonus: 3, desc: 'Chrome hilt, energy blade, lightning on every swing.' },
];
// Ball skins: textures from ambientCG and trail sprites from Kenney's Particle Pack (both CC0). Cosmetic only.
export const BALLS = [
  { id: 'std', name: 'BASEBALL', price: 0, kind: 'ball', desc: 'Real leather grain, red stitches. A classic.' },
  { id: 'melon', name: 'WATERMELON', price: 300, kind: 'melon', desc: 'Sprays juice and seeds the whole flight.' },
  { id: 'disco', name: 'DISCO BALL', price: 600, kind: 'disco', desc: 'Mirror tiles that flash as it spins. Trails twinkles.' },
  { id: 'eye', name: 'EYEBALL', price: 800, kind: 'eye', desc: 'Wet, glossy and always watching. Spooky smoke trail.' },
  { id: 'gold', name: '24K DINGER', price: 1100, kind: 'gold', desc: 'Solid gold. Throws sparks like a sparkler.' },
  { id: 'planet', name: 'TINY PLANET', price: 1500, kind: 'planet', desc: 'Its own rings and sky. Sheds stardust.' },
  { id: 'magma', name: 'MAGMA CORE', price: 2000, kind: 'magma', desc: 'Molten rock that glows. Leaves fire and smoke.' },
  { id: 'frost', name: 'FROSTBITE', price: 2600, kind: 'frost', desc: 'Cracked ice crystal. Swirls a blizzard behind it.' },
  { id: 'plasma', name: 'PLASMA ORB', price: 3500, kind: 'plasma', desc: 'Pure energy. Crackles pink and blue.' },
];

// ---------- ANNOUNCER (all original lines) ----------
export const CALLS = {
  hr: ['GONE!', 'SEE YA!', 'TOUCH EM ALL!', 'NO DOUBT!', 'DEPARTED!', 'BYE BYE BASEBALL!', 'LAUNCHED!'],
  big: ['THAT BALL HAS A PASSPORT!', 'CALL NASA!', 'GET THAT BALL A SPACESUIT!', 'IT’S IN ORBIT!', 'ALERT THE AIR FORCE!', 'THAT’S A NEW ZIP CODE!'],
  perfect: ['PERFECT!', 'PAINTED!', 'BARREL CITY!', 'PURE CHEESE!'],
  nuclear: ['NUCLEAR!', 'MELTDOWN MODE!', 'TOO HOT TO HOLD!', 'REACTOR CRITICAL!'],
  whiff: ['WHIFF!', 'NOPE!', 'CAUGHT LOOKING!', 'AIR BALL!'],
  out: ['ROLLED OVER', 'CAN OF CORN', 'POPPED UP', 'WORM BURNER', 'FOUL BALL'],
  smash: ['SMASH!', 'KRAKK!', 'SHATTER!', 'KABLAM!', 'CRUNCH!'],
  ring: ['BOOST!', 'ZOOM!', 'NITRO!'],
};
