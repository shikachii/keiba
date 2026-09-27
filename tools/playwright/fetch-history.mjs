#!/usr/bin/env node
// バックテスト用に、過去のJRA全レースの結果を netkeiba から一括取得する CLI。
// 保存先は data/backtest/results/<YYYYMMDD>/<race_id>.json（races/ とは別管理・git管理外）。
// 既に保存済みのレースはスキップするので、中断しても同じコマンドで再開できる。
//
// 使い方:
//   node fetch-history.mjs <from YYYYMM> <to YYYYMM> [--limit N]
//   例: node fetch-history.mjs 202401 202608
//
// サーバー負荷に配慮し、1リクエストごとに WAIT_MS 以上の間隔を空ける。

import { chromium } from 'playwright';
import { writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractResult } from './lib/extract.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const OUT_DIR = path.join(REPO_ROOT, 'data', 'backtest', 'results');

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';
const WAIT_MS = 1500;
// race_id の5〜6桁目が競馬場コード。01〜10がJRA（札幌〜小倉）
const JRA_VENUE_CODES = new Set(['01', '02', '03', '04', '05', '06', '07', '08', '09', '10']);

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function fetchText(url) {
  await sleep(WAIT_MS);
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
  return res.text();
}

function* monthsBetween(from, to) {
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(4, 6));
  const endY = Number(to.slice(0, 4));
  const endM = Number(to.slice(4, 6));
  while (y < endY || (y === endY && m <= endM)) {
    yield { y, m };
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
}

async function listKaisaiDates(y, m) {
  const html = await fetchText(`https://race.netkeiba.com/top/calendar.html?year=${y}&month=${m}`);
  const prefix = `${y}${String(m).padStart(2, '0')}`;
  const dates = [...html.matchAll(/kaisai_date=(\d{8})/g)].map(x => x[1]).filter(d => d.startsWith(prefix));
  return [...new Set(dates)].sort();
}

async function listRaceIds(date) {
  const html = await fetchText(`https://race.netkeiba.com/top/race_list_sub.html?kaisai_date=${date}`);
  const ids = [...html.matchAll(/race_id=(\d{12})/g)].map(x => x[1]);
  return [...new Set(ids)].filter(id => JRA_VENUE_CODES.has(id.slice(4, 6))).sort();
}

const args = process.argv.slice(2);
const [from, to] = args;
const limitIdx = args.indexOf('--limit');
const limit = limitIdx === -1 ? Infinity : Number(args[limitIdx + 1]);

if (!/^\d{6}$/.test(from ?? '') || !/^\d{6}$/.test(to ?? '')) {
  console.error('使い方: node fetch-history.mjs <from YYYYMM> <to YYYYMM> [--limit N]');
  process.exit(1);
}

const browser = await chromium.launch({ headless: true });
// 結果ページは結果表・払戻・オッズ・通過順がすべて静的HTMLに含まれるため、JSを無効にしてHTML本体のみ読み込む
// （広告スクリプト等の読み込み待ちがなくなり高速化、サーバー負荷も最小になる。JS有効時と出力が一致することを確認済み）
const context = await browser.newContext({ userAgent: UA, locale: 'ja-JP', javaScriptEnabled: false });
await context.route('**/*', route => (route.request().resourceType() === 'document' ? route.continue() : route.abort()));
const page = await context.newPage();

let fetched = 0;
let skipped = 0;
let failed = 0;

try {
  outer:
  for (const { y, m } of monthsBetween(from, to)) {
    const dates = await listKaisaiDates(y, m);
    console.log(`📅 ${y}/${m}: 開催日 ${dates.length}日`);
    for (const date of dates) {
      const raceIds = await listRaceIds(date);
      for (const raceId of raceIds) {
        const dest = path.join(OUT_DIR, date, `${raceId}.json`);
        if (existsSync(dest)) { skipped += 1; continue; }
        if (fetched >= limit) break outer;
        try {
          await sleep(WAIT_MS);
          await page.goto(`https://race.netkeiba.com/race/result.html?race_id=${raceId}`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('#All_Result_Table tbody tr.HorseList', { timeout: 20000 });
          const { data } = await page.evaluate(extractResult);
          await mkdir(path.dirname(dest), { recursive: true });
          await writeFile(dest, JSON.stringify({ date, ...data }), 'utf-8');
          fetched += 1;
          if (fetched % 20 === 0) console.log(`  … ${fetched}件取得（${date} ${raceId}）`);
        } catch (e) {
          failed += 1;
          console.log(`  ⚠️ 失敗 ${raceId}: ${e.message.split('\n')[0]}`);
        }
      }
    }
  }
} finally {
  await browser.close();
}

console.log(`✅ 完了: 取得${fetched}件 / スキップ${skipped}件 / 失敗${failed}件`);
