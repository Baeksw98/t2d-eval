# cases/ — 케이스·모델·세트의 원본 (source of truth)

이 폴더에 원본 자료를 넣고 `python3 tools/build_cases.py` 를 실행하면, 사이트의 평가 문항 자료가 모두 다시 만들어집니다.
임상 수용성 평가(CA)의 AI 답변 화면, 가이드라인 부합도 검증(GC)의 판정 화면, 그리고 평가자에게 배정하는 Type·Part 가 여기에 포함됩니다.
사이트에 올리기만 하면 되고, **Apps Script 를 다시 붙여넣을 필요는 없습니다.**

*English: put the source documents here and run `python3 tools/build_cases.py`. It regenerates every piece of evaluation data the
site uses: CA answers, GC judgments, and the Type/Part assignment. Pushing the site is enough; no Apps Script repaste for content.*

| 경로 | 내용 |
|---|---|
| `models.json` | 모델 목록: `code`(예: `gpt`), `name`(분석용 이름), `aliases`(원본 문서에 적힌 모든 표기). **평가자에게는 절대 보이지 않음** |
| `sources/ca/*.md` | CDSS 출력 문서 (환자 기록 + 모델별 5단계 출력 JSON) — 받은 형식 그대로 |
| `sources/gc/*.md` | 채점·감사 검증 보고서 (`# E11_P051 · <모델> 채점·감사 검증 자료`) — 받은 형식 그대로 |
| `sets/<id>.json` | 케이스 세트 매니페스트: 환자 · 모델 · 원본 파일 · 세션당 건수 · Type/Part |
| `active.json` | 지금 평가자에게 배정하는 세트: `{ "set": "v2", "gc_set": "v1" }` — `set` = 임상 수용성 평가(CA)·첫 화면·QR, `gc_set` = 가이드라인 부합도 검증(GC) 화면이 쓰는 세트(없으면 `set` 과 같음) |

세트 **v1** = 2026년 11월 연구(환자 P051·P011 × 모델 deepseek·gpt)입니다. 원본·자료 버전·Type/Part 를 모두 적어 두어 **동결**했으므로
고치지 마세요. 새 케이스는 새 세트(v2, v3 …)로 추가합니다.

---

## 케이스·모델·세트 추가하기 (연구책임자용, 단계별)

### 1. 새 모델이면 `models.json` 에 추가
```json
{ "code": "claude", "name": "Claude Example 1.0", "aliases": ["Claude Example 1.0", "Claude-Example-1.0 (2026)"] }
```
- `code`: 영문 소문자로 시작하는 짧은 이름입니다. 밑줄(_)·대문자·공백은 쓰지 마세요.
  unit 키(`P051_claude`)와 응답 시트의 `Model` 열에 들어가며, 한 번 정하면 바꾸지 않습니다.
- `name`: 응답 시트의 `ModelName` 열(분석용)에 들어갑니다. 그 모델이 들어간 세트가 평가에 쓰이기 시작하면 **`name` 도 바꾸지 않습니다**
  (동결된 세트의 보관본이 바뀌게 되어 빌드가 `[frozen-changed]` 로 멈춥니다). 다른 표기는 `aliases` 에 추가하세요.
- `aliases`: 원본 문서의 제목 줄에 적힌 모델 이름을 모두 넣습니다. CA 출력 제목(`GPT 6.1 Sol P011`)과 GC 보고서 제목(`OpenAI gpt-6.1-sol`)이 다르면 둘 다 넣습니다.
  비교할 때 대소문자·공백·하이픈(-)·밑줄은 무시합니다.

### 2. 원본 파일 넣기
**CA** — `cases/sources/ca/` 에 `.md` 파일을 넣습니다. 받은 문서를 한 파일 그대로 넣어도 되고, 환자 × 모델마다 파일을 나눠도 됩니다.
제목 줄 형식만 지키면 됩니다 (`**`, `#` 는 있어도 됩니다):
```
P052 Patient Input Information          ← 환자 기록 (### 인구통계: …, ### 내원 유형: …, ### 병력 … 기존과 같은 절)
P052 Claude Example 1.0                 ← "<환자> <모델 별칭>" 다음 줄부터 출력 JSON { "phase_1": …, "combinations": [3개] }
Claude Example 1.0 P052                 ← "<모델 별칭> <환자>" 순서도 됩니다
```
환자 기록이 여러 파일에 있으면 내용이 같아야 합니다.

**CA 형식 B (v2 부터, 시험 답안 md 한 파일)** — 자동으로 알아봅니다. 제목 줄에 환자 ID(`E11_P051`)가 있고,
`## 환자 기록` 절(형식 A 와 같은 `### 인구통계` … 소절)과 모델마다 `## 모델 N. <모델 별칭>` 절이 있습니다.
모델 절 안에는 `1.1 …?` 같은 문항 줄 + 답(산문), `의뢰:` 줄, `다음 방문:` 줄, 후보 조합 3개와 처방 표
(`| 계열 | 성분 | 같은 계열 대안 | 용량 | 횟수 | 결정 | 용량 조절 | 급여 | 월 본인부담(원) |`)가 들어갑니다.

