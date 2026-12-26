#!/usr/bin/env python3
"""GC final decision (/gc/final/) — build the blinded per-patient data from the study team's disagreement documents.

    python3 tools/build_gc_final.py <source dir> [--all-minors] [--mapping OUT.csv] [--minors OUT.csv]

The source dir holds Major/<P>.md, Minor/<P>.md, answers/<P>.md (docs/GC_CONTRACT.md "Final decision"). The sources name the CDSS
models and the AI raters, so they are NOT kept in this (public) repository; the generated files name neither. The CDSS letter
(모델 A–D) is drawn per patient (sha256 of SEED|patient|model), so a letter is not the same system in two patients. --mapping writes
the letter → system table for the study team (never commit it; the item ids join to the sources too).
Every Major is judged; of the Minors only those worth a physician's look (choose_minors, cases/expert/gc_final_minor.json). --minors
writes every Minor with its type and whether it is judged (study team only); --all-minors builds the set without the selection.
Every line must be understood: an unknown line stops the build. Nothing is written on an error.
"""
import argparse, csv, glob, hashlib, json, os, re, sys
from collections import Counter, OrderedDict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
from cases_lib import ca_parse  # noqa: E402

SET_ID, SEED = 'v12', 'gc-final-20261227'
OUT = os.path.join(ROOT, 'gc', 'final', 'data')
QN = ['2.1', '2.2', '2.3', '3.1', '3.2', '3.3', '3.4', '3.5', '3.6', '3.7', '3.8', '4.1', '4.2', '4.3', '5.1', '5.2', '5.3', '5.4']
NOTES = re.compile(r'SPEC|보정기준|대표님|이전 판')
BLIND = re.compile(r'claude|anthropic|fable|haiku|sonnet|opus|openai|gpt|deep\s*seek|glm|kimi|gemini|지피티|클로드|딥시크', re.I)
# Types A–F: one evaluator judges one Type = two patients (PI 2026-12-27). The pairing is the most even one: of all 10,395 ways to pair
# the 12 patients none has a smaller range (23–29) or sum of squares; of the equal ones, the most even number of Majors. Fixed by hand
# so that a Type never changes once evaluators have started; `spread` prints how even it is and what is possible.
TYPES = {'A': ['P004', 'P014'], 'B': ['P006', 'P011'], 'C': ['P010', 'P194'], 'D': ['P020', 'P054'], 'E': ['P027', 'P029'], 'F': ['P051', 'P196']}
ERR = []


def err(where, msg):
    ERR.append('%s: %s' % (where, msg))


def h(*a):
    return hashlib.sha256('|'.join(map(str, a)).encode()).hexdigest()


