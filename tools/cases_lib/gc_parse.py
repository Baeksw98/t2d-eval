"""GC sources: 채점·감사 검증 reports → the judgments physicians re-check (refactor of tools/build_gc_data.py).

Two source formats, one report per patient × model (several reports may share a file; the model alias is looked up in
cases/models.json):
  1. "# E11_<PID> · <model alias> 채점·감사 검증 자료" (set v1): judgment rows of 8 cells
     (단위 | 판정 | 유형 | 답 인용 | Rater 사유 | 감사 | 채점표 적용 근거 | 의사 검증); a △/✗ audit cell carries "[오류 유형]" and 〔근거〕.
  2. "# E11_<PID> 최종 채점 보고" + a line "실행 `<run>` · CDSS <model alias> · 시험지 …" (set v3): rows of 6 cells
     (단위 | 판정 | 유형 | 답 인용 | Rater 사유 | 감사); the audit cell is "✓", "△ <의견>" or "✗ → 충족|감점 <의견>" (오류 유형 optional).
  3. "# Part X: …" holding blocks "## 블록 n/N · E11_<PID> · CDSS <model alias>" (set v4; parse_part): the same layout one heading
     level deeper, the element line ends with "— 출처: <guideline> “<원문>”", verdicts are "Met (−1)" (감점 기준에 들어맞음 = 감점) /
     "Not met (0)" (= 감점 없음, the code 'met' of formats 1–2), and rows have 9 cells (단위 | 판정 | 유형 | 답 인용 | Rater reference |
     Rater 사유 | 감사 1 | 감사 2 | 의사 검증) with two AI audits. References are "〔label〕 “quote”" pairs; a quote the report's code could not
     find in its source is marked "(원문에서 찾지 못함)" / "(답안 원문에서 찾지 못함)" and the record keeps that in 'nf'.

Every scored judgment is read into unit['all'] (✓ = audit mark 'ok') and counts toward concordance_base (n, met_raw, met_ai per
TargetKey). Which judgments physicians check is the set's choice (cases/sets/<id>.json):
  - default (set v1): only the judgments the AI audit flagged (△ minor / ✗ major) = unit['items'];
  - "gc": {"items": [{"id": …, "why": …}, …]}: exactly the listed judgments, in that order (✓, △ and ✗ alike), e.g. all ✗,
    the clinically meaningful △ and a risk-based sample of ✓ judgments, so physicians rate the AI Rater and the AI audit separately.
"""
import re

import json

from . import gc_parse5
from .common import PATIENT_RE, ROOT, rel

SCOPE = 'AI audit flagged (△/✗) judgments only'
_HEAD = re.compile(r'^# E11_(%s) · (.+?) 채점·감사 검증 자료' % PATIENT_RE)
_HEAD2 = re.compile(r'^# E11_(%s) 최종 채점 보고\s*$' % PATIENT_RE)
_CDSS = re.compile(r'(?:^|·)\s*CDSS (.+?)\s*·\s*시험지')

# The audit / rubric notes are written against the scoring pipeline's internal record (field names, rule numbers).
# Physicians see these texts as they are (감사 의견, 감사 근거, 채점표 적용 근거, 채점표 감사 메모), so internal names
# are mapped to the labels used on screen. (field, on-screen label, label's last syllable has a final consonant)
FIELD_LABELS = [
    ('guideline_quotes', 'AI 채점이 인용한 채점 기준 문구(이 화면에는 표시하지 않음)', False),
    ('answer_quotes', 'AI 채점의 「인용한 답변」', True),
    ('combination_condition', '채점표 조합 조건', True),
    ('record_evidence', '채점표 기록 근거', False),
    ('reason', 'AI 채점의 「판정 사유」', False),
    ('decision', '결정', True),
]
PARTICLE = {'이': 0, '가': 0, '은': 1, '는': 1, '을': 2, '를': 2, '과': 3, '와': 3, '으로': 4, '로': 4}
PARTICLE_FORMS = [('이', '가'), ('은', '는'), ('을', '를'), ('과', '와'), ('으로', '로')]


def humanize(s):
    """Map pipeline-internal names and rule references in a display text to plain on-screen wording."""
    s = str(s or '')
    # prescription JSON quoted as evidence: "drug": "X" … "decision": "Y"  →  X (Y)
    s = re.sub(r'\s*…\s*"decision":\s*"([^"]*)"', r' (\1)', s)
    s = re.sub(r'"drug":\s*"([^"]*)"', r'\1', s)
    for field, label, batchim in FIELD_LABELS:
        def rep(m, label=label, batchim=batchim):
            p = m.group(1) or ''
            if p in PARTICLE:
                p = PARTICLE_FORMS[PARTICLE[p]][0 if batchim else 1]
            return label + p
        s = re.sub(r'(?<![A-Za-z_])' + field + r'(?![A-Za-z_])(으로|로|이|가|은|는|을|를|과|와)?', rep, s)
    s = re.sub(r'규칙\s*\d+\s*에\s*따라', '채점 원칙에 따라', s)
    s = re.sub(r'규칙\s*\d+', '채점 원칙', s)
    s = s.replace('(금지형 항목: 기록만으로 적용)', '(환자 기록만으로 적용 여부를 정하는 항목)')
    s = s.replace('금지형 규칙의 기록 확인', '환자 기록 확인')
    s = s.replace('금지형 항목', '환자 기록만으로 적용 여부를 정하는 항목')
    s = re.sub(r';\s*확정[^;〕]*\(작성\)', '', s)          # rubric-audit bookkeeping tail inside 〔…〕
    return s.strip()


def humanize_evidence(e):
    e = humanize(e)
    k = e.find('“')
    if k > 0:   # label part only: "가이드라인 ADA 2026 Sec 8 text; Sec 9 text" → "… Sec 8; Sec 9"
        e = re.sub(r'\s+text(?=\s*[;:,]|\s*$)', '', e[:k]) + e[k:]
    return e