**GC** — `cases/sources/gc/` 에 채점·감사 검증 보고서를 넣습니다. 보고서 하나에 환자 × 모델 하나이며, 파일 이름은 `E11_P052_claude.md` 처럼 짓기를 권장합니다.
첫 줄은 `# E11_P052 · <모델 별칭> 채점·감사 검증 자료` 입니다(가운뎃점 `·`). AI 감사가 △/✗ 로 표시한 판정만 전문의 검증 문항이 됩니다.
보고서 형식은 기존 보고서와 같아야 합니다: 채점 항목 줄 `**Q2.1-02 제목** — 감점 기준: …`(굵게, em dash `—`), 바로 아래 판정 표
`| 단위 | 판정 | 유형 | 답 인용 | Rater 사유 | 감사 | 채점표 적용 근거 | 의사 검증 |` (8칸), 판정 `○ 충족` / `−1 감점` / `채점하지 않음`,
감사 `✓` / `△ […] …` / `✗ → 충족 …` / `✗ → 감점 …`. 한 곳이라도 다르면 그 파일:줄을 오류로 알려 줍니다(조용히 건너뛰지 않음).
형식은 세 가지이고 첫 줄로 알아봅니다(`tools/cases_lib/gc_parse.py` 머리말): ① `# E11_<PID> · <별칭> 채점·감사 검증 자료`(v1, 8칸),
② `# E11_<PID> 최종 채점 보고`(v3, 6칸), ③ **Part 문서** `# Part X: …` 안에 블록 `## 블록 n/N · E11_<PID> · CDSS <별칭>`(v4) —
채점 항목 줄 끝에 `— 출처: <가이드라인> “<원문>”`, 판정 `Met (−1)` / `Not met (0)`, 9칸
`| 단위 | 판정 | 유형 | 답 인용 | Rater reference | Rater 사유 | 감사 1 | 감사 2 | 의사 검증 |`, reference 는 `〔label〕 “인용”`.
보고서가 스스로 원문에서 찾지 못했다고 표시한 인용(`(원문에서 찾지 못함)`)은 그대로 기록됩니다(`nf`).
**어떤 판정을 전문의가 볼지**: v1 = 감사가 △/✗ 로 표시한 판정 전부, v3 = 매니페스트 `gc.items` 에 손으로 고른 판정,
v4 = `gc.sampling` 규칙으로 `python3 tools/select_gc_items.py --set v4 --write` 가 고른 판정(층화 무작위, seed 고정 — 같은 원본이면
늘 같은 결과; `tools/test_cases.py` 가 매니페스트와 도구의 결과가 같은지 확인), v5 = 같은 도구에 `phases`(Phase 3–5)·
`eligible: full_refs`·`scheme: by_audit`(층 F1 감사 1 지적 / F2 감사 1 ✓·감사 2 지적 / M / N) 규칙(`docs/GC_CONTRACT.md` "Selection of set v5").
v6(트랙 세트, `gc.parts[].kind` 가 있음) = 같은 명령이 `tools/cases_lib/select_tracks.py` 를 씁니다: Part 마다 cell(판정 Met/Not met ×
감사 ✓/△/✗, 비교 Part 는 두 Rater·두 감사의 조합) 할당을 정확히 채우고, cell 안에서는 **임상적으로 까다로운 판정부터**
(`cases/expert/gc_complexity.json` 의 환자 × 채점 항목 복잡도 1–5, 독립 2회 평정 + 판정), 블록(CDSS 답변 × 조합)마다 정확히 3개
(Part 당 36), 같은 채점 항목은 Part 당 4개까지(넘으면 벌점) — 이 조건 아래의 **정확한 최적해**를 구합니다(min-cost flow + branch-and-bound; `docs/GC_CONTRACT.md`
"Selection of set v6"). `gc.sampling.strata` = cell × 복잡도 층마다 N(후보)/n(선택) — 분석 가중치. 비교 Part 의 `left`(패턴 0 에서
자리 A 의 정체)는 cell·답변·Part 마다 반씩입니다. 가이드라인 reference 의 출처 항목(Section·권고·표)은 `cases/expert/gc_sources.json`
(독립 2회 매핑 + 판정, 원문 sha1 로 묶임 — 원문이 바뀌면 `[stale-source-map]` 오류)이 정합니다.
`gc.sampling.audit_order: "balanced"` 이면 도구가 고른 판정마다 `audit_first`(1|2, 패턴 0 에서 먼저 보이는 보고서 감사)를 모델 × 층마다
정확히 반씩 정합니다(고르는 판정은 그대로; `docs/GC_CONTRACT.md` "Audit display order"). 판정 이름은 `gc.verdict_style` 이 정합니다
(`"criterion"` = Met (−1) / Not met (0); 저장 코드는 늘 `deducted` / `met`).
v7(Part 의 `kind` 가 `audit_check`) = 같은 명령이 `tools/cases_lib/select_audit_check.py` 를 씁니다: 평가자가 CDSS 답변(화면의
「모델 A–D」)마다 처방 조합 하나를 고르고 그 조합의 판정만 보므로, **모든 답변 × 조합**마다 미리 고릅니다 — Phase 3–5 판정 중
AI 감사의 이의(△/✗) 최대 6건(판정을 바꾼 ✗ `major` 전부 → 인용 불일치가 아닌 △ `minor-content` → △ 인용 불일치 `minor-quote` 순서)
+ 감사 ✓ 2건(Rater Met (−1) 인 `met-ok` 1 · Not met (0) 인 `notmet-ok` 1). 칸 안에서는 sha256(seed|판정 id) 순서입니다.
`gc.sampling.strata` = Part × 답변 × 조합 × 칸마다 N(후보)/n(선택) — 분석 가중치이며, 가중 추정은 평가자가 고른 조합에만 해당합니다.
복잡도는 판정의 정보(`complexity` · `tier`)로만 씁니다(`docs/GC_CONTRACT.md` "Selection of set v7").
v8 = 같은 도구의 **고정 건수** 규칙(`"audit_check": {"objections": 3, "ok": 1, "total": 4}`): 답변 × 조합마다 정확히 4건 — 이의 최대 3건
(같은 심각도 순서) + ✓ 로 채움. 첫 ✓ 칸은 환자 × 모델 × 조합의 바둑판(`met-ok` / `notmet-ok` 가 Part 마다 6 / 6, 모델·환자마다 3 / 3),
이의가 3건보다 적은 조합은 ✓ 로 채웁니다(번갈아). 모든 평가자에게 같은 판정(`docs/GC_CONTRACT.md` "Selection of set v8").

**블라인딩** — 평가자 화면에 보이는 글(CA: 환자 기록·출력 전체, GC: 채점 항목·질문·AI 채점 사유·인용·감사 의견·근거·적용 근거)에
`models.json` 의 모델 이름·별칭·code 나 GC 실행 ID 가 있으면 오류(`[model-name-in-text]`, `[run-id-in-text]`)로 멈춥니다.
v7~ 에서는 감사 의견·AI 채점 사유가 가리키는 다른 판정(화면의 「조합 k 판정」 / 「Qx 판정」 창에 보이는 그 판정의 글)도 검사하고,
그 판정 자신의 파일:줄로 알려 줍니다.
원문에서 지우거나 "이 CDSS" 같은 일반 표현으로 바꾸세요. 약 이름처럼 code 로 시작하는 일반 용어(예: `alpha-glucosidase`)와
AI 회사·제품 이름(OpenAI, Claude …)은 경고(△)로만 알려 줍니다.
GC 자료가 아직 없으면 매니페스트에 `"gc": false` 로 두세요(CA 만 있는 세트). 이런 세트를 활성으로 할 때는 `active.json` 의
`gc_set` 에 GC 자료가 있는 세트(예: v1)를 적습니다. 그러지 않으면 `[active-without-gc]` 로 멈춥니다.

