#!/usr/bin/env node
// data/backtest/horses.jsonl に対して conditions.mjs の各条件を検証し、
// 結果を表示するとともに data/backtest/report.json に書き出す（webビューアの成績分析ページが読む）。
//
// 評価の考え方:
//   人気が低い馬ほど回収率が下がる「本命-大穴バイアス」があるため、生の回収率同士を比べると
//   人気構成の違いだけで差が出てしまう。そこで「同じ人気の馬全体の回収率」を人気補正ベースラインとし、
//   条件該当馬の実回収率との差（edge）で判定する。
//
// 使い方: node run.mjs [--from YYYYMMDD] [--to YYYYMMDD]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { conditions } from './conditions.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const DATA_FILE = path.join(REPO_ROOT, 'data', 'backtest', 'horses.jsonl');
const REPORT_FILE = path.join(REPO_ROOT, 'data', 'backtest', 'report.json');

const BOOTSTRAP_ITERATIONS = 500;
const MIN_SAMPLE = 100;

const args = process.argv.slice(2);
const argOf = name => {
  const i = args.indexOf(name);
  return i === -1 ? null : args[i + 1];
};
const from = argOf('--from');
const to = argOf('--to');

if (!fs.existsSync(DATA_FILE)) {
  console.error('horses.jsonl がありません。先に node build-dataset.mjs を実行してください');
  process.exit(1);
}

// 障害レースは性質が違うため平地のみを対象にする
const rows = fs
  .readFileSync(DATA_FILE, 'utf-8')
  .split('\n')
  .filter(Boolean)
  .map(l => JSON.parse(l))
  .filter(h => h.surface !== '障' && h.popularity !== null && h.winPay !== null)
  .filter(h => (!from || h.date >= from) && (!to || h.date <= to));

// 人気順位ごとの単勝・複勝回収率（人気補正ベースライン）
const byPop = new Map();
for (const h of rows) {
  const s = byPop.get(h.popularity) ?? { popularity: h.popularity, n: 0, wins: 0, places: 0, winPay: 0, placePay: 0 };
  s.n += 1;
  s.wins += h.rank === 1 ? 1 : 0;
  s.places += h.placePay > 0 ? 1 : 0;
  s.winPay += h.winPay;
  s.placePay += h.placePay;
  byPop.set(h.popularity, s);
}
const popularityBaseline = [...byPop.values()]
  .sort((a, b) => a.popularity - b.popularity)
  .map(s => ({
    popularity: s.popularity,
    n: s.n,
    winRate: s.wins / s.n,
    placeRate: s.places / s.n,
    winRoi: s.winPay / (s.n * 100),
    placeRoi: s.placePay / (s.n * 100),
  }));
const baseByPop = new Map(popularityBaseline.map(b => [b.popularity, b]));

