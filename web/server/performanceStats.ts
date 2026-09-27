import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT, resolveRaceDir } from './paths.ts';
import {
  listRaces,
  parseAnalysisMeta,
  parseFrontmatter,
  readJsonIfExists,
  readTextIfExists,
  type RaceListItem,
} from './raceRepository.ts';

// 成績分析ページ用の集計。analysis.mdのfrontmatter（印・人気・買い目）と result.json の払戻から、
// review.mdの自由記述に頼らずに機械的に算出する。
// - 買い目収支: frontmatter.bets × result.payouts
// - 印別・人気帯別・ルール別: 該当馬を単勝・複勝100円ずつ買った場合の成績（買い目とは独立した「印の質」の評価）

const BACKTEST_REPORT_PATH = path.join(REPO_ROOT, 'data', 'backtest', 'report.json');

// 払戻の組番に含まれる頭数（馬単・3連単は着順どおり、それ以外は順不同で照合する）
const COMBO_SIZE: Record<string, number> = {
  単勝: 1, 複勝: 1, 枠連: 2, 馬連: 2, ワイド: 2, 馬単: 2, '3連複': 3, '3連単': 3,
};
const ORDERED_TYPES = new Set(['馬単', '3連単']);

const MARK_ORDER = ['◎', '○', '▲', '△', '✕', '無印'];
const POP_BANDS: { band: string; min: number; max: number }[] = [
  { band: '1番人気', min: 1, max: 1 },
  { band: '2〜4番人気', min: 2, max: 4 },
  { band: '5〜9番人気', min: 5, max: 9 },
  { band: '10番人気以下', min: 10, max: 99 },
];

export interface HorseRateStat {
  n: number;
  wins: number;
  places: number;
  winRate: number | null;
  placeRate: number | null;
  placeRateCi: [number, number] | null;
  winRoi: number | null;
  placeRoi: number | null;
  avgPopularity: number | null;
}

export interface RaceRef {
  date: string;
  dir: string;
  label: string;
}

export interface BettingStats {
  analyzedRaceCount: number;
  betRaceCount: number;
  skippedRaceCount: number;
  missingBets: RaceRef[];
  stakeYen: number;
  payoutYen: number;
  roi: number | null;
  hitRaceCount: number;
  hitRate: number | null;
  hitRateCi: [number, number] | null;
  roiExcludingMax: number | null;
  maxPayout: (RaceRef & { payoutYen: number }) | null;
}

export interface PerformanceStats {
  betting: BettingStats;
  byMark: (HorseRateStat & { mark: string })[];
  byPopBand: (HorseRateStat & { band: string; fadedInTop3: number })[];
  byRule: (HorseRateStat & { ruleId: string })[];
  lateEdits: RaceRef[];
  backtest: unknown | null;
}

// 二項比率の95%信頼区間（Wilson法）。サンプルが少ない段階で「的中率◯%」を過信しないための幅表示。
function wilsonCi(k: number, n: number): [number, number] | null {
  if (n === 0) return null;
  const z = 1.96;
  const p = k / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [Math.max(0, center - half), Math.min(1, center + half)];
}

function parseYen(s: string): number {
  return Number(String(s).replace(/[,円]/g, '')) || 0;
}

function normalizeCombo(nums: string[], ordered: boolean): string {
  const list = nums.map((n) => String(Number(n)));
  return (ordered ? list : [...list].sort((a, b) => Number(a) - Number(b))).join('-');
}

// 払戻表 { nums: [...], pays: [...] } を「組番→100円あたり払戻」のMapに展開する
function payoutMap(payouts: any, type: string): Map<string, number> {
  const map = new Map<string, number>();
  const entry = payouts?.[type];
  const size = COMBO_SIZE[type];
  if (!entry || !size) return map;
  const nums: string[] = entry.nums ?? [];
  const pays: string[] = entry.pays ?? [];
  pays.forEach((pay, i) => {
    const combo = nums.slice(i * size, i * size + size);
    if (combo.length === size) map.set(normalizeCombo(combo, ORDERED_TYPES.has(type)), parseYen(pay));
  });
  return map;
}