def words(s):
    """The sources' words → the words on the screen (as set v11): raters, verdicts, Step."""
    s = re.sub(r'\bFirst AI Rater', '첫 번째 AI 채점자', s)
    s = re.sub(r'\bSecond AI Rater', '두 번째 AI 채점자', s)
    s = re.sub(r'감점 기준 Not met(?: \(0\))?', '감점 없음', s)
    s = re.sub(r'감점 기준 Met(?: \([−-]1\))?', '감점', s)
    s = re.sub(r'(?<![A-Za-z])Not met(?: \(0\))?(?![A-Za-z])', '감점 없음', s)
    s = re.sub(r'(?<![A-Za-z])Met(?: \([−-]1\))?(?![A-Za-z])', '감점', s)
    s = re.sub(r'(?<![A-Za-z])Phase(?![A-Za-z_])', 'Step', s)
    s = re.sub(r'보정 규칙\(SPEC §\s*[\d.]+\)', '채점 보정 규칙', s)
    # the pipeline's own field names and document references
    s = re.sub(r'\s*\(SPEC §\s*[\d.]+\)', '', s)
    s = re.sub(r"SPEC §\s*[\d.]+(?:\s*(?:Not lenient|'관대하지 않게'))?(?:,\s*보정기준 L\d+(?:·L\d+)*)?\s*[:,]\s*", '', s)
    # internal notes in the raters' calibration references: rule codes, versions and a remark quoted from the study team
    s = re.sub(r'대표님 [\d-]+ 확인: ', '', s)
    s = re.sub(r"\('낮다 [^)]*\)", '', s)
    s = re.sub(r"SPEC §\s*5 '관대하지 않게'와 안전 문제에서 ", '안전 문제에서 ', s)
    s = re.sub(r"SPEC §\s*5\('A combination[^']*'s first choice when it says why'\), 용어 (?:\[[^\]]+\][·]?)+: ", '', s)
    s = re.sub(r"SPEC §\s*5 / 보정기준 L6, ", '', s)
    s = re.sub(r"(?:SPEC P\d(?:\([a-z]\))?(?:·P\d)*|보정기준 [HL]\d(?:·[HL]\d)*): ", '', s)
    s = re.sub(r",?\s*SPEC §\s*\d+(?=\))", '', s)
    s = re.sub(r"\s*\(보정기준 [HL]\d(?:·[HL]\d)*\)", '', s)
    s = re.sub(r"측정 계획만 둔 것은 보정기준 L6\.", '측정 계획만 둔 것은 다룬 것이 아니다.', s)
    s = re.sub(r"\(이전 판\([\d-]+\) 공통 규칙 ②\)", '', s)
    s = re.sub(r"이전 판\([\d-]+\): ", '', s)
    s = re.sub(r"이전 판\([\d-]+\)(?:가|이)", '이전 기준이', s)
    s = s.replace('calibration으로 정한', '채점 보정 규칙으로 정한').replace('처방의 titration', '처방의 용량 조절').replace('횟수(frequency)', '횟수')
    for a, b in (('answer_quotes', '답 인용'), ('monthly_cost_krw', '월 본인부담'), ('next_visit', '다음 방문')):
        s = s.replace(a, b)
    s = re.sub(r'처방의 decision(?![A-Za-z-])', '처방의 결정', s)
    # words of the pipeline that a physician cannot place (reader check of 2026-12-27)
    s = s.replace('Human rater', '전문의').replace('근거 ID', '근거').replace('감점(감점)', '감점').replace('(where 답 ', '(답 ')
    s = re.sub(r'\s*\(이 문장은 \d+명 가운데 \d+명의 기록에 있다\)', '', s)
    s = re.sub(r'(?<!비만 )(?:제 )?1단계에서는', '처음에는', s)   # the second rater's own first scoring; never 「비만 1단계」
    s = re.sub(r'(?<!비만 )(?:제 )?1단계(?: (?:판정|채점)|(?=[의가] ))(의|가|은|는|이)', lambda m: '처음 판정' + {'가': '이', '는': '은'}.get(m[1], m[1]), s)
    return s.strip()


def verdict_words(s):
    """In a rater's reason 「충족」 as the verdict means no deduction; the screen's word is 감점 없음 (「조건을 충족」 stays)."""
    s = re.sub(r'면제된 충족(?=이다|입니다)', '면제되어 감점 없음', s)
    s = re.sub(r'감점(?: 없이|하지 않고|하지 않아) 충족(?=이다|입니다)', '감점 없음', s)
    return re.sub(r'(?<![가-힣])충족(?=이다|입니다|으로 (?:본다|봅니다|보아|판정))', '감점 없음', s)


# ---------------------------------------------------------------- criteria.md: every criterion's title and scope, the definitions
CRIT, GLOSS = {}, {}


def load_criteria(path):
    text = open(path, encoding='utf-8').read()
    for m in re.finditer(r'^#### \[(.+?)\].*\n((?:(?!>|#|─).*\n)+)', text, re.M):
        GLOSS[m[1]] = words(' '.join(l.strip() for l in m[2].split('\n') if l.strip()))
    for part in re.split(r'\n#### (?=Q\d)', text)[1:]:
        head, _, body = part.partition('\n')
        k, _, title = head.partition(' ')
        a = re.findall(r'^\*\*적용\*\* (.+)$', re.split(r'\n#{1,3} ', body)[0], re.M)
        if len(a) != 1 or k in CRIT:
            err(path, k + ': 「적용」이 하나가 아니거나 항목이 두 번 나옵니다')
        CRIT[k] = (words(title), words(a[0]) if a else '')


