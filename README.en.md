# danoniplus-plugins

A collection of custom JS and skins for [Dancing☆Onigiri (CW Edition)](https://github.com/cwtickle/danoniplus).

日本語: [README.md](./README.md)

## Custom JS list

Each custom JS lives in its own folder named after its purpose. See the "Wiki" link in the list for setup instructions and options.

<!-- The table below is updated automatically. Do not edit inside the CUSTOM-JS-LIST markers by hand. -->
<!-- CUSTOM-JS-LIST:START -->
| Name | Type | Summary | Supported versions | Author | Latest version | Details |
|---|---|---|---|---|---|---|
| [_launcher](./_launcher) | 基盤, js | カスタムJSの設定とボタンを、1 つの画面にまとめる基盤です。対応したカスタムJSは、設定を「宣言」（データ）として書いておくだけで、遊ぶ人がランチャーの画面から設定を変えられます。 | v27.8.1 以降 | [@kwbredda3](https://github.com/kwbredda3) | [2026-11-24](https://github.com/cwtickle/danoniplus-plugins/releases/tag/2026-11-24) ([ZIP](https://github.com/cwtickle/danoniplus-plugins/releases/download/2026-11-24/_launcher-2026-11-24.zip)) | [Wiki](https://github.com/cwtickle/danoniplus-plugins/wiki/launcher) |
| [chart-roll](./chart-roll) | js | 設定画面の「譜面の詳細」（i）にある MiniMap を、画面いっぱいの大きさで見られるようにします。BPM と拍の位置を譜面のノートから推定して小節線・拍の線を引き、ノートを拍のどこにあるかで色分けします。 | v50.5.4 以降（譜面の詳細に MiniMap のある本体） | [@kwbredda3](https://github.com/kwbredda3) | [2026-12-29](https://github.com/cwtickle/danoniplus-plugins/releases/tag/2026-12-29) ([ZIP](https://github.com/cwtickle/danoniplus-plugins/releases/download/2026-12-29/chart-roll-2026-12-29.zip)) | [Wiki](https://github.com/cwtickle/danoniplus-plugins/wiki/chart-roll) |
| [cover-plus](./cover-plus) | js | Hidden+ / Sudden+ / Hid&Sud+ のレーンカバーを、Ctrl + レーンのキーでつけ外しし、PgUp / PgDn で動かす幅を変えられるようにします。 | v38.2.2 以降 | [@kwbredda3](https://github.com/kwbredda3) | [2026-12-29](https://github.com/cwtickle/danoniplus-plugins/releases/tag/2026-12-29) ([ZIP](https://github.com/cwtickle/danoniplus-plugins/releases/download/2026-12-29/cover-plus-2026-12-29.zip)) | [Wiki](https://github.com/cwtickle/danoniplus-plugins/wiki/cover-plus) |
| [density-graph](./density-graph) | js | リザルトで、区間ごとのノーツ密度と判定をグラフで見られます。どのあたりで判定が崩れたかが分かります。 | v38.2.2 以降 | [@kwbredda3](https://github.com/kwbredda3) | [2026-12-29](https://github.com/cwtickle/danoniplus-plugins/releases/tag/2026-12-29) ([ZIP](https://github.com/cwtickle/danoniplus-plugins/releases/download/2026-12-29/density-graph-2026-12-29.zip)) | [Wiki](https://github.com/cwtickle/danoniplus-plugins/wiki/density-graph) |
| [instant-replay](./instant-replay) | js | いま終わったプレイを、リザルトからもう一度そのまま再生します。良いプレイが出たあとで、画面の録画を始めてから再生すれば、そのプレイの動画を残せます。 | v48.0.0 以降 | [@kwbredda3](https://github.com/kwbredda3) | [2026-12-29](https://github.com/cwtickle/danoniplus-plugins/releases/tag/2026-12-29) ([ZIP](https://github.com/cwtickle/danoniplus-plugins/releases/download/2026-12-29/instant-replay-2026-12-29.zip)) | [Wiki](https://github.com/cwtickle/danoniplus-plugins/wiki/instant-replay) |
| [lane-color](./lane-color) | js | プレイ画面のレーンの背景に、矢印の色の番号ごとに色を付けます。どのキーでも、どの向きに流れるレーンでも使えます。 | v38.2.2 以降 | [@kwbredda3](https://github.com/kwbredda3) | [2026-12-29](https://github.com/cwtickle/danoniplus-plugins/releases/tag/2026-12-29) ([ZIP](https://github.com/cwtickle/danoniplus-plugins/releases/download/2026-12-29/lane-color-2026-12-29.zip)) | [Wiki](https://github.com/cwtickle/danoniplus-plugins/wiki/lane-color) |
| [note-size](./note-size) | js | ノート（矢印・フリーズアロー）とステップゾーンの大きさを、「レーンの幅の何％」で決めます。横に長い作品をタブレットで画面いっぱいに縮めて遊ぶときに、小さく見えるノートを、ほかの作品に近い大きさにできます。 | v27.8.1 以降 | [@kwbredda3](https://github.com/kwbredda3) | [2026-12-29](https://github.com/cwtickle/danoniplus-plugins/releases/tag/2026-12-29) ([ZIP](https://github.com/cwtickle/danoniplus-plugins/releases/download/2026-12-29/note-size-2026-12-29.zip)) | [Wiki](https://github.com/cwtickle/danoniplus-plugins/wiki/note-size) |
| [page-style](./page-style) | js | 作品ページ（プレイ画面の外）の見た目を、遊びやすく変えます。ページの下に 1 画面分の余白を足し、プレイ画面を左右の中央に置き、プレイ中はプレイ画面の外を暗くします。 | v27.8.1 以降 | [@kwbredda3](https://github.com/kwbredda3) | [2026-12-29](https://github.com/cwtickle/danoniplus-plugins/releases/tag/2026-12-29) ([ZIP](https://github.com/cwtickle/danoniplus-plugins/releases/download/2026-12-29/page-style-2026-12-29.zip)) | [Wiki](https://github.com/cwtickle/danoniplus-plugins/wiki/page-style) |
| [tap-marker](./tap-marker) | js | タッチで遊んでいるとき、指が触れている所に印（マーカー）を出します。画面の録画に、どこをたたいたかが残ります。 | v27.8.1 以降 | [@kwbredda3](https://github.com/kwbredda3) | [2026-12-29](https://github.com/cwtickle/danoniplus-plugins/releases/tag/2026-12-29) ([ZIP](https://github.com/cwtickle/danoniplus-plugins/releases/download/2026-12-29/tap-marker-2026-12-29.zip)) | [Wiki](https://github.com/cwtickle/danoniplus-plugins/wiki/tap-marker) |
| [timing-graph](./timing-graph) | js | リザルトに、判定のずれ（早い・遅い）の棒グラフを出します。グラフが片側に寄っていれば、Adjustment を動かす目安になります。 | v38.2.2 以降 | [@kwbredda3](https://github.com/kwbredda3) | [2026-12-29](https://github.com/cwtickle/danoniplus-plugins/releases/tag/2026-12-29) ([ZIP](https://github.com/cwtickle/danoniplus-plugins/releases/download/2026-12-29/timing-graph-2026-12-29.zip)) | [Wiki](https://github.com/cwtickle/danoniplus-plugins/wiki/timing-graph) |
<!-- CUSTOM-JS-LIST:END -->

## Folder structure

```
<name>/          … one folder per purpose (also used as the wiki page name)
  js/            … custom JS
  skin/          … CSS / JS for skins
```

## How to add or update (Pull Request)

1. Create a folder named after the purpose, and put `js/` or `skin/` inside it with your files.
2. Use one of these PR title formats. The folder name is detected from the changed files, so you don't need to put it in the title.
   - New: `add: description`
   - Update: `update: description` / `fix: description` / `refactor: description`, etc. (anything other than `add:` and `chore:`; see the notes below for `chore:`)
3. For an `add:` PR, fill in the PR template headings (Overview / Supported Versions / Installation / Configuration / Notes / Screenshots, each written bilingually — keep the headings as they are). When merged, the wiki page and this list are created automatically.
4. For an update PR, the PR title is appended to the page's update history in the wiki, and the "Latest version" column here is refreshed (links to the release tag and the zip).

Notes:

- A single PR can change only one purpose folder.
- Shared components such as the launcher ("common" folders) are named with a leading `_` (e.g. `_launcher`). The rules for adding and updating are the same as for purpose folders (one folder per PR, same wiki page and list updates). The Type column in the list and wiki starts with "基盤" (common), and release notes mark them "基盤 / Common". The wiki page name omits the leading `_` (`launcher` for `_launcher`).
- `remove:` (deletion) is not supported yet.
- `chore:` PRs and Dependabot PRs are skipped: no validation and no wiki / README update (even if they touch a purpose folder).

## Releases

Every day at around 0:15 (JST), the previous day's merged PRs are checked automatically. A release is created only for days on which a PR that changes a purpose folder (including common folders) was merged (`chore:` PRs and Dependabot PRs excluded). The tag is the date in JST, `YYYY-MM-DD`. The release notes list that day's merged PRs per purpose, split into "Added" and "Updated". Common folders (starting with `_`) are marked "基盤 / Common".

- The tag points to the commit on main at the end of that day (24:00 JST). No matter how many PRs are merged in a day, there is one release, and tags are never moved.
- Nothing is created on days without matching PRs. PRs that only change the README or CI are not counted.
- If a run is missed, the last 7 days are caught up on the next run.
- Running "Daily release" manually in Actions creates the release for one specified date (JST).
