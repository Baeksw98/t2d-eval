"""Selection of the GC judgments of an 'audit_check' Part (set v7~; tools/select_gc_items.py, checked by tools/test_cases.py).

PI 2026-12-05: for every CDSS answer (모델 A–D on screen) the physician first picks the one of its drug combinations that is most
appropriate for the patient, then checks — for that combination only — where the AI audit objected to the AI Rater (△ or ✗, the
conflict points) and a few judgments the audit found unproblematic (✓). The choice is made at run time, so the judgments of every
combination of every answer are selected here in advance; the screen shows those of the chosen combination.

The rule is in the manifest, "gc": {"sampling": {...}}:
  seed          fixed string; the same sources always give the same selection
  phases        Phases a judgment may come from (v7: 3, 4, 5; Phase 1 has no combination and cannot be used)
  eligible      "all" (every judgment of those Phases) or "full_refs" (as tools/cases_lib/select_tracks.py)
  audit_check   {"objections": 6, "ok": {"met-ok": 1, "notmet-ok": 1}} (the PI's numbers; absent = these)
  complexity    expert ratings (cases/expert/gc_complexity.json): written on every item as metadata (complexity, tier by "tiers");
                NOT used for the selection
The AI audit = the Part's one audit (gc.parts[].judges.audits[0]; its column in the Part documents — v7: audit 1).

Frame = one CDSS answer × one of its combinations: the judgments of those Phases.
Audit kind (as gc/gc.js auditKind and gas gcAuditKind_): major = ✗ that changes the AI Rater's verdict; minor = △ (and a ✗ that
keeps the verdict — none in the v7 documents); ok = ✓.
Cells (every judgment of a frame is in exactly one; met = the report term "Met (−1)" = code 'deducted', as the v6 cells):
  major          ✗ that changes the verdict
  minor-content  minor with an error type other than 인용 불일치 (사유 부족, 답변 내용 오독, 환자 사실 오류, …)
  minor-quote    minor with the error type 인용 불일치
  met-ok         ✓, the AI Rater's verdict Met (−1) (code deducted)
  notmet-ok      ✓, the AI Rater's verdict Not met (0) (code met)
Per frame:
  objections    up to "objections" judgments, filled in severity order: every major (census; if there are more, the best-ranked),
                then minor-content, then minor-quote;
  unproblematic "ok" judgments per ✓ cell (met-ok 1 + notmet-ok 1); a ✓ cell with fewer judgments gives its places to the other
                ✓ cell (reported); both empty → none (reported).
Fixed number per frame (set v8~, PI 2026-12-07 「각 조합별로 문항을 총 4개씩」): "audit_check": {"objections": 3, "ok": 1,
"total": 4} — "ok" an integer = that many ✓ judgments, "total" = judgments per frame (exactly; fewer only when the frame is smaller):
  objections    up to "objections", in the same severity order;
  ✓             "ok" judgments; the cell of the first one alternates met-ok / notmet-ok as a checkerboard over patient × model ×
                combination (parity p = (patient index + model index) % 2, indices = order of first appearance in the Part's first
                sequence; combination c: met-ok when (c − 1 + p) is even, else notmet-ok), so every Part, model, patient and
                combination number gets as many met-ok as notmet-ok first ✓ judgments as the counts allow (2 patients × 2 models ×
                3 combinations: 6 / 6 per Part, 3 / 3 per model and per patient, 2 / 2 per combination number); further ✓ places
                keep alternating;
  shortfall     a frame with fewer objections than "objections" fills the places up to "total" with ✓ judgments (continuing the
                alternation; a ✓ cell that runs out gives its place to the other), then with further objections in severity
                order (reported).
Inside a cell the judgments are ranked by sha256("<seed>|<judgment id>") (hex ascending — the rank() of select_tracks.py and
select_gc_items.py) and taken from the top.
Strata = answer × combination × cell: gc.sampling.strata[Part][answer]["C<k>"][cell] = {N eligible, n selected} (all five cells,
N = 0 included), so a judgment's weight is N/n; the items carry stratum (= the cell id), stratum_N, stratum_n.
Order of gc.items[Part]: answer (the Part's first sequence), combination, then reading order (question numerically, element id) —
the display order inside a chosen combination.

Set v9~ (PI 2026-12-09 「각 조합별로 문항을 한 8개씩 … 판정이 갈리는곳은 다 들어가야하고요. 판정이 일치하는것도 일부」, answers
「감점·감점 없음 반반」 and 「△ 하나 먼저, 나머지는 ✓」): "audit_check": {"disagree": "all", "agree": "verdict_half",
"minor_first": 1, "total": 8}. Cells (scheme v9; Rater verdict met = 'Met (−1)' = code deducted = 감점):
  major         the audit's final verdict differs from the AI Rater's (✗) — every one is taken (census)
  met-minor     △ (same verdict), the AI Rater's verdict 감점          notmet-minor  △, 감점 없음
  met-ok        ✓, 감점                                                notmet-ok     ✓, 감점 없음
Per frame: every major; the other total − majors places are agreements, split between the AI Rater's verdicts 감점 / 감점
없음 as evenly as possible (an odd place goes to the verdict that brings the frame's Rater verdicts, majors included, closer to
half and half; a tie → the checkerboard parity of v8: 감점 when (combination − 1 + parity) is even); inside a verdict first
"minor_first" △ judgments, then ✓ (each cell in sha256 rank order); a ✓ cell that runs out is filled with further △ of the
same verdict, then the places go to the other verdict (reported).

Set v11~ (PI 2026-12-09 「문항숫자를 각 조합별로 5개 … 판정이 갈리거나 모호한 ✗ 또는 △는 최대한 넣고, 남는 공간에 ✓ … 왠만하면 감점이 된 항목 …
감점이 안 되고 동의된 건 최소한으로」; answer: exactly one 감점 없음 ✓): "audit_check": {"disagree": "all", "minor": "all", "agree": "deducted_first",
"notmet_ok": 1, "total": 5}. Same cells as v9. Per frame, `total` places: `notmet_ok` of them are kept for a 감점 없음 ✓ (notmet-ok;
fewer when the frame has fewer); the rest go, in this order, to ✗ (major) → △ with the AI Rater's verdict 감점 (met-minor) → △ with
감점 없음 (notmet-minor) → ✓ with 감점 (met-ok); each cell in sha256 rank order. A cell that runs out gives its places to the next one;
when even the ✓ of 감점 run out the places go to further 감점 없음 ✓, then the frame is short (reported).
"""
from . import select_tracks