### 3. 세트 매니페스트 만들기 — `cases/sets/v2.json`
```json
{
  "id": "v2",
  "status": "draft",
  "title": { "ko": "가상 환자 3명 × CDSS 3종 (2027년 1월)", "en": "3 virtual patients × 3 CDSS (January 2027)" },
  "patients": ["P052", "P053", "P054"],
  "models": ["gpt", "deepseek", "claude"],
  "sources": { "ca": ["ca/2027-01_*.md"], "gc": ["gc/E11_P05[234]_*.md"] },
  "ca": { "per_session": 3, "minutes_per_unit": [10, 15], "types": "auto" },
  "gc": { "per_session": 3, "minutes_per_item": 1.2, "parts": "auto" }
}
```
- `patients` × `models` = 평가할 AI 답변(unit)입니다. unit 마다 CA 출력이 있어야 하고, `"gc": false` 가 아니면 GC 보고서도 있어야 합니다.
- `sources` 를 비우면 `cases/sources/ca/` · `gc/` 의 모든 파일을 읽습니다. 같은 환자 × 모델이 두 파일에 있으면 오류이니, 그럴 때는 sources 로 쓸 파일을 고르세요(glob 가능).
- `per_session` = 평가자 한 명이 한 세션에 보는 답변 수입니다. `"auto"` 이면 Type/Part 가 자동으로 만들어집니다(아래 「자동 배정 규칙」). 직접 쓰려면 v1.json 처럼 적습니다.
- `data_version` 을 쓰지 않으면 내용에서 자동으로 정합니다(내용이 같으면 늘 같은 값).
- 세트 ID 는 다시 쓰지 마세요. 내용을 바꾸려면 새 ID 를 쓰세요(이미 응답한 사람의 자료가 섞이지 않도록).
- **AI 감사 확인 세트(Part `kind` = `audit_check`, v7~ — `cases/sets/v7.json` 참고)** 의 `gc`:
  `parts` = Part 마다 `{"id", "kind": "audit_check", "label", "judges": {"rater": …, "audits": [감사 하나]}, "sequences"}`
  (한 세트의 Part 는 모두 `audit_check` — 다른 kind 와 섞으면 `[mixed-kinds]`, 감사가 하나가 아니면 `[bad-judge]`),
  `minutes_per_item`(판정 1건, v7 1.5)과 **`minutes_per_choice`**(조합 고르기 1회, v7 2.5 — 없으면 `[bad-minutes]`),
  `sampling` = `{"seed", "phases", "eligible", "audit_check": {"objections": 6, "ok": {"met-ok": 1, "notmet-ok": 1}}, "complexity", "tiers", "strata"}`
  (`audit_check` 를 빼면 이 값; `strata[Part][답변]["C<k>"][칸] = {"N", "n"}`, 다섯 칸 모두, N = 0 포함),
  `items[Part]` = `[{"id": "P051_claude|C1|Q3.2-02", "cell", "tier", "complexity", "why"}, …]` — `strata` 와 `items` 는
  `python3 tools/select_gc_items.py --set <세트> --write` 가 씁니다. `combo_groups` · `group` · `left` 는 쓰지 않습니다.
  예상 시간 = [round5(답변 수 × minutes_per_choice + 최소 판정 수 × minutes_per_item), round5(답변 수 × minutes_per_choice + 최대 판정 수
  × minutes_per_item)] — round5 = 가장 가까운 5의 배수(반은 올림), 판정 수는 고른 조합에 따라 다릅니다(`items_range`).
  v7 (`minutes_per_item` 1.8, 판정마다 질문 2개 — 사이트 v7.1): Part A 세션당 12–28건 → 약 30–60분, Part B 12–25건 → 약 30–55분.
- **v8~ 의 추가 항목**(`cases/sets/v8.json` 참고): `sampling.audit_check` 의 고정 건수 형식 `{"objections": 3, "ok": 1, "total": 4}`
  (`ok` = ✓ 의 최소 건수, `total` = 답변 × 조합마다 건수; 이의가 모자라면 ✓ 로 채움), `gc.verdict_style: "deduct"`(화면의 판정 이름
  감점 / 감점 없음 — 저장 코드는 그대로 `deducted` / `met`), `gc.screen: "ak8"`(v8 화면: ③ AI 감사의 자체 「감점 기준」·「인용 출처」, 감점 기준
  글머리표, 국문 번역 + 원문, 전체 답변 창, 처방 순서 신규 → 유지 → 감량 → 중단, 조합 바꾸기), `gc.expert.translations`
  (`expert/gc_translations.json` — 인용된 가이드라인 원문의 문장별 국문 번역, 원문 sha1 로 묶임; 두 번역 + 판정).
  v8: 세션당 16건(조합마다 4건 × 답변 4개) → 4 × 2.5 + 16 × 1.8 = 38.8 → Part 마다 **약 40분**(두 끝이 같으면 한 값으로 표시).

### 4. 확인 (아무 파일도 쓰지 않음)
```
python3 tools/build_cases.py --set v2 --check
```
- 맨 위에 Type/Part 구성, 세션당 건수, 예상 시간(CA: 답변당 10–15분, GC: 판정당 1.2분 — 세트의 `minutes_per_item`; `audit_check` Part 는
  조합 고르기 시간을 더하고 판정 수를 범위로 보임, 예: `판정 62건 (조합 선택에 따라 세션당 12–28건) · 약 30–60분`)이 나옵니다.
- `검증 결과` 에 `✗ 오류` 가 있으면 고친 뒤 다시 실행합니다. 각 줄에 파일:줄 번호, 이유, 고치는 방법(→)이 있습니다.
  `△ 확인` 은 경고입니다(예: 검증할 판정이 없는 답변은 GC Part 에서 빠짐).

### 5. 만들기 (활성 세트는 그대로)
```
python3 tools/build_cases.py
```
- 모든 세트의 보관본을 씁니다: `data/sets/v2/…` 와 `gc/data/sets/v2.json` 등. 사이트 첫 화면이 쓰는 활성 세트는 바뀌지 않습니다.
- 로컬에서 미리 보려면 잠시 `active.json` 을 v2 로 바꾸고 다시 빌드합니다.
  그다음 `node tools/mock_gas_server.js 8787` 을 실행하고 `http://localhost:8787/ca/?test=1` 과 `/gc/?test=1` 을 열어 봅니다.
  계속 진행하지 않을 거면 v1 로 되돌리고 다시 빌드하세요.

### 6. 평가자에게 배정할 세트 바꾸기
1. `cases/active.json` → `{ "set": "v2" }`
2. `python3 tools/build_cases.py` (활성 파일 `data/cases.js` · `data/design.js` · `gc/data/gc_items.js` 와 `gas/GcCode.gs` 의 내장 사본이 바뀜)
3. 테스트: `python3 tools/test_cases.py`, `node tools/test_summary.js`, `node tools/test_gc.js`
   (활성 세트를 따라가며 검사합니다. GC 백엔드의 프로토콜·요약 검사는 v1 보관본으로 계속 돌고, v1 보관본이 그대로인지도 확인합니다.)
   가능하면 `node tools/mock_gas_server.js 8787` 을 띄우고 `node tools/test_site.js http://localhost:8787`, `node tools/e2e.js http://localhost:8787/ shots mobile`,
   `node tools/e2e_gc.js http://localhost:8787 shots-gc` 도 실행합니다(화면에 모델 이름이 보이지 않는지, payload 의 set_id 가 새 세트인지 확인).
4. **QR 안내 카드·포스터 다시 만들기** — 세션당 건수·예상 시간·Type/Part 가 바뀌었으면, 미리 만들어 둔 `qr/*-card.png` 와 `qr/*-poster-a4.pdf`
   에 이전 세트의 건수·시간이 그대로 적혀 있습니다. `node tools/mock_gas_server.js 8787` 을 띄운 채 `node tools/render_qr_assets.js` 를 실행하고
   바뀐 `qr/*-card.png` · `qr/*-poster-a4.pdf` 를 함께 커밋합니다. (`qr/select.*` 는 인쇄된 QR 이라 다시 만들지 않습니다.)
5. 커밋·push → GitHub Pages 에 반영되면 끝입니다.
6. 평가가 시작되면 그 세트를 **동결**합니다: 매니페스트에 `"status": "frozen"` 을 쓰고, v1.json 처럼 지금 만들어진 `data_version`
   (`data/sets/v2/design.js` 의 `data_version` · `gc_data_version`)과 Type/Part(`ca.types`, `gc.parts` 의 sequences)를 그대로 적어 둡니다.
   그러면 나중에 생성기·파서·`models.json` 이 바뀌어도 그 세트의 Type 이나 문항이 진행 중에 바뀌지 않으며, 바뀌게 되면 빌드가
   `[frozen-changed]` 로 멈춥니다(아무 파일도 쓰지 않음). 정말 바꿔야 하면 새 세트 ID 를 쓰세요(`--allow-frozen-change` 는 연구책임자 확인 후에만).
