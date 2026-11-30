#!/usr/bin/env node
// data/backtest/results/ の過去レース結果JSON（fetch-history.mjsで取得）を、
// 1行=1頭の馬単位データセット data/backtest/horses.jsonl に変換する。
// 同一馬（horseUrlのID）の過去出走を日付順に並べ、前走・2走前の情報を結合する。
//
// 使い方: node build-dataset.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const RESULTS_DIR = path.join(REPO_ROOT, 'data', 'backtest', 'results');
const OUT_FILE = path.join(REPO_ROOT, 'data', 'backtest', 'horses.jsonl');

const toNum = v => {
  const n = parseFloat(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};

// "1:53.4" → 113.4秒
function parseTime(s) {
  const m = String(s ?? '').match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/);
  if (!m) return null;
  return (m[1] ? Number(m[1]) * 60 : 0) + Number(m[2]);
}

function parsePay(s) {
  return toNum(String(s ?? '').replace(/円/g, ''));
}

function daysBetween(a, b) {
  const d = s => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8));
  return Math.round((d(b) - d(a)) / 86400000);
}

function loadRaces() {
  const races = [];
  if (!fs.existsSync(RESULTS_DIR)) return races;
  for (const date of fs.readdirSync(RESULTS_DIR).sort()) {
    const dir = path.join(RESULTS_DIR, date);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir).sort()) {
      if (!f.endsWith('.json')) continue;
      races.push(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8')));
    }
  }
  return races;
}

// 1レース分の結果JSONを、前走結合前の馬単位の行に変換する
function raceToRows(race) {
  const info = race.raceInfo;
  const cat = info.category ?? [];
  const distM = info.distance.match(/^(芝|ダ|障)(\d+)m$/);
  if (!distM) return [];
  const surface = distM[1];
  const distance = Number(distM[2]);

  const starters = race.results.filter(r => toNum(r.odds) !== null);
  const headcount = starters.length;
  const finishers = starters.filter(r => toNum(r.rank) !== null);
  const winnerTime = parseTime(finishers.find(r => r.rank === '1')?.finTime);

  // 上がり3F順位（同タイムは同順位）
  const last3fs = finishers.map(r => toNum(r.last3f)).filter(v => v !== null).sort((a, b) => a - b);
  const last3fRank = v => (v === null ? null : last3fs.indexOf(v) + 1);

  const winPays = new Map();
  const tan = race.payouts?.['単勝'];
  tan?.nums.forEach((n, i) => winPays.set(n, parsePay(tan.pays[i])));
  const placePays = new Map();
  const fuku = race.payouts?.['複勝'];
  fuku?.nums.forEach((n, i) => placePays.set(n, parsePay(fuku.pays[i])));

  const favoriteOdds = Math.min(...starters.map(r => toNum(r.odds)));

  return starters.map(r => {
    const corners = String(r.corner ?? '').split('-').map(toNum).filter(v => v !== null);
    const lastCorner = corners.length ? corners[corners.length - 1] : null;
    const firstCorner = corners.length ? corners[0] : null;
    const rank = toNum(r.rank);
    const finTime = parseTime(r.finTime);
    const l3 = toNum(r.last3f);
    const sexAgeM = String(r.sexAge).match(/^(牡|牝|セ)(\d+)$/);
    return {
      raceId: info.raceId,
      date: race.date,
      venue: cat[1] ?? '',
      raceName: info.raceName,
      className: cat[4] ?? '',
      weightRule: cat.find(c => ['定量', 'ハンデ', '別定', '馬齢'].includes(c)) ?? '',
      surface,
      distance,
      trackCond: info.trackCond,
      pace: race.pace || null,
      headcount,
      favoriteOdds,
      horseId: String(r.horseUrl).match(/horse\/(\w+)/)?.[1] ?? r.horseName,
      horseName: r.horseName,
      horseNum: toNum(r.horseNum),
      sex: sexAgeM?.[1] ?? null,
      age: sexAgeM ? Number(sexAgeM[2]) : null,
      kinryo: toNum(r.weight),
      jockey: r.jockey,
      rank,
      popularity: toNum(r.popularity),
      odds: toNum(r.odds),
      last3f: l3,
      last3fRank: rank === null ? null : last3fRank(l3),
      marginSec: rank !== null && finTime !== null && winnerTime !== null ? +(finTime - winnerTime).toFixed(1) : null,
      firstCornerPos: firstCorner,
      lastCornerPos: lastCorner,
      lastCornerRel: lastCorner !== null ? +(lastCorner / headcount).toFixed(3) : null,
      bodyWeight: toNum(r.bodyWeight),
      bodyWeightDiff: toNum(r.bodyWeightDiff),
      winPay: rank === 1 ? (winPays.get(String(r.horseNum)) ?? null) : 0,
      placePay: placePays.get(String(r.horseNum)) ?? 0,
    };
  });
}

const PREV_KEYS = [
  'date', 'venue', 'surface', 'distance', 'className', 'pace', 'headcount', 'jockey', 'rank', 'popularity',
  'last3fRank', 'marginSec', 'lastCornerPos', 'lastCornerRel', 'trackCond',
];

const races = loadRaces();
const rows = races.flatMap(raceToRows).sort((a, b) => a.date.localeCompare(b.date) || a.raceId.localeCompare(b.raceId));

// 馬ごとの出走履歴を時系列で持ち、各行に「その時点までの」過去情報だけを結合する（未来情報のリーク防止）
const history = new Map();
for (const row of rows) {
  const past = history.get(row.horseId) ?? [];
  const prev = past[past.length - 1];
  const prev2 = past[past.length - 2];
  for (const k of PREV_KEYS) {
    row[`prev_${k}`] = prev ? prev[k] : null;
  }
  row.prev2_rank = prev2 ? prev2.rank : null;
  row.prev2_marginSec = prev2 ? prev2.marginSec : null;
  row.daysSincePrev = prev ? daysBetween(prev.date, row.date) : null;
  row.careerRuns = past.length;
  // 同場・同コース（芝ダ）・同距離での勝ち鞍 / 同コース・同距離（場問わず）での勝ち鞍
  row.sameCourseWins = past.filter(p => p.rank === 1 && p.venue === row.venue && p.surface === row.surface && p.distance === row.distance).length;
  row.sameDistWins = past.filter(p => p.rank === 1 && p.surface === row.surface && p.distance === row.distance).length;
  // これまでに同じ馬場（芝・ダ・障）を走った回数。データ期間より前の出走は数えられない
  row.sameSurfaceRuns = past.filter(p => p.surface === row.surface).length;
  past.push(row);
  history.set(row.horseId, past);
}

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, rows.map(r => JSON.stringify(r)).join('\n') + '\n', 'utf-8');

const dates = rows.map(r => r.date);
console.log(`✅ ${races.length}レース / ${rows.length}頭 → ${path.relative(REPO_ROOT, OUT_FILE)}`);
if (rows.length) console.log(`   期間: ${dates[0]} 〜 ${dates[dates.length - 1]}`);
console.log(`   前走情報あり: ${rows.filter(r => r.prev_rank !== undefined && r.prev_date).length}頭`);
