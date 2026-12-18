'use strict';
/* =====================================================================
   Lantern Court — Duel of Four Suits
   A complete offline card duel against the Keeper of Lanterns.

   Four suits chase each other in a cycle:
       Ember beats Thorn beats Star beats Tide beats Ember.
   Each turn you play one card from a hand of five; the Keeper answers.
   Effective power = printed value
                   + 3 if your suit beats the rival suit
                   + 2 if your suit is the rotating trump
                   + Kindle chain bonus (same suit as your last card)
                   + court-card ability effects.
   The loser of a clash takes damage equal to the power difference
   (minimum 1), the winner scores a trick, and both sides draw back up.
   Cards cost lanterns; lanterns refill each turn and bank to a cap,
   so hoarding for a court card is a genuine strategy.

   Deterministic screenshot states: ?shot=title | play | win | loss
   seed a fixed, rich mid-game tableau instead of a fresh shuffle.
   No network, no storage, no external assets — sound is synthesised.
   ===================================================================== */

// ---------------------------------------------------------------- suits
const SUITS = {
  ember: { name: 'Ember', glyph: '🔥', beats: 'thorn' },
  thorn: { name: 'Thorn', glyph: '🌿', beats: 'star'  },
  star:  { name: 'Star',  glyph: '✦',  beats: 'tide'  },
  tide:  { name: 'Tide',  glyph: '🌊', beats: 'ember' },
};
const SUIT_KEYS = Object.keys(SUITS);
const TRUMP_ORDER = ['star', 'ember', 'tide', 'thorn'];

// ------------------------------------------------------------- card pool
// Court cards (value 9-12) carry a named ability; pip cards are honest.
const COURT = {
  ember: [
    { value: 9,  name: 'Cinder Page',      ability: 'burn',   text: '🔥 Burn: +2 power' },
    { value: 10, name: 'Forge Knight',     ability: 'shield', text: '🛡 Shield 3 if you lose' },
    { value: 11, name: 'Ashen Duchess',    ability: 'drain',  text: '🩸 Drain 2 life on a win' },
    { value: 12, name: 'The First Lantern',ability: 'double', text: '✖2 Double suit bonus' },
  ],
  tide: [
    { value: 9,  name: 'Mist Page',        ability: 'draw',   text: '🃏 Draw an extra card' },
    { value: 10, name: 'Reef Knight',      ability: 'shield', text: '🛡 Shield 3 if you lose' },
    { value: 11, name: 'Moonlit Duchess',  ability: 'mend',   text: '💚 Mend 3 life' },
    { value: 12, name: 'The Deep Lantern', ability: 'double', text: '✖2 Double suit bonus' },
  ],
  thorn: [
    { value: 9,  name: 'Briar Page',       ability: 'burn',   text: '🔥 Burn: +2 power' },
    { value: 10, name: 'Hedge Knight',     ability: 'shield', text: '🛡 Shield 3 if you lose' },
    { value: 11, name: 'Verdant Duchess',  ability: 'drain',  text: '🩸 Drain 2 life on a win' },
    { value: 12, name: 'The Root Lantern', ability: 'mend',   text: '💚 Mend 3 life' },
  ],
  star: [
    { value: 9,  name: 'Comet Page',       ability: 'draw',   text: '🃏 Draw an extra card' },
    { value: 10, name: 'Orbit Knight',     ability: 'burn',   text: '🔥 Burn: +2 power' },
    { value: 11, name: 'Astral Duchess',   ability: 'drain',  text: '🩸 Drain 2 life on a win' },
    { value: 12, name: 'The Ninth Lantern',ability: 'double', text: '✖2 Double suit bonus' },
  ],
};
const PIP_NAMES = { 2:'Spark', 3:'Emberling', 4:'Kindling', 5:'Wick', 6:'Glow',
                    7:'Flare', 8:'Beacon' };
const SUIT_WORD = { ember:'of Embers', tide:'of Tides', thorn:'of Thorns', star:'of Stars' };

