# めとあたまのゲームパーク

子どもも大人も、目と頭を使って遊べる無料Webゲームサイトです。

## 重要な開発資料

新しいゲームの追加や公開対応を始める前に、必ず次の文書を確認してください。

- [SEO・ゲーム公開仕様](docs/SEO_AND_GAME_PUBLISHING_SPEC.md)
- [新ゲーム追加チェックリスト](docs/NEW_GAME_CHECKLIST.md)
- [ゲーム開発共通仕様](GAME_DEVELOPMENT_GUIDE.md)

ゲーム情報の正本は [`data/games.json`](data/games.json) です。更新後は次を実行します。

```powershell
python scripts/build-home-thumbnails.py
powershell -ExecutionPolicy Bypass -File scripts/build-site.ps1
powershell -ExecutionPolicy Bypass -File scripts/check-seo.ps1
```

一覧用画像の生成には Python と Pillow が必要です。`build-home-thumbnails.py` は公開ゲームの `titleImage` から、`assets/home/quick/` に320×200ピクセル以内の軽量WebP画像を生成します。ゲーム追加・タイトル画像更新時に実行してください。`build-site.ps1` が画像の内容に応じたキャッシュ更新用URLを `quickImage` として生成データへ付加します。大きいカードやゲーム本体の画像は元の画質を保ちます。

## 資格資料について

`資格/` は公開用フォルダではありません。認定証原本、登録情報の元ファイル、個人情報、利用条件資料などを公開リポジトリへアップロードしないでください。規約上の表示に必要で公開を承認した登録番号・有効期限は `data/qualification.json` で管理し、正式商標マーク1点だけを `assets/qualification/` へ公開します。公開マークは設定済みのSHA-256で検証するため、非公開の元フォルダがない環境でも改変を検出できます。

現在は資格表示を有効にしており、トップ、about、`vision-training/` に同一設定から正式表示を生成します。各ゲームはビジョントレーニング®として分類・提供しません。

## 作業データの保存と公開担当

公開・アップロード・デプロイはユーザー本人が行います。アシスタントは、このリポジトリ内の修正・更新と動作確認を担当します。

作業用データは、リポジトリと同じ階層の `../vision-game-work/` に保存します。現在の保存先は `D:\Github\vision-game-work` です。用途の説明は保存先の `README.txt` に記載しています。

- `screenshots/`: 動作確認のスクリーンショット、確認用プレビュー
- `logs/`: 検証ログ、テスト結果、調査メモ
- `backups/`: 修正前の控え、退避したファイル
- `drafts/`: 未採用素材、生成途中の画像、試作品
- `tools/`: 一時的な検証スクリプト、作業専用ツール

各保存先では `YYYY-MM-DD_ゲーム名_作業内容/` の形式で作業ごとに整理します。退避したファイルには元のパスと退避理由を記録します。

リポジトリには、公開に使うファイルと、継続的な開発・再生成・検証に必要なコード・設定・資料を残します。既存ファイルの整理前には参照関係を確認し、ファイル名だけで不要と判断しません。作業用フォルダは公開対象に含めません。