- **Apps Script 는 다시 붙여넣지 않습니다.** GC 백엔드는 세트 자료를 사이트(`gc/data/sets/<세트>.json`, 활성 세트는 `index.json`)에서 10분마다 읽습니다.
  CA 백엔드에는 케이스 자료가 없습니다.
- 이미 시작한 평가자는 시작한 세트로 끝까지 진행합니다(보관본 `data/sets/<세트>/` 를 읽음). 그래서 **보관본 파일은 지우지 마세요.**
- 분석: CA 요약은 기본으로 완료 케이스가 가장 많은 세트 하나를 분석합니다. 스크립트 속성 `SUMMARY_SET` 에 세트 ID 를 넣으면 그 세트, `all` 을 넣으면 모든 세트를 함께 분석합니다.
  GC 요약은 세트별로 집계합니다.

### Apps Script 를 다시 붙여넣어야 하는 경우 (드뭄)
- 백엔드 코드(`gas/src/*.gs`, `gas/gc/*.gs`)를 고쳤을 때
- 이번 단계의 첫 배포 한 번: CA `ca-backend-v6`(UiLang·SetId 열, 모델 자동 인식), GC `gc-backend-v4`(사이트에서 세트 읽기 — 새 권한 「외부 서비스에 연결」)
- AI 감사가 둘인 세트(v4~)를 GC 에 처음 쓸 때 한 번: GC `gc-backend-v6`(질문 3 · 감사 2 · 층화 표본 열, 요약 [4-8]–[4-12]). v5 그대로면 질문 3 답은 `GC_Raw` 에만 남습니다.
- 트랙 세트(v6~: AI Rater·AI Audit 비교 검증)를 GC 에 처음 쓸 때 한 번: GC `gc-backend-v8`(v6·v7 포함; 새 시트 `GC_Pilot`·`GC_PilotSummary`,
  `GC_Sessions.Kind`). **붙여 넣고 `setup()` → 새 버전 배포 → 웹 앱 GET 으로 `gc-backend-v8` 확인 → 그다음에 `gc_set` 을 v6 으로.** 순서가 바뀌면
  비교 검증 답이 본평가 시트(`GC_Judgments`)에 섞여 들어갑니다.
- AI 감사 확인 세트(v7~: 모델마다 조합 고르기)를 GC 에 처음 쓸 때 한 번: GC `gc-backend-v9.3`(= v9 + 요약 규칙 + 받은 요청 기록 규칙 + 두 질문 문항; 새 시트 `GC_Choices`, `GC_Sessions` 의
  `Choices`·`ChoicesN`·`RestartOf`, `GC_Judgments` 의 `Kind`·`VerdictSource`, 요약 [7-1]–[7-6], 모든 응답에 `backend`; v9.1: 「처음부터 다시 하기」의
  대체는 같은 전문의일 때만, [0] 의 기기 수 = DeviceId 수; v9.2: [1] 참여율은 대체된 세션을 빼고 셈, 다시 받은 같은 응답(msg_id)은
  GC_Raw 에 한 번만; v9.3: 사이트 v7.1 의 두 질문 — 질문 1 RaterAgree … · 질문 2 AuditAgree …, 전문의 판정 = 질문 1, VerdictSource q1,
  [7-3]–[7-5] 에 질문 1 열).
  **붙여 넣고 `setup()` → [배포 관리] → 지금 쓰는 배포의 ✏️ → '새 버전'(새 배포가 아님 — 웹 앱 URL 유지) → 웹 앱 GET 으로
  `2026-12-07.gc-backend-v9.3` 확인 → 그다음에 `gc_set` 을 v7 로.** 순서가 바뀌면 사이트가 v7 의 답을 보낸 것으로 치지 않고 평가자 기기에 남겨 두었다가 v9.3 이 배포된
  뒤 다시 보냅니다(응답 지연).
- 조합을 고른 뒤에도 바꿀 수 있는 세트(v8~)를 GC 에 처음 쓸 때 한 번: GC `gc-backend-v9.4`(= v9.3 + `GC_Sessions` 의 완료 수·동의 수를
  지금 고른 조합의 판정으로만 셈, 바꾸기 전 조합의 판정 수는 맨 오른쪽에 붙는 새 열 `ItemsSwitched`(`RestartOf` 다음 — 시트에 이미 있는 `Eval_*`·`End_*` 열 뒤에 붙으므로 열 번호가 아니라 머리글 이름으로 찾으세요); 요약 [7-2]–[7-6] 은 v7·v8 판정이 함께 있으면 세트별로 나눔). v9.3 이 이미 붙어 있으면 v9.4 하나만 붙여 넣으면 됩니다:
  **전체 바꾸기 → 저장 → `setup()` → [배포 관리] → 지금 쓰는 배포의 ✏️ → '새 버전' → 웹 앱 GET 으로 `2026-12-07.gc-backend-v9.4` 확인.**
  v9.3 그대로면 조합을 바꾼 세션의 `GC_Sessions` 완료 수에 바꾸기 전 조합의 판정이 더해지고, v7·v8 판정이 함께 있을 때 요약 [7-2]–[7-6] 이
  세트를 섞어 세며, 조합만 바꾼 뒤에는 요약이 다시 만들어지지 않습니다 — v9.4 를 붙여 넣으세요.
- 판정을 AI 채점·감사 판정이 갈린 곳 전부 + 일치한 곳 일부로 고르는 세트(v9~)를 GC 에 처음 쓸 때 한 번: GC `gc-backend-v9.5`(= v9.4 + 요약
  [7-2]–[7-6] 의 v9 cell — ✗ · △ 감점 · △ 감점 없음 · ✓ 감점 · ✓ 감점 없음 — 과 v9 설계 메모; 시트 열은 v9.4 와 같음). v9.3·v9.4 가 붙어 있어도
  v9.5 하나만 붙여 넣으면 됩니다: **전체 바꾸기 → 저장 → `setup()` → [배포 관리] → 지금 쓰는 배포의 ✏️ → '새 버전'(새 배포가 아님 — 웹 앱 URL 유지)
  → 웹 앱 GET 으로 `2026-12-09.gc-backend-v9.5` 확인.** v9.3 이상이 배포되기 전에는 사이트가 v7·v8·v9 의 답을 평가자 기기에 남겨 두었다가
  배포된 뒤 다시 보냅니다.

---

## 자동 배정 규칙 (`"types": "auto"`, `"parts": "auto"` — `tools/cases_lib/design.py`)
- unit = 환자 × 모델. 한 묶음(Type/Part) = `per_session` 개 unit.
- 모든 unit 이 같은 횟수로 나옵니다. per_session 이 unit 수를 나누면 한 번씩, 아니면 최소 횟수만큼 반복합니다(안내가 나옴).
- 한 묶음 안에서 환자와 모델은 될 수 있는 한 겹치지 않습니다. 매니페스트의 `patients` · `models` 순서로 라틴 방격의 대각선을 따라 묶습니다.
- 묶음 안의 제시 순서는 Williams 설계로 정합니다. 2개면 정순과 역순이고, 각 답변이 각 위치에 같은 횟수로 나오며 앞뒤 순서도 균형을 이룹니다.
  서버가 응답이 적은 순서부터 배정합니다.