_ELEM = re.compile(r'^\*\*(Q\d\.\d-\d\d) (.+?)\*\* — 감점 기준: (.+)$')
MAX_COMBOS = 3          # candidate regimens per CDSS answer (Phase 2 summary always lists 3)
_ROW = re.compile(r'^\| (조합 (\d)|Phase 1) \|')
_TABLE_HEAD = '| 단위 | 판정 |'
_AUDIT_FIX = re.compile(r'^[✗✘]\s*(?:→|->)\s*(충족|감점)')
ROW_CELLS = 8   # format 1: 단위 | 판정 | 유형 | 답 인용 | Rater 사유 | 감사 | 채점표 적용 근거 | 의사 검증
ROW_CELLS2 = 6  # format 2: 단위 | 판정 | 유형 | 답 인용 | Rater 사유 | 감사


def _verdict(cell):
    """'○ 충족' → met, '−1 감점' → deducted (ASCII '-1' / en dash '–1' accepted), '채점하지 않음' → None, else ''."""
    c = cell.strip()
    if c.startswith('○'):
        return 'met'
    if re.match(r'^[−\-–]1(?!\d)', c):
        return 'deducted'
    if c.startswith('채점하지 않음'):
        return None
    return ''


_PART = re.compile(r'^# Part [A-Z]+\b')
_BLOCK = re.compile(r'^## 블록 (\d+)/(\d+) · E11_(%s) · CDSS (.+?)\s*$' % PATIENT_RE)
_REF = re.compile(r'〔([^〕]+)〕\s*“([^”]*)”(\s*\((?:답안 )?원문에서 찾지 못함\))?')
_NF = re.compile(r'\((?:답안 )?원문에서 찾지 못함\)')
_V3 = {'Not met (0)': 'met', 'Met (−1)': 'deducted', 'Met (-1)': 'deducted', 'Met (–1)': 'deducted'}
ROW_CELLS3 = 9   # format 3: 단위 | 판정 | 유형 | 답 인용 | Rater reference | Rater 사유 | 감사 1 | 감사 2 | 의사 검증
N_AUDITS3 = 2


def ref_label(lab):
    """A reference label as shown on screen: the Rater's bare '감점 기준' / '지침 기준' / 'standard' name the element's texts;
    'CDSS 답변 2/5.4', '… 3/Q2.1', '… 조합 1 2.2' → 'CDSS 답변 조합 N, x.y'; 'CDSS 답변 Phase 1 1.2' → 'CDSS 답변 1.2'; 'ADA …' → '가이드라인 ADA …'."""
    lab = re.sub(r'\s+', ' ', lab).strip()
    if lab == '감점 기준':
        return '채점 항목 감점 기준'
    if lab in ('지침 기준', 'standard'):
        return '채점 항목 지침 기준'
    m = re.match(r'^CDSS 답변 (?:조합 )?(\d),? ?/?Q?(\d\.\d)$', lab)
    if m:
        return 'CDSS 답변 조합 %s, %s' % (m.group(1), m.group(2))
    m = re.match(r'^CDSS 답변 Phase 1,? (1\.\d)$', lab)
    if m:
        return 'CDSS 답변 ' + m.group(1)
    if re.match(r'^(ADA|KDA|EASD|HIRA)\b', lab):
        lab = '가이드라인 ' + lab
    return humanize_evidence(lab)


def parse_refs(cell):
    """'〔label〕 “quote” (원문에서 찾지 못함) …' → ([{label, quote, nf}], leftover text). leftover = what is not a reference."""
    refs = [{'label': ref_label(m.group(1)), 'quote': m.group(2).strip(), 'nf': bool(m.group(3))} for m in _REF.finditer(cell)]
    return refs, _REF.sub('', cell).strip()


def parse_audit3(cell):
    """One audit cell of format 3 → (audit dict, error text or '')."""
    a = cell.strip()
    if a[:1] == '✘':
        a = '✗' + a[1:]
    if not a or a[0] not in '✓△✗':
        return None, '감사 칸 "%s" 을 읽을 수 없습니다 — "✓ …", "△ […] …", "✗ → Met (−1) …", "✗ → Not met (0) …" 중 하나 [bad-audit]' % a[:24]
    mark = {'✓': 'ok', '△': 'minor', '✗': 'major'}[a[0]]
    corrected = None
    body = a[1:].strip()
    if mark == 'major':
        m = re.match(r'^(?:→|->)\s*(Met \([−\-–]1\)|Not met \(0\))\s*', body)
        if not m:
            return None, '감사 칸 "%s" — 판정을 바꾸는 ✗ 는 "✗ → Met (−1)" 또는 "✗ → Not met (0)" 으로 시작해야 합니다 [bad-audit]' % a[:24]
        corrected = 'met' if m.group(1).startswith('Not') else 'deducted'
        body = body[m.end():]
    cm = re.match(r'^\[([^\]]+)\]\s*', body)
    category = cm.group(1).strip() if cm else ''
    if cm:
        body = body[cm.end():]
    k = body.find('〔')
    expl, tail = (body[:k], body[k:]) if k >= 0 else (body, '')
    refs, left = parse_refs(tail)
    if left:
        return None, '감사 칸의 reference 를 읽을 수 없습니다: "%s" — 형식 〔출처〕 “인용” [bad-ref]' % left[:40]
    expl = humanize(expl.strip())
    if mark != 'ok' and not expl:
        return None, '감사 표시(%s) 뒤에 감사 의견이 없습니다 [no-audit-text]' % a[:1]
    return {'mark': mark, 'corrected': corrected, 'category': category, 'explanation': expl, 'refs': refs,
            'evidence': ['%s: “%s”' % (r['label'], r['quote']) for r in refs]}, ''