AK_CELLS = ('major', 'minor-content', 'minor-quote', 'met-ok', 'notmet-ok')
AK9_CELLS = ('major', 'met-minor', 'notmet-minor', 'met-ok', 'notmet-ok')    # scheme v9 (set v9~)
OBJECTION_CELLS = ('major', 'minor-content', 'minor-quote')   # severity order
OK_CELLS = ('met-ok', 'notmet-ok')
QUOTE_CATEGORY = '인용 불일치'
DEFAULT_RULE = {'objections': 6, 'ok': {'met-ok': 1, 'notmet-ok': 1}}
CELL_TEXT = {
    'major': '감사 ✗ (판정 보정)',
    'minor-content': '감사 △ (사유·답변·환자 사실)',
    'minor-quote': '감사 △ (인용 불일치)',
    'met-ok': '감사 ✓ · Rater Met (−1)',
    'notmet-ok': '감사 ✓ · Rater Not met (0)',
    'met-minor': '감사 △ · Rater Met (−1)',
    'notmet-minor': '감사 △ · Rater Not met (0)',
}
VERDICT_TXT = {'met': 'Not met (0)', 'deducted': 'Met (−1)'}


def audit_kind(audit, rater_verdict):
    """'major' | 'minor' | 'ok' (gc.js auditKind, gas gcAuditKind_)."""
    m = audit.get('mark')
    if m == 'ok':
        return 'ok'
    corr = audit.get('corrected')
    return 'major' if m == 'major' and corr and corr != rater_verdict else 'minor'


def is_v9(rule):
    """True for the schemes with the v9 cells (AK9_CELLS): v9 and v11."""
    return isinstance(rule, dict) and rule.get('scheme') in ('v9', 'v11')


def is_v11(rule):
    return isinstance(rule, dict) and rule.get('scheme') == 'v11'


