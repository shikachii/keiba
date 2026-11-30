// バックテストで検証する条件の定義。
// 各条件は races/CLAUDE.md のルールIDと対応させ、「その条件に当てはまる馬を単勝・複勝で
// 100円ずつ買い続けたら、同じ人気の馬全体と比べて回収率は上か下か」を検証する。
//
// - rules:  対応するルールID（なければ空配列。新しい仮説もここに追加して検証する）
// - expect: ルールの主張。'buy'＝買い材料（人気補正後の回収率がプラスになるはず）、
//           'fade'＝消し・割引材料（マイナスになるはず）
// - where:  対象馬の判定関数。h は build-dataset.mjs が出力する1頭分の行
//
// 前走情報（prev_*）が必要な条件は、データ期間の初期（前走がデータ外）の馬を自然に除外する。

const midPop = h => h.popularity >= 5 && h.popularity <= 9;
const hasPrev = h => h.prev_rank !== null && h.prev_rank !== undefined;
const targetRace = h => h.favoriteOdds >= 3 && h.headcount >= 12;
const surfaceSwitch = h => hasPrev(h) && h.prev_surface !== h.surface && h.prev_surface !== '障';
const bigGain = h => h.bodyWeightDiff !== null && h.bodyWeightDiff >= 10;
const layoff = h => h.daysSincePrev !== null && h.daysSincePrev >= 84;
// 前走が1秒未満の負け以内で、休み明けでもない
const noOtherConcern = h => h.prev_marginSec !== null && h.prev_marginSec < 1.0 && !layoff(h);
// 全出走がデータ期間内に収まる馬（2歳、または2026年の3歳）。初ダート・初芝の判定に使う
const fullHistory = h => h.age === 2 || (h.age === 3 && h.date >= '20260101');
const firstOnSurface = h => fullHistory(h) && h.careerRuns >= 1 && h.sameSurfaceRuns === 0;