- GC Part 는 AI 감사가 표시한 판정이 있는 unit 만으로 같은 규칙에 따라 만듭니다.
  예상 시간은 판정 수 × 1.2분을 5분 단위로 내린 범위입니다(예: 18건 → 20–25분).
- v1 에 auto 를 적용하면 지금의 Type/Part A·B 가 정확히 나옵니다(`tools/test_cases.py` 가 확인).

## 오류 코드 (validation)
`[missing-output]` 출력 없음 · `[missing-record]` 환자 기록 없음 · `[unknown-model]` models.json 에 없는 모델 ·
`[duplicate-key]` 같은 환자 × 모델이 두 번 있음 · `[bad-output-json]` 출력 JSON 형식 오류 · `[combination-count]` 후보 조합이 3개가 아님 ·
`[missing-answers]` 2.1–5.4 답이 빠짐 · `[bad-record]` 환자 기록의 절·항목 이름이 다름 · `[missing-gc-report]` GC 보고서 없음 ·
`[duplicate-alias]` 두 모델이 같은 별칭을 씀 · `[unknown-unit]` Type/Part 에 세트 밖 unit 이 있음 · `[per-session]` 세션당 건수가 unit 수보다 큼 ·
`[no-source-files]` sources 에 맞는 파일 없음 · `[active-without-gc]` GC 활성 세트(`gc_set`, 없으면 `set`)에 GC 자료 없음 ·
GC 보고서 형식: `[bad-element]` 채점 항목 줄 형식이 다름 · `[table-without-element]` 판정 표 위에 채점 항목 줄이 없음 · `[bad-table]` 판정 행이 표 밖에 있음 ·
`[bad-row]` 판정 행이 8칸이 아니거나 첫 칸이 `조합 N`/`Phase 1` 이 아님 · `[bad-verdict]` 판정이 ○/−1/채점하지 않음 이 아님 ·
`[bad-audit]` 감사 칸이 ✓/△/✗ → 충족|감점 이 아님 · `[phase-mismatch]` Phase 1 행과 조합 행이 항목과 맞지 않음 ·
블라인딩: `[model-name-in-text]` 화면에 보이는 글에 모델 이름·별칭·code · `[run-id-in-text]` 화면에 보이는 글에 실행 ID ·
`[frozen-changed]` 동결된 세트의 보관본이 바뀌게 됨(아무 파일도 쓰지 않음).
AI 감사 확인 세트(`audit_check`, v7~): `[mixed-kinds]` audit_check 와 다른 kind 의 Part 가 한 세트에 있음 · `[combo-groups-with-audit-check]`
`gc.combo_groups` 를 씀 · `[bad-minutes]` `minutes_per_choice` 가 없거나 양수가 아님 · `[bad-audit-check-rule]` `sampling.audit_check` 형식 오류 ·
`[bad-judge]` Part 의 감사가 하나가 아님 · `[group-in-audit-check]` 판정에 `group` 이 있음 · `[bad-cell]` 다섯 칸이 아닌 cell ·
`[bad-combo]` 판정의 조합이 그 답변의 조합이 아님 · `[cell-mismatch]` cell 이 보고서와 다름 · `[missing-stratum]` 판정의 층이 `strata` 에 없음 ·
`[empty-combination]` 판정이 없는 답변 × 조합 · `[too-many-objections]` 조합당 이의 6건 초과 · `[too-many-ok]` 조합당 ✓ 2건 초과 ·
`[stratum-mismatch]` `strata` 의 n 이 고른 판정 수와 다름 · `[bad-phase]` 판정의 Phase 가 `sampling.phases` 밖 ·
`[not-eligible]` 판정이 `sampling.eligible` 규칙(근거 인용)을 만족하지 않음 · `[missing-peer]` 감사 의견·AI 채점 사유가 가리키는
판정이 Part 문서에 없음(인용 규칙: `tools/cases_lib/peers.py`, `docs/GC_CONTRACT.md` "Judgments a text cites") · `[stratum-N-mismatch]` `strata` 의 N(분석 가중치의
분자)이 Part 문서의 표본틀(Phase 3–5 · 자격 판정을 칸별로 센 수)과 다름 (대부분 `select_gc_items.py --set <세트> --write` 로 다시
만들면 해결).
고정 건수 규칙(v8~): `[wrong-count]` 답변 × 조합의 판정 수가 `total` 과 다름(그 조합의 표본틀이 더 작을 때만 적어도 됨) ·
`[too-many-objections]` / `[too-many-ok]` 는 고정 건수의 상한으로 검사 · `[bad-audit-check-rule]` 는 `ok` 가 정수가 아니거나 `total` < 이의 + ✓,
모르는 키. 국문 번역(`gc.expert.translations`): `[missing-translation]` 원문에 번역이 없음 · `[bad-translation]` 문장 위치(spans)가 원문을
덮지 않거나 순서가 틀림, `en` 이 원문과 다름, 빈 국문 문장. 채점 기준 전체(`gc.expert.rubric`, v9~): `[bad-rubric]` · `[stale-term]` ·
`[missing-rubric]` · `[missing-term]` · `[rubric-mismatch]` (위 세트 v9); v10~: `[missing-sheet]` · `[missing-name]` · `[missing-question]` (채점표 적용 근거 `gc.expert.sheet`). 형식 5 기록 인용: `[bad-record-quote]`.
경고(△, 빌드는 됨): `[provisional-translation]` 국문 번역이 임시본(「[임시]」) · `[no-flagged-items]` 검증할 판정이 없는 답변(GC Part 에서 빠짐) · `[many-groups]` Type 이 너무 많음(per_session 을 단위 수의 약수로) ·
`[unbalanced]` / `[unit-not-assigned]` 직접 쓴 Type/Part 의 균형이 맞지 않음 · `[no-report-title]` GC 파일에서 보고서 제목 줄을 찾지 못함 ·
`[model-code-compound]` code 로 시작하는 일반 용어(예: alpha-glucosidase) · `[vendor-name-in-text]` AI 회사·제품 이름.
매니페스트 `"models"` 에 모델 이름을 쓰면 `[unknown-model]` 이 쓸 code 를 알려 줍니다.

---

## For Claude (checklist)
1. Read `CLAUDE.md`, this file and `cases/sets/v1.json`. Never edit v1, its sources or any generated file
   (`data/cases.js`, `data/design.js`, `data/sets/**`, `gc/data/**`, `gas/Code.gs`, `gas/GcCode.gs`).