def cells_of_rule(rule):
    return AK9_CELLS if is_v9(rule) else AK_CELLS


def objection_cells(rule):
    return ('major', 'met-minor', 'notmet-minor') if is_v9(rule) else OBJECTION_CELLS


def cell_of(rec, k=0, rule=None):
    """The cell of one judgment (format-3/5 record) under its audit k (0 = the documents' audit 1); rule = the set's rule
    (scheme v9 → AK9_CELLS, else AK_CELLS)."""
    a = rec['audits'][k]
    kind = audit_kind(a, rec['rater']['verdict'])
    if kind == 'major':
        return 'major'
    if is_v9(rule):
        return ('met-' if rec['rater']['verdict'] == 'deducted' else 'notmet-') + ('minor' if kind == 'minor' else 'ok')
    if kind == 'minor':
        return 'minor-quote' if str(a.get('category') or '').strip() == QUOTE_CATEGORY else 'minor-content'
    return 'met-ok' if rec['rater']['verdict'] == 'deducted' else 'notmet-ok'


def rule_of(smp):
    """The manifest's sampling.audit_check rule, completed with the PI's defaults; ValueError when malformed.
    → {'objections': int, 'ok': {cell: int} (per-cell form, v7) | int (alternating form, v8~), 'total': int | None}."""
    r = (smp or {}).get('audit_check')
    if r is None:
        return {'objections': DEFAULT_RULE['objections'], 'ok': dict(DEFAULT_RULE['ok']), 'total': None}
    err = rule_error(r)
    if err:
        raise ValueError(err)
    if r.get('agree') == 'deducted_first':     # scheme v11
        return {'scheme': 'v11', 'total': r['total'], 'notmet_ok': r.get('notmet_ok', 1), 'objections': r['total'], 'ok': r['total']}
    if 'agree' in r:     # scheme v9
        return {'scheme': 'v9', 'total': r['total'], 'minor_first': r.get('minor_first', 1), 'objections': r['total'], 'ok': r['total']}
    ok = r.get('ok', DEFAULT_RULE['ok'])
    return {'objections': r.get('objections', DEFAULT_RULE['objections']), 'ok': dict(ok) if isinstance(ok, dict) else ok,
            'total': r.get('total')}


def _nat(v):
    return isinstance(v, int) and not isinstance(v, bool) and v >= 0


def rule_error(r):
    """'' or a Korean message when gc.sampling.audit_check is malformed. Two forms: {"objections": 6, "ok": {"met-ok": 1,
    "notmet-ok": 1}} (v7) or {"objections": 3, "ok": 1, "total": 4} (v8~: fixed number per combination, ✓ cell alternating)."""
    if isinstance(r, dict) and r.get('agree') == 'deducted_first':     # scheme v11
        if set(r) - {'disagree', 'minor', 'agree', 'notmet_ok', 'total'} or r.get('disagree') != 'all' or r.get('minor') != 'all':
            return ('"gc.sampling.audit_check" (v11 형식) 은 {"disagree": "all", "minor": "all", "agree": "deducted_first", '
                    '"notmet_ok": 1, "total": 5} 이어야 합니다')
        if not _nat(r.get('total')) or r['total'] < 1:
            return '"gc.sampling.audit_check.total" 은 1 이상의 정수여야 합니다 — 받은 값 %r' % (r.get('total'),)
        if not _nat(r.get('notmet_ok', 1)) or r.get('notmet_ok', 1) > r['total']:
            return '"gc.sampling.audit_check.notmet_ok" 는 0 이상 total 이하의 정수여야 합니다 — 받은 값 %r' % (r.get('notmet_ok'),)
        return ''
    if isinstance(r, dict) and ('agree' in r or 'disagree' in r):     # scheme v9
        if set(r) - {'disagree', 'agree', 'minor_first', 'total'} or r.get('disagree') != 'all' or r.get('agree') != 'verdict_half':
            return '"gc.sampling.audit_check" (v9 형식) 은 {"disagree": "all", "agree": "verdict_half", "minor_first": 1, "total": 8} 이어야 합니다'
        if not _nat(r.get('total')) or r['total'] < 1:
            return '"gc.sampling.audit_check.total" 은 1 이상의 정수여야 합니다 — 받은 값 %r' % (r.get('total'),)
        if not _nat(r.get('minor_first', 1)):
            return '"gc.sampling.audit_check.minor_first" 는 0 이상의 정수여야 합니다'
        return ''
    if not isinstance(r, dict) or set(r) - {'objections', 'ok', 'total'}:
        return ('"gc.sampling.audit_check" 는 {"objections": 6, "ok": {"met-ok": 1, "notmet-ok": 1}} 또는 '
                '{"objections": 3, "ok": 1, "total": 4} 형식이어야 합니다')
    o = r.get('objections', DEFAULT_RULE['objections'])
    if not _nat(o):
        return '"gc.sampling.audit_check.objections" 는 0 이상의 정수여야 합니다 — 받은 값 %r' % (o,)
    ok = r.get('ok', DEFAULT_RULE['ok'])
    if 'total' in r:
        tot = r['total']
        if not _nat(ok):
            return '"total" 이 있으면 "gc.sampling.audit_check.ok" 는 0 이상의 정수여야 합니다 (감사 ✓ 판정 수, 칸은 번갈아) — 받은 값 %r' % (ok,)
        if not _nat(tot) or tot < 1 or tot < o + ok:
            return '"gc.sampling.audit_check.total" 은 objections + ok 이상인 1 이상의 정수여야 합니다 — 받은 값 %r' % (tot,)
        return ''
    if not isinstance(ok, dict) or sorted(ok) != sorted(OK_CELLS) or not all(_nat(v) for v in ok.values()):
        return '"gc.sampling.audit_check.ok" 는 {"met-ok": 정수, "notmet-ok": 정수} 여야 합니다 — 받은 값 %r' % (ok,)
    return ''


