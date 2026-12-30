import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Trophy, Users, Bot, Copy, Check, Play, Pause, SkipForward,
  Volume2, VolumeX, LogOut, Flame, Timer, Share2, Sparkles,
  AlertCircle, Layers, X, ArrowRight, Radio, RotateCcw, Eye, Send, MessageSquare
} from 'lucide-react';
import { initializeApp } from 'firebase/app';
import {
  getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged
} from 'firebase/auth';
import {
  getFirestore, doc, setDoc, updateDoc, onSnapshot, getDoc, runTransaction, deleteField,
  serverTimestamp, getDocFromServer, collection, addDoc, query, orderBy, limit
} from 'firebase/firestore';

// ============================================================================
// 1. FIREBASE CONFIGURATION & INITIALIZATION
// ============================================================================
let app = null;
let auth = null;
let db = null;
// Vite: set VITE_FIREBASE_CONFIG (the config as one line of JSON) in .env and in Vercel.
let envFirebaseConfig;
try { envFirebaseConfig = import.meta.env.VITE_FIREBASE_CONFIG; } catch { envFirebaseConfig = undefined; }
const rawFirebaseConfig = envFirebaseConfig || globalThis.__firebase_config;
const isFirebaseAvailable = Boolean(rawFirebaseConfig);

if (isFirebaseAvailable) {
  try {
    const firebaseConfig = typeof rawFirebaseConfig === 'string'
      ? JSON.parse(rawFirebaseConfig)
      : rawFirebaseConfig;
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
  } catch (err) {
    console.warn('Firebase initialization failed:', err);
  }
}

const appId = (typeof globalThis !== 'undefined' && globalThis.__app_id)
  ? globalThis.__app_id
  : 'isl-mock-auction-v1';

// ============================================================================
// 2. EXPORTED CORE AUCTION RULES & HELPERS
// ============================================================================
export const ISL_CLUBS = [
  { id: 'MBSG',  name: 'Mohun Bagan SG',     short: 'MBSG',  color: '#881337', accent: '#10b981' },
  { id: 'EBFC',  name: 'East Bengal FC',     short: 'EBFC',  color: '#991b1b', accent: '#f59e0b' },
  { id: 'KBFC',  name: 'Kerala Blasters',    short: 'KBFC',  color: '#ca8a04', accent: '#facc15' },
  { id: 'NEUFC', name: 'NorthEast Utd',      short: 'NEUFC', color: '#171717', accent: '#ef4444' },
  { id: 'PFC',   name: 'Punjab FC',          short: 'PFC',   color: '#9a3412', accent: '#fbbf24' },
  { id: 'BFC',   name: 'Bengaluru FC',       short: 'BFC',   color: '#1e3a8a', accent: '#60a5fa' },
  { id: 'CFC',   name: 'Chennaiyin FC',      short: 'CFC',   color: '#1d4ed8', accent: '#93c5fd' },
  { id: 'FCG',   name: 'FC Goa',             short: 'FCG',   color: '#c2410c', accent: '#fb923c' },
  { id: 'OFC',   name: 'Odisha FC',          short: 'OFC',   color: '#4c1d95', accent: '#a78bfa' },
  { id: 'CBFC',  name: 'Churchill Brothers', short: 'CBFC',  color: '#991b1b', accent: '#f8fafc' },
  { id: 'SCD',   name: 'Sporting Club Delhi',short: 'SCD',   color: '#0f766e', accent: '#5eead4' },
  { id: 'MCFC',  name: 'Mumbai City FC',     short: 'MCFC',  color: '#0284c7', accent: '#38bdf8' },
  { id: 'IKFC',  name: 'Inter Kashi',        short: 'IKFC',  color: '#c2410c', accent: '#fde047' },
  { id: 'HFC',   name: 'Hyderabad FC',       short: 'HFC',   color: '#854d0e', accent: '#facc15' },
  { id: 'JFC',   name: 'Jamshedpur FC',      short: 'JFC',   color: '#7f1d1d', accent: '#3b82f6' },
];

export const MAX_PITCH_FOREIGNERS = 4;
export const DEFAULT_PURSE = 1800;

export const MODE_CONFIG = {
  full: {
    label: 'Full Mode (18–20)',
    minSize: 18,
    maxSize: 20,
    maxForeigners: 6,
    minSquad: { GK: 2, DEF: 5, MID: 5, FWD: 3 },
    maxSquad: { GK: 3, DEF: 8, MID: 7, FWD: 7 },
    turnDuration: 15,
    bidResetTime: 10,
  },
  quick: {
    label: 'Quick Mode (11–14)',
    minSize: 11,
    maxSize: 14,
    maxForeigners: 4,
    minSquad: { GK: 1, DEF: 4, MID: 3, FWD: 2 },
    maxSquad: { GK: 2, DEF: 5, MID: 5, FWD: 4 },
    turnDuration: 10,
    bidResetTime: 6,
  },
};

const FORMATION_SLOTS = {
  '4-3-3': [
    { id: 'LW',  pos: 'FWD', label: 'LW' },
    { id: 'ST',  pos: 'FWD', label: 'ST' },
    { id: 'RW',  pos: 'FWD', label: 'RW' },
    { id: 'LCM', pos: 'MID', label: 'CM' },
    { id: 'CM',  pos: 'MID', label: 'CDM' },
    { id: 'RCM', pos: 'MID', label: 'CM' },
    { id: 'LB',  pos: 'DEF', label: 'LB' },
    { id: 'LCB', pos: 'DEF', label: 'CB' },
    { id: 'RCB', pos: 'DEF', label: 'CB' },
    { id: 'RB',  pos: 'DEF', label: 'RB' },
    { id: 'GK',  pos: 'GK',  label: 'GK' },
  ],
  '4-2-3-1': [
    { id: 'ST',  pos: 'FWD', label: 'ST' },
    { id: 'LAM', pos: 'FWD', label: 'LAM' },
    { id: 'CAM', pos: 'MID', label: 'CAM' },
    { id: 'RAM', pos: 'FWD', label: 'RAM' },
    { id: 'LDM', pos: 'MID', label: 'CDM' },
    { id: 'RDM', pos: 'MID', label: 'CDM' },
    { id: 'LB',  pos: 'DEF', label: 'LB' },
    { id: 'LCB', pos: 'DEF', label: 'CB' },
    { id: 'RCB', pos: 'DEF', label: 'CB' },
    { id: 'RB',  pos: 'DEF', label: 'RB' },
    { id: 'GK',  pos: 'GK',  label: 'GK' },
  ],
};

const AI_PROFILES = [
  { id: 'marquee_hunter',   label: 'Marquee Hunter',   aggression: 1.18, starMult: 1.25, needMult: 1.15, budgetDiscipline: 0.88, lateChance: 0.70 },
  { id: 'budget_builder',   label: 'Budget Builder',   aggression: 0.85, starMult: 0.80, needMult: 1.10, budgetDiscipline: 1.22, lateChance: 0.30 },
  { id: 'tactical_builder', label: 'Tactical Builder', aggression: 1.02, starMult: 0.95, needMult: 1.35, budgetDiscipline: 1.05, lateChance: 0.50 },
  { id: 'big_spender',      label: 'Big Spender',      aggression: 1.22, starMult: 1.15, needMult: 1.05, budgetDiscipline: 0.82, lateChance: 0.75 },
  { id: 'balanced',         label: 'Balanced',         aggression: 1.00, starMult: 1.00, needMult: 1.15, budgetDiscipline: 1.00, lateChance: 0.50 },
];

const getBotProfile = (clubId, profilesRef) => {
  if (!profilesRef.current[clubId]) {
    const hash = [...clubId].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    profilesRef.current[clubId] = AI_PROFILES[hash % AI_PROFILES.length];
  }
  return profilesRef.current[clubId];
};

const getPositionNeedScore = (club, pos, cfg) => {
  const players = club.players || [];
  const count = players.filter((p) => p.pos === pos).length;
  const minReq = cfg.minSquad?.[pos] || 0;
  const maxReq = cfg.maxSquad?.[pos] || 6;
  if (count < minReq) return 1 + (minReq - count) * 0.25;
  if (count >= maxReq) return 0.2;
  return 0.65;
};

const getRequiredRemainingBudget = (club, cfg) => {
  const players = club.players || [];
  const unmet = Object.keys(cfg.minSquad).reduce((n, k) => {
    const c = players.filter((x) => x.pos === k).length;
    return n + Math.max(0, cfg.minSquad[k] - c);
  }, 0);
  const stillNeeded = Math.max(cfg.minSize - players.length - 1, unmet - 1, 0);
  return stillNeeded * 10;
};

const getSinglePlayerCap = (club, cfg, fallbackBudget = DEFAULT_PURSE) => {
  const startingPurse = club.initialPurse || fallbackBudget || DEFAULT_PURSE;
  const squadSize = (club.players || []).length;
  const remainingSlots = Math.max(0, cfg.maxSize - squadSize);
  const requiredReserve = getRequiredRemainingBudget(club, cfg);
  const dynamicCapFactor =
    remainingSlots <= 5 ? 0.20 :
    remainingSlots <= 8 ? 0.25 :
    0.30;

  const cap = Math.min(
    startingPurse * 0.30,
    (club.purse || 0) * 0.35,
    (club.purse || 0) - requiredReserve,
    startingPurse * dynamicCapFactor
  );
  return Math.max(0, cap);
};

const getBotCeilingForLot = (club, player, cfg, profile, ceilingsRef, round = 1, fallbackBudget = DEFAULT_PURSE) => {
  const squadCount = (club.players || []).length;
  const key = `${club.id}:${player.id}:r${round}:s${squadCount}`;
  if (ceilingsRef.current[key] != null) return ceilingsRef.current[key];

  const baseVal = getPlayerValueLakh(player);
  const posNeed = getPositionNeedScore(club, player.pos, cfg);
  const isMarquee = baseVal >= 150;
  const starFactor = isMarquee ? profile.starMult : 1;
  const needFactor = 0.75 + posNeed * 0.35 * profile.needMult;

  const remainingSlots = Math.max(1, cfg.maxSize - squadCount);
  const avgBudgetPerSlot = (club.purse || 0) / remainingSlots;
  const disciplineFactor = Math.max(0.65, Math.min(1.35, (avgBudgetPerSlot / 75) * profile.budgetDiscipline));

  const rawCeiling = Math.round(
    baseVal * starFactor * needFactor * disciplineFactor * (0.9 + Math.random() * 0.2)
  );
  const singlePlayerCap = getSinglePlayerCap(club, cfg, fallbackBudget);
  const basePrice = player.base || 10;

  const ceiling = singlePlayerCap < basePrice
    ? 0
    : Math.max(basePrice, Math.min(rawCeiling, Math.floor(singlePlayerCap)));

  ceilingsRef.current[key] = ceiling;
  return ceiling;
};

export const getRealisticBasePrice = (p) => {
  if (typeof p.base === 'number' && p.base > 0) return p.base;
  if (typeof p.baseLakh === 'number' && p.baseLakh > 0) return p.baseLakh;
  if (typeof p.valueLakh === 'number' && p.valueLakh > 0) {
    if (p.valueLakh >= 300) return 75;
    if (p.valueLakh >= 150) return 40;
    if (p.valueLakh >= 50) return 20;
    return 10;
  }
  return 10;
};

export const getPlayerValueLakh = (p) => {
  if (typeof p.valueLakh === 'number' && p.valueLakh > 0) return p.valueLakh;
  if (typeof p.baseLakh === 'number' && p.baseLakh > 0) return p.baseLakh;
  if (typeof p.base === 'number' && p.base > 0) return p.base;
  return 10;
};

export const getHalfBasePrice = (baseLakhs) =>
  Math.max(10, Math.floor((baseLakhs / 2) / 5) * 5);

export const formatCr = (lakhs) => {
  if (!lakhs && lakhs !== 0) return '₹0 L';
  if (lakhs < 100) return `₹${Math.round(lakhs)} L`;
  return `₹${(lakhs / 100).toFixed(2)} Cr`;
};

export const getBidStep = (currentLakhs) => {
  if (currentLakhs < 50) return 5;
  if (currentLakhs < 100) return 10;
  if (currentLakhs < 200) return 20;
  return 25;
};

export const getNextBidAmount = (currentBid, hasBidder, player) =>
  hasBidder ? currentBid + getBidStep(currentBid) : getRealisticBasePrice(player);

export const getJumpBidAmount = (currentBid, hasBidder, player) => {
  let bid = getNextBidAmount(currentBid, hasBidder, player);
  for (let i = 0; i < 2; i++) bid += getBidStep(bid);
  return bid;
};