export const conditions = [
  // --- ベースライン（プロジェクトの狙い方そのもの） ---
  {
    id: 'BASE-5to9',
    label: '5〜9番人気 全体',
    rules: [],
    expect: 'buy',
    where: midPop,
  },
  {
    id: 'BASE-target-5to9',
    label: '狙うレース条件（1人気3倍以上・12頭以上）× 5〜9番人気',
    rules: [],
    expect: 'buy',
    where: h => targetRace(h) && midPop(h),
  },
  {
    id: 'BASE-target-fav',
    label: '狙うレース条件 × 1番人気',
    rules: [],
    expect: 'fade',
    where: h => targetRace(h) && h.popularity === 1,
  },

  // --- 過小評価パターン（買い材料） ---
  {
    id: 'R-04/R-17',
    label: '前走6着以下 & 前走上がり3F 3位以内（5〜9人気）',
    rules: ['R-04', 'R-17'],
    expect: 'buy',
    where: h => midPop(h) && hasPrev(h) && h.prev_rank >= 6 && h.prev_last3fRank !== null && h.prev_last3fRank <= 3,
  },
  {
    id: 'R-17-top1',
    label: '前走6着以下 & 前走上がり最速（全人気）',
    rules: ['R-17'],
    expect: 'buy',
    where: h => hasPrev(h) && h.prev_rank >= 6 && h.prev_last3fRank === 1,
  },
  {
    id: 'R-01',
    label: '前走スロー & 4角後方（後ろ40%）（5〜9人気）',
    rules: ['R-01'],
    expect: 'buy',
    where: h => midPop(h) && hasPrev(h) && h.prev_pace === 'S' && h.prev_lastCornerRel !== null && h.prev_lastCornerRel > 0.6,
  },
  {
    id: 'R-02',
    label: '前走から距離200m以上変化 & 前走6着以下（5〜9人気）',
    rules: ['R-02', 'R-19'],
    expect: 'buy',
    where: h => midPop(h) && hasPrev(h) && h.prev_surface === h.surface && Math.abs(h.distance - h.prev_distance) >= 200 && h.prev_rank >= 6,
  },
  {
    id: 'R-21',
    label: '同場・同コース・同距離で勝ち鞍あり & 前走6着以下',
    rules: ['R-21'],
    expect: 'buy',
    where: h => hasPrev(h) && h.sameCourseWins > 0 && h.prev_rank >= 6,
  },
  {
    id: 'R-20',
    label: '前走4角1〜2番手（逃げ・先行）& 距離延長',
    rules: ['R-20', 'R-09a'],
    expect: 'buy',
    where: h => hasPrev(h) && h.prev_lastCornerPos !== null && h.prev_lastCornerPos <= 2 && h.distance > h.prev_distance && h.prev_surface === h.surface,
  },

  // --- 過大評価パターン（消し・割引材料） ---
  {
    id: 'R-05',
    label: '前走スローで4角3番手以内から1着（全人気）',
    rules: ['R-05'],
    expect: 'fade',
    where: h => hasPrev(h) && h.prev_rank === 1 && h.prev_pace === 'S' && h.prev_lastCornerPos !== null && h.prev_lastCornerPos <= 3,
  },
  {
    id: 'R-06/R-22',
    label: '馬体重 +10kg以上',
    rules: ['R-06', 'R-22'],
    expect: 'fade',
    where: h => h.bodyWeightDiff !== null && h.bodyWeightDiff >= 10,
  },
  {
    id: 'R-22-fav',
    label: '馬体重 ±10kg以上 × 1番人気',
    rules: ['R-22'],
    expect: 'fade',
    where: h => h.popularity === 1 && h.bodyWeightDiff !== null && Math.abs(h.bodyWeightDiff) >= 10,
  },
  {
    id: 'R-14',
    label: '馬体重 -15kg以下（牡・セン）',
    rules: ['R-14'],
    expect: 'fade',
    where: h => h.sex !== '牝' && h.bodyWeightDiff !== null && h.bodyWeightDiff <= -15,
  },
  {
    id: 'R-14-filly',
    label: '馬体重 -15kg以下（牝馬）',
    rules: ['R-14'],
    expect: 'fade',
    where: h => h.sex === '牝' && h.bodyWeightDiff !== null && h.bodyWeightDiff <= -15,
  },
  {
    id: 'R-07/R-23',
    label: '芝⇔ダート替わり',
    rules: ['R-07', 'R-23'],
    expect: 'fade',
    where: h => hasPrev(h) && h.prev_surface !== h.surface,
  },
  {
    id: 'R-23-fav',
    label: '芝⇔ダート替わり × 1番人気',
    rules: ['R-23'],
    expect: 'fade',
    where: h => h.popularity === 1 && hasPrev(h) && h.prev_surface !== h.surface,
  },
  {
    id: 'R-13',
    label: '距離 ±400m以上の変化',
    rules: ['R-13'],
    expect: 'fade',
    where: h => hasPrev(h) && h.prev_surface === h.surface && Math.abs(h.distance - h.prev_distance) >= 400,
  },
  {
    id: 'R-15',
    label: '前走・2走前とも1.0秒以上の大敗',
    rules: ['R-15'],
    expect: 'fade',
    where: h => h.prev_marginSec !== null && h.prev_marginSec >= 1.0 && h.prev2_marginSec !== null && h.prev2_marginSec >= 1.0,
  },
  {
    id: 'R-25',
    label: '騎手乗り替わり × 1番人気',
    rules: ['R-25'],
    expect: 'fade',
    where: h => h.popularity === 1 && hasPrev(h) && h.prev_jockey && h.prev_jockey !== h.jockey,
  },
  {
    id: 'LAYOFF',
    label: '休み明け（中12週以上）',
    rules: [],
    expect: 'fade',
    where: h => h.daysSincePrev !== null && h.daysSincePrev >= 84,
  },

  // --- R-07/R-23 の緩和案の検証（2026-12-01） ---
  {
    id: 'R-07-t2d',
    label: '芝→ダート替わり（全人気）',
    rules: ['R-07', 'R-23'],
    expect: 'fade',
    where: h => surfaceSwitch(h) && h.surface === 'ダ',
  },
  {
    id: 'R-07-d2t',
    label: 'ダート→芝替わり（全人気）',
    rules: ['R-07', 'R-23'],
    expect: 'fade',
    where: h => surfaceSwitch(h) && h.surface === '芝',
  },
  {
    id: 'R-07-first-dirt',
    label: '初ダート（2歳・2026年の3歳）',
    rules: ['R-07'],
    expect: 'fade',
    where: h => h.surface === 'ダ' && firstOnSurface(h),
  },
  {
    id: 'R-07-first-turf',
    label: '初芝（2歳・2026年の3歳）',
    rules: ['R-07'],
    expect: 'fade',
    where: h => h.surface === '芝' && firstOnSurface(h),
  },
  {
    id: 'R-07-only',
    label: '芝⇔ダート替わりのみ（前走1秒未満負け・休み明けでない・+10kg未満）',
    rules: ['R-07', 'R-23'],
    expect: 'fade',
    where: h => surfaceSwitch(h) && noOtherConcern(h) && h.bodyWeightDiff !== null && Math.abs(h.bodyWeightDiff) < 10,
  },
  {
    id: 'R-07-t2d-only',
    label: '芝→ダート替わりのみ（前走1秒未満負け・休み明けでない・+10kg未満）',
    rules: ['R-07', 'R-23'],
    expect: 'fade',
    where: h => surfaceSwitch(h) && h.surface === 'ダ' && noOtherConcern(h) && h.bodyWeightDiff !== null && Math.abs(h.bodyWeightDiff) < 10,
  },
  {
    id: 'R-07-d2t-only',
    label: 'ダート→芝替わりのみ（前走1秒未満負け・休み明けでない・+10kg未満）',
    rules: ['R-07', 'R-23'],
    expect: 'fade',
    where: h => surfaceSwitch(h) && h.surface === '芝' && noOtherConcern(h) && h.bodyWeightDiff !== null && Math.abs(h.bodyWeightDiff) < 10,
  },
  {
    id: 'R-07-5to9',
    label: '芝⇔ダート替わり（5〜9人気）',
    rules: ['R-07', 'R-23'],
    expect: 'fade',
    where: h => midPop(h) && surfaceSwitch(h),
  },

  // --- R-06 の緩和案の検証（2026-12-01） ---
  {
    id: 'R-06-only',
    label: '馬体重+10kg以上のみ（前走1秒未満負け・休み明けでない・同じ馬場）',
    rules: ['R-06'],
    expect: 'fade',
    where: h => bigGain(h) && noOtherConcern(h) && !surfaceSwitch(h),
  },
  {
    id: 'R-06-1to4',
    label: '馬体重+10kg以上（1〜4人気）',
    rules: ['R-06'],
    expect: 'fade',
    where: h => bigGain(h) && h.popularity <= 4,
  },
  {
    id: 'R-06-5to9',
    label: '馬体重+10kg以上（5〜9人気）',
    rules: ['R-06'],
    expect: 'fade',
    where: h => midPop(h) && bigGain(h),
  },
  {
    id: 'R-06-16',
    label: '馬体重+16kg以上',
    rules: ['R-06'],
    expect: 'fade',
    where: h => h.bodyWeightDiff !== null && h.bodyWeightDiff >= 16,
  },
  {
    id: 'R-06-layoff',
    label: '馬体重+10kg以上 × 休み明け（中12週以上）',
    rules: ['R-06'],
    expect: 'fade',
    where: h => bigGain(h) && layoff(h),
  },

  // --- コース別傾向 ---
  {
    id: 'C-01',
    label: '函館芝1200m × 前走4角1〜3番手（先行）',
    rules: ['C-01'],
    expect: 'buy',
    where: h => h.venue === '函館' && h.surface === '芝' && h.distance === 1200 && hasPrev(h) && h.prev_lastCornerPos !== null && h.prev_lastCornerPos <= 3,
  },
  {
    id: 'C-04',
    label: '小倉ダ1700m × 前走4角後方（後ろ40%）',
    rules: ['C-04'],
    expect: 'buy',
    where: h => h.venue === '小倉' && h.surface === 'ダ' && h.distance === 1700 && hasPrev(h) && h.prev_lastCornerRel !== null && h.prev_lastCornerRel > 0.6,
  },
];