def max_ok(rule):
    """The most ✓ judgments one frame may have under the rule."""
    return rule['total'] if rule.get('total') else sum(rule['ok'].values())


def parity_of(part):
    """{answer: 0|1} of an audit_check Part for the alternating ✓ cell: (patient index + model index) % 2, indices = order of
    first appearance in the Part's first sequence (answer key = '<patient>_<model>')."""
    seq = part['sequences'][0]
    pats, mods = [], []
    for a in seq:
        pt, md = a.split('_', 1)
        if pt not in pats:
            pats.append(pt)
        if md not in mods:
            mods.append(md)
    return {a: (pats.index(a.split('_', 1)[0]) + mods.index(a.split('_', 1)[1])) % 2 for a in seq}


def first_ok_cell(parity, combo):
    """The cell of a frame's first ✓ judgment under the alternating rule (met-ok when (combo − 1 + parity) is even)."""
    return 'met-ok' if (combo - 1 + parity) % 2 == 0 else 'notmet-ok'


def frame(unit3, combo, smp):
    """The frame of one answer × combination: its judgments of the rule's Phases that meet the eligibility rule."""
    ph = smp.get('phases')
    return [r for r in unit3['all'].values() if r['combo'] == combo and (not ph or select_tracks.phase(r) in ph)
            and select_tracks.eligible(r, smp.get('eligible', 'all'))]


def _why(rec, cell, k, pos, size):
    a = rec['audits'][k]
    extra = ''
    if cell == 'major':
        extra = ' %s → %s' % (VERDICT_TXT[rec['rater']['verdict']], VERDICT_TXT[a['corrected']])
    elif cell in ('minor-content', 'met-minor', 'notmet-minor') and a.get('category'):
        extra = ' [%s]' % a['category']
    return '%s · %s%s · 순위 %d/%d' % (cell, CELL_TEXT[cell], extra, pos, size)