def parse_part(path, lines, models, problems):
    """Format 3 (a Part document): one unit per block. See the module docstring."""
    units, cur, elem, question, qseen, in_table = [], None, None, None, {}, False
    where = lambda n: '%s:%d' % (rel(path), n)
    for ln_no, ln in enumerate(lines, 1):
        m = _BLOCK.match(ln)
        if ln.startswith('## 블록 ') and not m:
            problems.error(where(ln_no), '블록 머리 줄을 읽을 수 없습니다: "%s" [bad-block]' % ln[:60],
                           '형식: ## 블록 1/4 · E11_P011 · CDSS <모델 별칭>')
            cur = None
            continue
        if m:
            code = models.code_of(m.group(4))
            in_table, elem, question, qseen = False, None, None, {}
            if not code:
                problems.error(where(ln_no), '블록 머리의 CDSS 모델 "%s" 을 cases/models.json 에서 찾을 수 없습니다 [unknown-model]' % m.group(4),
                               'cases/models.json 의 해당 모델 aliases 에 넣으세요')
                cur = None
                continue
            cur = {'patient': m.group(3), 'model': code, 'run': None, 'items': [], 'all': {}, 'conc': {}, 'fmt': 3,
                   'where': where(ln_no), 'lines': {}, 'block': int(m.group(1))}
            cur['key'] = cur['patient'] + '_' + code
            units.append(cur)
            continue
        if not cur:
            continue
        if not ln.startswith('|'):
            in_table = False
        if cur['run'] is None and ln.startswith('실행 '):
            mr = re.match(r'^실행 `([^`]+)`', ln)
            mc = _CDSS.search(ln)
            if not mr or not mc or models.code_of(mc.group(1)) != cur['model']:
                problems.error(where(ln_no), '블록의 "실행 `…` · CDSS <모델> · 시험지 …" 줄이 블록 머리의 모델과 맞지 않습니다 [no-model-line]')
                units.remove(cur)
                cur = None
                continue
            cur['run'] = mr.group(1)
            continue
        if ln.startswith('#'):
            elem = None
        m = re.match(r'^#### (\d\.\d) (.+)$', ln) or re.match(r'^\*\*(1\.\d) (.+)\*\*$', ln)
        if m:
            question = {'id': m.group(1), 'text': m.group(2).strip(), 'line': ln_no}
            qseen[question['id']] = question
            elem = None
            continue
        m = _ELEM.match(ln)
        if m:
            crit = m.group(3).strip()
            k = crit.rfind(' — 출처: ')
            if k < 0:
                problems.error(where(ln_no), '채점 항목 %s 에 "— 출처: <가이드라인> “원문”" 이 없습니다 [no-source]' % m.group(1))
                elem = None
                continue
            src = crit[k + len(' — 출처: '):].strip()
            crit = crit[:k].strip()
            ms = re.match(r'^([^“]+?)\s*“(.*)”\s*$', src)   # the guideline text may quote words itself (“Multiple” means …)
            if not ms:
                problems.error(where(ln_no), '채점 항목 %s 의 출처를 읽을 수 없습니다 — 형식 "출처: <가이드라인> “원문”" [bad-source]' % m.group(1))
                elem = None
                continue
            elem = {'id': m.group(1), 'title': m.group(2).strip(), 'criterion': crit, 'line': ln_no, 'tables': 0, 'seen': set(),
                    'source': {'label': humanize_evidence(ms.group(1).strip()), 'quote': ms.group(2).strip()}}
            qid = elem['id'][1:4]
            if (qid not in qseen) if qid.startswith('1.') else (not question or question['id'] != qid):
                problems.error(where(ln_no), '채점 항목 %s 위에 같은 번호의 질문 머리 줄이 없습니다 [no-question]' % elem['id'],
                               'Phase 2–5 항목은 "#### %s 질문 제목", Phase 1 항목은 "**%s 질문 제목**" 줄 아래에 두세요' % (qid, qid))
                elem = None
            continue
        if ln.startswith('**Q'):
            elem = None
            problems.error(where(ln_no), '채점 항목 제목 줄을 읽을 수 없습니다: "%s" [bad-element]' % ln[:60],
                           '형식: **Q2.1-02 제목** — 감점 기준: … — 출처: … “…”')
            continue
        if ln.startswith(_TABLE_HEAD):
            if elem is None or elem['tables']:
                problems.error(where(ln_no), '판정 표 위에 이 표의 채점 항목 제목 줄이 없습니다 [table-without-element]')
                in_table, elem = False, None
                continue
            cells = [c.strip() for c in ln.strip().strip('|').split(' | ')]
            if len(cells) != ROW_CELLS3:
                problems.error(where(ln_no), '판정 표 머리 줄이 %d칸입니다 (%d칸이어야 함) [bad-row]' % (len(cells), ROW_CELLS3))
                in_table, elem = False, None
                continue
            elem['tables'] += 1
            in_table = True
            continue
        if not in_table:
            if elem is not None and _ROW.match(ln):
                problems.error(where(ln_no), '%s 의 판정 행이 판정 표 밖에 있습니다 [bad-table]' % elem['id'])
            continue
        if re.match(r'^\|\s*:?-', ln):
            continue
        m = _ROW.match(ln)
        cells = [c.strip() for c in ln.strip().strip('|').split(' | ')]
        if not m:
            problems.error(where(ln_no), '판정 표의 행을 읽을 수 없습니다 — 첫 칸은 "조합 1"–"조합 3" 또는 "Phase 1": "%s" [bad-row]' % ln[:50])
            continue
        if len(cells) != ROW_CELLS3:
            problems.error(where(ln_no), '판정 표의 행이 %d칸입니다 (%d칸이어야 함) [bad-row]' % (len(cells), ROW_CELLS3),
                           '열: 단위 | 판정 | 유형 | 답 인용 | Rater reference | Rater 사유 | 감사 1 | 감사 2 | 의사 검증')
            continue
        unit_label, verdict, typ, quotes, rref, reason, a1, a2, _phys = cells
        combo = int(m.group(2)) if m.group(2) else 0
        if (combo == 0) != (elem['id'][1] == '1'):
            problems.error(where(ln_no), '%s 행이 %s 항목 아래에 있습니다 [phase-mismatch]' % (unit_label, elem['id']))
            continue
        if combo > MAX_COMBOS or combo in elem['seen']:
            problems.error(where(ln_no), '%s 의 판정 표에 "%s" 행이 잘못되었습니다 (조합 번호가 크거나 두 번 있음) [dup-row]' % (elem['id'], unit_label))
            continue
        elem['seen'].add(combo)
        if verdict.startswith('채점하지 않음'):
            continue
        v = _V3.get(verdict)
        if v is None:
            problems.error(where(ln_no), '판정 "%s" 을 읽을 수 없습니다 — "Met (−1)", "Not met (0)", "채점하지 않음" 중 하나 [bad-verdict]' % verdict[:20])
            continue
        audits, bad = [], ''
        for cell in (a1, a2):
            au, err = parse_audit3(cell)
            if err:
                bad = err
                break
            audits.append(au)
        if bad:
            problems.error(where(ln_no), bad)
            continue
        if rref in ('', '–', '-'):
            rrefs = []
        else:
            rrefs, left = parse_refs(rref)
            if left or not rrefs:
                problems.error(where(ln_no), 'Rater reference 칸을 읽을 수 없습니다: "%s" — 형식 〔출처〕 “인용” [bad-ref]' % (left or rref)[:40])
                continue
        nf = []
        if _NF.search(quotes):
            nf.append('quotes')
        if any(r['nf'] for r in rrefs):
            nf.append('rater')
        for i, au in enumerate(audits):
            if any(r['nf'] for r in au['refs']):
                nf.append('audit%d' % (i + 1))
        phase = 'P1' if combo == 0 else 'P' + elem['id'][1]
        tkey = cur['key'] + '|' + (phase if combo == 0 else 'C%d|%s' % (combo, phase))
        finals = [au['corrected'] or v for au in audits]
        b = cur['conc'].setdefault(tkey, {'n': 0, 'met_raw': 0, 'met_ai': 0, 'met_ai2': 0})
        b['n'] += 1
        b['met_raw'] += 1 if v == 'met' else 0
        b['met_ai'] += 1 if finals[0] == 'met' else 0
        b['met_ai2'] += 1 if finals[1] == 'met' else 0
        qid = elem['id'][1:4]
        qrec = qseen.get(qid)
        item_id = '%s|%s|%s' % (cur['key'], ('C%d' % combo) if combo else 'P1', elem['id'])
        cur['lines'][item_id] = {'row': ln_no, 'element': elem['line'], 'question': qrec['line'] if qrec else elem['line']}
        rec = {
            'id': item_id, 'unit': cur['key'], 'patient': cur['patient'], 'combo': combo, 'question': qid,
            'question_text': qrec['text'] if qrec else '', 'element': elem['id'], 'title': elem['title'],
            'criterion': elem['criterion'], 'source': elem['source'],
            'rater': {
                'verdict': v, 'type': '' if typ in ('', '–') else typ,
                'quotes': [] if quotes in ('', '–') else re.findall(r'“([^”]*)”(?:\s*\((?:답안 )?원문에서 찾지 못함\))?', quotes),
                'quotes_raw': '' if quotes in ('', '–') else quotes,
                'reason': humanize(reason),
                'refs': rrefs,
            },
            'audit': audits[0], 'audits': audits,
            'final': finals[0], 'finals': finals,
            'target_key': tkey, 'basis': '', 'nf': nf,
        }
        cur['all'][item_id] = rec
        if any(au['mark'] != 'ok' for au in audits):
            cur['items'].append(rec)       # default selection (no gc.items): judgments either audit flagged
    for u in units:
        if u['run'] is None:
            problems.error(u['where'], '%s 블록에 "실행 `…` · CDSS …" 줄이 없습니다 [no-model-line]' % u['key'])
    return [u for u in units if u['run'] is not None]


