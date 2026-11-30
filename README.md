# 沈黙の立て看板（XRift アイテム）

声ゾーンを作る立て看板。使い方は [MANUAL.md](MANUAL.md)、設計は [design/blueprint-v2.md](design/blueprint-v2.md)。

## 作り方

| コマンド | すること |
|---|---|
| `npm run dev` | 開発ページ（127.0.0.1:5346） |
| `npm run build` | 本番ビルド（`--mode item`、そのあと `scripts/prune-dist.mjs` が使われないチャンクを消す） |
| `npm run test:rules` | ミュートの規則・範囲の段・筆談の整え方の確かめ（node だけで動く） |
| `npm run blueprint` | `design/layout.json`・`words.json` から設計図を描く |
| `npm run font` | `design/words.json` と `src/` の字だけに削ったフォントを `public/sk-font.woff2` に作る（言葉を変えたら回す） |
| `npm run atlas` | `design/icons/` の絵を `public/sk-icons.png` にまとめる |
| `node scripts/shot.mjs` | GPU 付きの Chrome で決まった構図を撮る（`output/shot/`） |
| `node scripts/thumb.mjs` | サムネイルを撮る |

- 寸法の正本は `design/layout.json`、言葉の正本は `design/words.json`。コードと設計図の両方がここを読む
- 絵は Codex（`codex exec`）で背景透過に生成し、`scripts/icon-cutout.py` でそろえた。元は `design/icons-raw/`
- フォントは Noto Sans JP（SIL Open Font License 1.1、Windows 同梱の可変フォントを太さ 700 に固定して削ったもの）

## 公式の仕様との照合

- 照合した版：`@xrift/world-components` 0.72.0（2026-11-30、xrift-world-components `27ac0b0`）
- 0.47 からの差：この看板が使う `Interactable`・`useInstanceState`・`useUsers`・`useVoiceVolumeOverride` は変わっていない。新しく使うのは `useItem`（0.49、置き場所 ID と置いた人）・`usePlacementState`・`TextInput`・`useInstanceEvent`
- 本体に頼っていること（SDK の約束ではない）：
  - 本体のチャットの読み上げは、相手の声の上書き音量をそのまま使う（0 なら読まない）。app.xrift.net の公開 JS で確認（2026-11-30）
  - 複数は置けない（`config.singlePlace: true`）。v2 を一度 `false` で上げたら複数置けたとユーザーが確認したので、本体はこの値を読んでいる（2026-11-30）。1 部屋 1 台か 1 人 1 台かは未確認。`src/zones.ts` のまとめ役は、もし 2 台並んでも上書きを取り合わないための保険
- 本番で確かめること：声が止まる・戻る（2 人以上）／止めた人のチャットの読み上げが止まる／筆談の読み上げがボイスチャット中でも聞こえる／鍵（placedBy）／VR で操作盤が押せるか