def _alt_take(answer, combo, by, rule, parity, notes, pid):
    """The alternating form (rule['total']): {cell: n} for one frame (see the module docstring)."""
    take = {c: 0 for c in AK_CELLS}
    room = rule['objections']
    for c in OBJECTION_CELLS:
        take[c] = min(room, len(by[c]))
        room -= take[c]
    if len(by['major']) > rule['objections']:
        notes.append('Part %s %s C%d: ✗ (판정 보정) %d건 중 순위가 높은 %d건만 골랐습니다 (이의 한도 %d)' % (
            pid, answer, combo, len(by['major']), take['major'], rule['objections']))
    n_obj = sum(take.values())
    n_ok = rule['total'] - n_obj             # ✓ places: rule['ok'] + the objections' shortfall
    cur = first_ok_cell(parity, combo)
    for _ in range(n_ok):
        other = OK_CELLS[1 - OK_CELLS.index(cur)]
        c = cur if take[cur] < len(by[cur]) else other if take[other] < len(by[other]) else None
        if c is None:
            break
        if c != cur:
            notes.append('Part %s %s C%d: %s 이 모자라 %s 에서 골랐습니다' % (pid, answer, combo, cur, c))
        take[c] += 1
        cur = other
    short = rule['total'] - sum(take.values())
    if short > 0:                             # ✓ ran out → further objections in severity order
        for c in OBJECTION_CELLS:
            more = min(short, len(by[c]) - take[c])
            if more > 0:
                take[c] += more
                short -= more
                notes.append('Part %s %s C%d: 감사 ✓ 판정이 모자라 이의(%s) %d건을 더 골랐습니다' % (pid, answer, combo, c, more))
    if short > 0:
        notes.append('Part %s %s C%d: 판정이 %d건뿐이라 %d건을 덜 골랐습니다' % (pid, answer, combo, sum(len(v) for v in by.values()), short))
    if n_obj < rule['objections']:
        notes.append('Part %s %s C%d: 이의(△/✗)가 %d건뿐이라 감사 ✓ %d건으로 채웠습니다' % (pid, answer, combo, n_obj, n_ok - rule['ok']))
    return take


def _v9_take(answer, combo, by, rule, parity, notes, pid):
    """Scheme v9 (see the module docstring): {cell: n} for one frame."""
    total = rule['total']
    take = {c: 0 for c in AK9_CELLS}
    take['major'] = min(total, len(by['major']))
    if len(by['major']) > total:
        notes.append('Part %s %s C%d: ✗ %d건이 한도 %d건보다 많아 순위가 높은 %d건만 골랐습니다' % (pid, answer, combo, len(by['major']), total, total))
    maj_d = sum(1 for r in by['major'][:take['major']] if r['rater']['verdict'] == 'deducted')
    maj_m = take['major'] - maj_d
    room = total - take['major']
    avail = {'met': len(by['met-minor']) + len(by['met-ok']), 'notmet': len(by['notmet-minor']) + len(by['notmet-ok'])}
    a, b = room // 2, room // 2           # agreements 감점 (met-*) / 감점 없음 (notmet-*)
    if room % 2:
        gap_if_met = abs((maj_d + a + 1) - (maj_m + b))
        gap_if_not = abs((maj_d + a) - (maj_m + b + 1))
        if gap_if_met < gap_if_not or (gap_if_met == gap_if_not and (combo - 1 + parity) % 2 == 0):
            a += 1
        else:
            b += 1
    # a verdict with too few agreements gives its places to the other
    if a > avail['met']:
        b += a - avail['met']
        notes.append('Part %s %s C%d: 감점 일치 판정이 %d건뿐이라 %d건을 감점 없음에서 더 골랐습니다' % (pid, answer, combo, avail['met'], a - avail['met']))
        a = avail['met']
    if b > avail['notmet']:
        extra = min(b - avail['notmet'], avail['met'] - a)
        notes.append('Part %s %s C%d: 감점 없음 일치 판정이 %d건뿐이라 %d건을 감점에서 더 골랐습니다' % (pid, answer, combo, avail['notmet'], extra))
        a += extra
        b = avail['notmet']
    for v, n in (('met', a), ('notmet', b)):
        mi, ok = v + '-minor', v + '-ok'
        take[mi] = min(rule['minor_first'], len(by[mi]), n)
        take[ok] = min(n - take[mi], len(by[ok]))
        more = n - take[mi] - take[ok]
        if more > 0:
            take[mi] += min(more, len(by[mi]) - take[mi])
            notes.append('Part %s %s C%d: %s ✓ 가 모자라 △ 를 더 골랐습니다' % (pid, answer, combo, '감점' if v == 'met' else '감점 없음'))
    got = sum(take.values())
    if got < total:
        notes.append('Part %s %s C%d: 판정이 %d건뿐이라 %d건을 덜 골랐습니다' % (pid, answer, combo, sum(len(x) for x in by.values()), total - got))
    return take