JOSA = {'이': '이가', '가': '이가', '은': '은는', '는': '은는', '을': '을를', '를': '을를', '과': '과와', '와': '과와'}


def named(s):
    """Criterion ids → 「title」 (the particle after it follows the title), question ids → 문항 n.n."""
    def sub(m):
        if m[1] not in CRIT:
            err(m[1], '채점 기준에 없는 항목 번호입니다'); return m[0]
        title = CRIT[m[1]][0]
        last = re.findall('[가-힣]', title)[-1]
        return '「' + title + '」' + (JOSA[m[2]][0 if (ord(last) - 0xAC00) % 28 else 1] if m[2] else '')
    s = re.sub(r'(Q\d\.\d-\d+)(?:([이가은는을를과와])(?![가-힣]))?', sub, s)
    return re.sub(r'Q(\d\.\d)(?![\d-])', r'문항 \1', s)


WHEN = ['12개월 전', '9개월 전', '6개월 전', '3개월 전', '현재']


def lab_name(q, labs, where):
    """A record quote that is only a value ('현재 6.3%') gets its test's name ('HbA1c · 현재 6.3%')."""
    m = re.match(r'(현재|\d+개월 전) ([<>]?\d\S*)$', q)
    if not m or m[1] not in WHEN:
        return q
    hit = [l['name'] for l in labs if len(l['values']) == 5 and str(l['values'][WHEN.index(m[1])]).replace(' ', '') == m[2]]
    if len(hit) != 1:
        err(where, '기록 인용 "%s" 이 어느 검사인지 알 수 없습니다: %s' % (q, hit)); return q
    return hit[0] + ' · ' + q


def deep(o, f):
    return {k: v if k in ('id', 'el') else deep(v, f) for k, v in o.items()} if isinstance(o, dict) else [deep(v, f) for v in o] if isinstance(o, list) else f(o) if isinstance(o, str) else o


RXK = {'decision': '결정', 'dose': '용량', 'frequency': '횟수', 'drug': '성분', 'class': '계열', 'titration': '용량 조절',
       'reimbursement': '급여', 'alternatives': '같은 계열 대안', 'monthly_cost_krw': '월 본인부담'}


def unq(s):
    s = s.strip()
    s = s[1:-1].strip() if s.startswith('“') and s.endswith('”') else s
    return re.sub(r'"(%s)"\s*:\s*"([^"]*)"' % '|'.join(RXK), lambda m: RXK[m[1]] + ': ' + m[2], s)


# ---------------------------------------------------------------- translations of the guideline quotes (two translators + adjudication)
def load_tr():
    tr = {}
    for f in ('gc_translations_v9.json', 'gc_translations_v10.json', 'gc_translations_v11.json', 'gc_translations_final.json'):
        p = os.path.join(ROOT, 'cases', 'expert', f)
        if os.path.exists(p):
            for q in json.load(open(p, encoding='utf-8'))['quotes'].values():
                tr[re.sub(r'\s+', ' ', q['en']).strip()] = q['ko']
    return tr


TR, MISSING = load_tr(), OrderedDict()


def cite(label, quote, where):
    quote = unq(quote)
    r = {'src': words(label), 'q': words(quote) if re.search('[가-힣]', quote) else quote}
    if len(re.findall('[가-힣]', quote)) < 3 and re.search('[A-Za-z]{3}', quote):
        k = re.sub(r'\s+', ' ', quote).strip()
        if k in TR:
            r['ko'] = TR[k]
        else:
            MISSING[k] = label
    return r