function lanternCost(value) { return value <= 4 ? 1 : value <= 7 ? 2 : value <= 10 ? 3 : 4; }

function buildDeck() {
  const deck = [];
  for (const suit of SUIT_KEYS) {
    for (let v = 2; v <= 8; v++) {
      deck.push({ suit, value: v, name: `${PIP_NAMES[v]} ${SUIT_WORD[suit]}`,
                  ability: null, text: 'A steady flame.', cost: lanternCost(v) });
    }
    for (const c of COURT[suit]) {
      deck.push({ suit, value: c.value, name: c.name, ability: c.ability,
                  text: c.text, cost: lanternCost(c.value) });
    }
  }
  return deck; // 44 cards per side
}

// ------------------------------------------------------------------ rng
// Small seeded PRNG so screenshot states are perfectly reproducible.
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rng = Math.random;
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------------------------------------------------------- state
const MAX_LIFE = 24, HAND_SIZE = 5, LANTERN_CAP = 6;
const DIFFICULTY = {
  gentle:   { label: '🌙 gentle mood',   life: 22, refill: 2, skill: 0.25 },
  keeper:   { label: '🏮 keeper mood',   life: 24, refill: 3, skill: 0.65 },
  ruthless: { label: '⚔ ruthless mood', life: 26, refill: 3, skill: 1.0  },
};
let difficulty = 'keeper';
let S = null;          // whole game state
let busy = false;      // true while a clash animation resolves
let muted = false;

function freshSide(life) {
  return { life, maxLife: life, hand: [], deck: shuffle(buildDeck()),
           lanterns: 4, tricks: 0, shield: 0, lastSuit: null, chain: 0 };
}
function newGame(seed) {
  rng = seed === undefined ? Math.random : mulberry32(seed);
  const d = DIFFICULTY[difficulty];
  S = { player: freshSide(MAX_LIFE), keeper: freshSide(d.life),
        turn: 1, trumpIdx: 0, discard: 0, over: false,
        stats: { clashes: 0, biggestHit: 0, kindles: 0, courtPlayed: 0 } };
  for (let i = 0; i < HAND_SIZE; i++) { draw(S.player); draw(S.keeper); }
  clearClash();
  logClear();
  log(`The Keeper lights the court. Trump is ${SUITS[trump()].glyph} ${SUITS[trump()].name}.`, 'note');
  log('Pick a card — mind the suit cycle and your lanterns.');
  render();
}
const trump = () => TRUMP_ORDER[S.trumpIdx % TRUMP_ORDER.length];
function draw(side) { if (side.deck.length) side.hand.push(side.deck.pop()); }

// ------------------------------------------------------------- power math
function powerOf(card, rivalCard, side) {
  const parts = [`${card.value}`];
  let p = card.value;
  if (rivalCard && SUITS[card.suit].beats === rivalCard.suit) {
    const bonus = card.ability === 'double' ? 6 : 3;
    p += bonus; parts.push(`+${bonus} suit`);
  }
  if (card.suit === trump()) { p += 2; parts.push('+2 trump'); }
  if (card.ability === 'burn') { p += 2; parts.push('+2 burn'); }
  if (side && side.lastSuit === card.suit && side.chain > 0) {
    const k = Math.min(side.chain, 3);
    p += k; parts.push(`+${k} kindle`);
  }
  return { total: p, label: parts.join(' ') + ` = ${p}` };
}

