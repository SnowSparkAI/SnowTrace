# EYE TRACK PRO core
`npm install` → `npm run dev`(テストは `npm test`)

処理: MediaPipeで顔と目を検出 → 元解像度のROIで瞳孔推定 → 左右別の眼球角度+頭部姿勢 → Kalman Filter → 描画

制約: 学習済み視線モデル、Web Worker、較正は未実装。係数は仮値で、角度精度は未測定。MediaPipe内部の入力解像度は変更していません。

評価: `python eval/evaluate.py gaze.csv truth.csv`(正解データが必要)

## 学習済みモデル
`npm run model` で取得。MobileGaze ResNet-18(コードはMIT、学習データGaze360は非商用研究用)。重みは再配布しないでください。GitHub Pagesの自動公開には重みが含まれず、幾何推定で動きます。
顔単位の推定のため、左右の目には同じ視線方向を使います。詳細は AUDIT.md。
