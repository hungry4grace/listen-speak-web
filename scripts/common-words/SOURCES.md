# 常用字 1000：字表來源與授權

`src/content/commonWords.js` 是「常用字」字卡遊戲的中英詞庫，由 `scripts/build-common-words.mjs` 產生，不要手改。

## 來源

- **HSK 3.0 詞彙（2025 大綱）第 1–3 級，共 1000 個詞**（300 + 200 + 500）。
- 資料集：[itsyujay/hsk3-vocabulary](https://github.com/itsyujay/hsk3-vocabulary)，版本 **v2026.11.7**（"HSK 3.0 vocabulary 2026.11.7"），下載自 `https://hanzidrill.com/downloads/hsk3_level_{1,2,3}.json`，取用日期 2026-12-13。
- **授權：CC BY 4.0**（資料）；字表的詞、拼音、詞性、等級出自中外語言交流合作中心《中文水平考试 HSK 考试大纲》。CC BY 4.0 要求姓名標示，所以遊戲畫面要列出處（「字表：HSK 3.0 詞彙（第 1–3 級）· itsyujay/hsk3-vocabulary · CC BY 4.0」）。

## 本專案做的修改（CC BY 要求註明）

`hsk3-l1-3.src.json` 是原資料集的節錄：只留 `id, no, level, hanzi, traditional, pinyin, en` 七個欄位（例句、音檔網址、其他都沒帶）。產生器再做：

1. 簡體 → 台灣習慣的繁體（opencc-js `cn → twp`），少數詞由腳本裡的 `TAIWAN_WORDS` 指定。
2. 字表的多個英文意思裡，挑第一個「像一個詞」的當牌面（最長 20 個字元、最多 3 個字）；挑不出來或跟別的詞重複的，由腳本裡的 `EN_OVERRIDES` 指定。
3. 同一個中文字形只留一張牌；全部詞的英文不重複。

## 重新產生

```bash
node scripts/build-common-words.mjs
```

字表改版時：把新的各級 JSON 節錄成 `hsk3-l1-3.src.json`（同樣七個欄位，依 level、no 排序），更新上面的版本與日期，再跑一次。
