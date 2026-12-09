#!/usr/bin/env python3
"""Final scoring reports → one CA source document in format B (tools/cases_lib/ca_parse.py).

    python3 tools/report_to_ca.py OUT.md REPORT.md [REPORT.md ...] [--patient P011] [--check RESULTS.md ...]

A REPORT is either one final report ('# E11_<PID> 최종 채점 보고', set v3) or a Part document ('# Part A: 가이드라인 부합성 …',
set v4) holding several blocks '## 블록 n/N · E11_<PID> · CDSS <model>', each laid out like a final report one heading level
deeper. Format B holds one patient: with Part documents (two patients), --patient picks the blocks of one patient.

Why: a GC-only case set (e.g. a re-run of the CDSS with another exam) has no separate 'CDSS 답안' export, but every final
report already holds what the GC screen shows as ① CDSS 답변 — the patient record as the CDSS received it (section 2), the
prescription of each combination (section 3), the Phase 1 answers (section 4) and every Phase 2–5 answer of the three
combinations (section 5, '> **조합 N** …'; 4.1 starts with '[next visit]', 1.1 with '[referral]'). This tool copies those
texts unchanged into the format the CA parser already reads, so cases.js is built by the same code as the live CA sets.

Checks (any failure → exit 1, nothing written): one patient across the reports and the same record in each; every model is
in cases/models.json; three combinations with a prescription table; answers 1.1, 1.2 and the 18 Phase 2–5 answers for
every combination, each exactly once; the referral and every 4.1 next visit present. --check RESULTS.md: each answer text
must also appear verbatim in the matching '# E11_<PID> 채점 결과' file of the same run (an independent copy of the answers).
"""
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from cases_lib import common  # noqa: E402

Q25 = ['2.1', '2.2', '2.3', '3.1', '3.2', '3.3', '3.4', '3.5', '3.6', '3.7', '3.8', '4.1', '4.2', '4.3',
       '5.1', '5.2', '5.3', '5.4']
PHASE_TITLE = {2: '약물 계열별 추천 요약지', 3: '약물 선택 시 고려 사항', 4: '추적관찰', 5: '환자교육'}


class Bad(Exception):
    pass


def question_text(line):
    """'### 4.1 …타당합니까? (next_visit에서 …)' / '**1.1 …?** (…)' → ('4.1', '…타당합니까?')"""
    s = line.replace('**', '').lstrip('#').strip()
    m = re.match(r'^(\d\.\d)\s+(.*?\?)', s)
    if not m:
        raise Bad('문항 줄을 읽지 못했습니다: ' + line[:80])
    return m.group(1), m.group(2)


class Src:
    """Where a report came from: name = file name (+ ' 블록 n'), str() = path for messages."""
    def __init__(self, name, where):
        self.name, self.where = name, where

    def __str__(self):
        return self.where


_BLOCK = re.compile(r'^## 블록 (\d+)/(\d+) · E11_(P\d{3}) · CDSS (.+?)\s*$')


_ALL4 = re.compile(r'^# (P\d{3}) 최종보고서 — 전체 모델 \(E11_(P\d{3})\)\s*$')
_ALL4_MODEL = re.compile(r'^## (\d+)\. (.+?)\s*$')