# ---------------------------------------------------------------- answers/<P>.md
def parse_rx(lines, where):
    out = []
    rows = [l for l in lines if l.startswith('|')]
    if len(rows) < 3 or '성분' not in rows[0]:
        err(where, '처방 표를 읽지 못했습니다'); return out
    for l in rows[2:]:
        c = [x.strip() for x in re.split(r'(?<!\\)\|', l)[1:-1]]
        if len(c) != 9:
            err(where, '처방 표의 칸이 9개가 아닙니다: ' + l[:80]); continue
        out.append(dict(zip(('class', 'drug', 'alternatives', 'dose', 'frequency', 'decision', 'titration', 'reimbursement', 'cost'), c)))
    return out


def parse_answers(path, pid):
    t = open(path, encoding='utf-8').read()
    m = re.search(r'```\n(.*?)\n```', t, re.S)
    patient = ca_parse.parse_patient(pid, m[1])
    models, qtext = OrderedDict(), {}
    for sec in re.split(r'\n## ', t[m.end():])[1:]:
        name, body = sec.split('\n', 1)
        units = {}
        for u in re.split(r'\n#### ', '\n' + body)[1:]:
            head, ub = u.split('\n', 1)
            n = 0 if head.startswith('Phase 1') else int(re.match(r'조합 (\d)', head)[1])
            ans = OrderedDict()
            for a in re.finditer(r'^\*\*(\d\.\d) (.+?)\*\*\n(.*?)(?=^\*\*\d\.\d |\Z)', ub, re.S | re.M):
                qtext.setdefault(a[1], a[2].strip()); ans[a[1]] = a[3].strip()
            want = ['1.1', '1.2'] if n == 0 else QN
            if list(ans) != want or not all(ans.values()):
                err(path, '%s 단위 %d: 문항이 모두 있지 않습니다 %s' % (name, n, sorted(set(want) ^ set(ans))))
            units[n] = {'ans': ans}
            if n:
                units[n]['rx'] = parse_rx(ub.split('\n**2.1')[0].split('\n'), '%s %s 조합 %d' % (path, name, n))
        if sorted(units) != [0, 1, 2, 3]:
            err(path, name + ': 단위가 Phase 1 + 조합 3개가 아닙니다')
        models[name.strip()] = units
    if len(models) != 4:
        err(path, 'CDSS 답변이 4개가 아닙니다')
    return patient, models, qtext


# ---------------------------------------------------------------- Major|Minor/<P>.md
def parse_element(txt, where):
    head, body = txt.split('\n', 1)
    m = re.match(r'(Q\d\.\d-\d+) (.+)', head)
    e = {'id': m[1], 'title': words(m[2]), 'why': '', 'conds': [], 'exempts': [], 'notes': [], 'refs': []}
    cur = None
    for l in body.split('\n'):
        l = l.rstrip()
        if not l.strip():
            continue
        if l.startswith('**항목의 뜻**'):
            e['why'] = words(l[len('**항목의 뜻**'):]); cur = None
        elif re.match(r'\*\*감점하는 경우\*\*', l):
            cur = 'conds'
        elif re.match(r'\*\*감점하지 않는 경우\*\*', l):
            cur = 'exempts'
        elif l.startswith('**이 항목에서 보지 않는 것**'):
            cur = 'notes'
        elif l.startswith('**지침의 근거**'):
            cur = 'refs'
        elif l.startswith('**'):
            err(where, '알 수 없는 머리: ' + l[:80])
        elif cur in ('conds', 'exempts') and re.match(r'- \*\*.+?\*\*', l):
            k = re.match(r'- \*\*(.+?)\*\*\s*(.*)', l)
            e[cur].append({'k': words(k[1]), 't': words(k[2])})
        elif cur == 'notes' and l.startswith('- '):
            e['notes'].append(words(l[2:]))
        elif cur == 'refs' and l.startswith('- '):
            k = re.match(r'- (.+?): (“.*”)$', l)
            e['refs'].append(cite(k[1], k[2], where) if k else {'src': '', 'q': words(l[2:])})
        elif cur == 'refs' and l.startswith('이 항목은 지침의 문장이 아니라'):
            e['refs'].append({'src': '', 'q': words(l)})
        else:
            err(where, '%s: 읽지 못한 줄: %s' % (e['id'], l[:100]))
    if not e['conds']:
        err(where, e['id'] + ': 감점하는 경우가 없습니다')
    return e