2. Add sources under `cases/sources/{ca,gc}/` in the formats above, extend `cases/models.json` if needed, write `cases/sets/<new>.json`.
3. `python3 tools/build_cases.py --set <new> --check` → fix every `✗` (messages name file:line and the fix), then `python3 tools/build_cases.py`.
4. Switch only when the PI asks: `cases/active.json`, rebuild, run `python3 tools/test_cases.py`, `node tools/test_summary.js`,
   `node tools/test_gc.js`, `node tools/test_site.js <mock url>` and the e2e suites against `node tools/mock_gas_server.js <port>`
   (all follow the active set: expected set_id, Types/Parts and times come from `data/cases.js` / `data/design.js`; blinding patterns
   from `cases/models.json`). If per_session, minutes or Types/Parts changed, re-render the QR cards/posters
   (`node tools/render_qr_assets.js` with the mock running; never `qr/select.*`) and commit `qr/*-card.png`, `qr/*-poster-a4.pdf`.
   When the new set goes live, set `"status": "frozen"` and write its generated `data_version`s and Types/Parts into the manifest
   (like `v1.json`); the build then refuses any change to its archive (`[frozen-changed]`).
5. Content changes need no Apps Script redeploy; say so explicitly. Backend code changes (`gas/src`, `gas/gc`) do.
6. Pipeline code: `tools/cases_lib/` (`ca_parse.py`, `gc_parse.py`, `design.py`, `validate.py`, `blinding.py`, `build.py`; GC selection
   `select_tracks.py` (v6) and `select_audit_check.py` (v7; fixed-number form v8), both via `tools/select_gc_items.py`; tracks data `tracks.py`); fixture set
   (3 patients × 3 fictional models) in `tools/fixtures/cases/`. `tools/parse_md.py`, `build_data.py`, `build_gc_data.py` are legacy wrappers.


## 지금 평가 중인 세트 (2026-12-09) — CA v4, GC v11 (백엔드 **v9.6** 을 붙여 넣어야 함 — 지금 배포는 v8; v11 의 답은 v9.6 이상이 받음)
- `active.json` = `{ "set": "v4", "gc_set": "v11" }`.
- **GC v11** = v9/v10 과 같은 보고서(P051, Part A = Claude + DeepSeek, Part B = GPT + GLM)에서 **답변 × 조합마다 5판정**(✗ 전부 → △ 전부 →
  감점 ✓ → 감점 없음 ✓ 정확히 1개; `sampling.audit_check` = `{disagree: all, minor: all, agree: deducted_first, notmet_ok: 1, total: 5}`),
  판정 60건(✗ 15 · △ 29 · 감점 ✓ 4 · 감점 없음 ✓ 12). 모듈형 흐름(`gc.flow: "mod"`): 환자 기록(환자의 첫 답변에서만) → 처방 조합 3개를 한 화면에
  펼쳐 두고 카드를 골라 「계속」을 누르면 시작 → 5판정 → 아래 시트(남은 조합 「조합 k 평가하기」 · 「다음 모델로」 / 마지막 「평가 마치기」, 세 조합을 다 했으면 시트 없음).
  더 평가하는 것은 선택. 시간 표시 없음. 「감사의 독립 채점」은 화면에 두지 않음(PI 2026-12-11, 사이트 `gc-v11.2`; 자료는 그대로, 백엔드 변경 없음). `gc.expert` 파일은 `*_v11.json`(v10 과 같은 내용). 백엔드 v9.6: `GC_Choices` 오른쪽 끝 `Flow` 열,
  평가한 모든 조합의 판정을 집계. 자세한 것은 `docs/GC_CONTRACT.md` "Set v11". v10 으로 시작한 세션은 v10 으로 끝내거나 「처음부터 다시 하기」로 v11 을 시작합니다.
- 이전: GC v10 = v9 의 판정 96건 + 「채점 기준 전체」 확장(동결, 보관본). 세트 v2(P051 × 4모델, CA 만)·v3(P051 × 2모델, 7문장 GC)·v6(GC 트랙 세트)·v7·v8·v9 는
  동결·보관본으로 남고(v10 포함), v2 로 시작한 평가자는 v2 로 끝까지 진행하며 다른 Type 도 v2 의 Type 으로 이어집니다. v3·v6·v7·v8 로 시작한 GC 세션도
  그 세트로 끝나며, 다시 열 때 「처음부터 다시 하기」를 고르면 v10 으로 새로 시작합니다. 랜딩의 GC 카드는 언제나 처음부터 새로 시작합니다.
- **GC v10** = v9 의 판정 96건 그대로(AI 판정 · 글 · 선택 · 번역 모두 같음) + 「채점 기준 전체」 창에 두 AI 가 받은 채점 자료 전부(목적 · 근거 종류 ·
  강도 · 출처 · 조건별 근거 원문(국문 위 · 영문 아래) · 판정별 채점표 적용 근거 · 문항의 근거로 보는 답 · 범위 · 다른 문항에서 판단 · 용어 정의 ·
  일반 원칙 · AI 채점 / AI 감사가 받은 지시). `gc.expert` = rubric `expert/gc_rubric_v10.json`, sheet `expert/gc_sheet_v10.json`, translations
  `expert/gc_translations_v10.json`. 백엔드 변경 없음(v9.5). 자세한 것은 `docs/GC_CONTRACT.md` "Set v10".
- **CA v4** — 본 실행 `20261202_ko_profile12_s7`(7문장 답안), 원본 `sources/ca/2026-12-03_E11_P011_s7_4models.md`,
  `…_P051_s7_4models.md`(형식 B, `tools/report_to_ca.py --patient` 로 Part 문서에서 만듦). Type A–D = 환자 P011 과 P051 의 답변을
  closed 1 · open 1 모델로 교차 배치(A: P011 Claude + P051 GLM, B: P011 DeepSeek + P051 Claude, C: P011 GLM + P051 GPT,
  D: P011 GPT + P051 DeepSeek), 두 제시 순서 모두, 세션당 2건, 약 20–30분. 매니페스트 `sets/v4.json` — 동결.
- **GC v4** — `sources/gc/2026-12-03_PartA_s7_report.md`, `…_PartB_s7_report.md`(형식 ③, AI 감사 2개). Part A/B 각 4블록 × 5판정
  (층 F 2 · M 1 · N 2, `eligible: full_refs`), 질문 3개. 동결(CA 가 사용 중)이지만 GC 에서는 v5 → v6 → v7 로 대체되었습니다.
- **GC v5** (2026-12-04, GC 전용, 아직 동결 전) — CDSS 답변·Part·블록·seed 는 v4 와 같고, 판정은 PI 가 다시 만든 Part 문서
  `sources/gc/2026-12-04_PartA_s7_report.md`, `…_PartB_s7_report.md`(같은 답을 다시 채점, Rater 와 감사 둘이 **모든 판정에 reference**;
  답변·기록·처방은 CA v4 원본과 같음 — `tools/test_cases.py` 가 확인). 규칙: Phase 3–5, `eligible: full_refs`, 층 F1 1 · F2 1 · M 1 · N 2
  (`scheme: by_audit`). 40판정 = Phase 3 17 · 4 9 · 5 14, 질문 3개, Part당 약 40–45분. 두 감사가 보이는 순서는 판정마다 균형 있게
  바뀝니다(`audit_order: "balanced"`; 세션의 감사 순서 패턴은 백엔드 v7 이 배정).
  **GC 백엔드 v7(`2026-12-04.gc-backend-v7`; v6 는 붙여 넣지 않았고 v7 에 포함)를 붙여 넣은 뒤** `sets/v5.json` 에 `"status": "frozen"` → `gc_set` 을 `v5` 로 →
  다시 빌드(`gc/index.html` 의 og:description 시간도 Part당 약 40–45분으로, `qr/gc-*`·`qr/main-*` 다시 그리기).
  → 열지 않고 **v6 로 대체**(PI 요청 2026-12-04: 본평가는 AI 채점 1 + AI 감사 1 로 고정, 그 전에 선임 평가자의 비교 검증).