def parse_all4(path, lines, pid):
    """A patient's final report over all CDSS models (set v9, 2026-12-09): '# P051 최종보고서 — 전체 모델 (E11_P051)', the
    exam on the line '- 시험지(CDSS가 받은 프롬프트): `…`', '## 환자 기록 (CDSS가 받은 그대로)' (``` block), then per model
    '## n. <alias>' → '실행 `<run>` · CDSS `<id>` · …' → '### CDSS 답변 (모델이 쓴 그대로)' with '#### Phase 1' ('**1.1 …?**' +
    '[의뢰] …', '**1.2 …?**' + answer) and '#### 조합 k: <name>' (prescription table, '**2.1 …?**' + answer … '**4.1 …?**' +
    '[다음 방문] …' … '**5.4 …?**'), then the scoring sections '### 채점 — …', each judgment quoting its answer as
    '> **CDSS 답 x.y** <answer>' — an independent copy every answer is checked against (verbatim)."""
    m = next((re.search(r'시험지\(CDSS가 받은 프롬프트\): `([^`]+)`', l) for l in lines[:12] if '시험지(CDSS가 받은 프롬프트)' in l), None)
    if not m:
        raise Bad('%s: "- 시험지(CDSS가 받은 프롬프트): `…`" 줄이 없습니다' % path)
    exam = m.group(1)
    try:
        r0 = lines.index('## 환자 기록 (CDSS가 받은 그대로)')
    except ValueError:
        raise Bad('%s: "## 환자 기록 (CDSS가 받은 그대로)" 절이 없습니다' % path)
    fences = [i for i in range(r0 + 1, len(lines)) if lines[i].strip().startswith('```')][:2]
    if len(fences) < 2:
        raise Bad('%s: 환자 기록 코드 블록(```)을 찾지 못했습니다' % path)
    record = '\n'.join(lines[fences[0] + 1:fences[1]]).strip()
    starts = [(i, _ALL4_MODEL.match(l)) for i, l in enumerate(lines) if _ALL4_MODEL.match(l) and i > fences[1]]
    if not starts:
        raise Bad('%s: "## n. <모델>" 절이 없습니다' % path)
    out = []
    for j, (i, mm) in enumerate(starts):
        if int(mm.group(1)) != j + 1:
            raise Bad('%s:%d: 모델 절 번호가 %d 이어야 합니다' % (path, i + 1, j + 1))
        end = starts[j + 1][0] if j + 1 < len(starts) else len(lines)
        blk = lines[i:end]
        model = mm.group(2)
        src = Src('%s 모델 %d' % (path.name, j + 1), '%s:%d' % (path, i + 1))
        run_line = next((l for l in blk[1:6] if l.startswith('실행 ')), '')
        mr = re.match(r'^실행 `([^`]+)`', run_line)
        if not mr:
            raise Bad('%s: "실행 `…` · CDSS …" 줄이 없습니다' % src)
        try:
            a0 = blk.index('### CDSS 답변 (모델이 쓴 그대로)')
        except ValueError:
            raise Bad('%s: "### CDSS 답변 (모델이 쓴 그대로)" 절이 없습니다' % src)
        a1 = next((k for k in range(a0 + 1, len(blk)) if blk[k].startswith('### ')), len(blk))
        p1, combos, qtext = {}, {}, {}
        sect, q = None, None
        for l in blk[a0 + 1:a1]:
            if l.startswith('#### '):
                q = None
                if l.strip() == '#### Phase 1':
                    sect = 0
                    continue
                mc = re.match(r'^#### 조합 (\d+)\s*[:：]\s*(.+?)\s*$', l)
                if not mc:
                    raise Bad('%s: 답변 절 머리 줄을 읽지 못했습니다: %s' % (src, l[:60]))
                sect = int(mc.group(1))
                if sect in combos:
                    raise Bad('%s: 조합 %d 가 두 번 있습니다' % (src, sect))
                combos[sect] = {'name': mc.group(2), 'table': [], 'answers': {}, 'next': None}
                continue
            mq = re.match(r'^\*\*(\d\.\d) (.+?\?)\*\*\s*$', l)
            if mq:
                q = mq.group(1)
                qtext[q] = mq.group(2)
                if sect == 0:
                    if q not in ('1.1', '1.2') or q in p1:
                        raise Bad('%s: Phase 1 문항 %s 가 잘못되었습니다' % (src, q))
                    p1[q] = []
                elif sect:
                    if q in combos[sect]['answers']:
                        raise Bad('%s: 조합 %d 문항 %s 답이 두 번 있습니다' % (src, sect, q))
                    combos[sect]['answers'][q] = []
                else:
                    raise Bad('%s: 문항 %s 가 Phase 1 / 조합 머리 줄보다 먼저 나옵니다' % (src, q))
                continue
            if sect and l.startswith('|') and q is None:
                combos[sect]['table'].append(l.rstrip())
                continue
            if q and l.strip():
                (p1[q] if sect == 0 else combos[sect]['answers'][q]).append(l.strip())
        if sorted(p1) != ['1.1', '1.2']:
            raise Bad('%s: Phase 1 답(1.1, 1.2)이 없습니다' % src)
        if sorted(combos) != [1, 2, 3]:
            raise Bad('%s: 처방 조합이 1–3 이 아닙니다: %s' % (src, sorted(combos)))
        t11 = ' '.join(p1['1.1'])
        mref = re.match(r'^\[([^\]]+)\]\s*(.+)$', t11)
        if not mref:
            raise Bad('%s: 1.1 답이 "[의뢰] …" 로 시작하지 않습니다' % src)
        for n, c in combos.items():
            if len(c['table']) < 3:
                raise Bad('%s: 조합 %d 처방 표가 비었습니다' % (src, n))
            missing = [x for x in Q25 if x not in c['answers']]
            if missing:
                raise Bad('%s: 조합 %d 답이 없는 문항: %s' % (src, n, ', '.join(missing)))
            for x in Q25:
                c['answers'][x] = ' '.join(c['answers'][x]).strip()
                if not c['answers'][x]:
                    raise Bad('%s: 조합 %d 문항 %s 답이 비었습니다' % (src, n, x))
            mn = re.match(r'^\[([^\]]+)\]\s*(.+)$', c['answers']['4.1'])
            if not mn:
                raise Bad('%s: 조합 %d 의 4.1 답이 "[다음 방문] …" 로 시작하지 않습니다' % (src, n))
            c['next_raw'] = c['answers']['4.1']
            c['next'], c['answers']['4.1'] = mn.group(1).strip(), mn.group(2).strip()
        # independent copy: every answer is quoted by its scoring sections as '> **CDSS 답 x.y** …' (Phase 1 in '### 채점 — Phase 1',
        # Phase 2–5 in '### 채점 — 조합 k: …')
        quoted, cur = {}, None
        for l in blk[a1:]:
            if l.startswith('### 채점 — '):
                cur = 0 if l.strip() == '### 채점 — Phase 1' else int(re.match(r'^### 채점 — 조합 (\d+)', l).group(1))
                continue
            mq = re.match(r'^> \*\*CDSS 답 (\d\.\d)\*\* (.+)$', l)
            if mq and cur is not None:
                quoted.setdefault((cur, mq.group(1)), set()).add(re.sub(r'\s+', ' ', mq.group(2)).strip())
        want = {(0, '1.1'): t11, (0, '1.2'): ' '.join(p1['1.2'])}
        for n, c in combos.items():
            for x in Q25:
                want[(n, x)] = c['next_raw'] if x == '4.1' else c['answers'][x]
        for k, txt in want.items():
            got = quoted.get(k)
            if not got:
                raise Bad('%s: 채점 절에 "> **CDSS 답 %s**" 인용이 없습니다 (%s)' % (src, k[1], 'Phase 1' if not k[0] else '조합 %d' % k[0]))
            if got != {re.sub(r'\s+', ' ', txt).strip()}:
                raise Bad('%s: 채점 절이 인용한 답 %s (%s)이 답변 절과 다릅니다' % (src, k[1], 'Phase 1' if not k[0] else '조합 %d' % k[0]))
        out.append({'path': src, 'pid': pid, 'run': mr.group(1), 'model': model, 'exam': exam, 'record': record,
                    'p1': {'1.1': (qtext['1.1'], mref.group(1).strip(), mref.group(2).strip()), '1.2': (qtext['1.2'], ' '.join(p1['1.2']).strip())},
                    'qtext': qtext, 'combos': combos, 'quoted_checked': len(want)})
    return out