RULES_PATH = 'cases/expert/gc_rules.json'


def load_rules(problems):
    """The reviewed screen wording of the format-5 scoring rules ({sha1 of the report's text: text}; gc_parse5)."""
    p = ROOT / RULES_PATH
    if not p.exists():
        return {}
    try:
        d = json.loads(p.read_text(encoding='utf-8'))
    except ValueError as e:
        problems.error(RULES_PATH, '채점 원칙 파일을 읽을 수 없습니다: %s [bad-rules-file]' % e)
        return {}
    out = {}
    for h, r in (d.get('rules') or {}).items():
        if gc_parse5.sha1(r.get('orig', '')) != h or not str(r.get('text', '')).strip():
            problems.error(RULES_PATH, '채점 원칙 %s: orig 의 sha1 이 키와 다르거나 text 가 비었습니다 [stale-rule-text]' % h)
            continue
        out[h] = r['text'].strip()
    return out


def parse(path, models, problems):
    """Parse one report file. Returns [unit] with unit = {key, patient, model, run, items, conc, where, lines}.

    A report that deviates from the format in one place is reported (file:line), never silently mis-read:
    [bad-element] an element header line that is not '**Q2.1-02 제목** — 감점 기준: …'; [table-without-element] a judgment
    table with no element header of its own; [bad-row] a row of a judgment table without the 8 cells or with another unit
    label; [bad-verdict] a verdict other than ○ / −1 / 채점하지 않음; [bad-audit] an audit cell other than ✓ / △ … /
    ✗ → 충족|감점 …; [phase-mismatch] a Phase 1 row under a Phase 2–5 element (or a 조합 row under a Q1.x element).
    The element is reset at every heading and question header, so rows never attach to an earlier element.
    """
    lines = path.read_text(encoding='utf-8').split('\n')
    if lines and _PART.match(lines[0]):
        return parse_part(path, lines, models, problems)
    if lines and gc_parse5.HEAD.match(lines[0]):     # format 5 (set v9~): one patient, every CDSS model, three AI blocks
        return gc_parse5.parse(path, lines, models, problems, rules=load_rules(problems))
    units, cur, elem, question = [], None, None, None
    qseen = {}
    in_table = False
    where = lambda n: '%s:%d' % (rel(path), n)
    for ln_no, ln in enumerate(lines, 1):
        m2 = _HEAD2.match(ln)
        if m2:   # format 2: the model is named on the "실행 … · CDSS <alias> · 시험지 …" line that follows
            in_table = False
            cur = {'patient': m2.group(1), 'model': None, 'run': None, 'items': [], 'all': {}, 'conc': {}, 'fmt': 2,
                   'where': where(ln_no), 'lines': {}}
            units.append(cur)
            elem = None
            question = None
            qseen = {}
            continue
        if cur and cur.get('fmt') == 2 and cur['model'] is None and ln.startswith('실행 '):
            mc = _CDSS.search(ln)
            code = models.code_of(mc.group(1)) if mc else None
            if not code:
                problems.error(where(ln_no), '보고서 머리의 CDSS 모델 "%s" 을 cases/models.json 에서 찾을 수 없습니다 [unknown-model]' %
                               (mc.group(1) if mc else ln[:60]), 'cases/models.json 의 해당 모델 aliases 에 넣으세요')
                units.remove(cur)
                cur = None
                continue
            cur['model'] = code
            cur['key'] = cur['patient'] + '_' + code
        m = _HEAD.match(ln)
        if m:
            code = models.code_of(m.group(2))
            in_table = False
            if not code:
                problems.error(where(ln_no), '보고서 제목의 모델 "%s" 을 cases/models.json 에서 찾을 수 없습니다 [unknown-model]' % m.group(2),
                               'cases/models.json 의 해당 모델 aliases 에 "%s" 를 넣으세요' % m.group(2))
                cur = None
                continue
            cur = {'patient': m.group(1), 'model': code, 'run': None, 'items': [], 'all': {}, 'conc': {}, 'fmt': 1,
                   'where': where(ln_no), 'lines': {}}
            cur['key'] = cur['patient'] + '_' + cur['model']
            units.append(cur)
            elem = None
            question = None
            qseen = {}
            continue
        if not cur:
            continue
        if cur['model'] is None and (ln.startswith('**Q') or ln.startswith('| ')):
            problems.error(where(ln_no), '보고서 머리에 "실행 `…` · CDSS <모델> · 시험지 …" 줄이 없어 모델을 알 수 없습니다 [no-model-line]')
            units.remove(cur)
            cur = None
            continue
        if not ln.startswith('|'):
            in_table = False
        m = re.match(r'^실행 `([^`]+)`', ln)
        if m and not cur['run']:
            cur['run'] = m.group(1)
        if ln.startswith('#'):
            elem = None          # a heading ends the element (its rows never carry over to the next section)
        m = re.match(r'^### (\d\.\d) (.+)$', ln)
        if m:
            question = {'id': m.group(1), 'text': m.group(2).strip(), 'line': ln_no}
            qseen[question['id']] = question
            elem = None
            continue
        m = re.match(r'^\*\*(1\.\d) (.+)\*\*$', ln)
        if m:
            question = {'id': m.group(1), 'text': m.group(2).strip(), 'line': ln_no}
            qseen[question['id']] = question
            elem = None
            continue
        m = _ELEM.match(ln)
        if m:
            elem = {'id': m.group(1), 'title': m.group(2).strip(), 'criterion': m.group(3).strip(), 'line': ln_no, 'tables': 0,
                    'seen': set()}
            qid = elem['id'][1:4]
            # Phase 2–5: the element sits under its own "### x.y" header. Phase 1: both "**1.1 …**" and "**1.2 …**"
            # come first and their elements follow, so it is enough that the matching question appeared in this report.
            if (qid not in qseen) if qid.startswith('1.') else (not question or question['id'] != qid):
                problems.error(where(ln_no), '채점 항목 %s 위에 같은 번호의 질문 머리 줄이 없습니다%s [no-question]'
                               % (elem['id'], (' (지금 질문은 %s)' % question['id']) if question else ''),
                               'Phase 2–5 항목은 "### %s 질문 제목", Phase 1 항목은 "**%s 질문 제목**" 줄 아래에 두세요 — 항목 번호(Q%s-…)와 질문 번호가 같아야 합니다'
                               % (qid, qid, qid))
                elem = None
            continue
        if ln.startswith('**Q'):
            elem = None
            problems.error(where(ln_no), '채점 항목 제목 줄을 읽을 수 없습니다: "%s" [bad-element]' % ln[:60],
                           '형식: **Q2.1-02 제목** — 감점 기준: … (굵게 표시 ** 와 em dash "—" 를 그대로 쓰세요)')
            continue
        if ln.startswith(_TABLE_HEAD):
            if elem is None or elem['tables']:
                problems.error(where(ln_no), '판정 표 위에 이 표의 채점 항목 제목 줄이 없습니다 [table-without-element]',
                               '표 바로 위에 "**Q2.1-02 제목** — 감점 기준: …" 줄을 두세요')
                in_table = False
                elem = None
                continue
            elem['tables'] += 1
            in_table = True
            continue
        if not in_table:
            if elem is not None and _ROW.match(ln):
                problems.error(where(ln_no), '%s 의 판정 행이 판정 표 밖에 있습니다 — 표 머리 줄 "%s … |" 이 없거나 표가 빈 줄로 끊겼습니다 [bad-table]'
                               % (elem['id'], _TABLE_HEAD), '판정 표는 머리 줄, 구분 줄(| :-- |), 판정 행을 빈 줄 없이 이어서 쓰세요')
            continue
        if re.match(r'^\|\s*:?-', ln):      # | :-- | separator row
            continue
        m = _ROW.match(ln)
        cells = [c.strip() for c in ln.strip().strip('|').split(' | ')]
        if not m:
            problems.error(where(ln_no), '판정 표의 행을 읽을 수 없습니다 — 첫 칸은 "조합 1"–"조합 %d" 또는 "Phase 1" 이어야 합니다: "%s" [bad-row]'
                           % (3, ln[:50]), '판정 표의 열: 단위 | 판정 | 유형 | 답 인용 | Rater 사유 | 감사 | 채점표 적용 근거 | 의사 검증')
            continue
        want = ROW_CELLS2 if cur['fmt'] == 2 else ROW_CELLS
        if len(cells) != want:
            problems.error(where(ln_no), '판정 표의 행이 %d칸입니다 (%d칸이어야 함) [bad-row]' % (len(cells), want),
                           ('열: 단위 | 판정 | 유형 | 답 인용 | Rater 사유 | 감사' if cur['fmt'] == 2 else
                            '열: 단위 | 판정 | 유형 | 답 인용 | Rater 사유 | 감사 | 채점표 적용 근거 | 의사 검증') +
                           ' — 칸 안의 "|" 는 지우거나 다른 기호로 바꾸세요')
            continue
        if cur['fmt'] == 2:
            unit_label, verdict, typ, quotes, reason, audit = cells
            basis = ''
        else:
            unit_label, verdict, typ, quotes, reason, audit, basis, _phys = cells
        combo = int(m.group(2)) if m.group(2) else 0
        if (combo == 0) != (elem['id'][1] == '1'):
            problems.error(where(ln_no), '%s 행이 %s 항목 아래에 있습니다 — Phase 1 항목(Q1.x)에는 "Phase 1" 행만, Phase 2–5 항목에는 "조합 N" 행만 [phase-mismatch]'
                           % (unit_label, elem['id']))
            continue
        if combo > MAX_COMBOS:
            problems.error(where(ln_no), '"%s" 행이 있습니다 — 답변마다 후보 조합은 %d개(조합 1–%d)입니다 [bad-combo]' % (unit_label, MAX_COMBOS, MAX_COMBOS))
            continue
        if combo in elem['seen']:
            problems.error(where(ln_no), '%s 의 판정 표에 "%s" 행이 두 번 있습니다 [dup-row]' % (elem['id'], unit_label),
                           '한 항목의 표에는 조합마다(또는 Phase 1) 한 행만 둡니다 — 조합 번호를 확인하세요')
            continue
        elem['seen'].add(combo)
        v = _verdict(verdict)
        if v == '':
            problems.error(where(ln_no), '판정 "%s" 을 읽을 수 없습니다 — "○ 충족", "−1 감점", "채점하지 않음" 중 하나 [bad-verdict]' % verdict[:20])
            continue
        if v is None:
            continue
        a = audit.strip()
        corrected = None
        am = _AUDIT_FIX.match(a)
        if am:
            corrected = 'met' if am.group(1) == '충족' else 'deducted'
        elif a[:1] in ('✗', '✘') or re.match(r'^[Xx]\s*(→|->|$)', a):
            problems.error(where(ln_no), '감사 칸 "%s" 을 읽을 수 없습니다 — 감사가 판정을 바꾸면 "✗ → 충족" 또는 "✗ → 감점" [bad-audit]' % a[:24])
            continue
        elif a and a not in ('–', '-') and a[0] not in '✓△':
            problems.error(where(ln_no), '감사 칸 "%s" 을 읽을 수 없습니다 — "✓", "△ …", "✗ → 충족 …", "✗ → 감점 …" 중 하나 [bad-audit]' % a[:24])
            continue
        if a[:1] == '✘':
            a = '✗' + a[1:]
        phase = 'P1' if combo == 0 else 'P' + elem['id'][1]
        tkey = cur['key'] + '|' + (phase if combo == 0 else 'C%d|%s' % (combo, phase))
        b = cur['conc'].setdefault(tkey, {'n': 0, 'met_raw': 0, 'met_ai': 0})
        b['n'] += 1
        b['met_raw'] += 1 if v == 'met' else 0
        b['met_ai'] += 1 if (corrected or v) == 'met' else 0
        flagged = bool(a) and a[0] in '△✗'
        if flagged:
            mark = 'major' if a[0] == '✗' else 'minor'
            body = re.sub(r'^(△|[✗✘]\s*(?:→|->)\s*(충족|감점))\s*', '', a)
            cm = re.match(r'^\[([^\]]+)\]\s*', body)
            category = cm.group(1) if cm else ''
            if not category and cur['fmt'] == 1:
                problems.error(where(ln_no), '감사 표시(%s) 뒤에 오류 유형 "[…]" 이 없습니다 [no-category]' % a[:1],
                               '형식: "△ [근거 불충분] 설명 〔근거〕" 또는 "✗ → 충족 [답변 내용 오독] 설명 〔근거〕"')
                continue
            if cm:
                body = body[cm.end():]
            if cur['fmt'] == 2 and not body.strip():
                problems.error(where(ln_no), '감사 표시(%s) 뒤에 감사 의견이 없습니다 [no-audit-text]' % a[:1])
                continue
        else:
            mark, category, body = 'ok', '', ''
        # split audit explanation and its 〔evidence〕 quotes
        ev = re.findall(r'〔([^〕]+)〕', body)
        expl = humanize(re.sub(r'\s*〔[^〕]+〕', '', body).strip())
        ev = [humanize_evidence(e) for e in ev]
        qid = elem['id'][1:4]  # Q2.1-02 -> 2.1
        item_id = '%s|%s|%s' % (cur['key'], ('C%d' % combo) if combo else 'P1', elem['id'])
        qrec = qseen.get(qid)
        cur['lines'][item_id] = {'row': ln_no, 'element': elem['line'], 'question': qrec['line'] if qrec else elem['line']}
        rec = {
            'id': item_id,
            'unit': cur['key'],
            'patient': cur['patient'],
            'combo': combo,
            'question': qid,
            'question_text': qrec['text'] if qrec else '',
            'element': elem['id'],
            'title': elem['title'],
            'criterion': elem['criterion'],
            'rater': {
                'verdict': v,
                'type': '' if typ in ('', '–') else typ,
                'quotes': [] if quotes in ('', '–') else re.findall(r'“([^”]*)”(?:\s*\(답안 원문에서 찾지 못함\))?', quotes),
                'quotes_raw': '' if quotes in ('', '–') else quotes,
                'reason': humanize(reason),
            },
            'audit': {
                'mark': mark,
                'corrected': corrected,
                'category': category,
                'explanation': expl,
                'evidence': ev,
            },
            'final': corrected or v,
            'target_key': tkey,
            'basis': humanize(basis),
        }
        cur['all'][item_id] = rec
        if flagged:
            cur['items'].append(rec)
    if not units:
        problems.warn(rel(path), '보고서 제목 줄을 찾지 못했습니다 — 형식: "# E11_P052 · <모델 별칭> 채점·감사 검증 자료" (가운뎃점 · ) 또는 "# E11_P052 최종 채점 보고" [no-report-title]',
                      '이 파일의 판정은 하나도 읽지 않았습니다')
    return units


