import { useState } from 'react';
import type { EvaluationHorse, EvaluationMeta } from '../api/types.ts';
import { wakuStyle } from '../utils/raceColors.ts';
import { MarkdownView } from './MarkdownView.tsx';

// 観点の定義は .claude/skills/evaluate/SKILL.md に合わせる。
// D2・D4は現在は欠番だが、過去の評価には含まれるため残す
const CRITERIA: [id: string, label: string][] = [
  ['A1', '相手関係・クラス'],
  ['A2', '着差'],
  ['A3', '末脚'],
  ['A4', '追走力・位置取り'],
  ['B1', '不利・出遅れ'],
  ['B2', '展開利・不利'],
  ['B3', '斤量'],
  ['C1', '距離'],
  ['C2', 'コース'],
  ['C3', '馬場'],
  ['D1', 'ローテ'],
  ['D2', '調教'],
  ['D3', '成長・衰え'],
  ['D4', '陣営の意図'],
];

const SCORE_CLASSES: Record<string, string> = {
  '◎': 'eval-score-best',
  '○': 'eval-score-good',
  '△': 'eval-score-concern',
  '✕': 'eval-score-weak',
  不明: 'eval-score-unknown',
};

// A1→B1のように観点の分類が変わる列に区切り線を入れる
function isGroupStart(criteria: typeof CRITERIA, index: number): boolean {
  return index === 0 || criteria[index][0][0] !== criteria[index - 1][0][0];
}

function ScoreMatrix({
  horses,
  wakuByHorseNumber,
}: {
  horses: EvaluationHorse[];
  wakuByHorseNumber?: Map<string, string>;
}) {
  const [order, setOrder] = useState<'rank' | 'number'>('rank');
  const sorted = order === 'rank' ? horses : [...horses].sort((a, b) => a.horseNumber - b.horseNumber);
  const criteria = CRITERIA.filter(([id]) => horses.some((h) => id in h.scores));

  return (
    <div>
      <div className="filter-bar">
        <label>
          並び順:{' '}
          <select value={order} onChange={(e) => setOrder(e.target.value as 'rank' | 'number')}>
            <option value="rank">総合ランク順</option>
            <option value="number">馬番順</option>
          </select>
        </label>
      </div>
      <div className="table-scroll">
        <table className="evaluation-matrix">
          <thead>
            <tr>
              <th>ランク</th>
              <th>馬番</th>
              <th className="eval-name">馬名</th>
              <th>確信度</th>
              {criteria.map(([id, label], i) => (
                <th key={id} title={label} className={isGroupStart(criteria, i) ? 'eval-group-start' : undefined}>
                  {id}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((h) => (
              <tr key={h.horseNumber}>
                <td className="eval-rank">{h.rank ?? '-'}</td>
                <td style={wakuStyle(wakuByHorseNumber?.get(String(h.horseNumber)))}>{h.horseNumber}</td>
                <td className="eval-name">{h.horseName ?? '-'}</td>
                <td>{h.confidence ?? '-'}</td>
                {criteria.map(([id, label], i) => {
                  const score = h.scores[id] ?? '-';
                  const classes = [SCORE_CLASSES[score], isGroupStart(criteria, i) ? 'eval-group-start' : null]
                    .filter(Boolean)
                    .join(' ');
                  return (
                    <td key={id} title={label} className={classes}>
                      {score}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="eval-legend">{criteria.map(([id, label]) => `${id}=${label}`).join(' / ')}</p>
    </div>
  );
}

// 本文を見出し単位に分割する。先頭要素は最初の見出しより前の部分
function splitByHeading(markdown: string, marker: '##' | '###'): string[] {
  return markdown.split(new RegExp(`^(?=${marker} )`, 'm'));
}

function HorseSection({ section }: { section: string }) {
  const [heading, ...body] = section.split('\n');
  return (
    <details className="eval-horse">
      <summary>{heading.replace(/^###\s*/, '')}</summary>
      <MarkdownView content={body.join('\n')} />
    </details>
  );
}

function EvaluationBody({ content }: { content: string }) {
  return (
    <>
      {splitByHeading(content, '##')
        // 観点別一覧は上の表と同じ内容なので本文からは省く
        .filter((section) => !section.startsWith('## 観点別一覧'))
        .map((section, i) => {
          if (!section.startsWith('## 馬ごとの根拠')) return <MarkdownView key={i} content={section} />;
          const [intro, ...horses] = splitByHeading(section, '###');
          return (
            <div key={i}>
              <MarkdownView content={intro} />
              {horses.map((horse) => (
                <HorseSection key={horse.split('\n')[0]} section={horse} />
              ))}
            </div>
          );
        })}
    </>
  );
}

export function EvaluationView({
  content,
  meta,
  wakuByHorseNumber,
}: {
  content: string;
  meta: EvaluationMeta | null;
  wakuByHorseNumber?: Map<string, string>;
}) {
  return (
    <div className="evaluation-view">
      {meta ? (
        <>
          <ScoreMatrix horses={meta.horses} wakuByHorseNumber={wakuByHorseNumber} />
          <EvaluationBody content={content} />
        </>
      ) : (
        <MarkdownView content={content} />
      )}
    </div>
  );
}