def parse_file(path):
    """[report] of one file: a final report (one), a Part document (one per block, in block order) or an all-model report."""
    lines = path.read_text(encoding='utf-8').split('\n')
    m4 = _ALL4.match(lines[0])
    if m4:
        if m4.group(1) != m4.group(2):
            raise Bad('%s: 제목의 환자 번호가 서로 다릅니다' % path)
        return parse_all4(path, lines, m4.group(1))
    if re.match(r'^# E11_(P\d{3}) 최종 채점 보고\s*$', lines[0]):
        return [parse_report(path, lines, re.match(r'^# E11_(P\d{3})', lines[0]).group(1), 2, '')]
    if not re.match(r'^# Part [A-Z]+\b', lines[0]):
        raise Bad('%s: 첫 줄이 "# E11_<PID> 최종 채점 보고" 도 "# Part X: …" 도 아닙니다' % path)
    starts = [(i, _BLOCK.match(l)) for i, l in enumerate(lines) if l.startswith('## 블록 ')]
    if not starts:
        raise Bad('%s: "## 블록 n/N · E11_<PID> · CDSS <모델>" 블록이 없습니다' % path)
    out, total = [], None
    for j, (i, m) in enumerate(starts):
        if not m:
            raise Bad('%s:%d: 블록 머리 줄을 읽지 못했습니다: %s' % (path, i + 1, lines[i][:60]))
        n, tot = int(m.group(1)), int(m.group(2))
        total = total or tot
        if n != j + 1 or tot != total:
            raise Bad('%s:%d: 블록 번호가 %d/%d 이어야 합니다' % (path, i + 1, j + 1, total))
        end = starts[j + 1][0] if j + 1 < len(starts) else len(lines)
        r = parse_report(path, lines[i:end], m.group(3), 3, ' 블록 %d' % n)
        if r['model'] != m.group(4):
            raise Bad('%s 블록 %d: 머리 줄의 모델(%s)과 실행 줄의 모델(%s)이 다릅니다' % (path, n, m.group(4), r['model']))
        r['block'] = n
        out.append(r)
    if len(out) != total:
        raise Bad('%s: 블록이 %d개인데 머리 줄은 %d개라고 합니다' % (path, len(out), total))
    return out


