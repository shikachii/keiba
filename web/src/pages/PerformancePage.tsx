import { Link } from 'react-router-dom';
import { apiUrl, useApi } from '../api/client.ts';
import type {
  BacktestConditionResult,
  BacktestReport,
  BacktestVerdict,
  HorseRateStat,
  PerformanceStats,
  RaceRef,
} from '../api/types.ts';
import { Spinner, ErrorBox } from '../components/Spinner.tsx';
import { BackLink } from '../components/BackLink.tsx';

// 成績を判断に使える最低ライン。これ未満は「傾向を見るだけ」と明示する
const MIN_RACES_FOR_JUDGEMENT = 100;

function pct(v: number | null | undefined, digits = 1): string {
  return v === null || v === undefined ? '-' : `${(v * 100).toFixed(digits)}%`;
}

function ci(range: [number, number] | null | undefined): string {
  return range ? `${pct(range[0], 0)}〜${pct(range[1], 0)}` : '-';
}

function signedPt(v: number | null | undefined): string {
  if (v === null || v === undefined) return '-';
  return `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}pt`;
}

function formatDate(date: string | null): string {
  return date ? `${date.slice(0, 4)}/${date.slice(4, 6)}/${date.slice(6, 8)}` : '-';
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="kpi-tile">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {sub && <div className="kpi-sub">{sub}</div>}
    </div>
  );
}

