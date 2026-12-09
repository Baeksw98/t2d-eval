"""GC source format 5 (set v9~): one final report of one patient for every CDSS model (the PI's upload of 2026-12-09,
cases/sources/gc/2026-12-09_E11_P051_all4_report.md). Read by gc_parse.parse when the first line is
'# <PID> 최종보고서 — 전체 모델 (E11_<PID>)'.

Layout (every deviation is an error with file:line; nothing is guessed):
  ## <n>. <CDSS model alias>                         one section per model (cases/models.json aliases), numbered 1..
  실행 `<run>` · CDSS `…` · AI Rater <name> · AI 감사 <name>
  ### CDSS 답변 (모델이 쓴 그대로)                   skipped here (tools/report_to_ca.py makes the CA source from it)
  ### 채점 — Phase 1 | ### 채점 — 조합 <k>: <name>
  #### <x.y> <question text>
  > **CDSS 답 x.y** …                                  the answer as scored (checked by report_to_ca.py)
  **Q<x.y>-<nn> <title>**                              one rubric element = one judgment, followed by three blocks:
  **AI Rater** (<name>) · 판정 감점 기준 Met (−1)|Not met (0)
  **AI 감사** (<name>) · 1단계 독립 채점: 판정 감점 기준 Met (−1)|Not met (0)
  **AI 감사** (<name>) · 2단계 Rater 판정 감사: ✓ 문제 없음|△ 미세한 오류|✗ 중대한 오류 · 최종 판정 감점 기준 … [(Rater와 다름)]
Each block is a list of bullets:
  - 적용한 감점 조건 (가): <text>                     exactly one per block
  - 감점하지 않는 경우 ① [(가)에만]: <text>           0..n (the scope in brackets is optional)
  - 감점 유형: <type>                                 AI Rater only, Met only
  - 사유: <text> (AI Rater, stage 1) | 감사 사유: <text> (stage 2)   exactly one
  - Rater의 잘못 [<cat> · <cat>]: <text>              stage 2 only, exactly one when △/✗, none when ✓
  - 답 인용 [답 x.y]: “…” | 답 인용 [처방]: “…” | 답 인용: 없음
  - 읽은 답: <text>
  - 기록 인용: “…”                                    a bare lab value ('현재 96mg/dL') gets its series name from the
                                                       report's patient record ('LDL · 현재 96mg/dL'; record_quote)
  - 근거 (가)-1 · <source> · <page>: “…”              guideline (ADA / ADA/EASD: English), HIRA / 국내 허가사항 (Korean),
                                                       환자 기록 (a rubric note), 보정 규칙(SPEC § 5) (a scoring rule)

Record (one per judgment, the format-3 shape so the selection and the build work unchanged, plus format-5 fields):
  rater   {verdict, type, reason, quotes [answer quote strings], quotes_raw '', refs [], conds, exempts, aq, aq_none, read,
           rq, ev}
  audits  [{mark ok|minor|major, corrected, category (the 'Rater의 잘못' categories joined ' · '), explanation (감사 사유),
           faults [{cats, text}], refs [], evidence [], conds, exempts, aq, aq_none, read, rq, ev,
           indep {verdict, reason, conds, exempts, aq, aq_none, read, rq, ev} (stage 1)}]
  fmt 5, criterion '' (the element's full criterion is not in the report; each block names the condition it applied),
  source None.
  conds [{part '(가)', text}], exempts [{no '①', scope '(가)에만' | '', text}], aq [{at 'x.y' | 'rx', q}], read [text],
  rq [record quote as shown], ev [{id '(가)-1', kind guide|hira|label|record|rule, src, page, quote}].

Screen texts (screen_text, applied here to every Korean text the evaluators read — never to a verbatim quote of the CDSS
answer, the patient record or a guideline): the report's working words become the screen's (PI 2026-12-09 「판정표현도 항상
감점 없음, 감점」): Met (−1) / Met → 감점, Not met (0) / Not met → 감점 없음, the noun 충족 as a verdict (충족이다 / 충족입니다 /
충족이므로 / 충족이며 / 충족이라 / 충족으로 보 / 충족(Not met (0)) / 충족 판정 / 충족을 주) → 감점 없음 — never the verb
(충족하지 / 충족한다 / 충족하므로 …) and never 미충족 / 불충족 / '기준 충족' (a reimbursement or exemption condition);
Rater → AI 채점; part → 조항; reference_ids / 근거 ID → 근거 번호; answer_quotes → 답 인용; next_visit → 다음 방문;
exception → 예외; '(시험지 안내)' dropped. Korean particles after a replaced word are fixed (both '감점' and '감점 없음' end in a
consonant). A scoring-rule text (보정 규칙) is replaced as a whole by its reviewed wording in the set's rule file
(gc.expert.rules, keyed by the sha1 of the report's text; a missing one → [missing-rule-text]) — the report's own wording
holds working notes (document section numbers, dated decisions) that are not for the evaluators.
"""
import hashlib
import re