export const canClubBid = (team, player, nextBidLakhs, highestBidder, cfg = MODE_CONFIG.full) => {
  if (!team || !player) return { ok: false, reason: 'Invalid lot' };
  if (highestBidder === team.id) return { ok: false, reason: 'You already hold the highest bid!' };
  const players = team.players || [];
  if (players.length >= cfg.maxSize) return { ok: false, reason: `Max squad size (${cfg.maxSize}) reached!` };
  const foreignCount = players.filter((x) => x.nat === 'FOR').length;
  if (player.nat === 'FOR' && foreignCount >= cfg.maxForeigners) {
    return { ok: false, reason: `Foreign player cap (${cfg.maxForeigners}) reached!` };
  }
  const posCountAfter = players.filter((x) => x.pos === player.pos).length + 1;
  if (posCountAfter > cfg.maxSquad[player.pos]) {
    return { ok: false, reason: `Max ${player.pos} limit (${cfg.maxSquad[player.pos]}) reached!` };
  }
  const sizeAfter = players.length + 1;
  const unmet = Object.keys(cfg.minSquad).reduce((n, k) => {
    const c = players.filter((x) => x.pos === k).length + (player.pos === k ? 1 : 0);
    return n + Math.max(0, cfg.minSquad[k] - c);
  }, 0);
  if (unmet > cfg.maxSize - sizeAfter) {
    return { ok: false, reason: 'Not enough slots left for position minimums!' };
  }
  const stillNeeded = Math.max(cfg.minSize - sizeAfter, unmet, 0);
  if (nextBidLakhs > team.purse - stillNeeded * 10) {
    return { ok: false, reason: `Must keep ${formatCr(stillNeeded * 10)} reserved for remaining squad!` };
  }
  return { ok: true };
};

export const areAllClubsQuotaComplete = (teamsObj, cfg = MODE_CONFIG.full) => {
  const list = Object.values(teamsObj || {});
  if (list.length === 0) return false;
  return list.every((team) => (team.players?.length || 0) >= cfg.maxSize);
};

export const isAuctionOver = (teamsObj, cfg = MODE_CONFIG.full) => {
  const list = Object.values(teamsObj || {});
  if (list.length === 0) return false;
  return list.every((t) => {
    const n = t.players?.length || 0;
    return n >= cfg.maxSize || (t.purse || 0) < 10 || (n >= cfg.minSize && (!t.ownerUid || t.done));
  });
};

export const canAnyClubBid = (teamsObj, player, cfg) =>
  Object.values(teamsObj || {}).some((t) => !t.done && canClubBid(t, player, player.base, null, cfg).ok);

const slimClub = (c) => ({ id: c.id, name: c.name, short: c.short });
const slimPlayer = (p) => ({
  id: p.id, name: p.name, pos: p.pos, nat: p.nat, base: p.base,
  valueLakh: p.valueLakh, club: p.club || null,
});

export const computeClubScores = (teamsObj) => {
  const list = Object.values(teamsObj || {});
  if (list.length === 0) return {};
  const raw = list.map((team) => {
    const players = [...(team.players || [])].sort((a, b) => getPlayerValueLakh(b) - getPlayerValueLakh(a));
    const limits = { GK: 1, DEF: 4, MID: 3, FWD: 3 };
    const xi = [];
    const bench = [];
    let foreignOnPitch = 0;
    const posCount = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
    const chosen = new Set(Object.values(team.lineup || {}));
    for (const p of players) {
      const val = getPlayerValueLakh(p);
      const starts = chosen.size > 0
        ? chosen.has(p.id)
        : posCount[p.pos] < limits[p.pos] && !(p.nat === 'FOR' && foreignOnPitch >= MAX_PITCH_FOREIGNERS);
      if (starts) {
        xi.push({ ...p, val });
        posCount[p.pos] += 1;
        if (p.nat === 'FOR') foreignOnPitch += 1;
      } else {
        bench.push({ ...p, val });
      }
    }
    const xiVal = xi.reduce((s, p) => s + p.val, 0);
    const benchVal = bench.reduce((s, p) => s + p.val, 0);
    const totalVal = xiVal + benchVal;
    const spent = Math.max(team.spent || 0, 1);
    return { id: team.id, xiVal, benchVal, efficiency: totalVal / spent, purse: team.purse || 0, totalVal };
  });

  const bestXI = Math.max(...raw.map((r) => r.xiVal), 1);
  const bestBench = Math.max(...raw.map((r) => r.benchVal), 1);
  const bestEff = Math.max(...raw.map((r) => r.efficiency), 0.0001);

  const map = {};
  raw.forEach((r) => {
    const xiPts = Math.round((r.xiVal / bestXI) * 70);
    const benchPts = Math.round((r.benchVal / bestBench) * 20);
    const smartPts = Math.round((r.efficiency / bestEff) * 10);
    map[r.id] = { total: xiPts + benchPts + smartPts, xiPts, benchPts, smartPts, purse: r.purse, totalVal: r.totalVal };
  });
  return map;
};

const buildAutoLineup = (players = [], formation = '4-3-3') => {
  const slots = FORMATION_SLOTS[formation] || FORMATION_SLOTS['4-3-3'];
  const sorted = [...players].sort((a, b) => getPlayerValueLakh(b) - getPlayerValueLakh(a));
  const used = new Set();
  const lineup = {};
  let foreignCount = 0;

  for (const slot of slots) {
    const match = sorted.find(
      (p) => !used.has(p.id) && p.pos === slot.pos && !(p.nat === 'FOR' && foreignCount >= MAX_PITCH_FOREIGNERS)
    );
    if (match) {
      lineup[slot.id] = match.id;
      used.add(match.id);
      if (match.nat === 'FOR') foreignCount += 1;
    }
  }

  for (const slot of slots) {
    if (lineup[slot.id]) continue;
    const fallback = sorted.find(
      (p) => !used.has(p.id) && (p.pos === 'GK') === (slot.pos === 'GK') && !(p.nat === 'FOR' && foreignCount >= MAX_PITCH_FOREIGNERS)
    );
    if (fallback) {
      lineup[slot.id] = fallback.id;
      used.add(fallback.id);
      if (fallback.nat === 'FOR') foreignCount += 1;
    }
  }
  return lineup;
};

const generateRoomCode = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'ISL';
  for (let i = 0; i < 3; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
  return code;
};

export const normalizePlayers = (list) =>
  list.map((p, idx) => {
    const base = getRealisticBasePrice(p);
    const rawNat = String(p.nat ?? p.nationality ?? '').trim().toUpperCase();
    const isForeign =
      p.foreign === true ||
      p.isForeign === true ||
      rawNat === 'FOR' ||
      rawNat === 'FOREIGN';

    return {
      ...p,
      id: p.id || `pl-${idx + 1}`,
      base,
      baseLakh: base,
      valueLakh: getPlayerValueLakh(p),
      nat: isForeign ? 'FOR' : 'IND',
    };
  });

const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export const buildAuctionQueue = (playersList) => {
  const marquee = shuffle(playersList.filter((p) => p.base >= 75));
  const rest = playersList.filter((p) => p.base < 75);
  const sizes = { GK: 4, DEF: 10, MID: 10, FWD: 8 };
  const piles = {};
  Object.keys(sizes).forEach((pos) => { piles[pos] = shuffle(rest.filter((p) => p.pos === pos)); });
  const queue = [...marquee];
  while (Object.values(piles).some((x) => x.length)) {
    Object.keys(sizes).forEach((pos) => queue.push(...piles[pos].splice(0, sizes[pos])));
  }
  return queue.map(slimPlayer);
};

export const autoFillShortClubs = (teamsObj, allPlayers, cfg) => {
  const teams = JSON.parse(JSON.stringify(teamsObj));
  const usedIds = new Set();
  Object.values(teams).forEach((t) => (t.players || []).forEach((p) => usedIds.add(p.id)));
  const remainingPool = allPlayers
    .filter((p) => !usedIds.has(p.id))
    .sort((a, b) => getPlayerValueLakh(a) - getPlayerValueLakh(b));

  const pickPlayer = (pos, allowForeign) => {
    const idx = remainingPool.findIndex(
      (p) => (!pos || (Array.isArray(pos) ? pos.includes(p.pos) : p.pos === pos)) && (allowForeign || p.nat !== 'FOR')
    );
    if (idx === -1) return null;
    return remainingPool.splice(idx, 1)[0];
  };

  let academyCounter = 1;
  const sortedTeamIds = Object.keys(teams).sort((a, b) => (teams[b].purse || 0) - (teams[a].purse || 0));

  for (const tid of sortedTeamIds) {
    const team = teams[tid];
    team.players = team.players || [];
    for (const pos of ['GK', 'DEF', 'MID', 'FWD']) {
      while (team.players.filter((p) => p.pos === pos).length < cfg.minSquad[pos]) {
        const canAddForeign = team.players.filter((p) => p.nat === 'FOR').length < cfg.maxForeigners;
        const picked = pickPlayer(pos, canAddForeign) || {
          id: `acad-${tid}-${academyCounter++}`,
          name: `Academy ${pos} ${academyCounter}`,
          pos, nat: 'IND', base: 10, baseLakh: 10, valueLakh: 10, club: team.name,
        };
        team.players.push({ ...slimPlayer(picked), price: 10 });
        team.purse = Math.max(0, (team.purse || 0) - 10);
        team.spent = (team.spent || 0) + 10;
      }
    }
    while (team.players.length < cfg.minSize) {
      const canAddForeign = team.players.filter((p) => p.nat === 'FOR').length < cfg.maxForeigners;
      const open = ['DEF', 'MID', 'FWD', 'GK'].filter((k) => team.players.filter((p) => p.pos === k).length < cfg.maxSquad[k]);
      const picked = pickPlayer(open, canAddForeign) || {
        id: `acad-${tid}-${academyCounter++}`,
        name: `Academy Player ${academyCounter}`,
        pos: open[0], nat: 'IND', base: 10, baseLakh: 10, valueLakh: 10, club: team.name,
      };
      team.players.push({ ...slimPlayer(picked), price: 10 });
      team.purse = Math.max(0, (team.purse || 0) - 10);
      team.spent = (team.spent || 0) + 10;
    }
  }
  return teams;
};

const ClubBadge = ({ club, size = 'md' }) => {
  if (!club) return null;
  const dims = size === 'sm' ? 'w-7 h-7 text-[10px]' : size === 'lg' ? 'w-12 h-12 text-sm' : 'w-9 h-9 text-xs';
  return (
    <div
      className={`${dims} rounded-full flex items-center justify-center font-black tracking-tight text-white shadow-lg border-2 shrink-0`}
      style={{ backgroundColor: club.color, borderColor: club.accent }}
      title={club.name}
    >
      {club.short.slice(0, 3)}
    </div>
  );
};

const posColor = (pos) => {
  switch (pos) {
    case 'GK': return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
    case 'DEF': return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
    case 'MID': return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
    case 'FWD': return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
    default: return 'bg-slate-700 text-slate-300 border-slate-600';
  }
};