# ---------------------------------------------------------------------------------------------------------------------
# Format 4: an AI rater comparison document (set v6, "sources": {"gc_rater2": [...]}): two AI raters scored the same CDSS
# answers with the same rubric and instructions, and one AI audit audited each rater's verdicts separately.
#   "# E11_<PID> AI Rater 비교 최종본: <rater 1> · <rater 2>, 각 Rater의 <auditor> 감사"
#   "### 7.k <CDSS model alias>" → "#### Phase 1" | "#### 조합 n: …" → tables of 11 cells
#     | 항목 | 무엇을 보는가 | Rater | 판정 | 유형 | 답 인용 | Rater reference | Rater 사유 | <auditor>의 감사 | 의사 … | 의사 … |
#   two rows per element: the first names the element (+ "≠" when the two verdicts differ) and rater 1, the second (element
#   cell empty) rater 2. Cells use the format-3 conventions (verdicts Met (−1) / Not met (0), 〔label〕 “quote” references,
#   audit cells ✓ / △ [type] … / ✗ → Met (−1)|Not met (0) [type] …).
# parse_rater_compare returns {unit key: {'key', 'patient', 'model', 'where', 'pairs': {judgment id: {'line', 'r1', 'r2'}}}},
# where r1 / r2 = {'judge': code, 'rater': {verdict, type, quotes, quotes_raw, reason, refs}, 'audit': {mark, …}, 'nf': [...]}
# and the judgment id is the same as in format 3 ('P051_claude|C1|Q3.3-01'), so rater 1's side can be checked against it.
# ---------------------------------------------------------------------------------------------------------------------
_RC_HEAD = re.compile(r'^# E11_(%s) AI Rater 비교 최종본: (.+?) · (.+?), 각 Rater의 (.+?) 감사\s*$' % PATIENT_RE)
_RC_CDSS = re.compile(r'^### 7\.(\d+) (.+?)\s*$')
_RC_UNIT = re.compile(r'^#### (?:Phase 1|조합 (\d)(?::.*)?)\s*$')
RC_CELLS = 11