from .common import PATIENT_RE, rel

HEAD = re.compile(r'^# (%s) 최종보고서 — 전체 모델 \(E11_(%s)\)\s*$' % (PATIENT_RE, PATIENT_RE))
_MODEL = re.compile(r'^## (\d+)\. (.+?)\s*$')
_RUN = re.compile(r'^실행 `([^`]+)` · CDSS `[^`]+` · AI Rater (.+?) · AI 감사 (.+?)\s*$')
_SEC = re.compile(r'^### 채점 — (?:Phase 1|조합 (\d): .+?)\s*$')
_Q = re.compile(r'^#### (\d\.\d) (.+?)\s*$')
_EL = re.compile(r'^\*\*(Q\d\.\d-\d\d) (.+?)\*\*\s*$')
_V = r'(Met \([−\-–]1\)|Not met \(0\))'
_H_RATER = re.compile(r'^\*\*AI Rater\*\* \((.+?)\) · 판정 감점 기준 ' + _V + r'\s*$')
_H_IND = re.compile(r'^\*\*AI 감사\*\* \((.+?)\) · 1단계 독립 채점: 판정 감점 기준 ' + _V + r'\s*$')
_H_AUD = re.compile(r'^\*\*AI 감사\*\* \((.+?)\) · 2단계 Rater 판정 감사: ([✓△✗]) (문제 없음|미세한 오류|중대한 오류) · '
                    r'최종 판정 감점 기준 ' + _V + r'( \(Rater와 다름\))?\s*$')
_MARK = {'✓': ('ok', '문제 없음'), '△': ('minor', '미세한 오류'), '✗': ('major', '중대한 오류')}

_B_COND = re.compile(r'^- 적용한 감점 조건 (\([가-힣]\)): (.+)$')
_B_EX = re.compile(r'^- 감점하지 않는 경우 ([①-⑳])(?: \[([^\]]+)\])?: (.+)$')
_B_TYPE = re.compile(r'^- 감점 유형: (.+)$')
_B_REASON = re.compile(r'^- 사유: (.+)$')
_B_AREASON = re.compile(r'^- 감사 사유: (.+)$')
_B_FAULT = re.compile(r'^- Rater의 잘못 \[([^\]]+)\]: (.+)$')
_B_AQ = re.compile(r'^- 답 인용 \[(?:답 (\d\.\d)|(처방))\]: “(.*)”\s*$')
_B_AQ_NONE = re.compile(r'^- 답 인용: 없음\s*$')
_B_READ = re.compile(r'^- 읽은 답: (.+)$')
_B_RQ = re.compile(r'^- 기록 인용: “(.*)”\s*$')
_B_EV = re.compile(r'^- 근거 (\([가-힣]\)|[①-⑳])-(\d+) · (.+?): “(.*)”\s*$')

