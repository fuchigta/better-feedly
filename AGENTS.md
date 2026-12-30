# AGENTS.md

Plasmo の Chrome 拡張です。閾値・上限・除外の現状値と根拠は各設定ファイルとワークフローのコメントが正で、ここには要点だけを書きます。

## テスト

- 変更後は `pnpm exec vitest run --since-last-run` で影響するテストだけを回す（Vitest 5.1 の実験的機能。Git の ref と比べるなら `vitest run --changed <ref>`）。前回の記録が無ければ全件が走る。
- フラグの前に `--` を挟まない。pnpm は `--` をそのまま vitest に渡し、vitest はその後ろのフラグを黙って無視して全件を回す（`pnpm exec vitest run -- --since-last-run` でも `pnpm test -- --since-last-run` でも同じ）。
- 終える前に `pnpm test` で全件を 1 回回す。
- テストは `tests/**/*.test.ts`、環境は happy-dom（vitest.config.mts）。fast-check の性質テストは `*.property.test.ts`。

## CI の分担

- check.yml は complexity（cccc と閾値の下げ忘れ検出）・typecheck（`tsc --noEmit`）・format（`prettier --check .`）・build（`pnpm build`）。テストは mutation.yml（`pnpm test` → `pnpm test:mutation`）が担う。zip 化（`pnpm package`）とリリースは main への push で走る release.yml だけ。
- 手元でも push 前に `pnpm exec tsc --noEmit` と `pnpm exec prettier --check .` を回す。tsc が作る `tsconfig.tsbuildinfo` は .gitignore 済み。

## 品質ゲート

いずれも実測値に合わせたラチェットで、改善して実測が下がったら閾値・上限も下げる。複雑度とミューテーションは下げ忘れを CI が落とす。重複（jscpd）の threshold は実測 0% に余裕を足した固定の歯止め（理由は jscpd.yml）で、下げ忘れ検出の対象にしていない。

- 複雑度: cccc（cccc.toml）。関数単位の実測最大値 +2 を閾値にしている。テストファイルは対象外。閾値が実測最大値 +2 を超えると `scripts/check-complexity-ratchet.mjs` が落ちる（手元では `cccc . > cccc.json && node scripts/check-complexity-ratchet.mjs cccc.json`）。
- 重複: jscpd（jscpd.yml・.jscpd.json）。行の重複率が threshold を超えたときだけ落ちる。手元では `npx --yes jscpd@5.4.3 .` のように .jscpd.json をそのまま使い、CLI の `--ignore` は渡さない（設定の ignore を置き換えて数値がずれる）。
- ミューテーション: `pnpm test:mutation`（stryker.config.mjs）の後に `node scripts/check-mutation.mjs` が見逃しを上限 `MAX_UNDETECTED` と比べ、上回っても下回っても落ちる（上限 = 実測を保つ）。等価ミュータントは上限を上げず `// Stryker disable` で除外する。
  - 手元の反復は `pnpm test:mutation:diff`（incremental。初回は全件、2 回目以降は変更分だけ再実行）。レポートには全ミュータントが揃うので check も回せるが目安で、ゲート判定の正は CI の全件（手元で確かめるなら `pnpm test:mutation` + check）。
  - incremental は変異したコードとテスト本体の変更しか見ず、依存・設定・環境、テストの共有ヘルパーやフック、同じ src の離れた行の変更の影響は見逃す。これらを変えたら `pnpm test:mutation:diff --force` で全件を回す（`pnpm test:mutation` は全件だが、incremental の保存ファイルを更新しない）。
- 依存の engines: `pnpm audit engines`（audit.yml）。`pnpm audit deprecations` は意図的にゲートにしていない（理由は audit.yml）。

## 運用

- pnpm の版は package.json の `packageManager` が正で、ワークフローは version を書かずにこれを読む。`pnpm audit engines` は pnpm 12.24.0 で入ったので 12.24.0 以降に保つ。依存ビルドの承認は pnpm-workspace.yaml の `allowBuilds`。
- `pnpm add` や pnpm の更新後は `git status` を見る。公開直後の版を入れると pnpm が minimumReleaseAge の除外を pnpm-workspace.yaml に黙って書き足すことがある。
- main への push で release.yml が日時タグの GitHub Release を作る。main に直接 push するとそのままリリースが出る。
- Dependabot（.github/dependabot.yml）は github-actions だけ。npm の依存更新はリポジトリ設定の security updates から来る。
- コミットは Conventional Commits 形式で要約を日本語にする慣習（Dependabot の `chore(deps):` / `build(deps):` は英語）。フックや CI での強制は無い。