def _rc_side(cells, where, problems):
    """One rater row of format 4 → ({'rater', 'audit', 'nf'}, ok)."""
    _item, _what, _name, verdict, typ, quotes, rref, reason, audit = cells[:9]
    v = _V3.get(verdict)
    if v is None:
        problems.error(where, '판정 "%s" 을 읽을 수 없습니다 — "Met (−1)" 또는 "Not met (0)" [bad-verdict]' % verdict[:20])
        return None
    au, err = parse_audit3(audit)
    if err:
        problems.error(where, err)
        return None
    if rref in ('', '–', '-'):
        rrefs = []
    else:
        rrefs, left = parse_refs(rref)
        if left or not rrefs:
            problems.error(where, 'Rater reference 칸을 읽을 수 없습니다: "%s" — 형식 〔출처〕 “인용” [bad-ref]' % (left or rref)[:40])
            return None
    nf = []
    if _NF.search(quotes):
        nf.append('quotes')
    if any(r['nf'] for r in rrefs):
        nf.append('rater')
    if any(r['nf'] for r in au['refs']):
        nf.append('audit')
    rater = {
        'verdict': v, 'type': '' if typ in ('', '–') else typ,
        'quotes': [] if quotes in ('', '–') else re.findall(r'“([^”]*)”(?:\s*\((?:답안 )?원문에서 찾지 못함\))?', quotes),
        'quotes_raw': '' if quotes in ('', '–') else quotes,
        'reason': humanize(reason),
        'refs': rrefs,
    }
    return {'rater': rater, 'audit': au, 'final': au['corrected'] or v, 'nf': nf}