VERDICT = {'Not met (0)': 'met'}   # anything else matched by _V is Met (−1) = code 'deducted' (formats 3–4: _V3)
FAULT_CATS = ('답변에 있는 내용을 없다고 봄', '답변에 없는 내용을 있다고 봄', '감점 기준을 잘못 적용함', '환자 기록을 잘못 읽음',
              '근거가 판정을 뒷받침하지 않음', '임상적으로 틀린 판단', '기타')


def _verdict(s):
    return VERDICT.get(s, 'deducted')


def ev_kind(src):
    if src.startswith('보정 규칙'):
        return 'rule'
    if src == '환자 기록':
        return 'record'
    if src.startswith('국내 허가사항'):
        return 'label'
    if src.startswith('HIRA'):
        return 'hira'
    return 'guide'


def split_src(src):
    """'ADA 2026 Sec 10 text · S235' → ('ADA 2026 Sec 10 text', 'S235'); 'ADA/EASD 2026 text · p.29' → (…, 'p.29');
    a source without a page → (src, '')."""
    m = re.match(r'^(.+?) · ((?:S\d+(?:[–-]S?\d+)?)|(?:p\.\s?\d+(?:[–-]\d+)?))$', src)
    return (m.group(1), m.group(2)) if m else (src, '')


def sha1(s):
    return hashlib.sha1(s.encode('utf-8')).hexdigest()


# ---------------------------------------------------------------------------------------------------------- screen texts
# particles after a word that ends in a vowel (Rater, part, ID …) → after a consonant (AI 채점, 조항, 감점, 감점 없음)
_P_VOWEL_TO_CONS = {'는': '은', '가': '이', '를': '을', '와': '과', '로': '으로', '랑': '이랑', '라': '이라', '라고': '이라고',
                    '라는': '이라는', '면': '이면', '며': '이며', '다': '이다', '야': '이야'}
_JOSA = r'(라고|라는|는|가|를|와|로|랑|라|면|며|다|야)?'


def _cons(p):
    return _P_VOWEL_TO_CONS.get(p, p) if p else ''


_RE_RATER = re.compile(r'(?<![A-Za-z])Rater' + _JOSA + r'(?![A-Za-z])')
_RE_PART = re.compile(r'(?<![A-Za-z_])part' + _JOSA + r'(?![A-Za-z_])')
# Met / Not met (report words) → 감점 / 감점 없음; the particle that follows already has its after-consonant form in the report
_RE_VERD = re.compile(r'(?<![A-Za-z])(?:감점 기준\s*)?(Not\s+met(?:\s*\(\s*0\s*\))?|Met(?:\s*\(\s*[−\-–]\s*1\s*\))?)(?![A-Za-z])')
# the noun 충족 as a verdict (Not met); 미충족 / 불충족 / 'X 기준 충족' / the verb forms (충족하… / 충족되… / 충족한…) are left alone
_RE_CHUNGJOK = re.compile(r'(?<![가-힣])(?<!기준 )충족(?=이다|입니다|이므로|이며|이라|으로 [보본봅봤볼]|으로 결론|\s*\(\s*Not met| 판정|을 주)')
_RE_AQ = re.compile(r'(?<![A-Za-z_])answer_quotes' + _JOSA + r'(?![A-Za-z_])')
# particles after a word that ends in a consonant (exception) → after a vowel (예외)
_P_CONS_TO_VOWEL = {'은': '는', '이': '가', '을': '를', '과': '와', '으로': '로', '이라': '라', '이며': '며', '이다': '다'}
_RE_EXC = re.compile(r'(?<![A-Za-z_])exception(으로|이라|이며|이다|은|이|을|과)?(?![A-Za-z_])')
_RE_DUP = re.compile(r'(감점 없음|감점)\s*\(\s*(?:감점 없음|감점|충족)\s*\)')   # 'Met(감점)' / '충족(Not met (0))' → one word