def _v11_take(answer, combo, by, rule, notes, pid):
    """Scheme v11 (see the module docstring): {cell: n} for one frame."""
    total = rule['total']
    take = {c: 0 for c in AK9_CELLS}
    take['notmet-ok'] = min(rule['notmet_ok'], len(by['notmet-ok']))
    room = total - take['notmet-ok']
    for c in ('major', 'met-minor', 'notmet-minor', 'met-ok'):
        take[c] = min(room, len(by[c]))
        room -= take[c]
    if len(by['major']) > take['major']:
        notes.append('Part %s %s C%d: ✗ %d건 중 순위가 높은 %d건만 골랐습니다' % (pid, answer, combo, len(by['major']), take['major']))
    if room > 0:                      # 감점 ✓ ran out → further 감점 없음 ✓
        more = min(room, len(by['notmet-ok']) - take['notmet-ok'])
        take['notmet-ok'] += more
        room -= more
        if more:
            notes.append('Part %s %s C%d: 감점 ✓ 가 모자라 감점 없음 ✓ 를 %d건 더 골랐습니다' % (pid, answer, combo, more))
    if room > 0:
        notes.append('Part %s %s C%d: 판정이 %d건뿐이라 %d건을 덜 골랐습니다' % (pid, answer, combo, sum(len(x) for x in by.values()), room))
    return take


def select_block(answer, combo, recs, smp, rule, k, notes, pid, parity=0):
    """One answer × combination. recs = its frame; parity = the answer's checkerboard parity (alternating form only).
    Returns (picked [(rec, cell, position in the cell)], strata {cell: {N, n}})."""
    seed = smp['seed']
    if is_v9(rule):
        by = {c: sorted((r for r in recs if cell_of(r, k, rule) == c), key=lambda r: (select_tracks.rank(seed, r['id']), r['id']))
              for c in AK9_CELLS}
        take = _v11_take(answer, combo, by, rule, notes, pid) if is_v11(rule) else _v9_take(answer, combo, by, rule, parity, notes, pid)
        picked = [(r, c, pos) for c in AK9_CELLS for pos, r in enumerate(by[c][:take[c]], 1)]
        return picked, {c: {'N': len(by[c]), 'n': take[c]} for c in AK9_CELLS}
    by = {c: sorted((r for r in recs if cell_of(r, k) == c), key=lambda r: (select_tracks.rank(seed, r['id']), r['id']))
          for c in AK_CELLS}
    if rule.get('total'):
        take = _alt_take(answer, combo, by, rule, parity, notes, pid)
        picked = [(r, c, pos) for c in AK_CELLS for pos, r in enumerate(by[c][:take[c]], 1)]
        return picked, {c: {'N': len(by[c]), 'n': take[c]} for c in AK_CELLS}
    take = {c: 0 for c in AK_CELLS}
    room = rule['objections']
    for c in OBJECTION_CELLS:
        take[c] = min(room, len(by[c]))
        room -= take[c]
    if len(by['major']) > rule['objections']:
        notes.append('Part %s %s C%d: ✗ (판정 보정) %d건 중 순위가 높은 %d건만 골랐습니다 (이의 한도 %d)' % (
            pid, answer, combo, len(by['major']), take['major'], rule['objections']))
    want = dict(rule['ok'])
    for i, c in enumerate(OK_CELLS):
        short = want[c] - len(by[c])
        if short <= 0:
            continue
        want[c] = len(by[c])
        for o in OK_CELLS[i + 1:] + OK_CELLS[:i]:
            give = min(short, len(by[o]) - want[o])
            if give > 0:
                want[o] += give
                short -= give
                notes.append('Part %s %s C%d: %s 에 판정이 %d건뿐이라 %d건을 %s 에서 더 골랐습니다' % (
                    pid, answer, combo, c, len(by[c]), give, o))
        if short > 0:
            notes.append('Part %s %s C%d: 감사 ✓ 판정이 모자라 %d건을 덜 골랐습니다 (%s)' % (
                pid, answer, combo, short, ', '.join('%s %d건' % (x, len(by[x])) for x in OK_CELLS)))
    for c in OK_CELLS:
        take[c] = want[c]
    picked = []
    for c in AK_CELLS:
        for pos, r in enumerate(by[c][:take[c]], 1):
            picked.append((r, c, pos))
    strata = {c: {'N': len(by[c]), 'n': take[c]} for c in AK_CELLS}
    return picked, strata