// ============================================================================
// 3. MAIN APPLICATION COMPONENT
// ============================================================================
export default function App() {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);

  const [screen, setScreen] = useState('home');
  const [mode, setMode] = useState('solo');
  const [muted, setMuted] = useState(false);
  const [toast, setToast] = useState(null);
  const [activeTab, setActiveTab] = useState('auction');
  const [sideTab, setSideTab] = useState('log');
  const [formation, setFormation] = useState('4-3-3');
  const [showShareModal, setShowShareModal] = useState(false);

  const [selectedClubId, setSelectedClubId] = useState('MBSG');
  const [inspectedClubId, setInspectedClubId] = useState('MBSG');
  const [customLineups, setCustomLineups] = useState({});
  const [draggedPlayerId, setDraggedPlayerId] = useState(null);

  const [lobbySize, setLobbySize] = useState(6);
  const [budget, setBudget] = useState(DEFAULT_PURSE);
  const [gameFormat, setGameFormat] = useState('quick');
  const [playerPool, setPlayerPool] = useState([]);
  const [poolStatus, setPoolStatus] = useState('loading');
  const [poolError, setPoolError] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [loadingRoom, setLoadingRoom] = useState(false);

  const [roomCode, setRoomCode] = useState('');
  const [isHost, setIsHost] = useState(false);

  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [unreadChat, setUnreadChat] = useState(0);
  const chatEndRef = useRef(null);
  const sideTabRef = useRef('log');

  const [auctionState, setAuctionState] = useState(null);
  const [presenceMap, setPresenceMap] = useState({});
  const [presenceTick, setPresenceTick] = useState(0);
  const [displayTimeLeft, setDisplayTimeLeft] = useState(0);
  const auctionStateRef = useRef(null);
  const mutedRef = useRef(false);
  const toastTimerRef = useRef(null);
  const bannerTimerRef = useRef(null);
  const clockOffsetRef = useRef(0);
  const timerRef = useRef(null);
  const botTimeoutRef = useRef(null);
  const botProfilesRef = useRef({});
  const botCeilingsRef = useRef({});
  const lotClosedRef = useRef(false);
  const autoRejoinAttemptedRef = useRef(false);
  const audioRef = useRef(null);
  const [passedLot, setPassedLot] = useState(false);
  const [banner, setBanner] = useState(null);

  const syncedNow = () => Date.now() + clockOffsetRef.current;

  useEffect(() => {
    auctionStateRef.current = auctionState;
  }, [auctionState]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    sideTabRef.current = sideTab;
    if (sideTab === 'chat') setUnreadChat(0);
  }, [sideTab]);

  useEffect(() => {
    if (sideTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages.length, sideTab]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    };
  }, []);

  const notify = (msg, type = 'info') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ msg, type, id: Date.now() });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 3000);
  };

  const showBanner = (payload) => {
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    setBanner(payload);
    bannerTimerRef.current = setTimeout(() => {
      setBanner(null);
    }, 2600);
  };

  const playSound = (type, isMuted) => {
    if (isMuted || typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      audioRef.current = audioRef.current || new AudioCtx();
      const ctx = audioRef.current;
      if (ctx.state === 'suspended') ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      if (type === 'bid') {
        osc.frequency.setValueAtTime(520, ctx.currentTime);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        osc.start();
        osc.stop(ctx.currentTime + 0.08);
      } else if (type === 'sold') {
        osc.frequency.setValueAtTime(440, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.25);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        osc.start();
        osc.stop(ctx.currentTime + 0.3);
      } else if (type === 'unsold') {
        osc.frequency.setValueAtTime(260, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(140, ctx.currentTime + 0.22);
        gain.gain.setValueAtTime(0.1, ctx.currentTime);
        osc.start();
        osc.stop(ctx.currentTime + 0.25);
      }
    } catch {}
  };

  useEffect(() => {
    let cancelled = false;
    setPoolStatus('loading');
    fetch('./isl_players.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} — make sure isl_players.json is in your public/ folder.`);
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        if (!Array.isArray(data) || data.length === 0) {
          throw new Error('isl_players.json is empty or not a valid JSON array.');
        }
        setPlayerPool(normalizePlayers(data));
        setPoolStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setPoolError(err.message || 'Could not load isl_players.json');
        setPoolStatus('error');
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!auth) {
      setUser({ uid: 'local-solo-user' });
      setAuthReady(true);
      return;
    }
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error('Auth error:', err);
        setUser({ uid: 'local-solo-user' });
      } finally {
        setAuthReady(true);
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u || { uid: 'local-solo-user' });
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!authReady || !user || !db || autoRejoinAttemptedRef.current) return;
    if (typeof window === 'undefined') return;
    const urlRoom = (new URLSearchParams(window.location.search).get('room') || '').trim().toUpperCase();
    if (urlRoom.length !== 6) return;
    autoRejoinAttemptedRef.current = true;

    (async () => {
      setLoadingRoom(true);
      try {
        const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'isl_rooms', urlRoom);
        const snap = await getDoc(roomRef);
        if (!snap.exists()) return;
        const data = snap.data();
        setMode('multiplayer');
        setRoomCode(urlRoom);
        setJoinCodeInput(urlRoom);
        setAuctionState(data);
        setScreen(data.status === 'lobby' ? 'mp_lobby' : 'auction');
        notify(`Rejoined room ${urlRoom}!`, 'success');
      } catch (err) {
        console.error('Auto-rejoin error:', err);
      } finally {
        setLoadingRoom(false);
      }
    })();
  }, [authReady, user]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (mode === 'multiplayer' && roomCode) {
      url.searchParams.set('room', roomCode);
    } else {
      url.searchParams.delete('room');
    }
    window.history.replaceState({}, '', url.toString());
  }, [mode, roomCode]);

  const presenceRef = (code) => doc(db, 'artifacts', appId, 'public', 'data', 'isl_rooms', code, 'meta', 'presence');

  useEffect(() => {
    if (mode !== 'multiplayer' || !roomCode || !user || !db) return;
    const ref = presenceRef(roomCode);
    const beat = () => setDoc(ref, { [user.uid]: serverTimestamp() }, { merge: true }).catch(() => {});
    (async () => {
      try {
        const sent = Date.now();
        await setDoc(ref, { [user.uid]: serverTimestamp() }, { merge: true });
        const snap = await getDocFromServer(ref);
        const server = snap.data()?.[user.uid]?.toMillis();
        if (server) clockOffsetRef.current = Math.round(server - (sent + Date.now()) / 2);
      } catch (err) {
        console.error('Clock sync error:', err);
      }
    })();
    const unsubscribe = onSnapshot(ref, (snap) => {
      const map = {};
      Object.entries(snap.data({ serverTimestamps: 'estimate' }) || {}).forEach(([uid, t]) => {
        if (t?.toMillis) map[uid] = t.toMillis();
      });
      setPresenceMap(map);
    });
    const hb = setInterval(beat, 45000);
    const tick = setInterval(() => setPresenceTick((t) => t + 1), 10000);
    return () => { clearInterval(hb); clearInterval(tick); unsubscribe(); };
  }, [mode, roomCode, user]);

  useEffect(() => {
    if (mode !== 'multiplayer' || !roomCode || !user || !db) {
      setChatMessages([]);
      setUnreadChat(0);
      return;
    }
    const msgsCol = collection(db, 'artifacts', appId, 'public', 'data', 'isl_rooms', roomCode, 'messages');
    const q = query(msgsCol, orderBy('createdAt', 'asc'), limit(80));
    let initialLoad = true;
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        if (!initialLoad && sideTabRef.current !== 'chat') {
          const added = snap.docChanges().filter((c) => c.type === 'added' && c.doc.data()?.uid !== user.uid).length;
          if (added > 0) setUnreadChat((u) => u + added);
        }
        initialLoad = false;
        setChatMessages(list);
      },
      (err) => console.error('Chat listener error:', err)
    );
    return () => unsubscribe();
  }, [mode, roomCode, user]);

  const lastEventTsRef = useRef(0);
  useEffect(() => {
    if (mode !== 'multiplayer' || !roomCode || !user || !db) return;
    const roomDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'isl_rooms', roomCode);
    const unsubscribe = onSnapshot(
      roomDocRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        const prevState = auctionStateRef.current;

        setAuctionState(data);
        setIsHost(data.hostUid === user.uid);

        if (data.status === 'live' && data.endsAt) {
          const rem = Math.max(0, Math.ceil((data.endsAt - syncedNow()) / 1000));
          const prevEndsAt = prevState?.endsAt || 0;
          const prevIndex = prevState?.currentIndex ?? -1;
          if (data.currentIndex !== prevIndex || data.endsAt !== prevEndsAt || prevState?.status !== 'live') {
            setDisplayTimeLeft(rem);
          }
        }

        if (data.lastEvent && data.lastEvent.ts !== lastEventTsRef.current) {
          lastEventTsRef.current = data.lastEvent.ts;
          showBanner(data.lastEvent);
          playSound(data.lastEvent.type === 'SOLD' ? 'sold' : 'unsold', mutedRef.current);
        }

        if (data.status === 'live' || data.status === 'paused' || data.status === 'finished') {
          setScreen('auction');
        } else if (data.status === 'lobby') {
          setScreen('mp_lobby');
        }
      },
      (err) => {
        console.error('Firestore listener error:', err);
        notify('Lost connection to room.', 'error');
      }
    );
    return () => unsubscribe();
  }, [mode, roomCode, user]);

  const leaveRoom = async () => {
    if (mode === 'multiplayer' && roomCode && user && db) {
      await setDoc(presenceRef(roomCode), { [user.uid]: deleteField() }, { merge: true }).catch(() => {});
    }
    setMode('solo');
    setRoomCode('');
    setIsHost(false);
    setAuctionState(null);
    setPresenceMap({});
    setChatMessages([]);
    setUnreadChat(0);
    setCustomLineups({});
    botProfilesRef.current = {};
    botCeilingsRef.current = {};
    setScreen('home');
  };

  const buildInitialTeams = (clubIds, purse, ownerMap = {}) => {
    const teams = {};
    clubIds.forEach((cid) => {
      const clubObj = ISL_CLUBS.find((c) => c.id === cid);
      if (!clubObj) return;
      teams[cid] = {
        ...clubObj,
        initialPurse: purse,
        purse,
        spent: 0,
        players: [],
        lineup: {},
        ownerUid: ownerMap[cid] || null,
      };
    });
    return teams;
  };

  const currentPlayer = auctionState?.queue?.[auctionState?.currentIndex] || null;
  const myClubId = useMemo(() => {
    if (!auctionState?.teams || !user) return selectedClubId;
    const found = Object.values(auctionState.teams).find((t) => t.ownerUid === user.uid);
    if (found) return found.id;
    return mode === 'multiplayer' ? null : selectedClubId;
  }, [auctionState, user, selectedClubId, mode]);

  const isUidLive = (uid) => {
    if (!uid) return false;
    if (mode !== 'multiplayer' || uid === user?.uid) return true;
    const lastSeen = presenceMap?.[uid];
    return typeof lastSeen === 'number' && syncedNow() - lastSeen < 100000;
  };

  const liveUids = Object.values(auctionState?.teams || {}).map((t) => t.ownerUid).filter(isUidLive).sort();
  const driverUid = isUidLive(auctionState?.hostUid) ? auctionState?.hostUid : liveUids[0];
  const isBotDriver = mode !== 'multiplayer' || (Boolean(user) && driverUid === user.uid);

  useEffect(() => {
    if (!auctionState?.teams) return;
    if (!auctionState.teams[inspectedClubId]) {
      setInspectedClubId(auctionState.teams[myClubId] ? myClubId : Object.keys(auctionState.teams)[0]);
    }
  }, [auctionState?.teams, myClubId, inspectedClubId]);

  const myTeam = auctionState?.teams?.[myClubId] || null;
  const inspectedTeam = auctionState?.teams?.[inspectedClubId] || myTeam || null;
  const canEditInspectedLineup = Boolean(inspectedTeam && inspectedTeam.id === myClubId);

  const sendChatMessage = async (e) => {
    e?.preventDefault();
    const text = chatInput.trim();
    if (!text || mode !== 'multiplayer' || !roomCode || !user || !db) return;
    const senderShort = myTeam?.short || (isHost ? 'HOST' : 'SPEC');
    const senderColor = myTeam?.accent || '#f59e0b';
    setChatInput('');
    try {
      const msgsCol = collection(db, 'artifacts', appId, 'public', 'data', 'isl_rooms', roomCode, 'messages');
      await addDoc(msgsCol, {
        uid: user.uid,
        senderShort,
        senderColor,
        text: text.slice(0, 240),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      console.error('Send chat error:', err);
      notify('Could not send message.', 'error');
    }
  };

  const copyRoomCode = () => {
    if (!roomCode) return;
    navigator.clipboard?.writeText(roomCode);
    setCopiedCode(true);
    notify(`Copied room code ${roomCode}!`, 'success');
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const commitState = async (patch) => {
    setAuctionState((prev) => (prev ? { ...prev, ...patch } : prev));
    if (mode === 'multiplayer' && roomCode && db) {
      try {
        const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'isl_rooms', roomCode);
        await updateDoc(roomRef, patch);
      } catch (err) {
        console.error('State commit error:', err);
      }
    }
  };

  const saveClubLineup = async (clubId, nextLineup) => {
    setCustomLineups((prev) => ({ ...prev, [clubId]: nextLineup }));
    setAuctionState((prev) => {
      if (!prev?.teams?.[clubId]) return prev;
      return {
        ...prev,
        teams: {
          ...prev.teams,
          [clubId]: { ...prev.teams[clubId], lineup: nextLineup },
        },
      };
    });
    if (mode === 'multiplayer' && roomCode && db) {
      const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'isl_rooms', roomCode);
      await updateDoc(roomRef, { [`teams.${clubId}.lineup`]: nextLineup }).catch((err) => {
        console.error('Lineup sync error:', err);
      });
    }
  };

  const handleDropOnSlot = (slotId) => {
    if (!canEditInspectedLineup || !inspectedTeam || !draggedPlayerId) return;
    const players = inspectedTeam.players || [];
    const next = { ...inspectedLineupMap };
    const prevSlot = Object.keys(next).find((k) => next[k] === draggedPlayerId);
    const targetPlayerId = next[slotId];
    if (prevSlot) {
      if (targetPlayerId && targetPlayerId !== draggedPlayerId) next[prevSlot] = targetPlayerId;
      else delete next[prevSlot];
    }
    next[slotId] = draggedPlayerId;
    setDraggedPlayerId(null);

    const byId = new Map(players.map((p) => [p.id, p]));
    const slots = FORMATION_SLOTS[formation] || FORMATION_SLOTS['4-3-3'];
    const wrongKeeper = slots.some((sl) => next[sl.id] != null && (byId.get(next[sl.id])?.pos === 'GK') !== (sl.pos === 'GK'));
    if (wrongKeeper) return notify('Only a goalkeeper can play in goal.', 'error');
    const foreigners = Object.values(next).filter((id) => byId.get(id)?.nat === 'FOR').length;
    if (foreigners > MAX_PITCH_FOREIGNERS) return notify(`Max ${MAX_PITCH_FOREIGNERS} foreigners in the XI.`, 'error');
    saveClubLineup(inspectedTeam.id, next);
    notify('Updated pitch position!', 'success');
  };

  const handleDropOnBench = () => {
    if (!canEditInspectedLineup || !inspectedTeam || !draggedPlayerId) return;
    const baseLineup = inspectedLineupMap;
    const prevSlot = Object.keys(baseLineup).find((k) => baseLineup[k] === draggedPlayerId);
    if (!prevSlot) return;

    const next = { ...baseLineup };
    delete next[prevSlot];
    setDraggedPlayerId(null);
    saveClubLineup(inspectedTeam.id, next);
    notify('Moved player to bench.', 'info');
  };

  const startSoloAuction = () => {
    if (poolStatus !== 'ready' || playerPool.length === 0) {
      notify('Cannot start until isl_players.json loads.', 'error');
      return;
    }
    const opponents = ISL_CLUBS.filter((c) => c.id !== selectedClubId)
      .sort(() => 0.5 - Math.random())
      .slice(0, lobbySize - 1)
      .map((c) => c.id);
    const activeClubIds = [selectedClubId, ...opponents];
    const queue = buildAuctionQueue(playerPool);
    const ownerMap = { [selectedClubId]: user?.uid || 'solo-user' };
    const turnSec = MODE_CONFIG[gameFormat].turnDuration;

    setMode('solo');
    setIsHost(true);
    setInspectedClubId(selectedClubId);
    setCustomLineups({});
    botProfilesRef.current = {};
    botCeilingsRef.current = {};
    clockOffsetRef.current = 0;
    setAuctionState({
      status: 'live', gameFormat, lobbySize, round: 1, unsoldQueue: [],
      hostUid: user?.uid || 'solo-user', budget, queue, currentIndex: 0,
      currentBid: queue[0].base, highestBidder: null, bidHistory: [],
      lotClosed: false, endsAt: Date.now() + turnSec * 1000, soldLog: [],
      teams: buildInitialTeams(activeClubIds, budget, ownerMap), lastAction: null,
    });
    setDisplayTimeLeft(turnSec);
    setActiveTab('auction');
    setScreen('auction');
    notify(`Solo Auction started! ${lobbySize} Clubs.`, 'success');
  };

  const createMultiplayerRoom = async () => {
    if (!db) return notify('Multiplayer requires Firebase config. Try Solo vs AI Bots!', 'error');
    if (poolStatus !== 'ready' || playerPool.length === 0) return notify('Cannot create room until isl_players.json loads.', 'error');
    if (!user) return notify('Connecting to server, please wait...', 'error');

    setLoadingRoom(true);
    const code = generateRoomCode();
    const queue = buildAuctionQueue(playerPool);
    const turnSec = MODE_CONFIG[gameFormat].turnDuration;
    const now = Date.now();
    const roomData = {
      roomCode: code, status: 'lobby', gameFormat, lobbySize, round: 1, unsoldQueue: [],
      hostUid: user.uid, budget, queue, currentIndex: 0, currentBid: queue[0].base,
      highestBidder: null, bidHistory: [], lotClosed: false, endsAt: now + turnSec * 1000,
      soldLog: [], teams: buildInitialTeams([selectedClubId], budget, { [selectedClubId]: user.uid }),
      lastAction: null, createdAt: now,
    };

    try {
      const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'isl_rooms', code);
      await setDoc(roomRef, roomData);
      setMode('multiplayer');
      setRoomCode(code);
      setIsHost(true);
      setInspectedClubId(selectedClubId);
      setCustomLineups({});
      botProfilesRef.current = {};
      botCeilingsRef.current = {};
      clockOffsetRef.current = 0;
      setAuctionState(roomData);
      setPresenceMap({});
      setScreen('mp_lobby');
      notify(`Room ${code} created! Share the code with friends.`, 'success');
    } catch (err) {
      console.error('Create room error:', err);
      notify('Could not create room. Please try again.', 'error');
    } finally {
      setLoadingRoom(false);
    }
  };

  const joinMultiplayerRoom = async () => {
    if (!db) return notify('Multiplayer requires Firebase config. Try Solo vs AI Bots!', 'error');
    const cleanCode = joinCodeInput.replace(/\s+/g, '').toUpperCase();
    if (cleanCode.length !== 6) return notify('Enter a valid 6-character room code (e.g., ISL842).', 'error');
    if (!user) return notify('Connecting to server...', 'error');

    setLoadingRoom(true);
    try {
      const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'isl_rooms', cleanCode);
      const snap = await getDoc(roomRef);
      if (!snap.exists()) {
        notify(`Room ${cleanCode} not found.`, 'error');
        setLoadingRoom(false);
        return;
      }
      const data = snap.data();
      setMode('multiplayer');
      setRoomCode(cleanCode);
      setAuctionState(data);
      setScreen(data.status === 'lobby' ? 'mp_lobby' : 'auction');
      notify(`Joined room ${cleanCode}!`, 'success');
    } catch (err) {
      console.error('Join room error:', err);
      notify('Failed to join room.', 'error');
    } finally {
      setLoadingRoom(false);
    }
  };

  const claimClubInLobby = async (clubId) => {
    if (!roomCode || !user || !auctionState) return;
    const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'isl_rooms', roomCode);
    const clubObj = ISL_CLUBS.find((c) => c.id === clubId);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(roomRef);
        const data = snap.data();
        if (!data || data.status !== 'lobby') throw new Error('The auction has already started.');
        const teams = { ...data.teams };
        if (teams[clubId]?.ownerUid && teams[clubId].ownerUid !== user.uid) throw new Error('This club is already taken!');
        Object.keys(teams).forEach((cid) => {
          if (teams[cid].ownerUid === user.uid) delete teams[cid];
        });
        teams[clubId] = {
          ...clubObj, initialPurse: data.budget, purse: data.budget, spent: 0,
          players: [], lineup: {}, ownerUid: user.uid,
        };
        tx.update(roomRef, { teams });
      });
      setSelectedClubId(clubId);
      setInspectedClubId(clubId);
      notify(`You selected ${clubObj.name}!`, 'success');
    } catch (err) {
      notify(err.message || 'Could not select club.', 'error');
    }
  };

  const hostStartAuction = async (fillWithBots = true) => {
    if (!roomCode || !auctionState) return;
    const teamsCopy = { ...auctionState.teams };
    const existingIds = Object.keys(teamsCopy);
    const targetSize = auctionState.lobbySize || lobbySize;
    if (fillWithBots && existingIds.length < targetSize) {
      const needed = targetSize - existingIds.length;
      const available = ISL_CLUBS.filter((c) => !existingIds.includes(c.id))
        .sort(() => 0.5 - Math.random())
        .slice(0, needed);
      available.forEach((clubObj) => {
        teamsCopy[clubObj.id] = {
          ...clubObj,
          initialPurse: auctionState.budget,
          purse: auctionState.budget,
          spent: 0,
          players: [],
          lineup: {},
          ownerUid: null,
        };
      });
    }
    if (Object.keys(teamsCopy).length < 2) return notify('At least 2 clubs are needed.', 'error');
    try {
      const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'isl_rooms', roomCode);
      const liveCfg = MODE_CONFIG[auctionState.gameFormat || gameFormat];
      const startNow = syncedNow();
      await updateDoc(roomRef, {
        teams: teamsCopy, status: 'live', lotClosed: false,
        endsAt: startNow + liveCfg.turnDuration * 1000,
        lastAction: { type: 'start', ts: startNow },
      });
      notify('Auction is live!', 'success');
    } catch (err) {
      console.error('Start auction error:', err);
      notify('Could not start auction.', 'error');
    }
  };

  const placeBid = async (clubId, customBidAmount = null) => {
    const latest = auctionStateRef.current;
    if (!clubId || !latest || latest.status !== 'live') return;
    const now = syncedNow();

    if (mode === 'multiplayer' && roomCode && db) {
      const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'isl_rooms', roomCode);
      let rejectReason = null;
      let didBid = false;
      try {
        await runTransaction(db, async (tx) => {
          rejectReason = null;
          didBid = false;
          const snap = await tx.get(roomRef);
          if (!snap.exists()) return;
          const data = snap.data();
          const txNow = syncedNow();
          if (data.status !== 'live' || data.lotClosed || txNow >= (data.endsAt || 0)) return;
          const liveCfg = MODE_CONFIG[data.gameFormat || 'full'];
          const livePlayer = data.queue?.[data.currentIndex];
          const team = data.teams?.[clubId];
          if (!livePlayer || !team || team.done) return;
          if (team.ownerUid ? team.ownerUid !== user.uid : !Object.values(data.teams).some((t) => t.ownerUid === user.uid) && data.hostUid !== user.uid) return;
          const minBid = getNextBidAmount(data.currentBid, Boolean(data.highestBidder), livePlayer);
          const nextBid = customBidAmount || minBid;
          if (nextBid < minBid) {
            if (clubId === myClubId) rejectReason = 'The price moved. Tap again.';
            return;
          }
          const check = canClubBid(team, livePlayer, nextBid, data.highestBidder, liveCfg);
          if (!check.ok) {
            if (clubId === myClubId) rejectReason = check.reason;
            return;
          }
          const newBidEntry = {
            clubId, clubName: team.name, clubShort: team.short,
            clubColor: team.color, clubAccent: team.accent, amount: nextBid, ts: txNow,
          };
          const resetMs = (data.round === 2 ? 8 : liveCfg.bidResetTime) * 1000;
          const candidateEndsAt = txNow + resetMs;
          const newEndsAt = Math.max(data.endsAt || 0, candidateEndsAt);
          tx.update(roomRef, {
            currentBid: nextBid, highestBidder: clubId,
            bidHistory: [newBidEntry, ...(data.bidHistory || [])].slice(0, 12),
            endsAt: newEndsAt,
            lastAction: { type: 'bid', clubId, amount: nextBid, ts: txNow },
          });
          didBid = true;
        });
        if (rejectReason) notify(rejectReason, 'error');
        if (didBid) playSound('bid', mutedRef.current);
      } catch (err) {
        console.error('Bid transaction error:', err);
      }
      return;
    }

    let soloRejectReason = null;
    let soloDidBid = false;
    setAuctionState((prev) => {
      if (!prev || prev.status !== 'live' || prev.lotClosed || now >= (prev.endsAt || 0)) return prev;
      const liveCfg = MODE_CONFIG[prev.gameFormat || 'full'];
      const livePlayer = prev.queue?.[prev.currentIndex];
      const team = prev.teams?.[clubId];
      if (!livePlayer || !team || team.done) return prev;
      const minBid = getNextBidAmount(prev.currentBid, Boolean(prev.highestBidder), livePlayer);
      const nextBid = customBidAmount || minBid;
      if (nextBid < minBid) return prev;
      const check = canClubBid(team, livePlayer, nextBid, prev.highestBidder, liveCfg);
      if (!check.ok) {
        if (clubId === myClubId) soloRejectReason = check.reason;
        return prev;
      }
      soloDidBid = true;
      const newBidEntry = {
        clubId, clubName: team.name, clubShort: team.short,
        clubColor: team.color, clubAccent: team.accent, amount: nextBid, ts: now,
      };
      const resetMs = (prev.round === 2 ? 8 : liveCfg.bidResetTime) * 1000;
      const candidateEndsAt = now + resetMs;
      const newEndsAt = Math.max(prev.endsAt || 0, candidateEndsAt);
      return {
        ...prev, currentBid: nextBid, highestBidder: clubId,
        bidHistory: [newBidEntry, ...(prev.bidHistory || [])].slice(0, 12),
        endsAt: newEndsAt,
        lastAction: { type: 'bid', clubId, amount: nextBid, ts: now },
      };
    });
    if (soloRejectReason) notify(soloRejectReason, 'error');
    if (soloDidBid) playSound('bid', mutedRef.current);
  };

  const finishMySquad = async () => {
    if (!myClubId) return;
    setAuctionState((prev) => (prev?.teams?.[myClubId]
      ? { ...prev, teams: { ...prev.teams, [myClubId]: { ...prev.teams[myClubId], done: true } } }
      : prev));
    if (mode === 'multiplayer' && roomCode && db) {
      const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'isl_rooms', roomCode);
      await updateDoc(roomRef, { [`teams.${myClubId}.done`]: true }).catch(() => notify('Could not save.', 'error'));
    }
  };

  const finalizeLot = async () => {
    const latest = auctionStateRef.current;
    if (!latest || latest.status !== 'live') return;
    if (syncedNow() < (latest.endsAt || 0) || lotClosedRef.current) return;

    const buildFinalizedPatch = (data) => {
      const livePlayer = data.queue?.[data.currentIndex];
      if (!livePlayer) return null;
      const nowTs = syncedNow();
      const teamsCopy = JSON.parse(JSON.stringify(data.teams || {}));
      const logCopy = [...(data.soldLog || [])];
      const unsoldCopy = [...(data.unsoldQueue || [])];
      const currentRound = data.round || 1;
      const liveCfg = MODE_CONFIG[data.gameFormat || 'full'];
      const winnerId = data.highestBidder || data.bidHistory?.[0]?.clubId || null;
      let eventPayload = null;

      if (winnerId && teamsCopy[winnerId]) {
        const soldPrice = data.currentBid;
        teamsCopy[winnerId].players = teamsCopy[winnerId].players || [];
        teamsCopy[winnerId].purse = (teamsCopy[winnerId].purse || 0) - soldPrice;
        teamsCopy[winnerId].spent = (teamsCopy[winnerId].spent || 0) + soldPrice;
        teamsCopy[winnerId].players.push({ ...slimPlayer(livePlayer), price: soldPrice });
        logCopy.unshift({ status: 'SOLD', player: livePlayer, club: slimClub(teamsCopy[winnerId]), price: soldPrice });
        eventPayload = { type: 'SOLD', player: livePlayer, club: slimClub(teamsCopy[winnerId]), price: soldPrice, ts: nowTs };
      } else {
        if (currentRound === 1) unsoldCopy.push({ ...livePlayer, base: getHalfBasePrice(livePlayer.base) });
        logCopy.unshift({ status: 'UNSOLD', player: livePlayer, club: null, price: 0 });
        eventPayload = { type: 'UNSOLD', player: livePlayer, club: null, price: 0, ts: nowTs };
      }

      const finish = () => ({
        patch: {
          teams: autoFillShortClubs(teamsCopy, playerPool, liveCfg),
          soldLog: logCopy, lastEvent: eventPayload, bidHistory: [], highestBidder: null,
          status: 'finished', lotClosed: true, endsAt: 0,
        },
        eventPayload,
      });
      if (isAuctionOver(teamsCopy, liveCfg)) return finish();

      let queue = data.queue;
      let round = currentRound;
      let nextIndex = data.currentIndex + 1;
      let unsold = unsoldCopy;
      for (;;) {
        while (nextIndex < queue.length && !canAnyClubBid(teamsCopy, queue[nextIndex], liveCfg)) nextIndex += 1;
        if (nextIndex < queue.length) break;
        if (round !== 1 || unsold.length === 0) return finish();
        round = 2;
        queue = unsold;
        unsold = [];
        nextIndex = 0;
      }

      return {
        patch: {
          teams: teamsCopy, soldLog: logCopy, unsoldQueue: unsold, queue, round,
          lastEvent: eventPayload, bidHistory: [], currentIndex: nextIndex,
          currentBid: queue[nextIndex].base, highestBidder: null, lotClosed: false,
          endsAt: nowTs + (round === 2 ? 8 : liveCfg.turnDuration) * 1000,
        },
        eventPayload,
      };
    };

    lotClosedRef.current = true;

    if (mode === 'multiplayer' && roomCode && db) {
      const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'isl_rooms', roomCode);
      let committed = false;
      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(roomRef);
          if (!snap.exists()) return;
          const data = snap.data();
          if (data.status !== 'live' || data.lotClosed || syncedNow() < (data.endsAt || 0)) return;
          const result = buildFinalizedPatch(data);
          if (result) {
            tx.update(roomRef, result.patch);
            committed = true;
          }
        });
      } catch (err) {
        console.error('Finalize transaction error:', err);
      } finally {
        if (!committed) lotClosedRef.current = false;
      }
      return;
    }

    const result = buildFinalizedPatch(latest);
    if (result) {
      playSound(result.eventPayload.type === 'SOLD' ? 'sold' : 'unsold', mutedRef.current);
      showBanner(result.eventPayload);
      setPassedLot(false);
      lotClosedRef.current = false;
      setAuctionState((prev) => (prev ? { ...prev, ...result.patch } : prev));
    } else {
      lotClosedRef.current = false;
    }
  };

  useEffect(() => {
    if (screen !== 'auction' || !auctionState || auctionState.status !== 'live') return;
    timerRef.current = setInterval(() => {
      const latest = auctionStateRef.current;
      if (!latest || latest.status !== 'live') return;
      const rem = Math.max(0, Math.ceil(((latest.endsAt || 0) - syncedNow()) / 1000));
      setDisplayTimeLeft(rem);
      if (rem === 0 && !lotClosedRef.current) finalizeLot();
    }, 250);
    return () => clearInterval(timerRef.current);
  }, [screen, auctionState?.status, auctionState?.currentIndex, mode, roomCode]);

  useEffect(() => {
    if (screen !== 'auction' || !auctionState || auctionState.status === 'finished') return;
    const cfg = MODE_CONFIG[auctionState.gameFormat || 'full'];
    if (isBotDriver && !auctionState.highestBidder && isAuctionOver(auctionState.teams, cfg)) {
      const filled = autoFillShortClubs(auctionState.teams, playerPool, cfg);
      commitState({ teams: filled, status: 'finished', lotClosed: true, endsAt: 0 });
    }
  }, [screen, auctionState?.status, auctionState?.teams, auctionState?.gameFormat, auctionState?.highestBidder, isBotDriver]);

  useEffect(() => {
    setPassedLot(false);
    lotClosedRef.current = false;
  }, [auctionState?.currentIndex, auctionState?.round]);

  useEffect(() => {
    if (screen !== 'auction' || !auctionState || auctionState.status !== 'live') return;
    if (!isBotDriver) return;

    let cancelled = false;
    const scheduleNext = () => {
      if (cancelled) return;
      const delay = 1050 + Math.random() * 1450;
      botTimeoutRef.current = setTimeout(async () => {
        if (cancelled) return;
        const latest = auctionStateRef.current;
        if (!latest || latest.status !== 'live' || syncedNow() >= (latest.endsAt || 0) - 800) {
          scheduleNext();
          return;
        }

        const liveCfg = MODE_CONFIG[latest.gameFormat || 'full'];
        const livePlayer = latest.queue?.[latest.currentIndex];
        if (!livePlayer) {
          scheduleNext();
          return;
        }

        const nextBid = getNextBidAmount(latest.currentBid, Boolean(latest.highestBidder), livePlayer);
        const totalMs = (latest.round === 2 ? 8 : liveCfg.turnDuration) * 1000;
        const msLeft = Math.max(0, (latest.endsAt || 0) - syncedNow());
        const progress = 1 - Math.min(1, msLeft / totalMs);
        const baseVal = getPlayerValueLakh(livePlayer);
        const hasRivalBid = Boolean(latest.highestBidder);

        const scoredBots = Object.values(latest.teams || {})
          .filter((t) => !t.ownerUid)
          .map((bot) => {
            if (nextBid > (bot.purse || 0)) return null;
            if (!canClubBid(bot, livePlayer, nextBid, latest.highestBidder, liveCfg).ok) return null;

            const profile = getBotProfile(bot.id, botProfilesRef);
            const ceiling = getBotCeilingForLot(
              bot,
              livePlayer,
              liveCfg,
              profile,
              botCeilingsRef,
              latest.round || 1,
              latest.budget || DEFAULT_PURSE
            );
            if (ceiling <= 0) return null;

            const singlePlayerCap = getSinglePlayerCap(bot, liveCfg, latest.budget || DEFAULT_PURSE);
            const rivalryBump =
              hasRivalBid && latest.highestBidder !== bot.id && nextBid <= baseVal * 1.35
                ? 1.03
                : 1.0;

            const effectiveCeiling = Math.min(
              Math.floor(ceiling * rivalryBump),
              Math.floor(singlePlayerCap),
              bot.purse || 0
            );

            if (nextBid > effectiveCeiling) return null;
            if (!hasRivalBid && progress < 0.25 && Math.random() > profile.lateChance) return null;

            const needScore = getPositionNeedScore(bot, livePlayer.pos, liveCfg);
            const purseRatio = (bot.purse || 0) / Math.max(1, bot.initialPurse || latest.budget || DEFAULT_PURSE);
            const priority =
              needScore * 45 +
              profile.aggression * 22 +
              purseRatio * 18 +
              Math.random() * 15;

            return { bot, priority };
          })
          .filter(Boolean)
          .sort((a, b) => b.priority - a.priority);

        if (scoredBots.length > 0) {
          const topPool = scoredBots.slice(0, Math.min(2, scoredBots.length));
          const chosen = topPool[Math.floor(Math.random() * topPool.length)].bot;
          await placeBid(chosen.id, nextBid);
        }
        scheduleNext();
      }, delay);
    };

    scheduleNext();
    return () => {
      cancelled = true;
      clearTimeout(botTimeoutRef.current);
    };
  }, [
    screen,
    auctionState?.status,
    auctionState?.currentIndex,
    auctionState?.highestBidder,
    auctionState?.currentBid,
    isBotDriver,
    mode,
  ]);

  const activeSlots = FORMATION_SLOTS[formation] || FORMATION_SLOTS['4-3-3'];

  const inspectedLineupMap = useMemo(() => {
    if (!inspectedTeam) return {};
    const players = inspectedTeam.players || [];
    const saved = customLineups[inspectedTeam.id] || inspectedTeam.lineup;
    const slotIds = new Set((FORMATION_SLOTS[formation] || FORMATION_SLOTS['4-3-3']).map((x) => x.id));
    const fits = saved && Object.keys(saved).length > 0 && Object.keys(saved).every((k) => slotIds.has(k));
    const base = fits ? saved : buildAutoLineup(players, formation);
    const validIds = new Set(players.map((p) => p.id));
    const filtered = {};
    Object.entries(base).forEach(([slotId, pid]) => {
      if (validIds.has(pid)) filtered[slotId] = pid;
    });
    return filtered;
  }, [inspectedTeam, customLineups, formation]);

  const pitchData = useMemo(() => {
    const players = inspectedTeam?.players || [];
    const byId = new Map(players.map((p) => [p.id, p]));
    const slotPlayers = activeSlots.map((slot) => ({
      ...slot,
      player: inspectedLineupMap[slot.id] ? byId.get(inspectedLineupMap[slot.id]) || null : null,
    }));
    const onPitchIds = new Set(slotPlayers.map((s) => s.player?.id).filter(Boolean));
    const bench = players.filter((p) => !onPitchIds.has(p.id));
    const foreignOnPitch = slotPlayers.filter((s) => s.player?.nat === 'FOR').length;
    return { slotPlayers, bench, foreignOnPitch };
  }, [inspectedTeam, activeSlots, inspectedLineupMap]);

  const inspectedSquadValue = useMemo(
    () => (inspectedTeam?.players || []).reduce((s, p) => s + getPlayerValueLakh(p), 0),
    [inspectedTeam]
  );
  const clubScores = useMemo(() => computeClubScores(auctionState?.teams), [auctionState?.teams]);

  const rankedClubs = useMemo(() => {
    const list = Object.values(auctionState?.teams || {});
    return list
      .map((club) => {
        const players = club.players || [];
        const indCount = players.filter((p) => p.nat !== 'FOR').length;
        const forCount = players.length - indCount;
        const scoreObj = clubScores[club.id] || { total: 0, xiPts: 0, benchPts: 0, smartPts: 0, totalVal: 0 };
        return {
          ...club,
          squadCount: players.length,
          indCount,
          forCount,
          score: scoreObj.total,
          totalVal: scoreObj.totalVal || players.reduce((s, p) => s + getPlayerValueLakh(p), 0),
        };
      })
      .sort((a, b) => b.score - a.score || b.totalVal - a.totalVal || (b.purse || 0) - (a.purse || 0));
  }, [auctionState?.teams, clubScores]);

  if (screen === 'home') {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[450px] bg-emerald-500/10 blur-[120px] rounded-full pointer-events-none" />
        <div className="absolute bottom-0 right-0 w-[500px] h-[350px] bg-amber-500/10 blur-[110px] rounded-full pointer-events-none" />

        <header className="relative z-10 max-w-6xl w-full mx-auto px-6 py-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-400 to-emerald-600 flex items-center justify-center shadow-lg shadow-emerald-500/20">
              <Trophy className="w-6 h-6 text-slate-950" />
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight text-white">ISL <span className="text-emerald-400">AUCTION</span></h1>
              <p className="text-xs text-slate-400 font-medium">Indian Super League Draft Arena</p>
            </div>
          </div>
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900 border border-slate-800 text-xs font-semibold text-emerald-400">
            <span className={`w-2 h-2 rounded-full ${poolStatus === 'ready' ? 'bg-emerald-400 animate-pulse' : poolStatus === 'error' ? 'bg-rose-400' : 'bg-amber-400 animate-pulse'}`} />
            {poolStatus === 'ready' ? `${playerPool.length} Players • ${ISL_CLUBS.length} Clubs` : poolStatus === 'error' ? 'Player file missing' : 'Loading players...'}
          </div>
        </header>

        <main className="relative z-10 max-w-6xl w-full mx-auto px-6 py-8 flex-1 flex flex-col justify-center">
          {poolStatus === 'error' && (
            <div className="max-w-4xl mx-auto w-full mb-6 p-4 rounded-2xl bg-rose-950/80 border border-rose-500/50 text-rose-200 text-sm flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-black text-rose-300">Failed to load isl_players.json</div>
                <div className="text-xs mt-0.5">{poolError}</div>
              </div>
            </div>
          )}

          <div className="text-center max-w-2xl mx-auto mb-12">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-bold uppercase tracking-wider mb-5">
              <Flame className="w-3.5 h-3.5" /> Season 2026–27 Draft Edition
            </div>
            <h2 className="text-4xl sm:text-5xl font-black tracking-tight text-white leading-tight mb-4">
              Build Your Dream <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-amber-300">ISL Starting XI</span>
            </h2>
            <p className="text-slate-400 text-base sm:text-lg">
              Manage your ₹18 Cr purse, respect the foreign player cap, outbid rival clubs in real time, and visualize your squad on the pitch.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto w-full">
            <div className="group bg-slate-900/80 backdrop-blur-md border border-slate-800 hover:border-emerald-500/50 rounded-3xl p-7 transition-all hover:shadow-2xl hover:shadow-emerald-500/10 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-5">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                    <Bot className="w-6 h-6 text-emerald-400" />
                  </div>
                  <span className="px-3 py-1 rounded-full bg-slate-800 text-xs font-bold text-slate-300">SOLO MODE</span>
                </div>
                <h3 className="text-2xl font-black text-white mb-2">Solo vs AI Bots</h3>
                <p className="text-slate-400 text-sm mb-6 leading-relaxed">
                  Pick your ISL franchise and jump into a 6, 10, or 15-club auction against smart AI clubs that bid based on market value, squad needs, and purse reserve.
                </p>
              </div>
              <button
                onClick={() => setScreen('solo_setup')}
                disabled={poolStatus !== 'ready'}
                className="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-emerald-500/20 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Play Solo Auction <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="group bg-slate-900/80 backdrop-blur-md border border-slate-800 hover:border-amber-500/50 rounded-3xl p-7 transition-all hover:shadow-2xl hover:shadow-amber-500/10 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-5">
                  <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
                    <Users className="w-6 h-6 text-amber-400" />
                  </div>
                  <span className={`px-3 py-1 rounded-full text-xs font-bold border flex items-center gap-1 ${
                    isFirebaseAvailable ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}>
                    <Radio className={`w-3 h-3 ${isFirebaseAvailable ? 'animate-pulse text-amber-400' : ''}`} />
                    {isFirebaseAvailable ? 'LIVE SYNC READY' : 'NEEDS CLOUD CONFIG'}
                  </span>
                </div>
                <h3 className="text-2xl font-black text-white mb-2">Multiplayer Room</h3>
                <p className="text-slate-400 text-sm mb-4 leading-relaxed">
                  Create a private room with a 6-character code (like <span className="font-mono text-amber-300">ISL842</span>) and bid head-to-head with friends in real time.
                </p>
                <div className="flex gap-2 mb-4">
                  <input
                    type="text" maxLength={6} value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    placeholder="Enter 6-char code"
                    className="flex-1 bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-xl px-3.5 py-2.5 text-sm font-mono uppercase tracking-widest text-white outline-none"
                  />
                  <button
                    onClick={joinMultiplayerRoom} disabled={loadingRoom || !authReady}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs cursor-pointer transition border border-slate-700"
                  >
                    Join
                  </button>
                </div>
              </div>
              <button
                onClick={createMultiplayerRoom} disabled={loadingRoom || !authReady || poolStatus !== 'ready'}
                className="w-full py-3.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-amber-500/20 disabled:opacity-40"
              >
                {loadingRoom ? 'Connecting...' : 'Create Multiplayer Room'} <Sparkles className="w-4 h-4" />
              </button>
            </div>
          </div>
        </main>

        <footer className="relative z-10 text-center py-5 px-4 text-xs text-slate-500">
          Unofficial fan-made mock auction simulator. Not affiliated with or endorsed by the ISL or any club.
        </footer>
        {toast && <ToastBanner toast={toast} />}
      </div>
    );
  }

  if (screen === 'solo_setup') {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 p-6 flex flex-col items-center justify-center">
        <div className="max-w-4xl w-full bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-2xl font-black text-white">Setup Solo Auction</h2>
              <p className="text-sm text-slate-400">Choose your club, lobby size, mode, and starting purse</p>
            </div>
            <button onClick={() => setScreen('home')} className="text-xs font-bold text-slate-400 hover:text-white px-3 py-1.5 rounded-xl bg-slate-800 cursor-pointer">
              Back
            </button>
          </div>
          <div className="mb-6">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-3">
              Select Your Club ({ISL_CLUBS.length})
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
              {ISL_CLUBS.map((club) => (
                <button
                  key={club.id} onClick={() => setSelectedClubId(club.id)}
                  className={`p-3 rounded-2xl border text-left flex items-center gap-2.5 transition cursor-pointer ${
                    selectedClubId === club.id ? 'bg-emerald-500/20 border-emerald-400' : 'bg-slate-950/70 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <ClubBadge club={club} size="sm" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{club.short}</div>
                    <div className="text-[10px] text-slate-400 truncate">{club.name}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
          <div className="mb-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-slate-950/70 p-4 rounded-2xl border border-slate-800 flex flex-col justify-between gap-3">
              <div><div className="text-sm font-bold text-white">Lobby Size</div><div className="text-xs text-slate-400">Clubs in auction</div></div>
              <div className="flex gap-2">
                {[6, 10, 15].map((cnt) => (
                  <button key={cnt} onClick={() => setLobbySize(cnt)} className={`flex-1 py-2 rounded-xl text-xs font-black transition cursor-pointer ${lobbySize === cnt ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{cnt}</button>
                ))}
              </div>
            </div>
            <div className="bg-slate-950/70 p-4 rounded-2xl border border-slate-800 flex flex-col justify-between gap-3">
              <div><div className="text-sm font-bold text-white">Auction Mode</div><div className="text-xs text-slate-400">{gameFormat === 'quick' ? '11–14 • Max 4 FOR • 10s' : '18–20 • Max 6 FOR • 15s'}</div></div>
              <div className="flex gap-2">
                {['quick', 'full'].map((fmt) => (
                  <button key={fmt} onClick={() => setGameFormat(fmt)} className={`flex-1 py-2 rounded-xl text-xs font-black transition cursor-pointer ${gameFormat === fmt ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{fmt === 'quick' ? 'Quick' : 'Full'}</button>
                ))}
              </div>
            </div>
            <div className="bg-slate-950/70 p-4 rounded-2xl border border-slate-800 flex flex-col justify-between gap-3">
              <div><div className="text-sm font-bold text-white">Starting Purse</div><div className="text-xs text-slate-400">Default is ₹18 Cr</div></div>
              <div className="flex gap-2">
                {[1500, 1800, 2000].map((val) => (
                  <button key={val} onClick={() => setBudget(val)} className={`flex-1 py-2 rounded-xl text-xs font-black transition cursor-pointer ${budget === val ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{formatCr(val)}</button>
                ))}
              </div>
            </div>
          </div>
          <button onClick={startSoloAuction} className="w-full py-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-base flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-emerald-500/20">
            <Play className="w-5 h-5 fill-current" /> Enter {lobbySize}-Club Auction Room
          </button>
        </div>
        {toast && <ToastBanner toast={toast} />}
      </div>
    );
  }

  if (screen === 'mp_lobby' && auctionState) {
    const takenCount = Object.values(auctionState.teams || {}).filter((t) => t.ownerUid).length;
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 p-6 flex items-center justify-center">
        <div className="max-w-4xl w-full bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-800 mb-6">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-amber-400 mb-1">Multiplayer Lobby</div>
              <h2 className="text-2xl font-black text-white flex items-center gap-3">
                Room: <span className="font-mono text-emerald-400 bg-slate-950 px-3 py-1 rounded-xl border border-slate-800">{roomCode}</span>
                <button onClick={copyRoomCode} className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer" title="Copy room code">
                  {copiedCode ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                </button>
              </h2>
            </div>
            <div className="flex items-center gap-3">
              <div className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-bold text-slate-300">
                <Users className="w-3.5 h-3.5 inline mr-1.5 text-emerald-400" />
                {takenCount} Human{takenCount !== 1 ? 's' : ''} Joined
              </div>
              <button onClick={leaveRoom} className="text-xs font-bold text-slate-400 hover:text-white px-3 py-1.5 rounded-xl bg-slate-800 cursor-pointer">
                Leave
              </button>
            </div>
          </div>

          <p className="text-sm text-slate-400 mb-4">Pick your ISL club below. Empty seats can be filled by smart AI bots when the host starts.</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 mb-6">
            {ISL_CLUBS.map((club) => {
              const teamEntry = auctionState.teams?.[club.id];
              const isMine = teamEntry?.ownerUid === user?.uid;
              const isTakenByOther = teamEntry?.ownerUid && !isMine;
              return (
                <button
                  key={club.id} disabled={isTakenByOther} onClick={() => claimClubInLobby(club.id)}
                  className={`p-3 rounded-2xl border text-left flex items-center gap-3 transition ${
                    isMine ? 'bg-emerald-500/20 border-emerald-400 cursor-pointer'
                    : isTakenByOther ? 'bg-slate-950/40 border-slate-800 opacity-50 cursor-not-allowed'
                    : 'bg-slate-950/70 border-slate-800 hover:border-amber-400 cursor-pointer'
                  }`}
                >
                  <ClubBadge club={club} size="sm" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{club.short}</div>
                    <div className="text-[10px] text-slate-400 truncate">{isMine ? 'Your Club' : isTakenByOther ? 'Taken' : 'Available'}</div>
                  </div>
                </button>
              );
            })}
          </div>

          {isHost ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-400 uppercase mr-2">Target Lobby Size:</span>
                {[6, 10, 15].map((cnt) => (
                  <button
                    key={cnt}
                    onClick={() => {
                      setLobbySize(cnt);
                      updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'isl_rooms', roomCode), { lobbySize: cnt }).catch(() => {});
                    }}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-black cursor-pointer ${(auctionState.lobbySize || lobbySize) === cnt ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300'}`}
                  >
                    {cnt} Clubs
                  </button>
                ))}
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <button onClick={() => hostStartAuction(true)} className="flex-1 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2 cursor-pointer">
                  <Play className="w-4 h-4 fill-current" /> Start Auction (Fill to {auctionState.lobbySize || lobbySize} with AI)
                </button>
                <button onClick={() => hostStartAuction(false)} className="py-3.5 px-6 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm cursor-pointer border border-slate-700">
                  Humans Only
                </button>
              </div>
            </div>
          ) : (
            <div className="text-center py-4 rounded-2xl bg-slate-950 border border-slate-800 text-sm text-amber-300 font-semibold animate-pulse">
              Waiting for the host to start the auction...
            </div>
          )}
        </div>
        {toast && <ToastBanner toast={toast} />}
      </div>
    );
  }

  // ==========================================================================
  // RENDER: LIVE AUCTION ROOM, RANKINGS & PITCH VIEW
  // ==========================================================================
  const allTeamsList = Object.values(auctionState?.teams || {});
  const humanTeams = allTeamsList.filter((t) => Boolean(t.ownerUid));
  const liveHumanCount = humanTeams.filter((t) => isUidLive(t.ownerUid)).length;
  const aiCount = allTeamsList.length - humanTeams.length;
  const activeCfg = MODE_CONFIG[auctionState?.gameFormat || 'full'];
  const highestBidderTeam = auctionState?.highestBidder ? auctionState.teams[auctionState.highestBidder] : null;
  const myForeignCount = (myTeam?.players || []).filter((p) => p.nat === 'FOR').length;
  const isFinished = auctionState?.status === 'finished';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="sticky top-0 z-30 bg-slate-900/90 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500 flex items-center justify-center text-slate-950 font-black">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-black text-sm sm:text-base text-white">ISL AUCTION</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  {mode === 'solo' ? 'Solo vs AI' : 'Multiplayer'}
                </span>
                {mode === 'multiplayer' && roomCode && (
                  <button onClick={copyRoomCode} className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 cursor-pointer">
                    {roomCode} <Copy className="w-3 h-3" />
                  </button>
                )}
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-300 border border-slate-700 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  {mode === 'multiplayer' ? `${liveHumanCount}/${humanTeams.length} Live • ${aiCount} AI` : `${humanTeams.length} Human • ${aiCount} AI`}
                </span>
              </div>
              <div className="text-[11px] text-slate-400">
                {isFinished
                  ? 'Auction complete'
                  : `Lot ${Math.min((auctionState?.currentIndex || 0) + 1, auctionState?.queue?.length || 1)} / ${auctionState?.queue?.length || 0} • Round ${auctionState?.round || 1}`}
              </div>
            </div>
          </div>

          <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800">
            <button onClick={() => setActiveTab('auction')} className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${activeTab === 'auction' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'}`}>
              {isFinished ? 'Rankings' : 'Auction Block'}
            </button>
            <button
              onClick={() => {
                setInspectedClubId(myClubId);
                setActiveTab('pitch');
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${activeTab === 'pitch' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'}`}
            >
              <Layers className="w-3.5 h-3.5" /> Squads & Pitch
            </button>
          </div>

          <div className="flex items-center gap-2">
            {!isFinished && myTeam && !myTeam.done && (myTeam.players || []).length >= activeCfg.minSize && (
              <button onClick={finishMySquad} className="px-3 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-black cursor-pointer">
                Finish my squad
              </button>
            )}
            {(isHost || (mode === 'multiplayer' && isBotDriver)) && !isFinished && (
              <button
                onClick={() => {
                  const resuming = auctionState.status === 'paused';
                  commitState({ status: resuming ? 'live' : 'paused', ...(resuming ? { endsAt: syncedNow() + Math.max(displayTimeLeft, 5) * 1000 } : {}) });
                }}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                title={auctionState.status === 'live' ? 'Pause' : 'Resume'}
              >
                {auctionState.status === 'live' ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
            )}
            <button onClick={() => setMuted(!muted)} className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer" title="Toggle Sound">
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button onClick={leaveRoom} className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 cursor-pointer" title="Leave Room">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {banner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none px-4">
          <div className={`px-8 py-6 rounded-3xl border-4 shadow-2xl transform -rotate-3 backdrop-blur-md text-center ${banner.type === 'SOLD' ? 'bg-emerald-950/95 border-emerald-400 text-emerald-300' : 'bg-rose-950/95 border-rose-400 text-rose-300'}`}>
            <div className="text-4xl font-black tracking-widest mb-1">{banner.type}!</div>
            <div className="text-xl font-bold text-white">{banner.player.name}</div>
            {banner.club ? <div className="text-sm font-bold text-amber-300 mt-1">Sold to {banner.club.name} • {formatCr(banner.price)}</div> : <div className="text-xs font-semibold text-rose-200 mt-1">No bids received</div>}
          </div>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {activeTab === 'auction' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 space-y-5">
              {myTeam && (
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <ClubBadge club={myTeam} size="md" />
                    <div><div className="text-xs text-slate-400 font-semibold">Your Club</div><div className="font-black text-white text-sm">{myTeam.name}</div></div>
                  </div>
                  <div className="flex items-center gap-5">
                    <div><div className="text-[10px] uppercase tracking-wider text-slate-400">Purse Left</div><div className="font-black text-emerald-400 text-base">{formatCr(myTeam.purse)}</div></div>
                    <div><div className="text-[10px] uppercase tracking-wider text-slate-400">Squad</div><div className="font-black text-white text-base">{(myTeam.players || []).length}/{activeCfg.maxSize}</div></div>
                    <div><div className="text-[10px] uppercase tracking-wider text-slate-400">Foreigners</div><div className={`font-black text-base ${myForeignCount >= activeCfg.maxForeigners ? 'text-rose-400' : 'text-amber-300'}`}>{myForeignCount} / {activeCfg.maxForeigners}</div></div>
                  </div>
                </div>
              )}

              {isFinished ? (
                <div className="bg-slate-900 border border-emerald-500/40 rounded-3xl p-6 sm:p-8 space-y-6">
                  <div className="text-center">
                    <Trophy className="w-14 h-14 text-amber-400 mx-auto mb-3" />
                    <h2 className="text-3xl font-black text-white mb-1">Auction Complete!</h2>
                    <p className="text-slate-400 text-sm">Every club has its squad. Final standings and full squads are ready.</p>
                  </div>

                  <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-950/70">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400 uppercase tracking-wider">
                          <th className="py-3 px-3">#</th>
                          <th className="py-3 px-3">Club</th>
                          <th className="py-3 px-3">Score</th>
                          <th className="py-3 px-3">Squad</th>
                          <th className="py-3 px-3">IND/FOR</th>
                          <th className="py-3 px-3">Spent</th>
                          <th className="py-3 px-3">Purse</th>
                          <th className="py-3 px-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rankedClubs.map((club, idx) => (
                          <tr key={club.id} className={`border-b border-slate-800/70 ${club.id === myClubId ? 'bg-emerald-500/10' : ''}`}>
                            <td className="py-3 px-3 font-black text-amber-300">{idx + 1}</td>
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2">
                                <ClubBadge club={club} size="sm" />
                                <span className="font-bold text-white">{club.name}</span>
                              </div>
                            </td>
                            <td className="py-3 px-3 font-black text-emerald-400">{club.score}</td>
                            <td className="py-3 px-3 font-bold text-slate-200">{club.squadCount}</td>
                            <td className="py-3 px-3 text-slate-300">{club.indCount}/{club.forCount}</td>
                            <td className="py-3 px-3 text-amber-300 font-semibold">{formatCr(club.spent || 0)}</td>
                            <td className="py-3 px-3 text-slate-300">{formatCr(club.purse || 0)}</td>
                            <td className="py-3 px-3 text-right">
                              <button
                                onClick={() => {
                                  setInspectedClubId(club.id);
                                  setActiveTab('pitch');
                                }}
                                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" /> Squad
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex flex-wrap justify-center gap-3">
                    <button onClick={() => { setInspectedClubId(myClubId); setActiveTab('pitch'); }} className="px-6 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm cursor-pointer">
                      Edit My Pitch & XI
                    </button>
                    <button onClick={() => { setInspectedClubId(myClubId); setShowShareModal(true); }} className="px-6 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm cursor-pointer flex items-center gap-2">
                      <Share2 className="w-4 h-4" /> Share Summary Card
                    </button>
                  </div>
                </div>
              ) : currentPlayer ? (
                <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 border border-slate-800 rounded-3xl p-6 sm:p-8 relative overflow-hidden shadow-2xl">
                  <div className="absolute top-0 right-0 w-72 h-72 bg-emerald-500/10 blur-3xl rounded-full pointer-events-none" />
                  <div className="flex items-center justify-between mb-6 relative z-10">
                    <div className="flex items-center gap-2">
                      <span className={`px-3 py-1 rounded-full text-xs font-black border ${posColor(currentPlayer.pos)}`}>{currentPlayer.pos}</span>
                      <span className={`px-3 py-1 rounded-full text-xs font-bold border ${currentPlayer.nat === 'IND' ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'}`}>
                        {currentPlayer.nat === 'IND' ? '🇮🇳 Indian' : '🌍 Foreign'}
                      </span>
                    </div>
                    <div className={`flex items-center gap-2 px-4 py-1.5 rounded-full font-mono text-xl font-black border ${displayTimeLeft <= 4 ? 'bg-rose-500/20 text-rose-400 border-rose-500/50 animate-pulse' : 'bg-amber-500/15 text-amber-300 border-amber-500/40'}`}>
                      <Timer className="w-5 h-5" />{displayTimeLeft}s
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 mb-8 relative z-10">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-1">Prev Club: {currentPlayer.club || 'ISL'}</div>
                      <h2 className="text-3xl sm:text-4xl font-black text-white tracking-tight">{currentPlayer.name}</h2>
                      <div className="mt-2 text-sm text-slate-400">Base Price: <span className="font-bold text-slate-200">{formatCr(currentPlayer.base)}</span></div>
                    </div>
                    <div className="bg-slate-950/90 border border-slate-800 rounded-2xl px-5 py-3 text-center shrink-0">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Market Value</div>
                      <div className="text-2xl font-black text-emerald-400">{formatCr(getPlayerValueLakh(currentPlayer))}</div>
                    </div>
                  </div>
                  <div className="bg-slate-950/90 border border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5 relative z-10">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-400">{highestBidderTeam ? 'Current Highest Bid' : 'Opening Bid'}</div>
                      <div className="text-3xl sm:text-4xl font-black text-amber-400">{formatCr(auctionState.currentBid)}</div>
                    </div>
                    <div className="flex items-center gap-3">
                      {highestBidderTeam ? (
                        <><div className="text-right"><div className="text-[10px] uppercase tracking-wider text-slate-400">Holding Bid</div><div className="font-black text-white text-sm">{highestBidderTeam.name}</div></div><ClubBadge club={highestBidderTeam} size="md" /></>
                      ) : <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">No Bids Yet</div>}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-5 relative z-10">
                    {(() => {
                      const nextBidVal = getNextBidAmount(auctionState.currentBid, Boolean(auctionState.highestBidder), currentPlayer);
                      const jumpBidVal = getJumpBidAmount(auctionState.currentBid, Boolean(auctionState.highestBidder), currentPlayer);
                      const check = canClubBid(myTeam, currentPlayer, nextBidVal, auctionState.highestBidder, activeCfg);
                      const jumpCheck = canClubBid(myTeam, currentPlayer, jumpBidVal, auctionState.highestBidder, activeCfg);
                      return (
                        <>
                          <button
                            onClick={() => placeBid(myClubId, nextBidVal)}
                            disabled={auctionState.status !== 'live' || passedLot || displayTimeLeft <= 0 || !check.ok}
                            className="sm:col-span-2 py-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-base transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-emerald-500/20"
                          >
                            {myClubId && auctionState.highestBidder === myClubId ? `Leading at ${formatCr(auctionState.currentBid)}` : auctionState.highestBidder ? `Bid ${formatCr(nextBidVal)} (+${formatCr(getBidStep(auctionState.currentBid))})` : `Open Bid at ${formatCr(currentPlayer.base)}`}
                          </button>
                          <button
                            onClick={() => placeBid(myClubId, jumpBidVal)}
                            disabled={auctionState.status !== 'live' || passedLot || displayTimeLeft <= 0 || !jumpCheck.ok}
                            className="py-4 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            Jump {formatCr(jumpBidVal)}
                          </button>
                        </>
                      );
                    })()}
                    <button
                      onClick={() => { setPassedLot(true); notify('Passed! Waiting for timer & rival bids to finish.', 'info'); }}
                      disabled={auctionState.status !== 'live' || passedLot || displayTimeLeft <= 0}
                      className="py-4 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm transition cursor-pointer flex items-center justify-center gap-1.5 border border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <SkipForward className="w-4 h-4" /> {passedLot ? 'Passed' : 'Pass'}
                    </button>
                  </div>
                  <div className="bg-slate-950/70 border border-slate-800/80 rounded-2xl p-3.5 relative z-10">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">Live Bid Log (Current Player)</div>
                    {auctionState.bidHistory?.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {auctionState.bidHistory.slice(0, 6).map((b, i) => (
                          <div key={`${b.clubId}-${b.ts}-${i}`} className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold border ${i === 0 ? 'bg-amber-500/15 text-amber-300 border-amber-500/40' : 'bg-slate-900 text-slate-300 border-slate-800'}`}>
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: b.clubAccent || '#10b981' }} />
                            <span>{b.clubShort}</span><span className="text-white">{formatCr(b.amount)}</span>
                            {i === 0 && <span className="text-[9px] uppercase text-emerald-400 ml-0.5">Lead</span>}
                          </div>
                        ))}
                      </div>
                    ) : <div className="text-xs text-slate-500">No bids placed yet on {currentPlayer.name}.</div>}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="lg:col-span-4 bg-slate-900 border border-slate-800 rounded-3xl flex flex-col overflow-hidden h-[590px]">
              <div className={`grid ${mode === 'multiplayer' ? 'grid-cols-4' : 'grid-cols-3'} border-b border-slate-800 p-2 gap-1 bg-slate-950/60`}>
                {[
                  { id: 'log', label: 'Sold' },
                  { id: 'clubs', label: 'Clubs' },
                  { id: 'queue', label: 'Next' },
                  ...(mode === 'multiplayer' ? [{ id: 'chat', label: 'Chat', badge: unreadChat }] : []),
                ].map((t) => (
                  <button key={t.id} onClick={() => setSideTab(t.id)} className={`py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1 ${sideTab === t.id ? 'bg-slate-800 text-emerald-400' : 'text-slate-400 hover:text-white'}`}>
                    {t.id === 'chat' && <MessageSquare className="w-3 h-3" />}
                    {t.label}
                    {t.badge > 0 && <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 text-[9px] font-black">{t.badge}</span>}
                  </button>
                ))}
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                {sideTab === 'log' && (
                  auctionState?.soldLog?.length > 0 ? auctionState.soldLog.map((entry, idx) => (
                    <div key={idx} className="bg-slate-950/80 border border-slate-800 rounded-2xl p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0"><div className="text-xs font-bold text-white truncate">{entry.player.name}</div><div className="text-[11px] text-slate-400">{entry.status === 'SOLD' ? `Sold to ${entry.club?.name}` : 'Passed Unsold'}</div></div>
                      {entry.status === 'SOLD' ? <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 text-xs font-black shrink-0">{formatCr(entry.price)}</span> : <span className="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-400 text-[10px] font-black shrink-0">UNSOLD</span>}
                    </div>
                  )) : <div className="text-center text-xs text-slate-500 py-12">No lots finalized yet.</div>
                )}
                {sideTab === 'clubs' && allTeamsList.map((team) => {
                  const players = team.players || [];
                  const forCount = players.filter((p) => p.nat === 'FOR').length;
                  const isHuman = Boolean(team.ownerUid);
                  const isMe = team.id === myClubId;
                  const liveNow = isUidLive(team.ownerUid);
                  return (
                    <button
                      key={team.id}
                      onClick={() => {
                        setInspectedClubId(team.id);
                        setActiveTab('pitch');
                      }}
                      className={`w-full text-left border rounded-2xl p-3 flex items-center justify-between transition cursor-pointer ${isMe ? 'bg-emerald-950/30 border-emerald-500/40' : 'bg-slate-950/80 border-slate-800 hover:border-slate-600'}`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ClubBadge club={team} size="sm" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                            {team.short}
                            {isHuman ? (
                              <span className={`text-[9px] px-1.5 py-0.5 rounded font-black flex items-center gap-1 ${
                                isMe ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : liveNow ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                                : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                              }`}>
                                <span className={`w-1.5 h-1.5 rounded-full bg-current ${liveNow ? 'animate-pulse' : ''}`} />
                                {isMe ? 'YOU' : liveNow ? 'LIVE' : 'AWAY'}
                              </span>
                            ) : <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">AI</span>}
                          </div>
                          <div className="text-[10px] text-slate-400">{players.length}/{activeCfg.maxSize} • {forCount} FOR</div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-black text-emerald-400">{formatCr(team.purse)}</div>
                        <div className="text-[10px] text-amber-300 font-bold">Score: {clubScores[team.id]?.total || 0}</div>
                      </div>
                    </button>
                  );
                })}
                {sideTab === 'queue' && (auctionState?.queue || []).slice((auctionState?.currentIndex || 0) + 1, (auctionState?.currentIndex || 0) + 16).map((p) => (
                  <div key={p.id} className="bg-slate-950/80 border border-slate-800 rounded-2xl p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0"><div className="text-xs font-bold text-white truncate">{p.name}</div><div className="text-[10px] text-slate-400">{p.pos} • {p.nat} • Val {formatCr(getPlayerValueLakh(p))}</div></div>
                    <span className="text-xs font-black text-amber-300 shrink-0">{formatCr(p.base)}</span>
                  </div>
                ))}
                {sideTab === 'chat' && mode === 'multiplayer' && (
                  <div className="space-y-2">
                    {chatMessages.length > 0 ? chatMessages.map((m) => {
                      const mine = m.uid === user?.uid;
                      return (
                        <div key={m.id} className={`rounded-2xl p-2.5 border text-xs ${mine ? 'bg-emerald-950/40 border-emerald-500/30 ml-4' : 'bg-slate-950/90 border-slate-800 mr-4'}`}>
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-[10px] font-black uppercase" style={{ color: m.senderColor || '#fbbf24' }}>
                              {m.senderShort || 'PLAYER'} {mine ? '(You)' : ''}
                            </span>
                          </div>
                          <div className="text-slate-100 break-words">{m.text}</div>
                        </div>
                      );
                    }) : (
                      <div className="text-center text-xs text-slate-500 py-12">No messages yet. Say hi to the room!</div>
                    )}
                    <div ref={chatEndRef} />
                  </div>
                )}
              </div>
              {sideTab === 'chat' && mode === 'multiplayer' && (
                <form onSubmit={sendChatMessage} className="p-2.5 border-t border-slate-800 bg-slate-950/70 flex gap-2">
                  <input
                    type="text"
                    maxLength={240}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Message room..."
                    className="flex-1 bg-slate-900 border border-slate-700 focus:border-emerald-400 rounded-xl px-3 py-2 text-xs text-white outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!chatInput.trim()}
                    className="px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer disabled:opacity-40"
                    title="Send"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex gap-2 overflow-x-auto pb-1">
              {allTeamsList.map((team) => {
                const active = inspectedTeam?.id === team.id;
                return (
                  <button
                    key={team.id}
                    onClick={() => setInspectedClubId(team.id)}
                    className={`px-3.5 py-2 rounded-2xl border text-xs font-black flex items-center gap-2 whitespace-nowrap cursor-pointer transition ${
                      active
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-slate-900 text-slate-200 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <ClubBadge club={team} size="sm" />
                    <span>{team.short}</span>
                    <span className={`text-[10px] ${active ? 'text-slate-900' : 'text-slate-400'}`}>
                      ({(team.players || []).length}/{activeCfg.maxSize})
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <div className="flex items-center gap-3">
                <ClubBadge club={inspectedTeam} size="md" />
                <div>
                  <h2 className="text-lg font-black text-white flex items-center gap-2">
                    {inspectedTeam?.name}
                    {canEditInspectedLineup ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">Drag & Drop Enabled</span>
                    ) : (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">Read-Only Scout View</span>
                    )}
                  </h2>
                  <p className="text-xs text-slate-400">
                    Spent: {formatCr(inspectedTeam?.spent || 0)} • Remaining: {formatCr(inspectedTeam?.purse || 0)} • Squad Value: <span className="text-emerald-400 font-bold">{formatCr(inspectedSquadValue)}</span> • XI Foreigners: <span className="text-amber-300 font-bold">{pitchData.foreignOnPitch}/{MAX_PITCH_FOREIGNERS}</span>
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {['4-3-3', '4-2-3-1'].map((f) => (
                  <button key={f} onClick={() => setFormation(f)} className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer ${formation === f ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'}`}>{f}</button>
                ))}
                {canEditInspectedLineup && (
                  <button
                    onClick={() => {
                      const auto = buildAutoLineup(inspectedTeam?.players || [], formation);
                      saveClubLineup(inspectedTeam.id, auto);
                      notify('Reset XI to best auto lineup.', 'info');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Auto XI
                  </button>
                )}
                <button onClick={() => setShowShareModal(true)} className="px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer">
                  <Share2 className="w-3.5 h-3.5" /> Share Card
                </button>
              </div>
            </div>

            <div className="relative w-full max-w-4xl mx-auto rounded-3xl border-4 border-emerald-200/30 overflow-hidden shadow-2xl p-6 sm:p-10 bg-gradient-to-b from-emerald-800 via-emerald-700 to-emerald-800">
              <div className="absolute inset-x-0 top-1/2 h-0.5 bg-white/25" />
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-28 h-28 rounded-full border-2 border-white/25" />
              <div className="relative z-10 flex flex-col justify-between gap-7 min-h-[470px]">
                {['FWD', 'MID', 'DEF', 'GK'].map((posRow) => {
                  const rowSlots = pitchData.slotPlayers.filter((s) => s.pos === posRow);
                  return (
                    <div key={posRow} className="flex flex-wrap items-center justify-center gap-3 sm:gap-6">
                      {rowSlots.map((slot) => {
                        const p = slot.player;
                        return (
                          <div
                            key={slot.id}
                            onDragOver={(e) => { if (canEditInspectedLineup) e.preventDefault(); }}
                            onDrop={() => handleDropOnSlot(slot.id)}
                            onClick={() => {
                              if (!canEditInspectedLineup) return;
                              if (draggedPlayerId) handleDropOnSlot(slot.id);
                              else if (p) setDraggedPlayerId(p.id);
                            }}
                            className={`flex flex-col items-center p-2 rounded-2xl transition ${canEditInspectedLineup ? 'hover:bg-black/20' : ''}`}
                          >
                            <div
                              draggable={Boolean(p && canEditInspectedLineup)}
                              onDragStart={() => p && setDraggedPlayerId(p.id)}
                              className={`w-13 h-13 sm:w-14 sm:h-14 rounded-full flex flex-col items-center justify-center shadow-lg border-2 ${
                                p
                                  ? `bg-slate-950/95 border-amber-400 ${canEditInspectedLineup ? 'cursor-grab active:cursor-grabbing' : ''}`
                                  : 'bg-black/25 border-dashed border-white/40'
                              }`}
                            >
                              {p ? (
                                <>
                                  <span className="text-[9px] font-black text-amber-300">{slot.label}</span>
                                  <span className="text-[9px] font-bold text-emerald-400">{formatCr(getPlayerValueLakh(p)).replace('₹', '')}</span>
                                </>
                              ) : (
                                <span className="text-[10px] font-black text-white/75">{slot.label}</span>
                              )}
                            </div>
                            <div className="mt-1.5 px-2.5 py-0.5 rounded-lg bg-slate-950/90 text-white text-[11px] font-bold shadow max-w-[120px] truncate">
                              {p ? p.name.split(' ').slice(-1)[0] : `Empty ${slot.label}`}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>

            <div
              onDragOver={(e) => { if (canEditInspectedLineup) e.preventDefault(); }}
              onDrop={handleDropOnBench}
              className="bg-slate-900 border border-slate-800 rounded-3xl p-5"
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-black text-white uppercase tracking-wider">
                  Bench / Substitutes ({pitchData.bench.length})
                </h3>
                {canEditInspectedLineup && (
                  <span className="text-[11px] text-slate-400">Tap or drag a player, then a pitch slot</span>
                )}
              </div>
              {pitchData.bench.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {pitchData.bench.map((p) => (
                    <div
                      key={p.id}
                      draggable={canEditInspectedLineup}
                      onDragStart={() => setDraggedPlayerId(p.id)}
                      onClick={() => canEditInspectedLineup && setDraggedPlayerId(draggedPlayerId === p.id ? null : p.id)}
                      style={draggedPlayerId === p.id ? { borderColor: '#34d399' } : undefined}
                      className={`bg-slate-950 border border-slate-800 rounded-2xl p-3 flex items-center justify-between ${canEditInspectedLineup ? 'cursor-grab active:cursor-grabbing hover:border-emerald-500/50' : ''}`}
                    >
                      <div>
                        <div className="text-xs font-bold text-white">{p.name}</div>
                        <div className="text-[10px] text-slate-400">{p.pos} • {p.nat} • Val {formatCr(getPlayerValueLakh(p))}</div>
                      </div>
                      <div className="text-xs font-black text-amber-300">{formatCr(p.price)}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">No substitute players on the bench.</p>
              )}
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5">
              <h3 className="text-sm font-black text-white uppercase tracking-wider mb-4">
                All Drafted Players ({(inspectedTeam?.players || []).length})
              </h3>
              {(inspectedTeam?.players || []).length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {inspectedTeam.players.map((p) => (
                    <div
                      key={p.id}
                      draggable={canEditInspectedLineup}
                      onDragStart={() => setDraggedPlayerId(p.id)}
                      onClick={() => canEditInspectedLineup && setDraggedPlayerId(draggedPlayerId === p.id ? null : p.id)}
                      style={draggedPlayerId === p.id ? { borderColor: '#34d399' } : undefined}
                      className={`bg-slate-950 border border-slate-800 rounded-2xl p-3 flex items-center justify-between ${canEditInspectedLineup ? 'cursor-grab active:cursor-grabbing hover:border-amber-400/50' : ''}`}
                    >
                      <div>
                        <div className="text-xs font-bold text-white">{p.name}</div>
                        <div className="text-[10px] text-slate-400">{p.pos} • {p.nat} • Val {formatCr(getPlayerValueLakh(p))}</div>
                      </div>
                      <div className="text-xs font-black text-amber-300">{formatCr(p.price)}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">No players drafted for this club yet.</p>
              )}
            </div>
          </div>
        )}
      </main>

      {showShareModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-slate-900 border border-slate-700 rounded-3xl p-6 shadow-2xl relative">
            <button onClick={() => setShowShareModal(false)} className="absolute top-4 right-4 p-1.5 rounded-full bg-slate-800 text-slate-300 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
            <div className="flex items-center gap-3 mb-5">
              <ClubBadge club={inspectedTeam} size="lg" />
              <div><div className="text-xs font-bold text-amber-400 uppercase tracking-wider">ISL Draft Card</div><h3 className="text-xl font-black text-white">{inspectedTeam?.name}</h3></div>
            </div>
            <div className="grid grid-cols-3 gap-3 mb-5">
              <div className="bg-slate-950 rounded-2xl p-3 text-center border border-slate-800"><div className="text-[10px] text-slate-400">Score</div><div className="text-2xl font-black text-emerald-400">{clubScores[inspectedTeam?.id]?.total || 0}</div></div>
              <div className="bg-slate-950 rounded-2xl p-3 text-center border border-slate-800"><div className="text-[10px] text-slate-400">Players</div><div className="text-2xl font-black text-white">{(inspectedTeam?.players || []).length}</div></div>
              <div className="bg-slate-950 rounded-2xl p-3 text-center border border-slate-800"><div className="text-[10px] text-slate-400">Spent</div><div className="text-lg font-black text-amber-300">{formatCr(inspectedTeam?.spent || 0)}</div></div>
            </div>
            <div className="max-h-48 overflow-y-auto space-y-1.5 mb-5 pr-1">
              {(inspectedTeam?.players || []).map((p) => (
                <div key={p.id} className="flex justify-between text-xs bg-slate-950 px-3 py-2 rounded-xl border border-slate-800">
                  <span className="text-white font-semibold">{p.name} ({p.pos})</span>
                  <span className="text-emerald-400 font-bold">{formatCr(p.price)}</span>
                </div>
              ))}
            </div>
            <button
              onClick={() => {
                const summary = `${inspectedTeam?.name} ISL Draft Squad (Score: ${clubScores[inspectedTeam?.id]?.total || 0}/100, Spent: ${formatCr(inspectedTeam?.spent || 0)}, Value: ${formatCr(inspectedSquadValue)})\n` +
                  (inspectedTeam?.players || []).map((p) => `- ${p.name} (${p.pos}) - ${formatCr(p.price)}`).join('\n');
                navigator.clipboard?.writeText(summary);
                notify('Squad summary copied to clipboard!', 'success');
              }}
              className="w-full py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm cursor-pointer flex items-center justify-center gap-2"
            >
              <Copy className="w-4 h-4" /> Copy Summary Text
            </button>
          </div>
        </div>
      )}

      {toast && <ToastBanner toast={toast} />}
    </div>
  );
}

function ToastBanner({ toast }) {
  return (
    <div className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-2xl border shadow-xl text-xs font-bold flex items-center gap-2 backdrop-blur-md ${
      toast.type === 'error' ? 'bg-rose-950/90 border-rose-500/50 text-rose-200'
      : toast.type === 'success' ? 'bg-emerald-950/90 border-emerald-500/50 text-emerald-200'
      : 'bg-slate-900/95 border-slate-700 text-slate-200'
    }`}>
      <AlertCircle className="w-4 h-4 shrink-0" />
      {toast.msg}
    </div>
  );
}