def parse_report(path, lines, pid, depth, label):
    """One report (depth 2: '## 2. 환자 기록', '### 조합 1:', '### 2.1'; depth 3 = a Part block, one level deeper)."""
    where = '%s%s' % (path, label)
    H, H1 = '#' * depth, '#' * (depth + 1)
    run_line = next((l for l in lines[1:8] if l.startswith('실행 ')), '')
    m = re.search(r'실행 `([^`]+)` · CDSS (.+?) · 시험지 `([^`]+)`', run_line)
    if not m:
        raise Bad('%s: "실행 `…` · CDSS <모델> · 시험지 `…`" 줄이 없습니다' % where)
    run, model, exam = m.group(1), m.group(2), m.group(3)
    path = Src(path.name + label, where)
    sec = {}
    cur = None
    for i, l in enumerate(lines):
        m = re.match(r'^' + H + r' (\d)\. ', l)
        if m:
            cur = int(m.group(1))
            sec[cur] = [i, len(lines)]
            if cur - 1 in sec:
                sec[cur - 1][1] = i
    for k in (2, 3, 4, 5):
        if k not in sec:
            raise Bad('%s: 절 "## %d." 이 없습니다' % (path, k))
    # 2. patient record (inside a ``` block)
    blk = lines[sec[2][0] + 1:sec[2][1]]
    fences = [i for i, l in enumerate(blk) if l.strip().startswith('```')]
    if len(fences) < 2:
        raise Bad('%s: 환자 기록 코드 블록(```)을 찾지 못했습니다' % path)
    record = '\n'.join(blk[fences[0] + 1:fences[1]]).strip()
    # 3. prescriptions
    combos = {}
    cn = None
    for l in lines[sec[3][0] + 1:sec[3][1]]:
        m = re.match(r'^' + H1 + r' 조합 (\d+)\s*[:：]\s*(.+?)\s*$', l)
        if m:
            cn = int(m.group(1))
            if cn in combos:
                raise Bad('%s: 조합 %d 처방이 두 번 있습니다' % (path, cn))
            combos[cn] = {'name': m.group(2), 'table': [], 'answers': {}, 'next': None}
            continue
        if cn and l.startswith('|'):
            combos[cn]['table'].append(l.rstrip())
    if sorted(combos) != [1, 2, 3]:
        raise Bad('%s: 처방 조합이 1–3 이 아닙니다: %s' % (path, sorted(combos)))
    for n, c in combos.items():
        if len(c['table']) < 3:
            raise Bad('%s: 조합 %d 처방 표가 비었습니다' % (path, n))
    # 4. Phase 1
    p1 = {}
    q = None
    for l in lines[sec[4][0] + 1:sec[4][1]]:
        if re.match(r'^\*\*1\.[12] ', l):
            q, qt = question_text(l)
            p1[q] = {'q': qt, 'text': []}
            continue
        if l.startswith('**Q') or l.startswith('|') or l.startswith('채점하지 않은 항목'):
            q = None
            continue
        if q and l.strip():
            p1[q]['text'].append(l.strip())
    if sorted(p1) != ['1.1', '1.2']:
        raise Bad('%s: Phase 1 답(1.1, 1.2)이 없습니다' % path)
    t11 = ' '.join(p1['1.1']['text'])
    m = re.match(r'^\[([^\]]+)\]\s*(.+)$', t11)
    if not m:
        raise Bad('%s: 1.1 답이 "[의뢰] …" 로 시작하지 않습니다' % path)
    referral, a11 = m.group(1).strip(), m.group(2).strip()
    a12 = ' '.join(p1['1.2']['text']).strip()
    # 5. Phase 2–5
    qtext = {}
    q = None
    last = None
    for l in lines[sec[5][0] + 1:sec[5][1]]:
        m = re.match(r'^' + H1 + r' (\d\.\d) ', l)
        if m:
            q, qt = question_text(l)
            qtext[q] = qt
            last = None
            continue
        if not q:
            continue
        m = re.match(r'^> \*\*조합 (\d+)\*\*\s*(.*)$', l)
        if m:
            n = int(m.group(1))
            if n not in combos:
                raise Bad('%s: 문항 %s 에 처방에 없는 조합 %d 의 답이 있습니다' % (path, q, n))
            if q in combos[n]['answers']:
                raise Bad('%s: 문항 %s 조합 %d 답이 두 번 있습니다' % (path, q, n))
            combos[n]['answers'][q] = [m.group(2).strip()]
            last = (n, q)
            continue
        if l.startswith('>') and last:
            t = l.lstrip('>').strip()
            if t:
                combos[last[0]]['answers'][last[1]].append(t)
            continue
        last = None
    for n, c in combos.items():
        missing = [x for x in Q25 if x not in c['answers']]
        if missing:
            raise Bad('%s: 조합 %d 답이 없는 문항: %s' % (path, n, ', '.join(missing)))
        for x in Q25:
            c['answers'][x] = ' '.join(c['answers'][x]).strip()
            if not c['answers'][x]:
                raise Bad('%s: 조합 %d 문항 %s 답이 비었습니다' % (path, n, x))
        m = re.match(r'^\[([^\]]+)\]\s*(.+)$', c['answers']['4.1'])
        if not m:
            raise Bad('%s: 조합 %d 의 4.1 답이 "[다음 방문] …" 로 시작하지 않습니다' % (path, n))
        c['next'], c['answers']['4.1'] = m.group(1).strip(), m.group(2).strip()
    return {'path': path, 'pid': pid, 'run': run, 'model': model, 'exam': exam, 'record': record,
            'p1': {'1.1': (p1['1.1']['q'], referral, a11), '1.2': (p1['1.2']['q'], a12)}, 'qtext': qtext, 'combos': combos}