function RaceRefList({ races }: { races: RaceRef[] }) {
  return (
    <ul className="race-ref-list">
      {races.map((r) => (
        <li key={`${r.date}/${r.dir}`}>
          <Link to={`/races/${r.date}/${encodeURIComponent(r.dir)}`}>
            {formatDate(r.date)} {r.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function RateColumnsHead() {
  return (
    <>
      <th>頭数</th>
      <th>平均人気</th>
      <th>勝率</th>
      <th>複勝率</th>
      <th>複勝率95%CI</th>
      <th>単回収</th>
      <th>複回収</th>
    </>
  );
}

function RateColumns({ s }: { s: HorseRateStat }) {
  return (
    <>
      <td className="num">{s.n}</td>
      <td className="num">{s.avgPopularity?.toFixed(1) ?? '-'}</td>
      <td className="num">{pct(s.winRate)}</td>
      <td className="num">{pct(s.placeRate)}</td>
      <td className="num muted">{ci(s.placeRateCi)}</td>
      <td className="num">{pct(s.winRoi, 0)}</td>
      <td className="num">{pct(s.placeRoi, 0)}</td>
    </>
  );
}

const VERDICT_CLASS: Record<BacktestVerdict, string> = {
  支持: 'profit-positive',
  逆効果: 'profit-negative',
  差なし: 'profit-neutral',
  サンプル不足: 'profit-unknown',
};
const VERDICT_ICON: Record<BacktestVerdict, string> = {
  支持: '✓',
  逆効果: '✕',
  差なし: '＝',
  サンプル不足: '…',
};

function VerdictBadge({ verdict }: { verdict: BacktestVerdict | undefined }) {
  if (!verdict) return <span className="muted">-</span>;
  return (
    <span className={`profit-badge ${VERDICT_CLASS[verdict]}`}>
      {VERDICT_ICON[verdict]} {verdict}
    </span>
  );
}

function BacktestConditionRow({ c }: { c: BacktestConditionResult }) {
  return (
    <tr>
      <td>
        <div className="cond-label">{c.label}</div>
        <div className="muted small">
          {c.rules.length > 0 ? c.rules.join(' / ') : c.id}・{c.expect === 'buy' ? '買い材料' : '消し材料'}
        </div>
      </td>
      <td>
        <VerdictBadge verdict={c.verdict} />
      </td>
      <td className="num">{c.n}</td>
      <td className="num">{c.avgPopularity?.toFixed(1) ?? '-'}</td>
      <td className="num">
        {pct(c.placeRate)}
        <div className="muted small">期待 {pct(c.expPlaceRate)}</div>
      </td>
      <td className="num">
        {pct(c.placeRoi, 0)}
        <div className="muted small">{ci(c.placeRoiCi)}</div>
      </td>
      <td className="num">{pct(c.expPlaceRoi, 0)}</td>
      <td className="num">{signedPt(c.placeEdge)}</td>
      <td className="num">
        {pct(c.winRoi, 0)}
        <div className="muted small">{signedPt(c.winEdge)}</div>
      </td>
    </tr>
  );
}

function BacktestSection({ report }: { report: BacktestReport | null }) {
  if (!report) {
    return (
      <p className="empty-note">
        バックテスト結果がありません。tools/playwright/fetch-history.mjs → tools/backtest/build-dataset.mjs →
        tools/backtest/run.mjs の順に実行すると表示されます。
      </p>
    );
  }
  return (
    <>
      <p className="chart-note">
        {formatDate(report.period.from)}〜{formatDate(report.period.to)}・{report.raceCount.toLocaleString()}レース・
        {report.horseCount.toLocaleString()}頭（平地のみ）。条件に当てはまる馬を単勝・複勝100円ずつ買い続けた場合の成績。
        <br />
        「期待」は同じ人気の馬全体の成績（人気補正ベースライン）。人気薄ほど回収率が下がる偏りを除くため、生の回収率ではなく
        edge（実績 − 期待）で判断する。判定は複勝回収率の95%信頼区間が期待値を外れたかどうか（{report.minSample}頭未満はサンプル不足）。
      </p>
      <div className="table-scroll">
        <table className="race-list-table perf-table">
          <thead>
            <tr>
              <th>条件</th>
              <th>判定</th>
              <th>頭数</th>
              <th>平均人気</th>
              <th>複勝率</th>
              <th>複回収（95%CI）</th>
              <th>期待複回収</th>
              <th>複edge</th>
              <th>単回収（edge）</th>
            </tr>
          </thead>
          <tbody>
            {report.conditions.map((c) => (
              <BacktestConditionRow key={c.id} c={c} />
            ))}
          </tbody>
        </table>
      </div>

      <details className="perf-details">
        <summary>人気別ベースライン</summary>
        <div className="table-scroll">
          <table className="race-list-table perf-table">
            <thead>
              <tr>
                <th>人気</th>
                <th>頭数</th>
                <th>勝率</th>
                <th>複勝率</th>
                <th>単回収</th>
                <th>複回収</th>
              </tr>
            </thead>
            <tbody>
              {report.popularityBaseline.map((b) => (
                <tr key={b.popularity}>
                  <td>{b.popularity}番人気</td>
                  <td className="num">{b.n.toLocaleString()}</td>
                  <td className="num">{pct(b.winRate)}</td>
                  <td className="num">{pct(b.placeRate)}</td>
                  <td className="num">{pct(b.winRoi, 0)}</td>
                  <td className="num">{pct(b.placeRoi, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

export function PerformancePage() {
  const { data, loading, error } = useApi<PerformanceStats>(apiUrl('performance.json'));

  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error} />;
  if (!data) return null;

  const { betting, byMark, byPopBand, byRule, lateEdits, backtest } = data;

  return (
    <div>
      <header className="page-header">
        <BackLink label="← 一覧に戻る" />
      </header>
      <h1>成績分析</h1>

      <h2>買い目の収支</h2>
      <p className="chart-note">analysis.md の frontmatter（bets）と result.json の払戻から自動計算。</p>
      <div className="kpi-grid">
        <Kpi
          label="買い目記録レース"
          value={`${betting.betRaceCount}`}
          sub={`分析${betting.analyzedRaceCount}件中・見送り${betting.skippedRaceCount}件`}
        />
        <Kpi label="的中率" value={pct(betting.hitRate)} sub={`95%CI ${ci(betting.hitRateCi)}`} />
        <Kpi
          label="回収率"
          value={pct(betting.roi)}
          sub={`${betting.payoutYen.toLocaleString()}円 / ${betting.stakeYen.toLocaleString()}円`}
        />
        <Kpi
          label="最大配当を除く回収率"
          value={pct(betting.roiExcludingMax)}
          sub={betting.maxPayout ? `除外: ${betting.maxPayout.label} ${betting.maxPayout.payoutYen.toLocaleString()}円` : undefined}
        />
      </div>
      {betting.betRaceCount < MIN_RACES_FOR_JUDGEMENT && (
        <p className="perf-warning">
          ⚠️ 買い目記録は{betting.betRaceCount}レースのみ。回収率の良し悪しを判断するには最低{MIN_RACES_FOR_JUDGEMENT}
          レース程度が必要です（的中率の95%信頼区間が {ci(betting.hitRateCi)} と広いのはそのため）。
        </p>
      )}

      {(betting.missingBets.length > 0 || lateEdits.length > 0) && (
        <>
          <h2>データ品質</h2>
          {betting.missingBets.length > 0 && (
            <details className="perf-details">
              <summary>
                ⚠️ 買い目が frontmatter に未記録: {betting.missingBets.length}レース（収支集計から除外）
              </summary>
              <RaceRefList races={betting.missingBets} />
            </details>
          )}
          {lateEdits.length > 0 && (
            <details className="perf-details">
              <summary>⚠️ 発走時刻より後に analysis.md が更新された疑い: {lateEdits.length}レース</summary>
              <p className="chart-note">結果を見てからの書き換えは成績を実力以上に見せてしまうため、予想は発走前に確定させる。</p>
              <RaceRefList races={lateEdits} />
            </details>
          )}
        </>
      )}

      <h2>印別の成績</h2>
      <p className="chart-note">
        各印の馬を単勝・複勝100円ずつ買った場合（買い目とは独立した「印の精度」）。✕の複勝率が高いほど消し判定が機能していない。
      </p>
      <div className="table-scroll">
        <table className="race-list-table perf-table">
          <thead>
            <tr>
              <th>印</th>
              <RateColumnsHead />
            </tr>
          </thead>
          <tbody>
            {byMark.map((s) => (
              <tr key={s.mark}>
                <td>{s.mark}</td>
                <RateColumns s={s} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>人気帯別の成績</h2>
      <div className="table-scroll">
        <table className="race-list-table perf-table">
          <thead>
            <tr>
              <th>人気帯</th>
              <RateColumnsHead />
              <th>✕なのに3着内</th>
            </tr>
          </thead>
          <tbody>
            {byPopBand.map((s) => (
              <tr key={s.band}>
                <td>{s.band}</td>
                <RateColumns s={s} />
                <td className="num">{s.fadedInTop3}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>ルール別の成績（予想時の適用馬）</h2>
      {byRule.length === 0 ? (
        <p className="empty-note">
          analysis.md の marks[].rules にルールIDが記録されたレースが増えると、ここにルール別の成績が表示されます。
        </p>
      ) : (
        <div className="table-scroll">
          <table className="race-list-table perf-table">
            <thead>
              <tr>
                <th>ルール</th>
                <RateColumnsHead />
              </tr>
            </thead>
            <tbody>
              {byRule.map((s) => (
                <tr key={s.ruleId}>
                  <td>{s.ruleId}</td>
                  <RateColumns s={s} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>バックテスト（過去レースでのルール検証）</h2>
      <BacktestSection report={backtest} />
    </div>
  );
}