function raceLabel(race: RaceListItem): string {
  return `${race.venue}${race.raceNumber}R ${race.raceName}`;
}

// 発走時刻より後にanalysis.mdが更新されていないか（結果を見てからの書き換え＝後知恵バイアスの検出）。
// races/はgit管理外のため、ファイルのmtimeがそのまま最終更新時刻として使える。
function isEditedAfterStart(analysisPath: string, race: RaceListItem): boolean {
  if (!race.startTime) return false;
  const m = race.startTime.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return false;
  const start = new Date(
    Number(race.date.slice(0, 4)),
    Number(race.date.slice(4, 6)) - 1,
    Number(race.date.slice(6, 8)),
    Number(m[1]),
    Number(m[2]),
  );
  return fs.statSync(analysisPath).mtime.getTime() > start.getTime();
}

interface HorseSample {
  popularity: number | null;
  won: boolean;
  placed: boolean;
  winPay: number;
  placePay: number;
}

function summarize(samples: HorseSample[]): HorseRateStat {
  const n = samples.length;
  const wins = samples.filter((s) => s.won).length;
  const places = samples.filter((s) => s.placed).length;
  const pops = samples.map((s) => s.popularity).filter((p): p is number => p !== null);
  return {
    n,
    wins,
    places,
    winRate: n ? wins / n : null,
    placeRate: n ? places / n : null,
    placeRateCi: wilsonCi(places, n),
    winRoi: n ? samples.reduce((a, s) => a + s.winPay, 0) / (n * 100) : null,
    placeRoi: n ? samples.reduce((a, s) => a + s.placePay, 0) / (n * 100) : null,
    avgPopularity: pops.length ? pops.reduce((a, b) => a + b, 0) / pops.length : null,
  };
}

function pushTo<K>(map: Map<K, HorseSample[]>, key: K, sample: HorseSample) {
  const list = map.get(key) ?? [];
  list.push(sample);
  map.set(key, list);
}

