# データ取得ツール（tools/ 配下の作業時に適用）

netkeibaからのデータ取得まわりの構成・注意点。`/fetch`スキルや取得スクリプトを触る際に適用する。

## `tools/playwright/` — AIエージェントによる自動取得（主経路）
- `fetch-race.mjs`：netkeibaをPlaywrightで操作し出馬表・競馬新聞・レース結果を取得、`races/`直下にJSON保存するCLI
  - `node fetch-race.mjs list <YYYYMMDD>`：開催日のレース一覧から`race_id`を解決
  - `node fetch-race.mjs shutuba|newspaper|result|all <race_id>`：各データを取得・保存
- `/fetch <日付> <レース名>` スキル（`.claude/skills/fetch/SKILL.md`）から呼び出す

- 調教・厩舎コメントは取得しない。無料版では一部の馬（馬番1〜3）しか表示されず、予想・評価が偏るため

## `tools/` 直下 — JSスニペット・Chrome拡張（手動フォールバック用）
- `shutuba.js`：出馬表→JSON（shutuba.html で実行）
- `newspaper.js`：競馬新聞→JSON（馬柱描画済み後に実行）
- `result.js`：レース結果→JSON（result.html で実行）
- `chrome-extension/`：上記3スクリプトをワンクリックで実行できるChrome拡張（要: `python3 tools/server.py` を起動しておく）。Playwright自動取得が失敗した場合の手動バックアップ用
- `server.py`：Chrome拡張からのデータをkeiba/races/以下に保存するローカルサーバー（ポート3500）

## `tools/evaluation/` — 馬評価の入力データ作成
- `build-input.mjs <レースディレクトリ>`：`newspaper.json`から人気・オッズ・枠番などを除いた`evaluation_input.json`を作り、直接対決・共通相手を集計する（`/evaluate`で使用）。渡す項目は許可リストで管理しているため、評価に使う項目を増やす場合はスクリプト内の`*_KEYS`に追加する

## エラー時の対応
netkeiba側のページ構造変化・タイムアウト・アクセス制限等でPlaywright取得が失敗した場合は、エラー内容をそのままユーザーに伝え、`tools/chrome-extension`（要`python3 tools/server.py`起動）による手動取得へフォールバックする。

## `data/html/` — 取得済みHTMLの一時保管

## `tools/playwright/fetch-history.mjs` / `tools/backtest/` — バックテスト
過去のJRA全レース結果を取得し、races/CLAUDE.mdのルールを数千レース規模で検証する。データは`data/backtest/`（git管理外）。
1. `node tools/playwright/fetch-history.mjs <YYYYMM> <YYYYMM>`：過去レース結果を`data/backtest/results/`へ取得（1レース約3秒、取得済みはスキップするので中断・再開可）
2. `node tools/backtest/build-dataset.mjs`：馬単位のデータセット`horses.jsonl`を作成（同じ馬の前走・2走前を結合）
3. `node tools/backtest/run.mjs`：`conditions.mjs`の各条件を検証して`report.json`を出力（webの「成績分析」ページに表示される）

## `tools/playwright/fetch-history.mjs` / `tools/backtest/` — バックテスト
過去のJRA全レース結果を取得し、races/CLAUDE.mdのルールを数千レース規模で検証する。データは`data/backtest/`（git管理外）。
1. `node tools/playwright/fetch-history.mjs <YYYYMM> <YYYYMM>`：過去レース結果を`data/backtest/results/`へ取得（JS無効・HTMLのみで1レース約2秒。取得済みはスキップするので中断・再開可）
2. `node tools/backtest/build-dataset.mjs`：馬単位のデータセット`horses.jsonl`を作成（同じ馬の前走・2走前を結合）
3. `node tools/backtest/run.mjs`：`conditions.mjs`の各条件を検証して`report.json`を出力（webの「成績分析」ページに表示される）