// ------------------------------------------------------------------- AI
// The Keeper scores every affordable card against your likely replies:
// value, suit edge over the cards you can afford, trump, chain, and a
// taste for finishing blows. Difficulty blends skill with daydreaming.
function keeperChoice(playerCard) {
  const k = S.keeper;
  const affordable = k.hand.filter(c => c.cost <= k.lanterns);
  const pool = affordable.length ? affordable : k.hand.slice();
  const scored = pool.map(card => {
    let score = powerOf(card, playerCard, k).total;
    score += card.value * 0.15;                       // prefer real strength
    if (card.ability === 'drain' && k.life < 14) score += 2;
    if (card.ability === 'mend' && k.life < 10) score += 3;
    if (card.ability === 'shield' && S.player.life > k.life) score += 1;
    if (score >= powerOf(playerCard, card, S.player).total + S.player.life) score += 50; // lethal
    score -= card.cost * 0.35;                        // lantern economy
    return { card, score };
  }).sort((a, b) => b.score - a.score);
  const skill = DIFFICULTY[difficulty].skill;
  if (rng() > skill && scored.length > 1) {
    return scored[Math.floor(rng() * Math.min(3, scored.length))].card;
  }
  return scored[0].card;
}

// --------------------------------------------------------------- sounds
let audioCtx = null;
function tone(freq, dur, type, gain, slideTo) {
  if (muted) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, audioCtx.currentTime + dur);
    g.gain.setValueAtTime(gain || 0.12, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + dur);
  } catch (e) { /* audio is decoration; never break the game for it */ }
}
const sfx = {
  play:  () => tone(520, 0.14, 'triangle', 0.10, 780),
  clash: () => { tone(180, 0.22, 'sawtooth', 0.07, 90); tone(880, 0.18, 'triangle', 0.08); },
  win:   () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.28, 'triangle', 0.12), i * 130)),
  lose:  () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.32, 'sine', 0.12), i * 160)),
  hurt:  () => tone(140, 0.25, 'square', 0.06, 80),
};

// -------------------------------------------------------------- rendering
const $ = id => document.getElementById(id);
function cardHTML(card, keyHint) {
  const court = card.value >= 9 ? ' court' : '';
  const glow = card.suit === trump() ? ' trump-glow' : '';
  return `<div class="card-top"><span class="value">${card.value}</span>` +
    `<span class="cost">🏮${card.cost}</span></div>` +
    `<div class="glyph">${SUITS[card.suit].glyph}</div>` +
    `<div class="card-name">${card.name}</div>` +
    `<div class="ability">${card.text}</div>` +
    (keyHint ? `<span class="key-hint">${keyHint}</span>` : '');
}
function lanternIcons(n) { return '🏮'.repeat(n) + '·'.repeat(Math.max(0, LANTERN_CAP - n)); }