def select_part(part, units3, smp, cx, k, n_combos, notes):
    """One audit_check Part. units3 {answer: parsed format-3 unit}; k = the Part's audit column; n_combos {answer: number of
    combinations (CA output)}. Returns (items [{id, cell, tier, complexity, why}] in order, strata {answer: {"C<k>": {cell: {N, n}}}})."""
    pid = part['id']
    rule = rule_of(smp)
    if 1 in (smp.get('phases') or []):
        raise ValueError('Part %s: Phase 1 판정에는 처방 조합이 없어 audit_check 에서 고를 수 없습니다 (gc.sampling.phases)' % pid)
    tiers = smp.get('tiers') or {'high': 3.5, 'mid': 2.5}
    items, strata = [], {}
    par = parity_of(part)
    for answer in part['sequences'][0]:
        if answer not in units3:
            raise ValueError('Part %s: %s 의 채점·감사 보고서가 없습니다' % (pid, answer))
        nc = n_combos.get(answer)
        if not nc:
            raise ValueError('Part %s: %s 의 처방 조합 수를 CA 출력에서 알 수 없습니다' % (pid, answer))
        strata[answer] = {}
        for combo in range(1, nc + 1):
            recs = frame(units3[answer], combo, smp)
            picked, st = select_block(answer, combo, recs, smp, rule, k, notes, pid, par[answer])
            strata[answer]['C%d' % combo] = st
            if not picked:
                notes.append('Part %s %s C%d: 고를 판정이 없습니다 (이 조합을 고르면 확인할 판정이 없음)' % (pid, answer, combo))
            for r, c, pos in sorted(picked, key=lambda x: select_tracks.reading_key(x[0])):
                if cx is None:       # set v9~: no complexity ratings for the new rubric (metadata only, never used to select)
                    items.append({'id': r['id'], 'cell': c, 'why': _why(r, c, k, pos, st[c]['N'])})
                    continue
                rating = cx.get((r['patient'], r['element']))
                if rating is None:
                    raise ValueError('복잡도 평정이 없습니다: %s × %s (cases/expert 복잡도 파일)' % (r['patient'], r['element']))
                x = float(rating['overall_final'])
                items.append({'id': r['id'], 'cell': c, 'tier': select_tracks.tier_of(x, tiers), 'complexity': x,
                              'why': _why(r, c, k, pos, st[c]['N'])})
    return items, strata


def counts_range(items_by_answer_combo):
    """{answer: {combo: n}} → [n_min, n_max]: the fewest / most judgments one session can get over all combination choices."""
    lo = sum(min(v.values()) for v in items_by_answer_combo.values() if v)
    hi = sum(max(v.values()) for v in items_by_answer_combo.values() if v)
    return [lo, hi]


def select(man, units3, cx, n_combos):
    """man = the raw manifest dict; units3 {answer: parsed format-3 unit}; cx = select_tracks.load_complexity(...)[1];
    n_combos {answer: number of combinations}. Returns (items {Part: [...]}, strata {Part: {...}}, notes)."""
    smp = man['gc']['sampling']
    doc_audits = ((man['gc'].get('judges') or {}).get('audits')) or []
    items, strata, notes = {}, {}, []
    for part in man['gc']['parts']:
        if part.get('kind') != 'audit_check':
            raise ValueError('Part %s 의 kind 가 audit_check 가 아닙니다 — audit_check 세트에는 다른 kind 의 Part 를 섞지 않습니다' % part.get('id'))
        aud = ((part.get('judges') or {}).get('audits')) or doc_audits[:1]
        if len(aud) != 1 or aud[0] not in doc_audits:
            raise ValueError('Part %s: judges.audits 는 gc.judges.audits 중 감사 하나여야 합니다 — 받은 값 %r' % (part.get('id'), aud))
        it, st = select_part(part, units3, smp, cx, doc_audits.index(aud[0]), n_combos, notes)
        items[part['id']] = it
        strata[part['id']] = st
    return items, strata, notes
