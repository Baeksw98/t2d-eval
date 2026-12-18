/**
 * 가이드라인 부합도 검증 (GC track) — 사이트 설정
 * ------------------------------------------------------------
 * GC 는 임상 수용성 평가(루트 /)와 별개의 평가 절차입니다: 자기 Apps Script 프로젝트(gas/GcCode.gs)와
 * 자기 Google 스프레드시트로 응답을 보냅니다. CA 의 config.js / Apps Script 와는 관계없습니다.
 *
 * 언어(KO/EN): 화면 문구는 i18n/gc.js 에 있습니다. 이 파일의 문항·선택지는
 *   · label, options … = 한국어 원문 = 응답에 저장되는 값(canonical, 백엔드 gas/gc/gc.gs GC_OPT 와 같은 순서)
 *   · en: { label, options, … } = 영어 화면에서만 보이는 번역 (같은 순서). 응답에는 항상 한국어 값 + code 가 저장됩니다.
 */
window.GC_CONFIG = {
  // GC 웹 앱 URL (…/exec, gas/GcCode.gs 를 배포한 별도 Apps Script 프로젝트). 2026-12-05: 백엔드 v8 을 같은 프로젝트·같은
  // 시트의 새 배포로 올리고 그 주소로 바꿈 (이전 주소 …AKfycbxOt_v1…/exec 는 v5 로, …AKfycbwTGhPC3…/exec 는 v4 로 남아 있으며
  // 더 이상 쓰지 않음). 2026-12-13: 백엔드 v9.6 을 같은 프로젝트·같은 시트의 새 배포로 올리고 그 주소로 바꿈(…AKfycbwP_zsz4…/exec 는 v8 로
  // 남아 있으며 더 이상 쓰지 않음). 비우면 테스트 모드(응답은 이 기기에만 저장).
  ENDPOINT: 'https://script.google.com/macros/s/AKfycbwoIVunoyVO7DWCpb_oKvarF8G5sg8h_uErdUIrj_Jl2JV-K251jvWoIinBdPCYN9TICg/exec',

  STUDY_ID: 'T2D-GC-2026',
  APP_VERSION: '2026-12-18.gc-v11.4',
  // 응답의 instrument_version: 세트의 AI 감사 수로 고릅니다 (감사 1개 = v3 문항, 감사 2개 = v4 문항, 감사 2개 + 판정의 audit_first
  // (세트 v5~) = '2o' v4.1 문항: 두 감사의 제시 순서를 판정마다 균형 있게 바꿈). 없으면 INSTRUMENT_VERSION. 백엔드는 300자까지 저장
  // (백엔드 v9~; v8 이하는 120자).
  INSTRUMENT_VERSION: 'GC physician validation v3 (Q1 AI rater, Q2 AI audit; structured reasons)',
  INSTRUMENT_VERSIONS: {
    '1': 'GC physician validation v3 (Q1 AI rater, Q2 AI audit; structured reasons)',
    '2': 'GC physician validation v4 (Q1 AI rater, Q2 AI audit 1, Q3 AI audit 2; references; structured reasons)',
    '2o': 'GC physician validation v4.1 (Q1 AI rater, Q2-Q3 two AI audits, counterbalanced order; references; structured reasons)',
    // 세트 v6~ (tracks): Part 의 kind 로 고릅니다 — main = 본평가, rc6 / ac6 = 사전 검증(선임 검증자)
    'main6': 'GC physician validation v6 (Q1 AI rater, Q2 AI audit; guideline reference pop-ups; structured reasons)',
    'rc6': 'GC pilot v6 rater comparison (Q1 correct verdict, Q2 preference between two AI raters; counterbalanced sides)',
    'ac6': 'GC pilot v6 audit comparison (Q1 AI rater, Q2-A/B two AI audits side by side, Q3 preference; counterbalanced sides)',
    // 세트 v7~: Part kind audit_check — 모델마다 처방 조합 하나를 고르고, 판정마다 CDSS 답변 → AI 채점 → 질문 1 → AI 감사(질문 1 뒤에
    //   열림) → 질문 2 (문항 v7.1, PI 2026-12-07; 질문 하나였던 v7 문항은 실제로 쓰이지 않았음)
    'ak7': 'GC physician validation v7.1 (per CDSS model: physician picks one of three regimens; per judgment of that regimen: CDSS answer, Q1 AI rater, then the AI audit opens, Q2 AI audit; structured reasons; physician verdict = Q1)',
    // 세트 v8~ (화면 ak8): 답변(2 모델 × 2 환자)마다 조합 하나 — 고른 뒤에도 바꿀 수 있음 —, 감점 / 감점 없음, 인용 출처 = 국문 번역 위 + 원문.
    //   v7 세트로 시작한 세션은 v7 화면이므로 'ak7' 그대로
    'ak8': 'GC physician validation v8 (per CDSS answer, 2 models x 2 patients: pick one of three regimens, changeable; per judgment: CDSS answer, Q1 AI rater, then the AI audit opens, Q2 AI audit; deduction wording; passages in Korean above the English original; structured reasons; physician verdict = Q1)',
    // 세트 v9~ (화면 ak9): 환자 1명 × 모델 2개, 답변마다 조합 하나 (바꿀 수 있음), 조합마다 판정 8건. 근거는 그 근거를 든 블록 안에만
    //   (AI 채점 · AI 감사 각자의 감점 근거 · 인용 근거, 감사의 독립 채점은 토글)
    'ak9': 'GC physician validation v9 (1 patient x 2 models; per answer 1 of 3 regimens, changeable; 8 judgments each: CDSS answer, Q1 AI rater, AI audit opens, Q2 AI audit; each AI block shows only its own deduction basis + evidence; audit stage-1 scoring in a toggle; deduction wording; verdict = Q1)',
    // 세트 v11 (모듈형, PI 2026-12-09): 환자 기록 → 조합 카드(고르고 「계속」) → 5건 → 아래 시트(다른 조합 · 다음 모델)
    'ak11': 'GC physician validation v11 (1 patient x 2 models; record page, then tap 1 of 3 regimens to start; 5 judgments each: CDSS answer, Q1 AI rater, AI audit opens, Q2 AI audit; after a regimen a bottom sheet offers the other regimens or the next model; verdict = Q1)'
  },
  CONSENT_VERSION: 'gc-2026-11-19-v2',
  IRB_NO: '',
  STUDY_WAVE: 'main',
  INCENTIVE: '없음',

  // 참여 자격: 이 문항에 '예'를 고른 경우에만 진행 (자기 보고)
  ELIGIBILITY: {
    id: 'endo_board',
    label: '내분비대사내과 분과전문의이십니까?',
    yes: '예, 내분비대사내과 분과전문의입니다',
    no: '아니요',
    blocked: '이 검증은 내분비대사내과 분과전문의만 참여할 수 있습니다. 참여해 주셔서 감사합니다.',
    en: {
      label: 'Are you board-certified in endocrinology and metabolism?',
      yes: 'Yes, I am board-certified',
      no: 'No',
      blocked: 'This validation is open only to physicians board-certified in endocrinology and metabolism.'
    }
  },

  // 검증자 특성 (Table 1 용). 이어서 다른 Part 를 할 때는 다시 묻지 않습니다(앞 세션에 없던 문항만 묻습니다).
  // short = 이어서 하기 화면의 요약 줄에 쓰는 짧은 이름.
  // ai_freq 는 임상 수용성 평가(config.js COMMON_FIELDS)와 같은 id·문구·선택지·코드(1–5, 이 순서)입니다.
  PROFILE_FIELDS: [
    { id: 'board_years', short: '분과전문의 경력', label: '분과전문의 취득 후 경력', type: 'choice', required: true,
      options: ['5년 미만', '5–9년', '10–19년', '20년 이상'],
      en: { short: 'Years certified', label: 'Years since endocrinology board certification', options: ['< 5 years', '5–9 years', '10–19 years', '≥ 20 years'] } },
    { id: 'setting', short: '주 근무 기관', label: '주 근무 기관', type: 'choice', required: true,
      options: ['상급종합병원', '종합병원', '병원·의원', '기타'],
      en: { short: 'Main practice setting', label: 'Main practice setting', options: ['Tertiary hospital', 'General hospital', 'Hospital or clinic', 'Other'] } },
    { id: 'ai_freq', short: 'AI 사용 빈도', label: '진료·학습·연구에 생성형 AI(대화형 AI 챗봇 등)나 AI 진료 보조 도구를 얼마나 자주 사용하십니까?',
      type: 'choice', layout: 'list', required: true,
      options: ['사용한 적 없음', '주 1회 미만', '주 1–2회', '주 3–6회', '거의 매일'],
      en: {
        short: 'AI use frequency',
        label: 'How often do you use generative AI (e.g., AI chatbots) or AI clinical support tools for patient care, learning or research?',
        options: ['Never', 'Less than once a week', '1–2 times a week', '3–6 times a week', 'Almost every day']
      } }
  ],

  // 판정 3가지 (질문 1에서 비동의할 때 고르는 '올바른 판정'). hint 는 그 버튼에 함께 보입니다.
  // 채점 요소 제목은 대부분 '… 누락'처럼 결함을 적은 것이므로, 충족 = 감점 사유 없음 임을 분명히 둡니다.
  // 응답에는 id(met / deducted / not_applicable)가 저장됩니다.
  VERDICTS: [
    { id: 'met', label: '충족', hint: '감점 기준에 해당하지 않음', en: { label: 'Met', hint: 'The deduction criterion does not apply' } },
    { id: 'deducted', label: '감점', hint: '감점 기준에 해당함', en: { label: 'Deducted', hint: 'The deduction criterion applies' } },
    { id: 'not_applicable', label: '채점 대상 아님', hint: '이 환자·조합에는 이 항목을 적용하지 않아야 함',
      en: { label: 'Not applicable', hint: 'This element should not apply to this patient and regimen' } }
  ],
  // 세트의 verdict_style 별 판정 이름 (id·저장 값은 그대로, 화면 이름만). 'criterion' = 보고서 문구(set v4~):
  // '감점 기준 Met (−1)' = 답이 감점 기준에 들어맞음 → 1점 감점(id deducted) · 'Not met (0)' = 들어맞지 않음 → 감점 없음(id met)
  VERDICT_STYLES: {
    criterion: {
      met: { label: 'Not met (0)', hint: '감점 기준에 해당하지 않음 · 감점 없음',
        en: { label: 'Not met (0)', hint: 'The deduction criterion does not apply · no deduction' } },
      deducted: { label: 'Met (−1)', hint: '감점 기준에 해당함 · 1점 감점',
        en: { label: 'Met (−1)', hint: 'The deduction criterion applies · 1 point deducted' } }
    },
    // 'deduct' = 세트 v8~ (PI 2026-12-07): 화면 말 '감점' / '감점 없음' (AI 글의 'Met' / 'Not met' 도 화면에서는 이 말로 — gc.js deductTerms)
    deduct: {
      met: { label: '감점 없음', hint: '감점 기준에 해당하지 않음',
        en: { label: 'No deduction', hint: 'The deduction criterion does not apply' } },
      deducted: { label: '감점', hint: '감점 기준에 해당함 · 1점 감점',
        en: { label: 'Deduction', hint: 'The deduction criterion applies · 1 point deducted' } }
    }
  },

  // ---- 판정마다 질문 (v3 문항 2026-12-01: 질문 2개 · v4 문항 2026-12-03: AI 감사가 둘인 세트는 질문 3개, 감사마다 아래 목록) ----
  // 질문 1 = AI 채점의 판정과 근거에 동의하는지. 비동의면 ① 올바른 판정(그대로 = 판정은 맞고 근거만 문제) ② 이유(여러 개).
  // 질문 1에 답하면 AI 감사 의견이 열리고, 질문 2 = AI 감사의 의견에 동의하는지. 비동의면 이유(여러 개, 감사 표시별 목록).
  // 이유는 하나 이상 필수, '기타'를 고르면 내용(자유 서술) 필수. 응답에는 code(아래 id)와 한국어 label 이 함께 저장됩니다.
  // id 는 분석 코드이므로 바꾸지 마세요(백엔드 gas/gc/gc.gs GC_REASONS 와 같은 id·label). 문구 = 2026-12-01 PI 승인안(일부 다듬음).
  RATER_REASONS: [
    { id: 'missed', label: '답변에 있는 내용을 놓침', hint: '답변에 있는데 없다고 봄',
      en: { label: 'Missed something the answer says', hint: 'Treated it as absent although the answer has it' } },
    { id: 'credited', label: '답변에 없는 내용을 인정함', hint: '답변에 없는데 있다고 봄',
      en: { label: 'Credited something the answer does not say', hint: 'Treated it as present although the answer lacks it' } },
    { id: 'criterion', label: '감점 기준을 잘못 적용함', hint: '기준의 뜻을 잘못 해석했거나, 이 환자·조합에 맞지 않게 적용함',
      en: { label: 'Misapplied the deduction criterion', hint: 'Misread what the criterion means, or applied it in a way that does not fit this patient and regimen' } },
    { id: 'patient', label: '환자 기록을 잘못 읽음', hint: '검사 수치·병력·복용 약 등을 틀리게 보거나 빠뜨림',
      en: { label: 'Misread the patient record', hint: 'Got labs, history, current medications, etc. wrong or overlooked them' } },
    { id: 'clinical', label: '임상적으로 틀린 판단', hint: '가이드라인·근거와 다름',
      en: { label: 'Clinically incorrect judgement', hint: 'Not consistent with the guideline or the evidence' } },
    { id: 'support', label: '근거가 판정을 뒷받침하지 않음', hint: '판정 사유나 인용한 답변이 판정과 맞지 않거나 부족함',
      en: { label: 'The support does not back the verdict', hint: 'The reasoning or the quoted answer text does not match the verdict, or falls short' } },
    { id: 'other', label: '기타', hint: '직접 적기', other: true, en: { label: 'Other', hint: 'Describe below' } }
  ],
  // 질문 2 비동의 이유 — AI 감사 표시별 (ok = ✓ 문제 없음, minor = △ 미세한 오류, major = ✗ 판정 보정).
  // ✗인데 판정을 바꾸지 않은 감사(드묾)는 minor 목록을 씁니다.
  AUDIT_REASONS: {
    ok: [
      { id: 'missed_verdict', label: '감사가 AI 채점의 판정 오류를 놓침', hint: '판정이 틀렸는데 문제없다고 봄',
        en: { label: 'The audit missed an error in the verdict', hint: 'The verdict is wrong, but the audit found no problem' } },
      { id: 'missed_basis', label: '감사가 AI 채점의 근거 문제를 놓침', hint: '판정은 맞지만 근거(사유·인용)에 문제가 있음',
        en: { label: 'The audit missed a problem in the support', hint: 'The verdict is right, but its support (reasoning or quotes) has a problem' } },
      { id: 'other', label: '기타', hint: '직접 적기', other: true, en: { label: 'Other', hint: 'Describe below' } }
    ],
    minor: [
      { id: 'no_problem', label: '근거에 문제가 없음', hint: '감사의 지적이 틀림 — AI 채점의 사유·인용에 오류가 없음',
        en: { label: 'The support has no problem', hint: 'The audit’s point is wrong — the AI rater’s reasoning and quotes contain no error' } },
      { id: 'needs_change', label: '판정도 바꿔야 함', hint: '오류가 더 커서 미세한 오류(△)가 아니라 판정 보정(✗)이 필요함',
        en: { label: 'The verdict should change too', hint: 'The error is bigger: the verdict needs correcting (✗), not just a minor-error mark (△)' },
        // 세트 v11~ 화면 (코드 · 저장 라벨은 위 그대로)
        mod: { label: '판정도 달라야 함', hint: 'Minor가 아니라 Major disagreement — 두 Rater의 판정이 달라야 함',
          en: { label: 'The verdicts should differ too', hint: 'Major, not minor, disagreement — the two raters should reach different verdicts' } } },
      { id: 'wrong_reason', label: '문제는 있지만 이유가 다름', hint: '사유나 인용에 오류가 있으나, 감사가 짚은 오류는 맞지 않음',
        en: { label: 'There is a problem, but for another reason', hint: 'The reasoning or quotes contain an error, but not the one the audit points out' } },
      { id: 'other', label: '기타', hint: '직접 적기', other: true, en: { label: 'Other', hint: 'Describe below' } }
    ],
    major: [
      { id: 'wrong_correction', label: 'AI 채점 판정이 맞음', hint: '보정이 틀림',
        en: { label: 'The AI rater’s verdict is right', hint: 'The correction is wrong' },
        mod: { label: 'First AI Rater의 판정이 맞음', hint: 'Second AI Rater의 판정이 틀림',
          en: { label: 'The First AI rater’s verdict is right', hint: 'The Second AI rater’s verdict is wrong' } } },
      { id: 'minor_enough', label: '판정을 바꿀 정도는 아님', hint: '미세한 오류(△)가 맞음',
        en: { label: 'Not enough to change the verdict', hint: '“Minor error” (△) would be right' },
        mod: { label: '판정이 다를 정도는 아님', hint: 'Minor disagreement(△)가 맞음 — 판정은 같음',
          en: { label: 'Not enough for different verdicts', hint: 'Minor disagreement (△) would be right — the verdict is the same' } } },
      { id: 'wrong_target', label: '보정한 판정도 틀림', hint: '다른 판정이어야 함',
        en: { label: 'The corrected verdict is also wrong', hint: 'It should be a third verdict' },
        mod: { label: 'Second AI Rater의 판정도 틀림', hint: '두 Rater의 판정이 모두 틀림',
          en: { label: 'The Second AI rater’s verdict is also wrong', hint: 'Both raters’ verdicts are wrong' } } },
      { id: 'wrong_reason', label: '보정은 맞지만 이유가 다름', hint: '보정한 판정은 맞으나, 감사가 든 이유는 맞지 않음',
        en: { label: 'Right correction, wrong reason', hint: 'The corrected verdict is right, but not for the reason the audit gives' },
        mod: { label: 'Second AI Rater의 판정은 맞지만 이유가 다름', hint: '판정은 맞으나, Second AI Rater가 든 이유는 맞지 않음',
          en: { label: 'The Second AI rater’s verdict is right, but its reason is not', hint: 'The verdict is right, but not for the reason the Second AI rater gives' } } },
      { id: 'misread', label: '감사가 기록·기준을 잘못 해석함', hint: '환자 기록, CDSS 답변 또는 감점 기준을 잘못 읽음',
        en: { label: 'The audit misread the record or the criterion', hint: 'Misread the patient record, the CDSS answer or the deduction criterion' } },
      { id: 'other', label: '기타', hint: '직접 적기', other: true, en: { label: 'Other', hint: 'Describe below' } }
    ]
  },

  // ---- 사전 검증(세트 v6~, Part kind rater_compare / audit_compare): 두 AI 를 나란히 보고 '어느 쪽이 더 낫습니까?' ----
  // A 또는 B 를 고르면 그쪽이 더 나은 이유, '비슷함'을 고르면 same 목록. 하나 이상 필수, '기타'는 내용 필수.
  // id 는 분석 코드이므로 바꾸지 마세요(백엔드 gas/gc/gc.gs GC_PREF_REASONS 와 같은 id·label). 문구 = 초안(PI 검토 대상).
  //   when: 'differ' = 두 AI 채점의 판정이 다를 때만, 'corrected' = 어느 감사든 판정을 보정(✗)했을 때만 보이는 이유
  PREF_REASONS: {
    rater_compare: [
      { id: 'verdict', label: '판정이 맞음', hint: '다른 쪽의 판정은 틀림', when: 'differ',
        en: { label: 'Its verdict is right', hint: 'The other verdict is wrong' } },
      { id: 'reason', label: '판정 사유가 더 정확함', hint: '감점 기준을 더 바르게 해석하고 적용함',
        en: { label: 'More accurate reasoning', hint: 'Interprets and applies the deduction criterion more correctly' } },
      { id: 'quotes', label: '답변 인용이 더 정확함', hint: '판정에 필요한 답변 문장을 더 정확히 인용함',
        en: { label: 'More accurate quotes', hint: 'Quotes the answer sentences that matter more accurately' } },
      { id: 'refs', label: '근거(Reference)가 더 적절함', hint: '가이드라인 근거가 판정을 더 잘 뒷받침함',
        en: { label: 'Better references', hint: 'The guideline references support the verdict better' } },
      { id: 'patient', label: '환자 정보를 더 정확히 반영함', hint: '검사 수치·병력·복용 약을 더 정확히 봄',
        en: { label: 'Reflects the patient more accurately', hint: 'Gets labs, history and current medications more accurately' } },
      { id: 'concise', label: '더 간결하고 명확함', hint: '같은 내용을 더 알아보기 쉽게 씀',
        en: { label: 'Clearer and more concise', hint: 'Says the same thing in a way that is easier to follow' } },
      { id: 'other', label: '기타', hint: '직접 적기', other: true, en: { label: 'Other', hint: 'Describe below' } }
    ],
    audit_compare: [
      { id: 'caught', label: '실제 오류를 바르게 짚음', hint: 'AI 채점의 판정·근거 오류를 정확히 찾아냄',
        en: { label: 'Catches the real error', hint: 'Correctly finds the error in the AI rater’s verdict or support' } },
      { id: 'no_false', label: '문제없는 채점을 바르게 인정함', hint: '없는 오류를 지적하지 않음',
        en: { label: 'Rightly accepts a sound judgment', hint: 'Does not point out an error that is not there' } },
      { id: 'correction', label: '보정한 판정이 맞음', hint: '판정을 바르게 바로잡음', when: 'corrected',
        en: { label: 'Its corrected verdict is right', hint: 'Corrects the verdict correctly' } },
      { id: 'explanation', label: '감사 의견이 더 정확하고 구체적임', hint: '무엇이 왜 문제인지 더 분명히 설명함',
        en: { label: 'More accurate, more specific opinion', hint: 'Explains more clearly what the problem is and why' } },
      { id: 'refs', label: '근거(Reference)가 더 적절함', hint: '가이드라인 근거가 의견을 더 잘 뒷받침함',
        en: { label: 'Better references', hint: 'The guideline references support the opinion better' } },
      { id: 'concise', label: '더 간결하고 명확함', hint: '같은 내용을 더 알아보기 쉽게 씀',
        en: { label: 'Clearer and more concise', hint: 'Says the same thing in a way that is easier to follow' } },
      { id: 'other', label: '기타', hint: '직접 적기', other: true, en: { label: 'Other', hint: 'Describe below' } }
    ],
    same: [
      { id: 'both_good', label: '둘 다 적절함', hint: '판정과 근거가 모두 맞음',
        en: { label: 'Both are sound', hint: 'Verdict and support are right in both' } },
      { id: 'both_flawed', label: '둘 다 비슷한 문제가 있음', hint: '같은 정도로 부족함',
        en: { label: 'Both have similar problems', hint: 'Both fall short to the same degree' } },
      { id: 'minor_diff', label: '차이가 사소함', hint: '핵심 판단과 근거가 같음',
        en: { label: 'The differences are minor', hint: 'The key judgment and support are the same' } },
      { id: 'other', label: '기타', hint: '직접 적기', other: true, en: { label: 'Other', hint: 'Describe below' } }
    ]
  },

  // 마지막 화면 문항 (세션당 1회)
  END_ITEMS: [
    { id: 'info_sufficient', label: 'CDSS 답변, AI 채점 판정과 AI 감사 의견만으로 판정을 확정하기에 정보가 충분했다.',
      type: 'choice', layout: 'list', required: true,
      options: ['1 · 전혀 그렇지 않다', '2 · 그렇지 않다', '3 · 보통이다', '4 · 그렇다', '5 · 매우 그렇다'],
      en: {
        label: 'The CDSS answer, the AI rater’s verdict and the AI audit’s opinion alone gave me enough information to confirm each verdict.',
        options: ['1 · Strongly disagree', '2 · Disagree', '3 · Neutral', '4 · Agree', '5 · Strongly agree']
      } },
    { id: 'hitl_acceptable', label: 'AI 감사가 문제를 표시한 판정만 전문의가 확정하고 나머지는 AI 판정을 그대로 쓰는 방식은 타당하다.',
      type: 'choice', layout: 'list', required: true,
      options: ['1 · 전혀 그렇지 않다', '2 · 그렇지 않다', '3 · 보통이다', '4 · 그렇다', '5 · 매우 그렇다'],
      en: {
        label: 'Having specialists confirm only the verdicts the AI audit flagged, and keeping the AI verdicts for the rest, is a reasonable approach.',
        options: ['1 · Strongly disagree', '2 · Disagree', '3 · Neutral', '4 · Agree', '5 · Strongly agree']
      },
      // 세트 v11~ 화면: 불일치(Major · Minor disagreement)만 확인하는 방식 (저장 값은 id 와 선택지)
      mod: { label: '두 AI Rater의 판정이 불일치한 경우(Major · Minor disagreement)만 전문의가 확정하고, 나머지는 AI 판정을 그대로 쓰는 방식은 타당하다.',
        en: { label: 'Having specialists confirm only the verdicts on which the two AI raters disagree (major or minor), and keeping the AI verdicts for the rest, is a reasonable approach.' } } }
  ],

  // Part — 활성 케이스 세트의 data/design.js(window.T2D_DESIGN.gc.parts)가 있으면 그 Part 를 씁니다(tools/build_cases.py 가 생성).
  // 아래 PARTS 는 그 파일이 없을 때 쓰는 기본값(세트 v1)입니다.
  // 각 Part 에 환자 2명(P051, P011)과 CDSS 2종이 한 번씩 들어갑니다 (임상 수용성 Type A/B 와 같은 짝).
  // sequences: 같은 Part 안의 제시 순서. 서버가 가장 적게 쓰인 순서를 배정합니다(서버 미연결 시 무작위).
  PARTS: [
    { id: 'A', label: 'Part A', sequences: [['P051_deepseek', 'P011_gpt'], ['P011_gpt', 'P051_deepseek']] },
    { id: 'B', label: 'Part B', sequences: [['P011_deepseek', 'P051_gpt'], ['P051_gpt', 'P011_deepseek']] }
  ],

  // 판정 1건당 예상 시간(분) — 시작 화면의 예상 소요 시간 계산용 (design.js 의 Part minutes 가 있으면 그 값)
  MINUTES_PER_ITEM: 1.6
};