function render() {
  if (!S) return;
  const p = S.player, k = S.keeper;
  $('trump-name').textContent = `${SUITS[trump()].glyph} ${SUITS[trump()].name}`;
  $('keeper-mood').textContent = '· ' + DIFFICULTY[difficulty].label;
  for (const [side, who] of [[p, 'player'], [k, 'keeper']]) {
    const fill = $(who + '-life-fill');
    fill.style.width = Math.max(0, side.life / side.maxLife * 100) + '%';
    fill.classList.toggle('low', side.life <= 6);
    $(who + '-life-num').textContent = Math.max(0, side.life);
    $(who + '-tricks').textContent = `Tricks ${side.tricks}`;
    $(who + '-lanterns').textContent = lanternIcons(side.lanterns);
    $(who + '-shield').textContent = side.shield ? `🛡 shield ${side.shield}` : '';
    $(who + '-deck').textContent = `Deck ${side.deck.length}`;
  }
  $('discard-count').textContent = `Discard ${S.discard}`;
  $('kindle-note').textContent = p.chain > 0 && p.lastSuit
    ? `🔥 Kindle chain ×${p.chain} on ${SUITS[p.lastSuit].name} — play it again for +${Math.min(p.chain, 3)}`
    : '';
  // Keeper hand: ornate backs only.
  $('keeper-hand').innerHTML = k.hand.map(() => '<div class="card back">🏮</div>').join('');
  // Player hand: face up, affordable cards lift on hover.
  $('player-hand').innerHTML = p.hand.map((card, i) => {
    const afford = card.cost <= p.lanterns && !busy && !S.over;
    const cls = 'card ' + card.suit + (card.value >= 9 ? ' court' : '') +
      (card.suit === trump() ? ' trump-glow' : '') +
      (afford ? ' playable' : (card.cost > p.lanterns ? ' unaffordable' : ''));
    return `<div class="${cls}" data-idx="${i}" title="${card.name} — ${card.text}">${cardHTML(card, i + 1)}</div>`;
  }).join('');
  document.querySelectorAll('#player-hand .card.playable').forEach(el => {
    el.addEventListener('click', () => playCard(Number(el.dataset.idx)));
  });
}
function clearClash() {
  for (const who of ['player', 'keeper']) {
    const el = $('clash-' + who);
    el.className = 'clash-card empty'; el.textContent = '?';
    $('power-' + who).textContent = '';
  }
  $('turn-banner').textContent = 'Your move — pick a card';
}
function showClashCard(who, card) {
  const el = $('clash-' + who);
  el.className = 'clash-card card ' + card.suit + (card.value >= 9 ? ' court' : '');
  el.innerHTML = cardHTML(card, 0);
}
function log(msg, cls) {
  const el = $('log');
  const p = document.createElement('p');
  if (cls) p.className = cls;
  p.textContent = msg;
  el.prepend(p);
  while (el.children.length > 30) el.lastChild.remove();
}
function logClear() { $('log').innerHTML = ''; }
function floatNum(text, nearEl, heal) {
  const r = nearEl.getBoundingClientRect();
  const d = document.createElement('div');
  d.className = 'float-num' + (heal ? ' heal' : '');
  d.textContent = text;
  d.style.left = (r.left + r.width / 2 - 20) + 'px';
  d.style.top = (r.top - 10) + 'px';
  $('fx-layer').appendChild(d);
  setTimeout(() => d.remove(), 1300);
}

// -------------------------------------------------------------- turn flow
function playCard(idx) {
  if (busy || !S || S.over) return;
  const p = S.player, k = S.keeper;
  const card = p.hand[idx];
  if (!card || card.cost > p.lanterns) return;
  busy = true;
  p.hand.splice(idx, 1);
  p.lanterns -= card.cost;
  if (card.value >= 9) S.stats.courtPlayed++;
  showClashCard('player', card);
  $('turn-banner').textContent = 'The Keeper considers…';
  sfx.play();
  render();
  setTimeout(() => resolveClash(card), 620);
}