def model_section(n, r):
    out = ['## 모델 %d. %s' % (n, r['model']), '',
           '실행 `%s` · 시험지 `%s` · 원본 `%s` (tools/report_to_ca.py 로 옮김)' % (r['run'], r['exam'], r['path'].name), '',
           '### Phase 1. 환자 분류', '']
    q, ref, a = r['p1']['1.1']
    out += ['**1.1 %s**' % q, '', '의뢰: **%s**' % ref, '', a, '']
    q, a = r['p1']['1.2']
    out += ['**1.2 %s**' % q, '', a, '']
    for cn in (1, 2, 3):
        c = r['combos'][cn]
        out += ['### 조합 %d: %s' % (cn, c['name']), ''] + c['table'] + ['', '']
        for ph in (2, 3, 4, 5):
            out += ['#### 조합 %d · Phase %d. %s' % (cn, ph, PHASE_TITLE[ph]), '']
            for x in [x for x in Q25 if x.startswith(str(ph) + '.')]:
                out += ['**%s %s**' % (x, r['qtext'][x]), '']
                if x == '4.1':
                    out += ['다음 방문: **%s**' % c['next'], '']
                out += [c['answers'][x], '']
    return out


def check_results(reports, results):
    """Each answer must appear verbatim in the '채점 결과' file of the same run (independent copy)."""
    by_run = {}
    for p in results:
        txt = p.read_text(encoding='utf-8')
        m = re.search(r'CDSS (.+?) · 시험지 `([^`]+)`', txt[:600])
        if not m:
            raise Bad('%s: 채점 결과 머리 줄을 읽지 못했습니다' % p)
        by_run[(m.group(1), m.group(2))] = re.sub(r'\s+', ' ', txt)
    n = 0
    for r in reports:
        txt = by_run.get((r['model'], r['exam']))
        if txt is None:
            raise Bad('%s (%s): 같은 모델·시험지의 채점 결과 파일이 --check 에 없습니다' % (r['path'].name, r['model']))
        texts = [r['p1']['1.1'][2], r['p1']['1.2'][1]] + [c['answers'][x] for c in r['combos'].values() for x in Q25]
        for t in texts:
            if re.sub(r'\s+', ' ', t) not in txt:
                raise Bad('%s: 채점 결과 파일에 없는 답 문장: %s…' % (r['path'].name, t[:60]))
            n += 1
    return n


