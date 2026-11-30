export type RaceStatus = '未着手' | '予想のみ' | '施行済み(レビュー未)' | '施行済み';

export interface RaceListItem {
  date: string;
  dir: string;
  venue: string;
  raceNumber: number;
  raceName: string;
  startTime: string | null;
  course: string | null;
  weather: string | null;
  trackCondition: string | null;
  headcount: number;
  hasAnalysis: boolean;
  hasResult: boolean;
  hasReview: boolean;
  status: RaceStatus;
  weightRefreshedAt: string | null;
}

export interface RaceSummaryItem {
  date: string;
  dir: string;
  venue: string;
  raceNumber: number;
  raceName: string;
  profitYen: number | null;
  recoveryRatePercent: number | null;
  betsMarkdown: string | null;
}

export interface PastRace {
  順番: string;
  着順: string;
  日付場R: string;
  グレード?: string;
  レース名: string;
  条件?: string;
  頭数?: string;
  馬番?: string;
  人気?: string;
  コース?: string;
  回り?: string;
  馬場?: string;
  タイム?: string;
  騎手?: string;
  斤量?: string;
  馬体重?: string;
  増減?: string;
  前3F?: string;
  通過順?: string;
  後3F?: string;
  ペース?: string;
  勝ち馬?: string;
  着差?: string;
  備考?: string;
}

export interface Achievement {
  条件: string;
  勝: string;
  連: string;
  複: string;
  着外: string;
}

export interface Training {
  日コース?: string;
  タイム?: string;
  脚色?: string;
  評価?: string;
}

export interface NewspaperHorse {
  枠番: string;
  馬番: string;
  馬名: string;
  馬ID?: string;
  父?: string;
  母?: string;
  母父?: string;
  調教師?: string;
  馬主?: string;
  脚質ローテ?: string;
  馬体重?: string;
  オッズ?: string;
  人気?: string;
  性齢?: string;
  騎手?: string;
  斤量?: string;
  前走データ?: PastRace[];
  実績?: Achievement[];
  調教?: Training | null;
  厩舎コメント?: string;
  厩舎評価?: string;
}

export interface RaceInfo {
  レース名: string;
  レース番号: string;
  発走時刻?: string;
  コース?: string;
  天候?: string;
  馬場?: string;
  詳細?: string;
}

export interface NewspaperData {
  レース情報: RaceInfo;
  出走馬: NewspaperHorse[];
}

export interface LapEntry {
  point: string;
  split: string;
  cumulative: string;
}

export interface ResultEntry {
  rank: string;
  horseNum: string;
  wakuNum: string;
  horseName: string;
  sexAge?: string;
  weight?: string;
  jockey?: string;
  finTime?: string;
  margin?: string;
  corner?: string;
  last3f?: string;
  odds?: string;
  popularity?: string;
  bodyWeight?: string;
  bodyWeightDiff?: string;
  trainer?: string;
  stable?: string;
}

export interface PayoutEntry {
  nums: string[];
  pays: string[];
  ninkis: string[];
}

export interface ResultData {
  raceInfo?: Record<string, unknown>;
  corners?: Record<string, string>;
  lapData?: LapEntry[];
  pace?: string;
  results: ResultEntry[];
  payouts: Record<string, PayoutEntry>;
}

export interface AnalysisMark {
  horseNumber: number | null;
  horseName: string | null;
  popularity: number | null;
  odds: number | null;
  mark: string | null;
}

export interface AnalysisBet {
  type: string | null;
  points: string[];
  unitYen: number | null;
}

export interface AnalysisMeta {
  schema: string;
  race: {
    date: string | null;
    venue: string | null;
    raceNumber: number | null;
    raceName: string | null;
    course: string | null;
    headcount: number | null;
    favoriteOdds: number | null;
  };
  favoriteJudgement: string | null;
  paceForecast: string | null;
  marks: AnalysisMark[];
  rulesApplied: string[];
  bets: AnalysisBet[];
}

export interface ReviewRuleLogRow {
  ruleId: string;
  result: string;
  note: string | null;
}

export interface ReviewMeta {
  schema: string;
  race: {
    date: string | null;
    venue: string | null;
    raceNumber: number | null;
    raceName: string | null;
  };
  pace: { forecast: string | null; actual: string | null };
  result: { top3: number[] };
  rulesLog: ReviewRuleLogRow[];
  bets: {
    totalStakeYen: number | null;
    totalPayoutYen: number | null;
    profitYen: number | null;
    recoveryRatePercent: number | null;
  };
}

export interface EvaluationHorse {
  horseNumber: number;
  horseName: string | null;
  rank: string | null;
  confidence: string | null;
  scores: Record<string, string>;
}

export interface EvaluationMeta {
  schema: string;
  evaluatedAt: string | null;
  horses: EvaluationHorse[];
}

export interface RaceDetail {
  date: string;
  dir: string;
  venue: string;
  raceNumber: number;
  raceName: string;
  status: RaceStatus;
  newspaper: NewspaperData | null;
  shutuba: NewspaperData | null;
  result: ResultData | null;
  evaluationMd: string | null;
  analysisMd: string | null;
  reviewMd: string | null;
  evaluationMeta: EvaluationMeta | null;
  analysisMeta: AnalysisMeta | null;
  reviewMeta: ReviewMeta | null;
  weightRefreshedAt: string | null;
}

export interface RulesLogResponse {
  content: string;
}

export interface RuleStatItem {
  ruleId: string;
  okCount: number;
  ngCount: number;
  warnCount: number;
}

export interface OddsScatterPoint {
  date: string;
  dir: string;
  venue: string;
  raceNumber: number;
  horseNumber: number;
  horseName: string | null;
  popularity: number;
  odds: number;
  mark: string | null;
  resultRank: number | null;
}

export interface CourseStatItem {
  course: string;
  raceCount: number;
  profitYen: number;
  knownProfitCount: number;
}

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

export interface BacktestPopularityRow {
  popularity: number;
  n: number;
  winRate: number;
  placeRate: number;
  winRoi: number;
  placeRoi: number;
}

export type BacktestVerdict = '支持' | '逆効果' | '差なし' | 'サンプル不足';

export interface BacktestConditionResult {
  id: string;
  label: string;
  rules: string[];
  expect: 'buy' | 'fade';
  n: number;
  avgPopularity?: number;
  winRate?: number;
  placeRate?: number;
  expPlaceRate?: number;
  winRoi?: number;
  winRoiCi?: [number, number];
  expWinRoi?: number;
  placeRoi?: number;
  placeRoiCi?: [number, number];
  expPlaceRoi?: number;
  winEdge?: number;
  placeEdge?: number;
  verdict?: BacktestVerdict;
}

export interface BacktestReport {
  generatedAt: string;
  period: { from: string | null; to: string | null };
  raceCount: number;
  horseCount: number;
  minSample: number;
  popularityBaseline: BacktestPopularityRow[];
  conditions: BacktestConditionResult[];
}

export interface PerformanceStats {
  betting: BettingStats;
  byMark: (HorseRateStat & { mark: string })[];
  byPopBand: (HorseRateStat & { band: string; fadedInTop3: number })[];
  byRule: (HorseRateStat & { ruleId: string })[];
  lateEdits: RaceRef[];
  backtest: BacktestReport | null;
}