function resolveClash(playerCard) {
  const p = S.player, k = S.keeper;
  const keeperCard = keeperChoice(playerCard);
  k.hand.splice(k.hand.indexOf(keeperCard), 1);
  k.lanterns = Math.max(0, k.lanterns - keeperCard.cost);
  showClashCard('keeper', keeperCard);
  sfx.clash();

  const pp = powerOf(playerCard, keeperCard, p);
  const kp = powerOf(keeperCard, playerCard, k);
  $('power-player').textContent = '⚔ ' + pp.label;
  $('power-keeper').textContent = '⚔ ' + kp.label;
  S.stats.clashes++;
  S.discard += 2;

  // Kindle chains update after power is read.
  for (const [side, card] of [[p, playerCard], [k, keeperCard]]) {
    if (side.lastSuit === card.suit) { side.chain++; if (side === p) S.stats.kindles++; }
    else side.chain = 1;
    side.lastSuit = card.suit;
  }

  const diff = pp.total - kp.total;
  const pEl = $('clash-player'), kEl = $('clash-keeper');
  if (diff > 0) {
    pEl.classList.add('winner'); kEl.classList.add('loser', 'shake');
    dealDamage(k, diff, keeperCard, 'keeper');
    p.tricks++;
    log(`Your ${playerCard.name} (${pp.total}) outshines ${keeperCard.name} (${kp.total}) — Keeper takes ${diff}.`, 'good');
    applyWinAbility(p, k, playerCard, 'You');
    $('turn-banner').textContent = `✨ You win the clash by ${diff}!`;
  } else if (diff < 0) {
    kEl.classList.add('winner'); pEl.classList.add('loser', 'shake');
    dealDamage(p, -diff, playerCard, 'player');
    k.tricks++;
    log(`The Keeper's ${keeperCard.name} (${kp.total}) dims your ${playerCard.name} (${pp.total}) — you take ${-diff}.`, 'bad');
    applyWinAbility(k, p, keeperCard, 'The Keeper');
    $('turn-banner').textContent = `🌑 The Keeper wins by ${-diff}.`;
    sfx.hurt();
  } else {
    pEl.classList.add('shake'); kEl.classList.add('shake');
    p.life -= 1; k.life -= 1;
    floatNum('-1', pEl); floatNum('-1', kEl);
    log(`Equal flames (${pp.total} vs ${kp.total}) — both sides singe for 1.`, 'note');
    $('turn-banner').textContent = '⚖ A perfect tie — both singed.';
  }
  // Mend and draw abilities trigger whoever won.
  for (const [side, card, who] of [[p, playerCard, 'You'], [k, keeperCard, 'The Keeper']]) {
    if (card.ability === 'mend') {
      side.life = Math.min(side.maxLife, side.life + 3);
      floatNum('+3', $(who === 'You' ? 'clash-player' : 'clash-keeper'), true);
      log(`${who} mend${who === 'You' ? '' : 's'} 3 life by lantern-light.`, 'note');
    }
    if (card.ability === 'draw') { draw(side); log(`${who} draw${who === 'You' ? '' : 's'} an extra card.`, 'note'); }
  }

  // Trump rotates every four clashes.
  if (S.stats.clashes % 4 === 0) {
    S.trumpIdx++;
    log(`The court bells toll — trump is now ${SUITS[trump()].glyph} ${SUITS[trump()].name}.`, 'note');
  }
  render();
  setTimeout(endTurn, 1250);
}

function dealDamage(side, amount, theirCard, who) {
  let dmg = Math.max(1, amount);
  if (theirCard.ability === 'shield') side.shield += 3;
  if (side.shield > 0) {
    const absorbed = Math.min(side.shield, dmg);
    side.shield -= absorbed; dmg -= absorbed;
    if (absorbed) log(`🛡 A shield absorbs ${absorbed} damage.`, 'note');
  }
  side.life -= dmg;
  S.stats.biggestHit = Math.max(S.stats.biggestHit, dmg);
  floatNum('-' + dmg, $('clash-' + who));
}
function applyWinAbility(winner, loser, card, who) {
  if (card.ability === 'drain') {
    const stolen = Math.min(2, Math.max(0, loser.life));
    loser.life -= stolen;
    winner.life = Math.min(winner.maxLife, winner.life + stolen);
    log(`🩸 ${who} drain${who === 'You' ? '' : 's'} ${stolen} life through the lantern smoke.`, 'note');
  }
}

function endTurn() {
  const p = S.player, k = S.keeper;
  // Refill lanterns, draw back up to a full hand.
  p.lanterns = Math.min(LANTERN_CAP, p.lanterns + 3);
  k.lanterns = Math.min(LANTERN_CAP, k.lanterns + DIFFICULTY[difficulty].refill);
  while (p.hand.length < HAND_SIZE && p.deck.length) draw(p);
  while (k.hand.length < HAND_SIZE && k.deck.length) draw(k);
  // A side with no affordable card gets a mercy lantern so play never stalls.
  if (p.hand.length && p.hand.every(c => c.cost > p.lanterns)) p.lanterns = LANTERN_CAP;
  if (k.hand.length && k.hand.every(c => c.cost > k.lanterns)) k.lanterns = LANTERN_CAP;
  S.turn++;
  busy = false;
  if (checkEnd()) return;
  clearClash();
  render();
}