def screen_text(s):
    """A report text (Korean, written by the AI Rater / audit or the rubric) as the evaluators read it (see the docstring)."""
    s = str(s or '')
    s = s.replace('(시험지 안내)', '').replace('  ', ' ')
    s = re.sub(r'(?<![A-Za-z_])reference_ids(?![A-Za-z_])', '근거 번호', s)
    s = re.sub(r'근거 ID(?![A-Za-z])', '근거 번호', s)
    s = _RE_AQ.sub(lambda m: '답 인용' + _cons(m.group(1)), s)          # 'answer_quotes를' → '답 인용을'
    s = re.sub(r'(?<![A-Za-z_])next_visit(?![A-Za-z_])', '다음 방문', s)  # the report's particles already fit (은/을/이/과)
    s = _RE_EXC.sub(lambda m: '예외' + _P_CONS_TO_VOWEL.get(m.group(1) or '', m.group(1) or ''), s)   # 'exception을' → '예외를'
    s = _RE_PART.sub(lambda m: '조항' + _cons(m.group(1)), s)
    s = _RE_RATER.sub(lambda m: 'AI 채점' + _cons(m.group(1)), s)
    s = _RE_CHUNGJOK.sub('감점 없음', s)
    s = _RE_VERD.sub(lambda m: '감점 없음' if m.group(1).startswith('Not') else '감점', s)
    s = _RE_DUP.sub(lambda m: m.group(1), s)
    return s.strip()


_FAULT_PREFIX = re.compile(r'^(%s)(?:\([^)]*\))?:\s*' % '|'.join(re.escape(c) for c in FAULT_CATS))


def fault_text(cats, text):
    """The 'Rater의 잘못' text without a leading '<its one category>(…): ' (the screen shows the category as a tag)."""
    if len(cats) == 1:
        m = _FAULT_PREFIX.match(text)
        if m and m.group(1) == cats[0]:
            text = text[m.end():]
    return text


# ---------------------------------------------------------------------------------------------------------- parser
def _new_block():
    return {'conds': [], 'exempts': [], 'aq': [], 'aq_none': False, 'read': [], 'rq': [], 'ev': []}


# ---------------------------------------------------------------------------------------------------------- record quotes
_SERIES = re.compile(r'([A-Za-z가-힣][A-Za-z가-힣0-9 \-]*?) \(((?:[^()]*?;)+[^()]*)\)')
_BARE = re.compile(r'^(?:현재|\d+개월 전) \S+$')


def record_series(lines):
    """The lab series of the report's patient record (the code block under '## 환자 기록'): {name: [values]}, e.g.
    'LDL' → ['12개월 전 97mg/dL', …, '현재 96mg/dL']."""
    out, inrec, fence = {}, False, False
    for ln in lines:
        if ln.startswith('## '):
            if inrec:
                break
            inrec = ln.startswith('## 환자 기록')
            continue
        if not inrec:
            continue
        if ln.startswith('```'):
            if fence:
                break
            fence = True
            continue
        if fence:
            for m in _SERIES.finditer(ln):
                out.setdefault(m.group(1).strip(), [x.strip() for x in m.group(2).split(';')])
    return out


def record_quote(q, series):
    """A record quote as shown: a bare value of a lab series ('현재 96mg/dL', also with a stray ')') gets its series name
    ('LDL · 현재 96mg/dL'), when exactly one series holds it; any other quote is shown as written. Returns (text, None) or
    (None, message) when a bare value is in no series or in more than one."""
    v = q.strip()
    if v.endswith(')') and v.count(')') > v.count('('):
        v = v[:-1].rstrip()
    if not _BARE.match(v):
        return q, None
    hits = [n for n, vals in (series or {}).items() if v in vals]
    if len(hits) != 1:
        return None, '기록 인용 "%s" 이 환자 기록의 검사 수치 %s [bad-record-quote]' % (
            q, '어디에도 없습니다' if not hits else '여러 곳(%s)에 있어 어느 검사인지 알 수 없습니다' % ', '.join(hits))
    return '%s · %s' % (hits[0], v), None