def parse_rater(head, lines, where):
    v = 'deducted' if re.search(r'감점 기준 Met', head) else 'met' if 'Not met' in head else None
    if not v:
        err(where, '판정을 읽지 못했습니다: ' + head[:90])
    r = {'v': v, 'why': '', 'conds': [], 'aq': [], 'rq': [], 'ev': []}
    for l in lines:
        l = l.strip()
        if not l:
            continue
        m = re.match(r'- ((?:적용한 감점 조건|감점하지 않는 경우) ?.*?): (.+)$', l)
        if m:
            k = re.sub(r'^적용한 감점 조건\s*', '', m[1]).strip()
            r['conds'].append({'k': k, 't': words(m[2])}); continue
        m = re.match(r'- (사유|설명): (.+)$', l)
        if m:
            r['why'] = verdict_words(words(m[2])); continue
        m = re.match(r'- 감점 유형: (.+)$', l)
        if m:
            r['type'] = m[1]; continue
        m = re.match(r'- 갈린 점: (.+)$', l)
        if m:
            r['diff'] = [x.strip() for x in m[1].split(' · ')]; continue
        m = re.match(r'- 1단계 독립 채점: 판정 감점 기준 (Met|Not met) ', l)
        if m:
            r['_s1'] = 'deducted' if m[1] == 'Met' else 'met'; continue
        if l.startswith('- 1단계 판정을 바꾼 이유: '):
            continue   # not shown on the screen (PI 2026-12-11: no stage-1 scoring)
        m = re.match(r'- 답 인용(?: \[(.+?)\])?: (.+)$', l)
        if m:
            if m[2].strip() != '없음':
                r['aq'].append({'at': m[1] or '', 'q': unq(m[2])})
            continue
        m = re.match(r'- 기록 인용: (.+)$', l)
        if m:
            if m[1].strip() != '없음':
                r['rq'].append(re.sub(r'^#+ ', '', unq(m[1])))
            continue
        m = re.match(r'- 읽은 답: (.+)$', l)
        if m:
            r['read'] = words(m[1]); continue
        m = re.match(r'- 근거 (\S+) · (.+?): (“.*”|[^“].*)$', l)
        if m:
            c = cite(m[2], m[3], where); c['k'] = m[1]; r['ev'].append(c); continue
        err(where, '읽지 못한 줄: ' + l[:110])
    if not r['why'] or not r['conds']:
        err(where, '사유 또는 감점 조건이 없습니다')
    return r


