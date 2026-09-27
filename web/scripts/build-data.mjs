// GitHub Pages（静的ホスティング）向けに races/ の内容を public/api/ 配下へ
// JSON スナップショットとして書き出すビルド前処理。
// dev時はVite middleware（server/apiHandlers.ts）が同じロジック(server/raceRepository.ts)を
// 都度リクエストごとに実行するのに対し、ここではデプロイ直前に1回だけ実行してファイル化する。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  listRaces,
  getRaceDetail,
  getRulesLog,
  getRuleStats,
  getOddsScatterData,
  getCourseStats,
  listRaceSummaries,
} from '../server/raceRepository.ts';
import { getPerformanceStats } from '../server/performanceStats.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '..', 'public', 'api');

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data), 'utf-8');
}

fs.rmSync(OUT_DIR, { recursive: true, force: true });

const races = listRaces();
writeJson(path.join(OUT_DIR, 'races.json'), races);

for (const race of races) {
  const detail = getRaceDetail(race.date, race.dir);
  writeJson(path.join(OUT_DIR, 'races', race.date, `${race.dir}.json`), detail);
}

const rulesLogContent = getRulesLog();
writeJson(path.join(OUT_DIR, 'rules-log.json'), { content: rulesLogContent ?? '' });

const summaries = listRaceSummaries();
writeJson(path.join(OUT_DIR, 'summary.json'), summaries);

const ruleStats = getRuleStats();
writeJson(path.join(OUT_DIR, 'rule-stats.json'), ruleStats);

const oddsScatter = getOddsScatterData();
writeJson(path.join(OUT_DIR, 'odds-scatter.json'), oddsScatter);

const courseStats = getCourseStats();
writeJson(path.join(OUT_DIR, 'course-stats.json'), courseStats);

const performance = getPerformanceStats();
writeJson(path.join(OUT_DIR, 'performance.json'), performance);

console.log(`races.json: ${races.length}件`);
console.log(`race detail: ${races.length}ファイル`);
console.log(`rules-log.json: ${rulesLogContent ? rulesLogContent.length : 0}文字`);
console.log(`summary.json: ${summaries.length}件`);
console.log(`rule-stats.json: ${ruleStats.length}件`);
console.log(`odds-scatter.json: ${oddsScatter.length}件`);
console.log(`course-stats.json: ${courseStats.length}件`);
console.log(`performance.json: 買い目記録${performance.betting.betRaceCount}件 / バックテスト${performance.backtest ? 'あり' : 'なし'}`);