def _bullet(blk, role, ln, where, problems, rules, series=None):
    """One bullet line of an actor block (role 'rater' | 'indep' | 'audit') into blk. Returns False on error."""
    m = _B_COND.match(ln)
    if m:
        blk['conds'].append({'part': m.group(1), 'text': screen_text(m.group(2))})
        return True
    m = _B_EX.match(ln)
    if m:
        blk['exempts'].append({'no': m.group(1), 'scope': (m.group(2) or '').strip(), 'text': screen_text(m.group(3))})
        return True
    m = _B_TYPE.match(ln)
    if m:
        if role != 'rater' or blk.get('type'):
            problems.error(where, '"감점 유형" 은 AI Rater 블록에 한 번만 둡니다 [bad-bullet]')
            return False
        blk['type'] = m.group(1).strip()
        return True
    m = _B_REASON.match(ln) if role != 'audit' else _B_AREASON.match(ln)
    if m:
        if blk.get('reason') is not None:
            problems.error(where, '사유가 두 번 있습니다 [bad-bullet]')
            return False
        blk['reason'] = screen_text(m.group(1))
        return True
    m = _B_FAULT.match(ln)
    if m:
        if role != 'audit':
            problems.error(where, '"Rater의 잘못" 은 2단계 감사 블록에만 둡니다 [bad-bullet]')
            return False
        cats = [c.strip() for c in m.group(1).split(' · ')]
        bad = [c for c in cats if c not in FAULT_CATS]
        if bad:
            problems.error(where, '"Rater의 잘못" 의 분류 "%s" 를 알 수 없습니다 — %s 중에서 [bad-fault-category]' % (bad[0], ', '.join(FAULT_CATS)))
            return False
        blk.setdefault('faults', []).append({'cats': cats, 'text': screen_text(fault_text(cats, m.group(2).strip()))})
        return True
    m = _B_AQ.match(ln)
    if m:
        blk['aq'].append({'at': m.group(1) or 'rx', 'q': m.group(3)})
        return True
    if _B_AQ_NONE.match(ln):
        blk['aq_none'] = True
        return True
    m = _B_READ.match(ln)
    if m:
        blk['read'].append(screen_text(m.group(1)))
        return True
    m = _B_RQ.match(ln)
    if m:
        q, msg = record_quote(m.group(1), series)
        if msg:
            problems.error(where, msg, '보고서의 기록 인용에 검사 이름까지 넣으세요 (예: "LDL (… 현재 96mg/dL)")')
            return False
        blk['rq'].append(q)
        return True
    m = _B_EV.match(ln)
    if m:
        src = m.group(3).strip()
        kind = ev_kind(src)
        quote = m.group(4)
        s, page = split_src(src)
        e = {'id': '%s-%s' % (m.group(1), m.group(2)), 'kind': kind, 'src': s, 'page': page, 'quote': quote}
        if kind == 'rule':
            h = sha1(quote)
            txt = (rules or {}).get(h)
            if not txt:
                problems.error(where, '채점 원칙(보정 규칙) "%s…" 의 화면 문구가 규칙 파일에 없습니다 (sha1 %s) [missing-rule-text]' % (quote[:30], h),
                               'cases/expert/gc_rules.json 의 "rules" 에 {"%s": {"orig": …, "text": …}} 를 넣으세요' % h)
                return False
            e.update({'src': '채점 원칙', 'quote': txt, 'h': h})
        elif kind == 'record':
            e.update({'src': '환자 기록 대조', 'quote': screen_text(quote)})
        blk['ev'].append(e)
        return True
    problems.error(where, '블록의 줄을 읽을 수 없습니다: "%s" [bad-bullet]' % ln[:60],
                   '"- 적용한 감점 조건 (가): …", "- 사유: …", "- 답 인용 [답 3.1]: “…”", "- 근거 (가)-1 · <출처> · <쪽>: “…”" 등')
    return False


def _finish_block(blk, role, where, problems):
    if len(blk['conds']) != 1:
        problems.error(where, '블록에 "적용한 감점 조건" 이 %d개입니다 (하나여야 함) [bad-block]' % len(blk['conds']))
        return False
    if blk.get('reason') is None:
        problems.error(where, '블록에 %s 이 없습니다 [bad-block]' % ('"감사 사유"' if role == 'audit' else '"사유"'))
        return False
    if blk['aq_none'] and blk['aq']:
        problems.error(where, '"답 인용: 없음" 과 답 인용이 함께 있습니다 [bad-block]')
        return False
    return True


