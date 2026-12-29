import fs from 'node:fs';
import path from 'node:path';

// Put your pasted Transfermarkt text in D:\ISL\isl-mock-auction\isl_players.txt
const inputPath = './isl_players.txt';
const outputPath = './public/isl_players.json';

if (!fs.existsSync(inputPath)) {
  console.error('Missing isl_players.txt! Save your pasted player text as isl_players.txt in this folder first.');
  process.exit(1);
}

const text = fs.readFileSync(inputPath, 'utf8');
const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

const POS_MAP = {
  'Goalkeeper': 'GK',
  'Defender': 'DEF',
  'Centre-Back': 'DEF',
  'Left-Back': 'DEF',
  'Right-Back': 'DEF',
  'Midfielder': 'MID',
  'Defensive Midfield': 'MID',
  'Central Midfield': 'MID',
  'Right Midfield': 'MID',
  'Left Midfield': 'MID',
  'Attacking Midfield': 'MID',
  'Left Winger': 'FWD',
  'Right Winger': 'FWD',
  'Second Striker': 'FWD',
  'Centre-Forward': 'FWD',
  'Striker': 'FWD',
};

const parseValueLakh = (str) => {
  const crMatch = str.match(/₹([\d.]+)\s*Cr/i);
  if (crMatch) return Math.round(parseFloat(crMatch[1]) * 100);
  const lMatch = str.match(/₹([\d.]+)\s*L/i);
  if (lMatch) return Math.round(parseFloat(lMatch[1]));
  return 10;
};

const getBaseLakh = (val) => {
  if (val >= 300) return 75;
  if (val >= 150) return 40;
  if (val >= 50) return 20;
  return 10;
};

const players = [];
let currentClub = 'ISL';

for (let i = 0; i < lines.length; i++) {
  const line = lines[i];

  // Detect club section headers like "mbsg-1", "2.\nebfc-1", "3.kbfc-", "11.mcfc:"
  const clubHeader = line.match(/(?:\d+\.\s*)?(mbsg|ebfc|kbfc|neufc|pfc|bfc|cfc|fcg|ofc|cbfc|scd|mcfc|ikfc|hfc|jfc)/i);
  if (clubHeader) {
    currentClub = clubHeader[1].toUpperCase();
  }

  const pos = POS_MAP[line];
  if (!pos) continue;

  const prev = lines[i - 1] || '';
  const name = prev.split('\t')[0].trim();
  if (!name || name.length < 2) continue;

  // Look ahead for nationality and market value
  const chunk = lines.slice(i + 1, i + 5).join(' ');
  const isIndia = /\bIndia\b/i.test(chunk);
  const valueLakh = parseValueLakh(chunk);
  const baseLakh = getBaseLakh(valueLakh);

  players.push({
    id: `pl-${players.length + 1}`,
    name,
    pos,
    nat: isIndia ? 'IND' : 'FOR',
    foreign: !isIndia,
    club: currentClub,
    valueLakh,
    baseLakh,
  });
}

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, JSON.stringify(players, null, 2));
console.log(`Saved ${players.length} players to ${outputPath}`);