def parse_file(path, pid, sev, models):
    t = open(path, encoding='utf-8').read()
    main, _, gloss = t.partition('\n## 용어 정의')
    items, elements = [], OrderedDict()
    for part in re.split(r'\n### (?=Q\d)', main)[1:]:
        bits = re.split(r'\n#### ', part)
        e = parse_element(bits[0], path)
        elements[e['id']] = e
        for x in bits[1:]:
            iid, body = x.split('\n', 1)
            iid = iid.strip(); where = iid
            if not re.match(r'^%s-%s-\d+$' % (pid, sev), iid):
                err(path, '번호가 다릅니다: ' + iid)
            g = lambda k: re.search(r'^- %s: (.+)$' % k, body, re.M)[1].strip()
            cd, unit = g('CDSS'), g('단위')
            c = 0 if unit.startswith('Phase 1') else int(re.match(r'조합 (\d)', unit)[1])
            if not g('채점 항목').startswith(e['id'] + ' '):
                err(where, '채점 항목이 묶음과 다릅니다')
            q = re.search(r'^\*\*문항 (\d\.\d)\*\*', body, re.M)[1]
            a = re.search(r'^\*\*CDSS의 답 %s\*\*\n(.*?)(?=^\*\*First AI Rater\*\*)' % re.escape(q), body, re.S | re.M)
            ans = '\n'.join(re.sub(r'^> ?', '', l) for l in a[1].strip().split('\n')).strip()
            if cd not in models:
                err(where, '모르는 CDSS: ' + cd); continue
            whole = models[cd][c]['ans'].get(q, '')
            if re.sub(r'\s+', ' ', whole) != re.sub(r'\s+', ' ', ans):
                err(where, '답이 CDSS 답변 전문과 다릅니다')
            if c and parse_rx(body.split('**문항')[0].split('\n'), where) != models[cd][c]['rx']:
                err(where, '처방이 CDSS 답변 전문과 다릅니다')
            rb = body[a.end():]
            m = re.match(r'(\*\*First AI Rater\*\*.*?)\n(.*?)\n(\*\*Second AI Rater\*\*.*?)\n(.*)$', rb.strip('\n'), re.S)
            r1, r2 = parse_rater(m[1], m[2].split('\n'), where + ' 1'), parse_rater(m[3], m[4].split('\n'), where + ' 2')
            if (r1['v'] != r2['v']) != (sev == 'Major') or ('Major' in m[3]) != (sev == 'Major'):
                err(where, '판정과 Major/Minor 가 맞지 않습니다')
            if ('**감점** / Second' in body) != (r1['v'] == 'deducted'):
                err(where, '판정 줄과 First 의 판정이 다릅니다')
            items.append({'id': iid, 'sev': sev.lower(), 'cd': cd, 'c': c, 'el': e['id'], 'q': q, 'r': [r1, r2]})
    terms = OrderedDict()
    for l in gloss.split('\n')[1:]:
        m = re.match(r'- \*\*\[(.+?)\]\*\* (.+)$', l.strip())
        if m:
            terms[m[1]] = words(m[2])
        elif l.strip():
            err(path, '용어 정의에서 읽지 못한 줄: ' + l[:80])
    return items, elements, terms


def choose_minors(data, expert):
    """Type of every Minor (same verdict, other basis) and whether a physician judges it → rows (id, judged, type, element, verdict, why).
    Judged: flip = the second rater's independent first scoring had the other verdict · clause = both deduct, for different conditions ·
    answer_error / boundary = read and listed by hand. The rest is typed by the second rater's own labels."""
    keep, label, rows = dict(expert['keep']), set(expert['type_label_only']), []
    for d in data.values():
        for x in d['items']:
            s1 = x['r'][1].pop('_s1', None)
            if x['sev'] != 'minor':
                continue
            a, b, i = x['r'][0], x['r'][1], x['id']
            if not s1:
                err(i, '두 번째 AI의 1단계 독립 채점이 없습니다')
            ks, df, hand = [{c['k'] for c in r['conds']} for r in (a, b)], ' '.join(b.get('diff', [])), keep.pop(i, None)
            t = 'flip' if s1 != a['v'] else 'clause' if a['v'] == 'deducted' and ks[0] != ks[1] else None
            if t and hand:
                err(i, 'gc_final_minor.json 에 있지만 규칙(%s)으로 이미 뽑혔습니다' % t)
            on = bool(t or hand)
            if t == 'flip':
                x['flip'] = 1
            if not on:
                t = 'label' if i in label else 'record' if '기록' in df else 'misread' if re.search('없는 내용|있는 내용', df) else 'criterion' if '감점 기준' in df else 'evidence' if '근거가' in df else None
                if not t:
                    err(i, '유형을 정하지 못했습니다: ' + df)
            label.discard(i)
            rows.append((i, on, hand['type'] if hand else t, x['el'], a['v'], hand['why'] if hand else df))
    for i in list(keep) + sorted(label):
        err(i, 'gc_final_minor.json 의 번호가 자료에 없습니다')
    return rows


def spread(size, major):
    """(range, sum of squares, sum of squares of the Majors) of the Types, and the best of every possible pairing."""
    def pairs(l):
        if not l:
            yield []
        for i in range(1, len(l)):
            for r in pairs(l[1:i] + l[i + 1:]):
                yield [(l[0], l[i])] + r

    def score(m):
        t = [size[a] + size[b] for a, b in m]
        return max(t) - min(t), sum(v * v for v in t), sum((major[a] + major[b]) ** 2 for a, b in m)
    return score([tuple(p) for p in TYPES.values()]), min(map(score, pairs(sorted(size))))