def parse(path, lines, models, problems, rules=None):
    """Format 5 → [unit] (unit = {key, patient, model, run, items, all, conc, where, lines, fmt}); rules {sha1: screen text}."""
    where = lambda n: '%s:%d' % (rel(path), n)
    m = HEAD.match(lines[0])
    if not m or m.group(1) != m.group(2):
        problems.error(where(1), '전체 모델 최종보고서의 제목 줄을 읽을 수 없습니다 [bad-title]', '형식: # P051 최종보고서 — 전체 모델 (E11_P051)')
        return []
    patient = m.group(1)
    series = record_series(lines)
    units, cur = [], None
    sec = None            # combination of the current 채점 section (0 = Phase 1), None outside the 채점 sections
    question = None
    elem = None           # the current judgment {id, title, line, blocks: [(role, header match, blk, line)]}
    blk = None
    want_n = 0

    def close_elem():
        nonlocal elem, blk
        if elem is None:
            return
        e, elem, blk = elem, None, None
        roles = [b[0] for b in e['blocks']]
        if roles != ['rater', 'indep', 'audit']:
            problems.error(where(e['line']), '%s: 블록 순서가 AI Rater → 1단계 독립 채점 → 2단계 감사가 아닙니다 (%s) [bad-element]' % (
                e['id'], ' → '.join(roles) or '없음'))
            return
        ok = all(_finish_block(b[2], b[0], where(b[3]), problems) for b in e['blocks'])
        if not ok:
            return
        (_, hr, br, lr), (_, hi, bi, _li), (_, ha, ba, la) = e['blocks']
        rater_code = models.judge_code_of(hr.group(1), 'rater')
        aud_codes = (models.judge_code_of(hi.group(1), 'audit'), models.judge_code_of(ha.group(1), 'audit'))
        if not rater_code or not aud_codes[0] or aud_codes[0] != aud_codes[1]:
            problems.error(where(lr), '%s: AI Rater "%s" / AI 감사 "%s" 를 cases/models.json ai_models 에서 찾을 수 없거나 두 감사 블록이 다릅니다 [unknown-ai-model]' % (
                e['id'], hr.group(1), ha.group(1)))
            return
        if (rater_code, aud_codes[0]) != cur['judges']:
            problems.error(where(lr), '%s: 블록의 AI 모델이 이 모델 장의 "실행" 줄과 다릅니다 [judge-mismatch]' % e['id'])
            return
        v = _verdict(hr.group(2))
        if br.get('type') and v != 'deducted':
            problems.error(where(lr), '%s: 감점 없음 판정에 "감점 유형" 이 있습니다 [bad-type]' % e['id'])
            return
        if v == 'deducted' and not br.get('type'):
            problems.error(where(lr), '%s: 감점 판정에 "감점 유형" 이 없습니다 [no-type]' % e['id'])
            return
        mark, mark_txt = _MARK[ha.group(2)]
        if ha.group(3) != mark_txt:
            problems.error(where(la), '%s: 감사 표시 %s 와 "%s" 가 맞지 않습니다 [bad-audit]' % (e['id'], ha.group(2), ha.group(3)))
            return
        fin = _verdict(ha.group(4))
        differs = bool(ha.group(5))
        if (fin != v) != differs or (mark == 'major') != differs:
            problems.error(where(la), '%s: ✗ 는 최종 판정이 AI Rater 와 다를 때만, "(Rater와 다름)" 과 함께 씁니다 [bad-audit]' % e['id'])
            return
        indep_v = _verdict(hi.group(2))
        faults = ba.get('faults') or []
        if (mark == 'ok') != (not faults) or len(faults) > 1:
            problems.error(where(la), '%s: "Rater의 잘못" 은 △/✗ 일 때 한 번, ✓ 일 때는 없어야 합니다 [bad-fault]' % e['id'])
            return
        cats = []
        for f in faults:
            for c in f['cats']:
                if c not in cats:
                    cats.append(c)
        rater = {'verdict': v, 'type': br.get('type', ''), 'reason': br['reason'], 'quotes': [x['q'] for x in br['aq']],
                 'quotes_raw': '', 'refs': []}
        for k in ('conds', 'exempts', 'aq', 'aq_none', 'read', 'rq', 'ev'):
            rater[k] = br[k]
        indep = {'verdict': indep_v, 'reason': bi['reason']}
        for k in ('conds', 'exempts', 'aq', 'aq_none', 'read', 'rq', 'ev'):
            indep[k] = bi[k]
        audit = {'mark': mark, 'corrected': fin if mark == 'major' else None, 'category': ' · '.join(cats),
                 'explanation': ba['reason'], 'faults': faults, 'refs': [], 'evidence': [], 'final': fin, 'indep': indep}
        for k in ('conds', 'exempts', 'aq', 'aq_none', 'read', 'rq', 'ev'):
            audit[k] = ba[k]
        combo = e['combo']
        qid = e['id'][1:4]
        phase = 'P1' if combo == 0 else 'P' + e['id'][1]
        tkey = cur['key'] + '|' + (phase if combo == 0 else 'C%d|%s' % (combo, phase))
        item_id = '%s|%s|%s' % (cur['key'], ('C%d' % combo) if combo else 'P1', e['id'])
        if item_id in cur['all']:
            problems.error(where(e['line']), '판정 %s 가 두 번 있습니다 [duplicate-row]' % item_id)
            return
        b = cur['conc'].setdefault(tkey, {'n': 0, 'met_raw': 0, 'met_ai': 0})
        b['n'] += 1
        b['met_raw'] += 1 if v == 'met' else 0
        b['met_ai'] += 1 if fin == 'met' else 0
        cur['lines'][item_id] = {'row': lr, 'element': e['line'], 'question': e['qline']}
        rec = {'id': item_id, 'unit': cur['key'], 'patient': patient, 'combo': combo, 'question': qid,
               'question_text': e['qtext'], 'element': e['id'], 'title': e['title'], 'criterion': '', 'source': None,
               'rater': rater, 'audit': audit, 'audits': [audit], 'final': fin, 'finals': [fin], 'target_key': tkey,
               'basis': '', 'nf': [], 'fmt': 5}
        cur['all'][item_id] = rec
        if mark != 'ok':
            cur['items'].append(rec)

    for ln_no, ln in enumerate(lines, 1):
        mm = _MODEL.match(ln)
        if mm and not ln.startswith('## 환자') and not ln.startswith('## 요약'):
            close_elem()
            want_n += 1
            code = models.code_of(mm.group(2))
            if int(mm.group(1)) != want_n:
                problems.error(where(ln_no), '모델 장 번호가 %s 입니다 (%d 이어야 함) [bad-model-number]' % (mm.group(1), want_n))
            if not code:
                problems.error(where(ln_no), 'CDSS 모델 "%s" 을 cases/models.json 에서 찾을 수 없습니다 [unknown-model]' % mm.group(2),
                               'cases/models.json 의 해당 모델 aliases 에 넣으세요')
                cur, sec = None, None
                continue
            cur = {'patient': patient, 'model': code, 'run': None, 'items': [], 'all': {}, 'conc': {}, 'fmt': 5,
                   'where': where(ln_no), 'lines': {}, 'key': patient + '_' + code, 'judges': None}
            if any(u['key'] == cur['key'] for u in units):
                problems.error(where(ln_no), '%s 장이 두 번 있습니다 [duplicate-key]' % cur['key'])
                cur = None
                continue
            units.append(cur)
            sec, question = None, None
            continue
        if ln.startswith('## '):
            close_elem()
            cur, sec = None, None
            continue
        if cur is None:
            continue
        if cur['run'] is None and ln.startswith('실행 '):
            mr = _RUN.match(ln)
            if not mr:
                problems.error(where(ln_no), '"실행 `…` · CDSS `…` · AI Rater … · AI 감사 …" 줄을 읽을 수 없습니다 [no-model-line]')
                continue
            rc, ac = models.judge_code_of(mr.group(2), 'rater'), models.judge_code_of(mr.group(3), 'audit')
            if not rc or not ac:
                problems.error(where(ln_no), 'AI Rater "%s" / AI 감사 "%s" 를 cases/models.json ai_models 에서 찾을 수 없습니다 [unknown-ai-model]' % (
                    mr.group(2), mr.group(3)))
                continue
            cur['run'], cur['judges'] = mr.group(1), (rc, ac)
            continue
        if ln.startswith('### '):
            close_elem()
            ms = _SEC.match(ln)
            if ms:
                sec = int(ms.group(1)) if ms.group(1) else 0
            elif ln.startswith('### 채점'):
                problems.error(where(ln_no), '채점 장 머리 줄을 읽을 수 없습니다: "%s" [bad-section]' % ln[:50])
                sec = None
            else:
                sec = None
            question = None
            continue
        if sec is None:
            continue
        if ln.startswith('#### '):
            close_elem()
            mq = _Q.match(ln)
            if not mq:
                problems.error(where(ln_no), '질문 머리 줄을 읽을 수 없습니다: "%s" [bad-question]' % ln[:50])
                question = None
                continue
            question = {'id': mq.group(1), 'text': mq.group(2).strip(), 'line': ln_no}
            continue
        if not ln.strip() or ln.startswith('<!--') or ln.startswith('> '):
            continue
        me = _EL.match(ln)
        if me:
            close_elem()
            el = me.group(1)
            if not question or question['id'] != el[1:4]:
                problems.error(where(ln_no), '채점 항목 %s 위에 같은 번호의 질문 머리 줄(#### %s …)이 없습니다 [no-question]' % (el, el[1:4]))
                continue
            if (sec == 0) != (el[1] == '1'):
                problems.error(where(ln_no), '%s 가 %s 장에 있습니다 [phase-mismatch]' % (el, 'Phase 1' if sec == 0 else '조합 %d' % sec))
                continue
            elem = {'id': el, 'title': me.group(2).strip(), 'line': ln_no, 'combo': sec, 'qtext': question['text'],
                    'qline': question['line'], 'blocks': []}
            continue
        hdr = None
        for role, rx in (('rater', _H_RATER), ('indep', _H_IND), ('audit', _H_AUD)):
            mh = rx.match(ln)
            if mh:
                hdr = (role, mh)
                break
        if hdr:
            if elem is None:
                problems.error(where(ln_no), '블록 머리 줄 위에 채점 항목 줄(**Qx.y-nn 제목**)이 없습니다 [block-without-element]')
                continue
            blk = _new_block()
            elem['blocks'].append((hdr[0], hdr[1], blk, ln_no))
            continue
        if ln.startswith('**AI'):
            problems.error(where(ln_no), '블록 머리 줄을 읽을 수 없습니다: "%s" [bad-block-head]' % ln[:70])
            if elem is not None:
                elem['blocks'].append(('bad', None, _new_block(), ln_no))
            continue
        if ln.startswith('- '):
            if elem is None or blk is None:
                problems.error(where(ln_no), '블록 머리 줄 없이 목록 줄이 있습니다 [orphan-bullet]')
                continue
            if not _bullet(blk, elem['blocks'][-1][0], ln, where(ln_no), problems, rules, series):
                elem['blocks'][-1] = ('bad',) + elem['blocks'][-1][1:]
            continue
        problems.error(where(ln_no), '채점 장의 줄을 읽을 수 없습니다: "%s" [bad-line]' % ln[:60])
    close_elem()
    for u in units:
        if u['run'] is None:
            problems.error(u['where'], '%s 장에 "실행 `…`" 줄이 없습니다 [no-model-line]' % u['key'])
    return [u for u in units if u['run'] is not None]