def main(argv):
    patient = None
    if '--patient' in argv:
        k = argv.index('--patient')
        patient = argv[k + 1]
        argv = argv[:k] + argv[k + 2:]
    args = [a for a in argv if not a.startswith('--')]
    if '--check' in argv:
        k = argv.index('--check')
        results = [pathlib.Path(a) for a in argv[k + 1:]]
        args = [a for a in argv[:k] if not a.startswith('--')]
    else:
        results = []
    if len(args) < 2:
        print(__doc__)
        return 2
    out_path, reports = pathlib.Path(args[0]), [pathlib.Path(a) for a in args[1:]]
    probs = common.Problems()
    models = common.load_models(probs)
    try:
        everything = [r for p in reports for r in parse_file(p)]
        order = []                       # models in order of first appearance over all files (same order for each patient)
        for r in everything:
            if r['model'] not in order:
                order.append(r['model'])
        parsed = sorted([r for r in everything if not patient or r['pid'] == patient], key=lambda r: order.index(r['model']))
        if not parsed:
            raise Bad('환자 %s 의 보고서(블록)가 없습니다' % patient)
        pids = set(r['pid'] for r in parsed)
        if len(pids) != 1:
            raise Bad('보고서의 환자가 여러 명입니다: %s — --patient 로 한 명을 고르세요' % sorted(pids))
        if len(set(re.sub(r'\s+', ' ', r['record']) for r in parsed)) != 1:
            raise Bad('보고서마다 환자 기록이 다릅니다')
        codes = []
        for r in parsed:
            code = models.code_of(r['model'])
            if not code:
                raise Bad('%s: 모델 "%s" 이 cases/models.json 에 없습니다' % (r['path'].name, r['model']))
            if code in codes:
                raise Bad('모델 %s 의 보고서가 두 개입니다' % code)
            codes.append(code)
        checked = check_results(parsed, results) if results else 0
    except Bad as e:
        print('오류: %s' % e, file=sys.stderr)
        return 1
    pid = parsed[0]['pid']
    exams = sorted(set(r['exam'] for r in parsed))
    lines = ['# E11_%s CDSS 답안 (%s, 모델 %d개)' % (pid, ', '.join(exams), len(parsed)), '',
             '<!-- 이 문서는 tools/report_to_ca.py 가 최종 채점 보고(%s)에서 옮긴 것입니다. 손으로 고치지 마세요. -->' %
             ', '.join(r['path'].name for r in parsed), '',
             '## 환자 기록 (CDSS가 받은 그대로)', '', parsed[0]['record'], '']
    for i, r in enumerate(parsed):
        lines += model_section(i + 1, r)
    out_path.write_text('\n'.join(lines).rstrip() + '\n', encoding='utf-8')
    print('wrote %s: patient %s, models %s, %d answers per model%s' % (
        out_path, pid, ', '.join(codes), 2 + 3 * len(Q25), ('; %d answers found verbatim in the 채점 결과 files' % checked) if checked else ''))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