- **GC v6** (2026-12-04, GC 전용 트랙 세트, 동결, 2026-12-05 공개 → v7 로 대체) — v5 와 같은 Part 문서 + AI Rater 비교 문서
  `sources/gc/2026-12-04_E11_P051_rater_compare.md`(같은 판정을 두 번째 Rater 가 채점, 같은 AI 감사). `/gc/` 시작 화면에서 넷 중 하나를 골랐습니다:
  - **AI Rater 비교 검증**(Part `RC`, P051, 36판정 = 두 Rater 판정이 다른 24 + 같은 12): 두 AI 채점을 나란히 → 질문 1 올바른 판정 →
    질문 2 어느 쪽이 더 나은지(+ 이유). 약 55–60분.
  - **AI Audit 비교 검증**(Part `AC`, P051, 36판정): AI 채점 → 질문 1 → 두 AI 감사를 나란히, 감사마다 동의 여부 → 어느 쪽이 더 나은지
    (자기 강화 편향 검증). 약 75–80분.
  - **본평가 Part A**(P051 × CDSS 4) · **Part B**(P011 × CDSS 4): 각 36판정(CDSS 답변 × 조합마다 3, 조합 묶음 순서), AI 채점 1 + AI 감사 1,
    Phase 3–5, 약 60–65분.
  - 비교 검증 두 Part 는 선임 평가자용(본평가에는 참여하지 않으므로 본평가와 판정이 겹쳐도 됨)이었고, 2026-12-05 `assets/features.js` 의
    `gc_pilot` = `false`(PI: 사람은 본평가만) — 시작 화면에서 사라졌습니다(진행 중 세션은 이어서 함).
  - 판정 고르기: `docs/GC_CONTRACT.md` "Selection of set v6"(cell 할당 + 복잡도 우선의 정확한 최적해). 좌우 자리(A/B)는 cell·답변마다
    반씩, 세션 패턴(`audit_pattern`)이 다시 뒤집습니다. 가이드라인 근거는 눌러서 여는 창에 Section·권고·표 단위 출처와 원문.
  - 화면 미리 보기: `/gc/?preview=v6` (이 기기에서만, 서버로 아무것도 보내지 않음).
  - 연 순서(2026-12-05 완료): GC 백엔드 v8 을 새 배포로 붙여 넣고 `setup()` → 웹 앱 GET 으로 `gc-backend-v8` 확인 → `sets/v6.json` 에
    `"status": "frozen"` → `active.json` 의 `gc_set` = `v6` → 빌드 → `gc/index.html` og:description 시간 → `qr/gc-*`·`qr/main-*` 다시 그리기
    → 테스트 + `tools/e2e_gc_tracks.js` → 배포. v3 로 시작한 세션은 v3 로 끝납니다.
- **GC v7** (2026-12-05, GC 전용, 2026-12-07 공개·동결 → 같은 날 v8 로 대체; PI 2026-12-05: 사람은 AI 감사가 이의를 낸 곳만 확인, 민감도 분석은
  AI 로) — v6 의 본평가 두 Part(같은 Part 문서·CDSS 답변·제시 순서, AI 채점 `haiku` + AI 감사 `opus`)를 Part 종류 **`audit_check`** 로:
  - 흐름: CDSS 답변마다(화면에는 「모델 A–D」, 세션 순서의 자리) 처방 조합 3개 중 **이 환자에게 가장 적합한 조합 하나**를 고르고
    (「조합 k로 시작」 → 바꿀 수 없음; 조합 이름·판정 수·AI 판정은 보이지 않음), 그 조합의 판정마다 (사이트 v7.1) ① CDSS 답변 → ② AI 채점
    (토글 「감점 기준」 「인용 출처」) → 질문 1 「AI 채점의 판정과 근거에 동의하십니까?」 → ③ AI 감사(질문 1에 답하면 열림, 토글 「인용 출처」) →
    질문 2 「AI 감사의 의견에 동의하십니까?」. 전문의 판정 = 질문 1 의 답(`docs/GC_CONTRACT.md` "Judgment screen", "Evidence toggles").
  - 판정 고르기: 답변 × 조합마다 이의 최대 6건(✗ 먼저) + ✓ 2건 → Part A 62건(세션당 12–28건), Part B 56건(12–25건), 약 30–60분 / 30–55분
    (조합 고르기 2.5분 × 4 + 판정 1.8분 × 건수). ✗ 32건은 모두 들어갑니다.
  - 화면 미리 보기: `/gc/?preview=v7`. 하던 세션을 다시 열면 「이어서 하기」 / 「처음부터 다시 하기」를 묻습니다(모든 세트;
    `?resume=1` · `?restart=1`).
  - 여는 순서: **GC 백엔드 v9.3 을 붙여 넣고**(지금 쓰는 배포의 새 버전 — URL 그대로) `setup()` → 웹 앱 GET 으로 `2026-12-07.gc-backend-v9.3` 확인 →
    `sets/v7.json` 에 `"status": "frozen"` → 빌드 → 테스트 → 연구책임자 확인 뒤 배포 → v6 세션이 진행 중인 평가자는 `/gc/` 를 다시 열고
    「처음부터 다시 하기」. (`active.json` 의 `gc_set` = `v7`, og:description 시간, `qr/gc-*`·`qr/main-*` 은 이미 바꿈.)
- **GC v8** (2026-12-07, GC 전용, 같은 날 공개·동결 → 2026-12-09 v9 로 대체; PI 2026-12-07 요청, 미리 보기 승인 단계 없음 — 실제 응답 전) — v7 의 Part 문서·
  CDSS 답변·AI 채점 + AI 감사 하나, `audit_check`:
  - Part A = P051·P011 × Claude·DeepSeek, Part B = P051·P011 × GPT·GLM(Part 마다 closed 1 + open 1). 제시 순서 4개(라틴 방격, 한 환자의
    두 답변은 붙여서). 화면의 이름은 모델마다 「모델 A·B」(두 환자에서 같은 글자).
  - 판정: 답변 × 조합마다 정확히 4건(이의 3 + ✓ 1, 모든 평가자에게 같음) → 세션당 16건, Part 마다 48건, 약 40분.
    ✗ 는 이제 전수가 아님: P051 DeepSeek 조합 3 · P051 GLM 조합 3 은 ✗ 5건 중 3건(가중치 5/3).
  - 화면(사이트 `gc-v8.0`): 감점 / 감점 없음, ③ AI 감사의 자체 「감점 기준」·「인용 출처」, 감점 기준 글머리표, 인용 원문의 국문 번역(위) +
    영어 원문(아래, 인용 문장 표시), 「전체 답변 보기」 창, 처방 순서 신규 → 유지 → 감량 → 중단(CA 도, 사이트 `ca-v4.0.3`), 고른 조합을 나중에
    바꿀 수 있음(답한 판정이 있으면 확인; 앞 조합의 답은 기기에 남아 되돌리면 복원).
  - 화면 미리 보기: `/gc/?preview=v8`. 백엔드: v9.4 이상(v9.5 에 포함).