// 再現性のため固定シードの疑似乱数（mulberry32）
function rng(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 回収率の95%信頼区間（ブートストラップ）。高配当1本で回収率が大きく振れるため、
// 正規近似ではなく実データの再標本化で幅を見る。
function bootstrapRoiCi(pays) {
  const n = pays.length;
  if (n === 0) return [null, null];
  const rand = rng(42);
  const rois = [];
  for (let i = 0; i < BOOTSTRAP_ITERATIONS; i++) {
    let sum = 0;
    for (let j = 0; j < n; j++) sum += pays[Math.floor(rand() * n)];
    rois.push(sum / (n * 100));
  }
  rois.sort((a, b) => a - b);
  return [rois[Math.floor(BOOTSTRAP_ITERATIONS * 0.025)], rois[Math.floor(BOOTSTRAP_ITERATIONS * 0.975)]];
}

function evaluate(cond) {
  const hit = rows.filter(h => cond.where(h));
  const n = hit.length;
  if (n === 0) {
    return { id: cond.id, label: cond.label, rules: cond.rules, expect: cond.expect, n: 0 };
  }
  const winPays = hit.map(h => h.winPay);
  const placePays = hit.map(h => h.placePay);
  const winRoi = winPays.reduce((a, b) => a + b, 0) / (n * 100);
  const placeRoi = placePays.reduce((a, b) => a + b, 0) / (n * 100);
  const expWinRoi = hit.reduce((a, h) => a + baseByPop.get(h.popularity).winRoi, 0) / n;
  const expPlaceRoi = hit.reduce((a, h) => a + baseByPop.get(h.popularity).placeRoi, 0) / n;
  const expPlaceRate = hit.reduce((a, h) => a + baseByPop.get(h.popularity).placeRate, 0) / n;
  const placeRate = hit.filter(h => h.placePay > 0).length / n;
  const placeEdge = placeRoi - expPlaceRoi;
  const [placeRoiLo, placeRoiHi] = bootstrapRoiCi(placePays);
  const [winRoiLo, winRoiHi] = bootstrapRoiCi(winPays);

  // 判定は複勝ベース（単勝より分散が小さく、少ないサンプルでも傾向が見えやすい）
  let verdict;
  if (n < MIN_SAMPLE) verdict = 'サンプル不足';
  else if (placeRoiLo > expPlaceRoi) verdict = cond.expect === 'buy' ? '支持' : '逆効果';
  else if (placeRoiHi < expPlaceRoi) verdict = cond.expect === 'fade' ? '支持' : '逆効果';
  else verdict = '差なし';

  return {
    id: cond.id,
    label: cond.label,
    rules: cond.rules,
    expect: cond.expect,
    n,
    avgPopularity: hit.reduce((a, h) => a + h.popularity, 0) / n,
    winRate: hit.filter(h => h.rank === 1).length / n,
    placeRate,
    expPlaceRate,
    winRoi,
    winRoiCi: [winRoiLo, winRoiHi],
    expWinRoi,
    placeRoi,
    placeRoiCi: [placeRoiLo, placeRoiHi],
    expPlaceRoi,
    winEdge: winRoi - expWinRoi,
    placeEdge,
    verdict,
  };
}

const results = conditions.map(evaluate);
const dates = rows.map(h => h.date).sort();
const report = {
  generatedAt: new Date().toISOString(),
  period: { from: dates[0] ?? null, to: dates[dates.length - 1] ?? null },
  raceCount: new Set(rows.map(h => h.raceId)).size,
  horseCount: rows.length,
  minSample: MIN_SAMPLE,
  popularityBaseline,
  conditions: results,
};

fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2), 'utf-8');

const pct = v => (v === null || v === undefined ? '-' : `${(v * 100).toFixed(1)}%`);
const signed = v => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}pt`;

console.log(`期間 ${report.period.from}〜${report.period.to} / ${report.raceCount}レース / ${report.horseCount}頭（平地のみ）\n`);
console.log('■ 人気別ベースライン');
console.table(popularityBaseline.slice(0, 12).map(b => ({
  人気: b.popularity, 頭数: b.n, 勝率: pct(b.winRate), 複勝率: pct(b.placeRate), 単回収: pct(b.winRoi), 複回収: pct(b.placeRoi),
})));
console.log('■ 条件別（edge = 実回収率 − 同じ人気構成の期待回収率）');
console.table(results.map(r => (r.n === 0 ? { 条件: r.id, 頭数: 0 } : {
  条件: r.id,
  主張: r.expect === 'buy' ? '買い' : '消し',
  頭数: r.n,
  平均人気: r.avgPopularity.toFixed(1),
  複勝率: pct(r.placeRate),
  単回収: pct(r.winRoi),
  単edge: signed(r.winEdge),
  複回収: pct(r.placeRoi),
  複95CI: `${pct(r.placeRoiCi[0])}〜${pct(r.placeRoiCi[1])}`,
  複edge: signed(r.placeEdge),
  判定: r.verdict,
})));
console.log(`\n✅ ${path.relative(REPO_ROOT, REPORT_FILE)} に保存`);
