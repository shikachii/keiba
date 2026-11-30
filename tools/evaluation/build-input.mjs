#!/usr/bin/env node
// 馬評価（/evaluate）用の入力データを newspaper.json から作る CLI。
// 人気・オッズなどのバイアスになる項目を渡さないため、使う項目だけを列挙して抽出する
// （許可リスト方式。newspaper.json に項目が増えても自動では混ざらない）。
// あわせて、出走馬どうしの直接対決・共通相手を集計する。
//
// 使い方:
//   node tools/evaluation/build-input.mjs <レースディレクトリ> [出力先]
//   出力先を省略すると <レースディレクトリ>/evaluation_input.json

import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const RACE_KEYS = ['レース名', 'レース番号', '発走時刻', 'コース', '天候', '馬場', '詳細'];
// 枠番・当日の馬体重・オッズ・人気は含めない。馬番は識別子としてのみ使う
const HORSE_KEYS = [
  '馬番', '馬名', '馬ID', '性齢', '斤量', '父', '母', '母父', '調教師', '脚質ローテ',
  '実績',
];
// 過去走の人気は含めない。騎手は「参考」に分離する
const PAST_KEYS = [
  '順番', '着順', '日付場R', 'グレード', 'レース名', '条件', '頭数', '馬番', 'コース', '回り', '馬場',
  'タイム', '斤量', '馬体重', '増減', '前3F', '通過順', '後3F', 'ペース', '勝ち馬', '着差', '備考',
];

const pick = (obj, keys) => Object.fromEntries(keys.map(k => [k, obj[k] ?? '']));
const stripParens = s => String(s ?? '').replace(/^\((.*)\)$/, '$1');
// 着差は "(0.3)" 形式。勝った場合は2着馬との差がマイナスで入る
const parseMargin = s => {
  const text = stripParens(s);
  const n = Number(text);
  return text !== '' && Number.isFinite(n) ? n : null;
};

// 過去走1件を、比較に使える形にする
function toRun(horse, past) {
  const won = past['着順'] === '1';
  return {
    馬番: horse['馬番'],
    馬名: horse['馬名'],
    順番: past['順番'],
    着順: past['着順'],
    勝ち馬との差: won ? 0 : parseMargin(past['着差']),
    斤量: past['斤量'],
    通過順: past['通過順'],
    後3F: past['後3F'],
    備考: past['備考'],
    // 以下は集計用
    winner: won ? horse['馬名'] : stripParens(past['勝ち馬']),
    runnerUp: won ? stripParens(past['勝ち馬']) : '',
    margin: parseMargin(past['着差']),
    race: pick(past, ['日付場R', 'レース名', 'グレード', 'コース', '馬場', '頭数', 'ペース']),
  };
}

// 日付場Rには年がないため、勝ち馬・コース・頭数まで一致して同じレースとみなす
const raceKey = run =>
  [run.race['日付場R'], run.race['レース名'], run.race['コース'], run.race['頭数'], run.winner].join('|');

function findHeadToHead(runs) {
  const races = Map.groupBy(runs, raceKey);
  return [...races.values()]
    .filter(group => new Set(group.map(r => r.馬名)).size >= 2)
    .map(group => ({
      ...group[0].race,
      勝ち馬: group[0].winner,
      出走: group
        .map(({ winner, runnerUp, margin, race, ...rest }) => rest)
        .sort((a, b) => Number(a.着順) - Number(b.着順)),
    }));
}

// 過去走データから分かる他馬との力関係は「勝ち馬」と「勝った時の2着馬」だけ。
// 同じ相手と別々のレースで戦った出走馬が2頭以上いる場合に並べる
function findCommonOpponents(runs) {
  const relations = runs.flatMap(run => {
    const won = run.着順 === '1';
    const opponent = won ? run.runnerUp : run.winner;
    if (!opponent || run.margin === null) return [];
    return [{
      相手: opponent,
      馬番: run.馬番,
      馬名: run.馬名,
      順番: run.順番,
      着順: run.着順,
      // プラスは相手に先着された秒差、マイナスは相手に先着した秒差
      相手との差: run.margin,
      ...run.race,
      key: raceKey(run),
    }];
  });
  return [...Map.groupBy(relations, r => r.相手)]
    .filter(([, list]) =>
      new Set(list.map(r => r.馬名)).size >= 2 && new Set(list.map(r => r.key)).size >= 2)
    .map(([opponent, list]) => ({
      相手: opponent,
      対戦: list.map(({ key, 相手, ...rest }) => rest),
    }));
}

const [raceDir, outArg] = process.argv.slice(2);
if (!raceDir) {
  console.error('使い方: node tools/evaluation/build-input.mjs <レースディレクトリ> [出力先]');
  process.exit(1);
}

const source = path.join(raceDir, 'newspaper.json');
if (!existsSync(source)) {
  console.error(`newspaper.json がありません: ${source}`);
  process.exit(1);
}

const newspaper = JSON.parse(await readFile(source, 'utf8'));
const horses = newspaper['出走馬'];

const unnumbered = horses.filter(h => !h['馬番']);
if (unnumbered.length > 0) {
  console.error(`馬番が空の馬が${unnumbered.length}頭います。枠順確定後に newspaper を再取得してください。`);
  process.exit(1);
}

const runs = horses.flatMap(h => (h['前走データ'] ?? []).map(past => toRun(h, past)));

const output = {
  生成日時: new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Tokyo' }),
  // 結果取得後に作った場合は、後知恵が混ざりうる評価として区別する
  結果取得済み: existsSync(path.join(raceDir, 'result.json')),
  レース情報: pick(newspaper['レース情報'], RACE_KEYS),
  出走馬: horses
    .map(h => ({
      ...pick(h, HORSE_KEYS),
      前走データ: (h['前走データ'] ?? []).map(past => pick(past, PAST_KEYS)),
      参考: {
        今回騎手: h['騎手'] ?? '',
        過去騎手: (h['前走データ'] ?? []).map(past => ({ 順番: past['順番'], 騎手: past['騎手'] })),
      },
    }))
    .sort((a, b) => Number(a['馬番']) - Number(b['馬番'])),
  直接対決: findHeadToHead(runs),
  共通相手: findCommonOpponents(runs),
};

const outPath = outArg ?? path.join(raceDir, 'evaluation_input.json');
await writeFile(outPath, JSON.stringify(output, null, 2) + '\n');

console.log(`保存: ${outPath}`);
console.log(`出走馬 ${output.出走馬.length}頭 / 直接対決 ${output.直接対決.length}レース / 共通相手 ${output.共通相手.length}頭`);
if (output.結果取得済み) console.log('注意: このレースは result.json 取得済みです。');