- **GC v9** (2026-12-09, GC 전용, 같은 날 공개·동결; PI 2026-12-09 요청) — P051 만, PI 의 모델 4개 보고서
  `sources/gc/2026-12-09_E11_P051_all4_report.md`(형식 5: 채점 요소마다 AI 채점, AI 감사의 1단계 독립 채점과 2단계 검토; 파서
  `tools/cases_lib/gc_parse5.py`), CDSS 답변 = 같은 보고서에서 `tools/report_to_ca.py` 로 만든 `sources/ca/2026-12-09_E11_P051_s7_4models.md`
  (CA 는 계속 v4), Phase 2–5, `audit_check`:
  - Part A = Claude + DeepSeek, Part B = GPT + GLM(화면에는 「모델 A·B」), 제시 순서 2개. 답변마다 처방 조합 3개 중 하나를 고르고(v8 처럼
    나중에 바꿀 수 있음), 그 조합의 판정 **8건**.
  - 판정 고르기(`sampling.audit_check` = `{disagree: all, agree: verdict_half, minor_first: 1, total: 8}`): AI 감사의 최종 판정이 AI 채점과
    다른 곳(✗)은 **모두**, 나머지는 판정이 같은 곳에서 감점 / 감점 없음 반반(△ 먼저). 세션당 16건, 모두 96건
    (✗ 15 · △ 감점 4 · △ 감점 없음 12 · ✓ 감점 35 · ✓ 감점 없음 30).
  - **예상 시간은 어디에도 표시하지 않음**(시작 화면·랜딩·QR·og 문구; Part 의 `minutes` = null).
  - 화면 `ak9`(사이트 `gc-v9.0`): ① CDSS 답변(AI 채점의 인용만 표시) → ② AI 채점(자체 [감점 근거] [인용 근거 n]) → 질문 1 → ③ AI 감사 의견
    (자체 [감점 근거] [인용 근거 n] [감사의 독립 채점], 「AI 채점의 잘못」 칩 + 접힌 설명) → 질문 2. **AI 채점과 AI 감사의 근거는 한곳에
    섞지 않습니다**(PI: 「같은곳에 배치하지마세요」). 근거는 모두 토글 뒤(기본 닫힘), 가이드라인 인용은 국문(위) + 영어 원문(아래,
    `expert/gc_translations_v9.json`), 판정 이름은 언제나 감점 / 감점 없음.
  - **「채점 기준 전체」 창**(2026-12-09 검토 후): ② · ③ 의 [감점 근거] 안 버튼 → 그 채점 항목의 기준 전체(적용 대상, 감점 조건 전부 +
    예, 감점하지 않는 경우 전부 + 범위 · 예, 용어 정의(접힘)). 데이터 = `gc.expert.rubric`(`expert/gc_rubric_v9.json`: 확정된 채점 기준의
    파일 · 커밋 · blob 을 기록, 화면 문구로 고친 정의 8개는 원문(`orig`)을 함께 보관). 빌드 검사: `[bad-rubric]` 파일 형식 ·
    `[stale-term]` 정의가 원본(src_sha1)과 다름 · `[missing-rubric]` 화면에 나오는 항목이 없음 · `[missing-term]` 용어 정의가 없음 ·
    `[rubric-mismatch]` 항목 이름이나 AI 블록이 인용한 감점 조건 / 감점하지 않는 경우가 기준 파일과 다름 (적용 대상 · 예 · 어느 블록도
    인용하지 않은 조건은 형식만 검사 — 파일을 만들 때 확정 기준과 스크립트로 비교해 104 항목 모두 같음을 확인했고, 동결 뒤에는
    아카이브 보호가 바뀌지 않게 막음). 창을 없애려면 동결 전에 매니페스트의 `"rubric"` 줄을 지우고 다시 빌드하면 됩니다(동결한
    세트는 바꿀 수 없음; 이 창의 문구는 사이트 데이터로 공개됩니다).
  - 기록 인용이 수치만 있으면(「현재 96mg/dL」) 검사 이름을 붙여 보여 줍니다(「LDL · 현재 96mg/dL」; 어느 검사인지 정할 수 없으면
    `[bad-record-quote]`). 처방 표를 JSON 조각으로 인용한 답 인용(`"drug": "insulin glargine"`)은 「약물 insulin glargine」처럼 보입니다.
  - 화면 미리 보기: `/gc/?preview=v9`. 백엔드: **v9.5** 를 붙여 넣으면 됩니다(위 「Apps Script 를 다시 붙여넣어야 하는 경우」). v8 로 하던
    세션은 「이어서 하기」로 v8 에서 마치거나 「처음부터 다시 하기」로 v9 를 새로 시작합니다.
- 분석: 응답 시트의 `SetId` 열로 세트를 구분합니다. CA 요약을 v4 만으로 보려면 스크립트 속성 `SUMMARY_SET` = `v4`.
  v6 의 비교 검증 답은 `GC_Pilot` 시트(요약 `GC_PilotSummary`), 본평가 답은 지금처럼 `GC_Judgments` 로 갑니다.
  v7 의 답은 `GC_Judgments`(`Kind` = `audit_check`, `VerdictSource`), 조합 선택은 `GC_Choices`, 요약은 `GC_Summary` [7-1]–[7-6].
  가중치(N/n)로 낸 추정은 평가자가 고른 조합의 판정에만 해당합니다(고르지 않은 조합에는 일반화하지 않음).
  v8 도 같은 시트·요약이며, 조합을 바꾼 경우 [7-2]–[7-6] 은 마지막으로 고른 조합의 판정만 씁니다(바꾸기 전 조합의 답은 `GC_Judgments`·
  `GC_Adjudication` 에 남음; 세션 행의 `ItemsSwitched`).

## A GC-only set from final scoring reports (e.g. a CDSS re-run with another exam)
When the GC answers are not the ones of a CA set (set v3: the 7-sentence exam), the CDSS answers come from the final reports themselves:

    python3 tools/report_to_ca.py cases/sources/ca/<date>_E11_<PID>_<tag>.md \
        cases/sources/gc/<report 1>.md cases/sources/gc/<report 2>.md --check <채점 결과 1>.md <채점 결과 2>.md

It copies the patient record, the prescriptions and every answer (Phase 1 with the referral, Phase 2–5 of the three combinations, 4.1 with
the next visit) unchanged into a format-B CA source, refuses anything missing or doubled, and with `--check` requires every answer to appear
word for word in the separate '채점 결과' files of the same runs. Then list that file under `sources.ca` and the reports under `sources.gc`,
choose the judgments in `gc.items` (ids `<unit>|C<n>|<element>`, in reading order), and build. The landing / QR / About pages take the GC
Parts and times from the GC set even while `set` (CA) has none: `data/design.js` then also carries `gc`, `gc_set_id`, `gc_data_version`.