function checkEnd() {
  const p = S.player, k = S.keeper;
  const exhausted = (!p.hand.length && !p.deck.length) || (!k.hand.length && !k.deck.length);
  if (k.life > 0 && p.life > 0 && !exhausted) return false;
  S.over = true;
  const won = k.life <= 0 || (p.life > 0 && (exhausted && p.life >= k.life));
  setTimeout(() => showEnd(won, exhausted), 900);
  render();
  return true;
}

function showEnd(won, exhausted) {
  show('screen-end');
  $('end-emoji').textContent = won ? '🏆🏮' : '🌑🦉';
  $('end-title').textContent = won ? 'The Court is Yours' : 'Your Lantern Dims';
  $('end-flavour').textContent = won
    ? (exhausted && S.keeper.life > 0
        ? 'The last cards fall and your flame still burns brighter. The Keeper bows and opens the gate.'
        : 'The Keeper\'s final lantern gutters out. "Well played, traveller — the Court remembers you."')
    : (exhausted
        ? 'The decks run dry with the Keeper\'s flame the stronger. The gate closes… this year.'
        : 'Darkness folds over the table. The Keeper relights your lantern and points you home.');
  const st = S.stats;
  $('end-stats').innerHTML =
    stat(S.player.tricks + ' – ' + S.keeper.tricks, 'tricks won') +
    stat(Math.max(0, S.player.life) + ' ♥', 'your life left') +
    stat(st.clashes, 'clashes fought') +
    stat(st.biggestHit, 'biggest single hit') +
    stat(st.kindles, 'kindle chains lit') +
    stat(st.courtPlayed, 'court cards played');
  if (won) sfx.win(); else sfx.lose();
}
const stat = (v, label) => `<div class="stat"><b>${v}</b><span>${label}</span></div>`;

// ------------------------------------------------------------ navigation
function show(id) {
  for (const s of ['screen-title', 'screen-table', 'screen-end'])
    $(s).classList.toggle('hidden', s !== id);
}
function startGame() { show('screen-table'); newGame(); }
function toggleMute() {
  muted = !muted;
  $('btn-mute').textContent = muted ? '🔇' : '🔊';
  $('btn-mute-title').textContent = muted ? '🔇 Sound off' : '🔊 Sound on';
}

document.querySelectorAll('.diff-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    difficulty = btn.dataset.diff;
    document.querySelectorAll('.diff-btn').forEach(b => b.classList.toggle('selected', b === btn));
    tone(660, 0.1, 'triangle', 0.08);
  });
});
$('btn-play').addEventListener('click', startGame);
$('btn-again').addEventListener('click', startGame);
$('btn-home').addEventListener('click', () => show('screen-title'));
$('btn-quit').addEventListener('click', () => show('screen-title'));
$('btn-mute').addEventListener('click', toggleMute);
$('btn-mute-title').addEventListener('click', toggleMute);
$('btn-how').addEventListener('click', () => $('how-overlay').classList.remove('hidden'));
$('btn-how-table').addEventListener('click', () => $('how-overlay').classList.remove('hidden'));
$('btn-how-close').addEventListener('click', () => $('how-overlay').classList.add('hidden'));
$('how-overlay').addEventListener('click', e => {
  if (e.target === $('how-overlay')) $('how-overlay').classList.add('hidden');
});
document.addEventListener('keydown', e => {
  if (e.key === 'm' || e.key === 'M') toggleMute();
  if (e.key === 'Escape') $('how-overlay').classList.add('hidden');
  const n = Number(e.key);
  if (n >= 1 && n <= 5 && !$('screen-table').classList.contains('hidden')) playCard(n - 1);
});