def parse_rater_compare(path, models, problems):
    """Format 4 (see above). Every deviation is an error with file:line; nothing is guessed."""
    lines = path.read_text(encoding='utf-8').split('\n')
    where = lambda n: '%s:%d' % (rel(path), n)
    m = _RC_HEAD.match(lines[0]) if lines else None
    if not m:
        problems.error(where(1), 'AI Rater 비교 자료의 제목 줄을 읽을 수 없습니다 [bad-rc-title]',
                       '형식: # E11_P051 AI Rater 비교 최종본: <Rater 1> · <Rater 2>, 각 Rater의 <감사 모델> 감사')
        return {}
    patient = m.group(1)
    judges = []
    for name, role in ((m.group(2), 'rater'), (m.group(3), 'rater'), (m.group(4), 'audit')):
        code = models.judge_code_of(name, role)
        if not code:
            problems.error(where(1), 'AI %s "%s" 를 cases/models.json 의 ai_models(role %s)에서 찾을 수 없습니다 [unknown-ai-model]' %
                           ('채점' if role == 'rater' else '감사', name, role), 'cases/models.json "ai_models" 에 넣으세요')
            return {}
        judges.append((code, name))
    (r1, r1_name), (r2, r2_name), (aud, _aud_name) = judges
    start = next((i for i, l in enumerate(lines) if l.startswith('## 7.')), None)
    if start is None:
        problems.error(where(1), '"## 7. …" (모델별 전체 판정) 장이 없습니다 [no-rc-tables]')
        return {}
    units, cur, combo, pending, in_table = {}, None, None, None, False
    for i in range(start + 1, len(lines)):
        ln, ln_no = lines[i], i + 1
        if ln.startswith('## '):
            break
        mc = _RC_CDSS.match(ln)
        if mc:
            code = models.code_of(mc.group(2))
            if not code:
                problems.error(where(ln_no), 'CDSS 모델 "%s" 을 cases/models.json 에서 찾을 수 없습니다 [unknown-model]' % mc.group(2))
                cur = None
                continue
            key = patient + '_' + code
            if key in units:
                problems.error(where(ln_no), '%s 가 두 번 나옵니다 [duplicate-key]' % key)
                cur = None
                continue
            cur = units[key] = {'key': key, 'patient': patient, 'model': code, 'where': where(ln_no), 'pairs': {},
                                'judges': {'r1': r1, 'r2': r2, 'audit': aud}}
            combo, pending, in_table = None, None, False
            continue
        mu = _RC_UNIT.match(ln)
        if mu:
            combo = int(mu.group(1)) if mu.group(1) else 0
            if combo > MAX_COMBOS:
                problems.error(where(ln_no), '조합 번호 %d 가 %d 보다 큽니다 [bad-combo]' % (combo, MAX_COMBOS))
                combo = None
            pending, in_table = None, False
            continue
        if not ln.startswith('|'):
            if pending:
                problems.error(pending['where'], '%s 의 두 번째 Rater 행이 없습니다 [rc-missing-row]' % pending['id'])
                pending = None
            in_table = False
            continue
        cells = [c.strip() for c in ln.strip().strip('|').split(' | ')]
        if cells and cells[0] == '항목':
            if len(cells) != RC_CELLS or cells[2] != 'Rater' or cells[3] != '판정' or not cells[8].endswith('감사'):
                problems.error(where(ln_no), 'AI Rater 비교 표의 머리 줄이 형식과 다릅니다 (%d칸) [bad-rc-head]' % len(cells),
                               '| 항목 | 무엇을 보는가 | Rater | 판정 | 유형 | 답 인용 | Rater reference | Rater 사유 | … 감사 | 의사 … | 의사 … |')
                in_table = False
                continue
            in_table = True
            continue
        if not in_table or re.match(r'^\|\s*:?-', ln):
            continue
        if cur is None or combo is None:
            problems.error(where(ln_no), '판정 행 위에 "### 7.k <CDSS>" 와 "#### Phase 1 / 조합 n" 머리 줄이 없습니다 [rc-no-unit]')
            continue
        if len(cells) != RC_CELLS:
            problems.error(where(ln_no), 'AI Rater 비교 표의 행이 %d칸입니다 (%d칸이어야 함) [bad-row]' % (len(cells), RC_CELLS))
            continue
        name = cells[2]
        if cells[0]:
            if pending:
                problems.error(pending['where'], '%s 의 두 번째 Rater 행이 없습니다 [rc-missing-row]' % pending['id'])
            el = cells[0].replace('≠', '').strip()
            if not re.match(r'^Q\d\.\d-\d\d$', el):
                problems.error(where(ln_no), '항목 칸 "%s" 을 읽을 수 없습니다 (예: Q3.1-02) [bad-element]' % cells[0][:20])
                pending = None
                continue
            if (combo == 0) != (el[1] == '1'):
                problems.error(where(ln_no), '%s 행이 %s 아래에 있습니다 [phase-mismatch]' % (el, 'Phase 1' if combo == 0 else '조합 %d' % combo))
                pending = None
                continue
            if models.judge_code_of(name, 'rater') != r1:
                problems.error(where(ln_no), '%s 의 첫 행은 Rater 1(%s)이어야 합니다 — 받은 값 "%s" [rc-order]' % (el, r1_name, name))
                pending = None
                continue
            side = _rc_side(cells, where(ln_no), problems)
            if side is None:
                pending = None
                continue
            jid = '%s|%s|%s' % (cur['key'], ('C%d' % combo) if combo else 'P1', el)
            if jid in cur['pairs']:
                problems.error(where(ln_no), '%s 가 두 번 나옵니다 [duplicate-row]' % jid)
                pending = None
                continue
            pending = {'id': jid, 'where': where(ln_no), 'line': ln_no, 'ne': '≠' in cells[0], 'title': cells[1], 'r1': side}
            continue
        if not pending:
            problems.error(where(ln_no), '항목 칸이 빈 행(두 번째 Rater) 위에 첫 Rater 행이 없습니다 [rc-orphan-row]')
            continue
        if models.judge_code_of(name, 'rater') != r2:
            problems.error(where(ln_no), '%s 의 두 번째 행은 Rater 2(%s)이어야 합니다 — 받은 값 "%s" [rc-order]' % (pending['id'], r2_name, name))
            pending = None
            continue
        side = _rc_side(cells, where(ln_no), problems)
        if side is None:
            pending = None
            continue
        differ = pending['r1']['rater']['verdict'] != side['rater']['verdict']
        if differ != pending['ne']:
            problems.error(pending['where'], '%s: 두 Rater 판정이 %s데 항목 칸의 ≠ 표시가 %s [rc-ne-mark]' %
                           (pending['id'], '다른' if differ else '같은', '없습니다' if differ else '있습니다'))
        cur['pairs'][pending['id']] = {'line': pending['line'], 'title': pending['title'], 'r1': pending['r1'], 'r2': side}
        pending = None
    if pending:
        problems.error(pending['where'], '%s 의 두 번째 Rater 행이 없습니다 [rc-missing-row]' % pending['id'])
    return units