export function getPerformanceStats(): PerformanceStats {
  const byMark = new Map<string, HorseSample[]>();
  const byBand = new Map<string, HorseSample[]>();
  const fadedInTop3 = new Map<string, number>();
  const byRule = new Map<string, HorseSample[]>();
  const lateEdits: RaceRef[] = [];
  const missingBets: RaceRef[] = [];
  const raceResults: (RaceRef & { stake: number; payout: number })[] = [];
  let analyzedRaceCount = 0;
  let skippedRaceCount = 0;

  for (const race of listRaces()) {
    if (!race.hasAnalysis || !race.hasResult) continue;
    const raceDirPath = resolveRaceDir(race.date, race.dir);
    if (!raceDirPath) continue;

    const analysisPath = path.join(raceDirPath, 'analysis.md');
    const analysisMd = readTextIfExists(analysisPath);
    const meta = parseAnalysisMeta(analysisMd);
    if (!meta) continue;
    const raw = parseFrontmatter(analysisMd ?? '') ?? {};
    const result = readJsonIfExists(path.join(raceDirPath, 'result.json')) as any;
    if (!result?.results) continue;

    analyzedRaceCount += 1;
    const ref: RaceRef = { date: race.date, dir: race.dir, label: raceLabel(race) };
    // frontmatter移行で書き換えたレースは analysis.legacy.md が元の予想なので、そちらの更新時刻で判定する
    const legacyPath = path.join(raceDirPath, 'analysis.legacy.md');
    if (isEditedAfterStart(fs.existsSync(legacyPath) ? legacyPath : analysisPath, race)) lateEdits.push(ref);

    // --- 買い目収支 ---
    // bets が空でも decision: "見送り" がなければ「未記録」扱い（旧フォーマット移行分は bets: [] になっている）
    if (raw.decision === '見送り') {
      skippedRaceCount += 1;
    } else if (meta.bets.length === 0) {
      missingBets.push(ref);
    } else {
      let stake = 0;
      let payout = 0;
      for (const bet of meta.bets) {
        if (!bet.type) continue;
        const unit = bet.unitYen ?? 100;
        const pays = payoutMap(result.payouts, bet.type);
        for (const point of bet.points) {
          stake += unit;
          const key = normalizeCombo(point.split('-'), ORDERED_TYPES.has(bet.type));
          payout += ((pays.get(key) ?? 0) * unit) / 100;
        }
      }
      raceResults.push({ ...ref, stake, payout });
    }

    // --- 印・人気帯・ルール別（単複100円ずつ買った場合） ---
    const rankByNum = new Map<number, number>();
    for (const r of result.results) {
      const rank = Number(r.rank);
      if (Number.isFinite(rank)) rankByNum.set(Number(r.horseNum), rank);
    }
    const winPays = payoutMap(result.payouts, '単勝');
    const placePays = payoutMap(result.payouts, '複勝');
    const rawMarks: any[] = Array.isArray(raw.marks) ? raw.marks : [];

    meta.marks.forEach((m, i) => {
      if (m.horseNumber == null) return;
      const rank = rankByNum.get(m.horseNumber);
      if (rank === undefined) return; // 取消・除外
      const key = String(m.horseNumber);
      const sample: HorseSample = {
        popularity: m.popularity,
        won: rank === 1,
        placed: placePays.has(key),
        winPay: winPays.get(key) ?? 0,
        placePay: placePays.get(key) ?? 0,
      };
      const mark = m.mark && MARK_ORDER.includes(m.mark) ? m.mark : '無印';
      pushTo(byMark, mark, sample);

      const band = POP_BANDS.find((b) => m.popularity !== null && m.popularity >= b.min && m.popularity <= b.max);
      if (band) {
        pushTo(byBand, band.band, sample);
        if (mark === '✕' && sample.placed) fadedInTop3.set(band.band, (fadedInTop3.get(band.band) ?? 0) + 1);
      }

      const rules: unknown = rawMarks[i]?.rules;
      if (Array.isArray(rules)) {
        for (const ruleId of rules) pushTo(byRule, String(ruleId), sample);
      }
    });
  }

  const stakeYen = raceResults.reduce((a, r) => a + r.stake, 0);
  const payoutYen = raceResults.reduce((a, r) => a + r.payout, 0);
  const hitRaceCount = raceResults.filter((r) => r.payout > 0).length;
  const max = raceResults.reduce<(typeof raceResults)[number] | null>(
    (best, r) => (r.payout > (best?.payout ?? 0) ? r : best),
    null,
  );

  const betting: BettingStats = {
    analyzedRaceCount,
    betRaceCount: raceResults.length,
    skippedRaceCount,
    missingBets,
    stakeYen,
    payoutYen,
    roi: stakeYen ? payoutYen / stakeYen : null,
    hitRaceCount,
    hitRate: raceResults.length ? hitRaceCount / raceResults.length : null,
    hitRateCi: wilsonCi(hitRaceCount, raceResults.length),
    // 高配当1本に回収率が引っ張られていないかを見るため、最大払戻レースを除いた回収率も出す
    roiExcludingMax: max && stakeYen - max.stake > 0 ? (payoutYen - max.payout) / (stakeYen - max.stake) : null,
    maxPayout: max ? { date: max.date, dir: max.dir, label: max.label, payoutYen: max.payout } : null,
  };

  return {
    betting,
    byMark: MARK_ORDER.filter((m) => byMark.has(m)).map((mark) => ({ mark, ...summarize(byMark.get(mark)!) })),
    byPopBand: POP_BANDS.filter((b) => byBand.has(b.band)).map((b) => ({
      band: b.band,
      fadedInTop3: fadedInTop3.get(b.band) ?? 0,
      ...summarize(byBand.get(b.band)!),
    })),
    byRule: Array.from(byRule.entries())
      .map(([ruleId, samples]) => ({ ruleId, ...summarize(samples) }))
      .sort((a, b) => b.n - a.n),
    lateEdits,
    backtest: fs.existsSync(BACKTEST_REPORT_PATH) ? JSON.parse(fs.readFileSync(BACKTEST_REPORT_PATH, 'utf-8')) : null,
  };
}