// ------------------------------------------------- animated lantern sky
const sky = $('sky'), sctx = sky.getContext('2d');
let motes = [];
function sizeSky() {
  sky.width = innerWidth; sky.height = innerHeight;
  motes = Array.from({ length: 90 }, () => ({
    x: Math.random() * sky.width, y: Math.random() * sky.height,
    r: 1 + Math.random() * 2.6, vy: -0.12 - Math.random() * 0.35,
    sway: Math.random() * Math.PI * 2, hue: 32 + Math.random() * 22,
  }));
}
addEventListener('resize', sizeSky); sizeSky();
(function paintSky(t) {
  sctx.clearRect(0, 0, sky.width, sky.height);
  for (const m of motes) {
    m.y += m.vy; m.sway += 0.008;
    if (m.y < -6) { m.y = sky.height + 6; m.x = Math.random() * sky.width; }
    const x = m.x + Math.sin(m.sway) * 14;
    const glow = sctx.createRadialGradient(x, m.y, 0, x, m.y, m.r * 5);
    glow.addColorStop(0, `hsla(${m.hue}, 95%, 72%, 0.85)`);
    glow.addColorStop(1, 'hsla(40, 95%, 60%, 0)');
    sctx.fillStyle = glow;
    sctx.beginPath(); sctx.arc(x, m.y, m.r * 5, 0, Math.PI * 2); sctx.fill();
  }
  requestAnimationFrame(paintSky);
})(0);

// ------------------------------------------- deterministic screenshot mode
// ?shot=play|win|loss seed a rich tableau; normal load is the title screen.
function findCard(deck, suit, value) {
  const i = deck.findIndex(c => c.suit === suit && c.value === value);
  return deck.splice(i, 1)[0];
}
function seedShot(kind) {
  difficulty = 'keeper';
  show('screen-table');
  newGame(20261218);
  const p = S.player, k = S.keeper;
  // Hand-craft both hands from the decks so the tableau reads clearly.
  p.hand = [findCard(p.deck, 'ember', 11), findCard(p.deck, 'star', 8),
            findCard(p.deck, 'tide', 10), findCard(p.deck, 'thorn', 6),
            findCard(p.deck, 'ember', 7)];
  k.hand = [findCard(k.deck, 'thorn', 9), findCard(k.deck, 'tide', 7),
            findCard(k.deck, 'star', 12), findCard(k.deck, 'ember', 5),
            findCard(k.deck, 'thorn', 8)];
  p.life = 17; k.life = 13; p.tricks = 6; k.tricks = 4;
  p.lanterns = 5; k.lanterns = 4; S.discard = 20;
  S.stats = { clashes: 10, biggestHit: 7, kindles: 3, courtPlayed: 4 };
  p.lastSuit = 'ember'; p.chain = 2;
  logClear();
  log('The court bells toll — trump is now ✦ Star.', 'note');
  log('Your Beacon of Stars (10) outshines Mist Page (9) — Keeper takes 1.', 'good');
  log('The Keeper\'s Forge Knight (13) dims your Wick of Tides (8) — you take 5.', 'bad');
  log('🔥 Kindle chain ×2 on Ember — play it again for +2.', 'note');
  if (kind === 'play') {
    // Freeze a just-resolved clash in the arena.
    const pc = findCard(p.deck, 'ember', 10), kc = findCard(k.deck, 'thorn', 11);
    showClashCard('player', pc); showClashCard('keeper', kc);
    $('clash-player').classList.add('winner');
    $('clash-keeper').classList.add('loser');
    $('power-player').textContent = '⚔ 10 +3 suit +2 kindle = 15';
    $('power-keeper').textContent = '⚔ 11 = 11';
    $('turn-banner').textContent = '✨ You win the clash by 4!';
    log('Your Forge Knight (15) outshines Verdant Duchess (11) — Keeper takes 4.', 'good');
  }
  render();
  if (kind === 'win')  { k.life = 0; p.life = 9;  S.over = true; showEnd(true, false); }
  if (kind === 'loss') { p.life = 0; k.life = 11; S.over = true; showEnd(false, false); }
}
const shot = new URLSearchParams(location.search).get('shot');
if (shot === 'play' || shot === 'win' || shot === 'loss') seedShot(shot);
else show('screen-title');