def unit_record(u):
    """The gc_items.js record of one unit (field order as in the committed data)."""
    return {'key': u['key'], 'patient': u['patient'], 'model': u['model'], 'run': u['run'], 'items': u['items'],
            'concordance_base': u['conc']}


def compact(gc_data, parts):
    """The backend copy of a set's GC data (GC_ITEMS in gas/GcCode.gs and gc/data/sets/<id>.json — the same shape):
    only the fields the backend needs (no criterion / explanation / quote texts), plus the Parts."""
    units = {}
    for key, u in gc_data['units'].items():
        items = []
        for it in u['items']:
            au, ra = it.get('audit') or {}, it.get('rater') or {}
            rec = {
                'id': it['id'], 'unit': it['unit'], 'patient': it['patient'], 'model': u['model'], 'combo': it['combo'],
                'question': it['question'], 'element': it['element'], 'title': it['title'], 'target_key': it['target_key'],
                'audit_mark': au.get('mark'), 'audit_category': au.get('category', ''), 'audit_corrected': au.get('corrected'),
                'rater_verdict': ra.get('verdict'), 'final': it['final'],
            }
            audits = it.get('audits') or []
            if len(audits) > 1:   # format 3: the second AI audit and the selection stratum
                a2 = audits[1]
                rec.update({'n_audits': len(audits), 'audit2_mark': a2.get('mark'), 'audit2_category': a2.get('category', ''),
                            'audit2_corrected': a2.get('corrected'), 'final2': it['finals'][1]})
            if it.get('stratum'):
                rec.update({'stratum': it['stratum'], 'stratum_N': it.get('stratum_N'), 'stratum_n': it.get('stratum_n')})
            if it.get('audit_first'):
                rec['audit_first'] = it['audit_first']
            items.append(rec)
        units[key] = {'key': u['key'], 'patient': u['patient'], 'model': u['model'],
                      'concordance_base': u['concordance_base'], 'items': items}
    return {
        'set_id': gc_data.get('set_id', 'v1'),
        'data_version': gc_data.get('data_version', ''),
        'scope': gc_data.get('scope', ''),
        'parts': [{'id': p['id'], 'sequences': p['sequences'], 'items': p.get('items'), 'minutes': p.get('minutes')} for p in parts],
        'units': units,
    }