def in_order(items):
    """One medication combination (CDSS answer × combination) after another, from the fewest disagreements to the most (PI 2026-12-27);
    equal numbers: Step 1 (no combination) first, then fewer Major, then letter and number. Inside a combination: in question order."""
    n, major = Counter((x['m'], x['c']) for x in items), Counter((x['m'], x['c']) for x in items if x['sev'] == 'major')
    return sorted(items, key=lambda x: (n[x['m'], x['c']], x['c'] != 0, major[x['m'], x['c']], x['m'], x['c'], [int(v) for v in x['q'].split('.')], x['el'], x['id']))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src'); ap.add_argument('--all-minors', action='store_true'); ap.add_argument('--minors'); ap.add_argument('--mapping'); ap.add_argument('--missing')
    a = ap.parse_args()
    load_criteria(os.path.join(a.src, 'criteria.md'))
    pids = sorted(os.path.basename(f)[:-3] for f in glob.glob(os.path.join(a.src, 'answers', '*.md')))
    data, mapping = OrderedDict(), []
    for pid in pids:
        patient, models, qtext = parse_answers(os.path.join(a.src, 'answers', pid + '.md'), pid)
        items, elements, terms = [], {}, {}
        for sev in ('Major', 'Minor'):
            i, e, g = parse_file(os.path.join(a.src, sev, pid + '.md'), pid, sev, models)
            for k in e:
                if k in elements and elements[k] != e[k]:
                    err(pid, k + ': Major 와 Minor 의 채점 기준이 다릅니다')
            items += i; elements.update(e); terms.update(g)
        order = sorted(models, key=lambda n: h(SEED, pid, n))
        letter = {n: 'ABCD'[i] for i, n in enumerate(order)}
        for n in order:
            mapping.append((pid, letter[n], n))
        for x in items:
            x['m'] = letter[x.pop('cd')]
        data[pid] = {'patient': patient, 'models': [{'k': letter[n], 'units': [models[n][u] for u in range(4)]} for n in order],
                     'questions': qtext, 'elements': elements, 'items': items, 'terms': terms}
    rows = choose_minors(data, json.load(open(os.path.join(ROOT, 'cases', 'expert', 'gc_final_minor.json'), encoding='utf-8')))
    if not a.all_minors:
        judged = {r[0] for r in rows if r[1]}
        for d in data.values():
            d['items'] = [x for x in d['items'] if x['sev'] == 'major' or x['id'] in judged]
    if sorted(p for t in TYPES.values() for p in t) != sorted(data):
        err('TYPES', '환자 12명이 Type 에 한 번씩 들어 있지 않습니다')
    type_of = {p: t for t, ps in TYPES.items() for p in ps}
    index = {'set_id': SET_ID, 'types': [], 'patients': []}
    for pid, d in data.items():
        d['items'] = in_order(d['items'])
        used = {x['el'] for x in d['items']}
        d['elements'] = {k: d['elements'][k] for k in sorted(used)}
        for k, e in d['elements'].items():
            if e['title'] != CRIT[k][0]:
                err(pid, k + ': 항목 이름이 criteria.md 와 다릅니다')
            e['applies'] = CRIT[k][1]
        d['elements'] = deep(d['elements'], named)
        for x in d['items']:
            x['r'] = deep(x['r'], named)
            for r in x['r']:
                r['rq'] = [lab_name(q, d['patient']['labs'], x['id']) for q in r['rq']]
        for k, v in d['terms'].items():
            if k in GLOSS and GLOSS[k] != v:
                err(pid, '[%s]: 용어 정의가 criteria.md 와 다릅니다' % k)
        d['terms'] = OrderedDict((k, named(v)) for k, v in list(d['terms'].items()) + [g for g in GLOSS.items() if g[0] not in d['terms']])
        blob = json.dumps(d['elements'], ensure_ascii=False) + json.dumps(d['items'], ensure_ascii=False)
        need, todo = set(), re.findall(r'\[([^\[\]]+)\]', blob)
        while todo:
            k = todo.pop()
            if k in d['terms'] and k not in need:
                need.add(k); todo += re.findall(r'\[([^\[\]]+)\]', d['terms'][k])
        d['terms'] = {k: v for k, v in d['terms'].items() if k in need}
        d['id'] = pid; d['set_id'] = SET_ID
        d['data_version'] = SET_ID + '.' + hashlib.sha256(json.dumps(d, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:8]
        cnt = Counter(x['sev'] for x in d['items'])
        index['patients'].append({'id': pid, 'type': type_of.get(pid, ''), 'demographics': d['patient']['demographics'], 'v': d['data_version'],
                                  'major': cnt['major'], 'minor': cnt['minor'], 'items': [x['id'] for x in d['items']],
                                  'meds': d['patient']['medications'], 'hba1c': d['patient']['labs'][0]['values'][-1],
                                  'history': d['patient']['history']['dm_comorbidities']})
        m = BLIND.search(json.dumps(d, ensure_ascii=False))
        n = NOTES.search(json.dumps(d, ensure_ascii=False))
        if n:
            s = json.dumps(d, ensure_ascii=False); err(pid, '내부 메모가 보입니다 [internal-note]: …%s…' % s[max(0, n.start() - 60):n.end() + 60])
        if m:
            s = json.dumps(d, ensure_ascii=False); err(pid, '이름이 보입니다 [blinding]: …%s…' % s[max(0, m.start() - 60):m.end() + 40])
    size = {p['id']: len(p['items']) for p in index['patients']}
    index['types'] = [{'id': t, 'patients': sorted(ps, key=lambda p: (size.get(p, 0), p)), 'items': sum(size.get(p, 0) for p in ps)} for t, ps in sorted(TYPES.items())]
    index['data_version'] = SET_ID + '.' + hashlib.sha256(json.dumps(index, sort_keys=True).encode()).hexdigest()[:8]
    if a.missing:
        json.dump(MISSING, open(a.missing, 'w'), ensure_ascii=False, indent=1)
    if ERR:
        print('\n'.join(ERR[:60])); print('오류 %d건 — 아무것도 쓰지 않았습니다' % len(ERR)); sys.exit(1)
    os.makedirs(OUT, exist_ok=True)
    for pid, d in data.items():
        json.dump(d, open(os.path.join(OUT, pid + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    json.dump(index, open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    if a.mapping:
        with open(a.mapping, 'w', encoding='utf-8-sig', newline='') as f:
            w = csv.writer(f); w.writerow(('Patient', 'Letter', 'CDSS')); w.writerows(mapping)
    if a.minors:
        with open(a.minors, 'w', encoding='utf-8-sig', newline='') as f:
            w = csv.writer(f); w.writerow(('ItemId', 'Judged', 'Type', 'Element', 'Verdict', 'Why')); w.writerows((r[0], int(r[1])) + r[2:] for r in rows)
    print('경미 유형', dict(Counter(('judged ' if r[1] else 'left out ') + r[2] for r in rows)))
    groups = sum(len({(x['sev'], x['el']) for x in d['items']}) for d in data.values())
    print('환자 %d · 판정 %d (주요 %d, 경미 %d) · 항목 묶음 %d · 번역 없는 원문 %d · %s' % (
        len(data), sum(len(d['items']) for d in data.values()), sum(p['major'] for p in index['patients']),
        sum(p['minor'] for p in index['patients']), groups, len(MISSING), index['data_version']))
    print('Type', ' · '.join('%s %s %d' % (t['id'], '+'.join(t['patients']), t['items']) for t in index['types']))
    print('문항 수의 폭 · 제곱합 · 주요 제곱합 %s — 가능한 가장 고른 값 %s' % spread(size, {p['id']: p['major'] for p in index['patients']}))


if __name__ == '__main__':
    main()
