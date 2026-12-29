import fs from 'node:fs';
import {
  ISL_CLUBS,
  MODE_CONFIG,
  DEFAULT_PURSE,
  normalizePlayers,
  buildAuctionQueue,
  getNextBidAmount,
  getPlayerValueLakh,
  getHalfBasePrice,
  canClubBid,
  autoFillShortClubs,
} from './src/App.jsx';

const raw = JSON.parse(fs.readFileSync('./public/isl_players.json', 'utf8'));
const pool = normalizePlayers(raw);

function runSimulation(format) {
  const cfg = MODE_CONFIG[format];
  const teams = {};
  ISL_CLUBS.forEach((c) => {
    teams[c.id] = { ...c, purse: DEFAULT_PURSE, spent: 0, players: [], ownerUid: null };
  });

  let queue = buildAuctionQueue(pool);
  let unsoldQueue = [];
  for (let round = 1; round <= 2; round++) {
    for (const player of queue) {
      let currentBid = player.base;
      let highestBidder = null;
      for (let step = 0; step < 40; step++) {
        const nextBid = getNextBidAmount(currentBid, Boolean(highestBidder), player);
        const eligible = Object.values(teams).filter((bot) => {
          const check = canClubBid(bot, player, nextBid, highestBidder, cfg);
          if (!check.ok) return false;
          const posCount = bot.players.filter((p) => p.pos === player.pos).length;
          const valBase = getPlayerValueLakh(player);
          const urgency = !highestBidder ? 25 : (posCount < cfg.minSquad[player.pos] ? 40 : -15);
          const maxWilling = Math.max(player.base, valBase * 1.05 + urgency);
          const softCap = bot.players.length < 10 ? bot.purse * 0.30 : bot.purse * 0.55;
          return nextBid <= Math.min(maxWilling, softCap);
        });
        if (eligible.length === 0) break;
        const winner = eligible[Math.floor(Math.random() * eligible.length)];
        currentBid = nextBid;
        highestBidder = winner.id;
      }

      if (highestBidder) {
        teams[highestBidder].purse -= currentBid;
        teams[highestBidder].spent += currentBid;
        teams[highestBidder].players.push({ ...player, price: currentBid });
      } else if (round === 1) {
        unsoldQueue.push({ ...player, base: getHalfBasePrice(player.base) });
      }
    }
    if (round === 1) queue = unsoldQueue;
  }

  const finalTeams = autoFillShortClubs(teams, pool, cfg);
  let errors = 0;
  console.log(`\n=== 15-Club ${format.toUpperCase()} Mode Results ===`);
  Object.values(finalTeams).forEach((t) => {
    const size = t.players.length;
    const fors = t.players.filter((p) => p.nat === 'FOR').length;
    const counts = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
    t.players.forEach((p) => { counts[p.pos] = (counts[p.pos] || 0) + 1; });
    const badSize = size < cfg.minSize || size > cfg.maxSize;
    const badFor = fors > cfg.maxForeigners;
    const badPos = Object.keys(cfg.minSquad).some(
      (k) => counts[k] < cfg.minSquad[k] || counts[k] > cfg.maxSquad[k]
    );
    const ok = !badSize && !badFor && !badPos && t.purse >= 0;
    if (!ok) errors++;
    console.log(
      `${ok ? 'PASS' : 'FAIL'} ${t.short.padEnd(5)} | Size: ${size} | FOR: ${fors}/${cfg.maxForeigners} | Purse: ${t.purse}L | GK:${counts.GK} DEF:${counts.DEF} MID:${counts.MID} FWD:${counts.FWD}`
    );
  });
  console.log(`Summary (${format}): ${errors === 0 ? 'ALL 15 SQUADS LEGAL' : `${errors} ILLEGAL SQUADS`}`);
}

runSimulation('quick');
runSimulation('full');