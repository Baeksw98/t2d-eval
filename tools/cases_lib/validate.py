"""Input checks run before anything is written (messages: Korean first, an English code in brackets)."""
import re

from .common import PATIENT_RE, SET_ID_RE, rel

STATUSES = ('draft', 'frozen', 'retired')
GROUP_ID_RE = re.compile(r'^[A-Za-z0-9]{1,8}$')


def manifest(m, path, models, problems):
    """Normalise a set manifest (cases/sets/<id>.json). Returns the normalised dict or None."""
    where = rel(path)
    if not isinstance(m, dict):
        problems.error(where, '세트 매니페스트는 JSON 객체여야 합니다 [bad-manifest]')
        return None
    sid = m.get('id')
    stem = path.stem
    if not isinstance(sid, str) or not SET_ID_RE.match(sid):
        problems.error(where, '"id" 는 영문·숫자로 시작하는 40자 이하 이름이어야 합니다 (예: v2) — 받은 값 %r [bad-set-id]' % (sid,))
        return None
    if sid != stem:
        problems.error(where, '"id" (%s) 와 파일 이름 (%s.json) 이 다릅니다 [set-id-filename]' % (sid, stem), '파일 이름을 <id>.json 으로 맞추세요')
    out = {'id': sid, 'path': path, 'where': where}
    st = m.get('status', 'draft')
    if st not in STATUSES:
        problems.error(where, '"status" 는 %s 중 하나여야 합니다 — 받은 값 %r [bad-status]' % (' / '.join(STATUSES), st))
    out['status'] = st
    t = m.get('title') or {}
    if isinstance(t, str):
        t = {'ko': t, 'en': t}
    out['title'] = {'ko': str(t.get('ko') or ('케이스 세트 ' + sid)), 'en': str(t.get('en') or t.get('ko') or ('Case set ' + sid))}

    pats = m.get('patients')
    if not isinstance(pats, list) or not pats:
        problems.error(where, '"patients" 에 환자 ID 목록이 필요합니다 (예: ["P051", "P011"]) [no-patients]')
        pats = []
    bad = [p for p in pats if not isinstance(p, str) or not re.match('^%s$' % PATIENT_RE, p)]
    if bad:
        problems.error(where, '환자 ID 형식이 아닙니다: %s [bad-patient-id]' % ', '.join(map(repr, bad)), '형식: P 다음 숫자 3–4자리 (예: P051)')
    dup = sorted(set(p for p in pats if pats.count(p) > 1))
    if dup:
        problems.error(where, '환자가 두 번 있습니다: %s [duplicate-patient]' % ', '.join(dup))
    out['patients'] = [p for i, p in enumerate(pats) if isinstance(p, str) and p not in pats[:i]]

    mods = m.get('models')
    if not isinstance(mods, list) or not mods:
        problems.error(where, '"models" 에 모델 code 목록이 필요합니다 (예: ["deepseek", "gpt"]) [no-models]')
        mods = []
    unknown = [x for x in mods if x not in models.by_code]
    for x in unknown:
        code = models.code_of(x) if isinstance(x, str) else None
        if code:   # a name or alias of a known model: say which code to write (adding it again would be a duplicate alias)
            problems.error(where, '"%s" 은(는) 모델 %s 의 이름(별칭)입니다 — "models" 에는 code "%s" 를 쓰세요 [unknown-model]' % (x, code, code),
                           '"models": [%s]' % ', '.join('"%s"' % (models.code_of(y) or y) if isinstance(y, str) else repr(y) for y in mods))
        else:
            problems.error(where, 'cases/models.json 에 없는 모델 code: %r [unknown-model]' % (x,),
                           'cases/models.json 에 모델을 추가하세요 (code·name·aliases). 등록된 code: %s' % ', '.join(sorted(models.by_code)))
    dupm = sorted(set(x for x in mods if mods.count(x) > 1))
    if dupm:
        problems.error(where, '모델이 두 번 있습니다: %s [duplicate-model]' % ', '.join(dupm))
    out['models'] = [x for i, x in enumerate(mods) if x in models.by_code and x not in mods[:i]]
    out['units'] = ['%s_%s' % (p, x) for p in out['patients'] for x in out['models']]

    src = m.get('sources') or {}
    out['sources'] = {}
    for kind in ('ca', 'gc', 'gc_rater_compare'):
        # gc_rater_compare (v6~): AI Rater comparison documents (two Raters per judgment); no default glob (older sets have none)
        v = src.get(kind, ['%s/**/*.md' % kind] if kind in ('ca', 'gc') else [])
        if isinstance(v, str):
            v = [v]
        if not isinstance(v, list) or not all(isinstance(x, str) and x for x in v):
            problems.error(where, '"sources.%s" 는 cases/sources/ 아래 파일 경로(또는 glob) 목록이어야 합니다 [bad-sources]' % kind)
            v = []
        out['sources'][kind] = v

    dv = m.get('data_version') or {}
    if isinstance(dv, str):
        dv = {'ca': dv, 'gc': dv}
    out['data_version'] = {k: (str(dv[k]) if dv.get(k) else None) for k in ('ca', 'gc')}

    ca = m.get('ca') or {}
    if not isinstance(ca, dict):
        problems.error(where, '"ca" 는 객체여야 합니다 [bad-ca]')
        ca = {}
    out['ca'] = {
        'per_session': _int(ca.get('per_session', 2), where, 'ca.per_session', problems),
        'minutes_per_unit': _range(ca.get('minutes_per_unit', [10, 15]), where, 'ca.minutes_per_unit', problems),
        'types': ca.get('types', 'auto'),
    }
    gc = m.get('gc', {})
    if gc is False or gc is None:
        out['gc'] = None
    else:
        if not isinstance(gc, dict):
            problems.error(where, '"gc" 는 객체 또는 false 여야 합니다 [bad-gc]')
            gc = {}
        mpi = gc.get('minutes_per_item', 1.2)
        if not isinstance(mpi, (int, float)) or mpi <= 0:
            problems.error(where, '"gc.minutes_per_item" 은 양수여야 합니다 [bad-minutes]')
            mpi = 1.2
        # 조합 고르기 1회당 예상 분 (audit_check Part, 세트 v7~): Part 시간 = 답변 수 × 이 값 + 판정 수 × minutes_per_item
        mpc = gc.get('minutes_per_choice')
        if mpc is not None and (not isinstance(mpc, (int, float)) or isinstance(mpc, bool) or mpc <= 0):
            problems.error(where, '"gc.minutes_per_choice" 는 양수여야 합니다 (조합 고르기 1회당 예상 분) — 받은 값 %r [bad-minutes]' % (mpc,))
            mpc = None
        items = gc.get('items')
        # v6~: Parts of different kinds (cases_lib/tracks.py): a part with "kind", or gc.items = {"<Part id>": [items]}
        tracks = isinstance(items, dict) or (isinstance(gc.get('parts'), list) and any(isinstance(p, dict) and 'kind' in p for p in gc['parts']))
        items_by_part = None
        if tracks:
            items_by_part = _track_items(items, where, problems) if isinstance(items, dict) else {}
            items = None
        elif items is not None:   # explicit selection: [{"id": "P051_claude|C1|Q3.3-01", "why": "…"}, …] (strings also accepted)
            ok = isinstance(items, list) and items and all(
                (isinstance(x, str) and x) or (isinstance(x, dict) and isinstance(x.get('id'), str) and x['id']) for x in items)
            if not ok:
                problems.error(where, '"gc.items" 는 판정 ID 목록이어야 합니다 — 예: [{"id": "P051_claude|C1|Q3.3-01", "why": "불일치 ✗"}] [bad-gc-items]')
                items = None
            else:
                items = [x if isinstance(x, dict) else {'id': x} for x in items]
                ids = [x['id'] for x in items]
                dup = sorted(set(i for i in ids if ids.count(i) > 1))
                if dup:
                    problems.error(where, '"gc.items" 에 같은 판정이 두 번 있습니다: %s [dup-gc-item]' % ', '.join(dup))
                # 감사 제시 순서 (tools/select_gc_items.py audit_order): audit_first = pattern 0 에서 먼저 보이는 감사 (1 또는 2)
                ao = (gc.get('sampling') or {}).get('audit_order') if isinstance(gc.get('sampling'), dict) else None
                badf = [x['id'] for x in items if x.get('audit_first') not in ((1, 2) if ao else (None,))]
                if badf:
                    problems.error(where, '"gc.items" 의 audit_first 가 %s: %s [bad-audit-first]' % (
                        '1 또는 2 여야 합니다 (gc.sampling.audit_order 가 있음)' if ao else '있지만 gc.sampling.audit_order 가 없습니다',
                        ', '.join(badf[:5])), 'python3 tools/select_gc_items.py --set <세트> --write 로 다시 만드세요')
        if gc.get('verdict_style') not in (None, '', 'criterion', 'deduct'):
            problems.error(where, '"gc.verdict_style" 는 "", "criterion" 또는 "deduct" 이어야 합니다 [bad-verdict-style]')
        if gc.get('screen') not in (None, '', 'ak8', 'ak9'):
            problems.error(where, '"gc.screen" 은 "", "ak8" 또는 "ak9" 이어야 합니다 [bad-screen]')
        elif gc.get('screen') and not (isinstance(gc.get('parts'), list) and gc['parts'] and all(
                isinstance(p, dict) and p.get('kind') == 'audit_check' for p in gc['parts'])):
            problems.error(where, '"gc.screen": "%s" 은 Part 가 모두 audit_check 인 세트에만 씁니다 [bad-screen]' % gc.get('screen'))
        if gc.get('flow') not in (None, '', 'mod'):
            problems.error(where, '"gc.flow" 는 "" 또는 "mod" 이어야 합니다 [bad-flow]')
        elif gc.get('flow') and gc.get('screen') != 'ak9':
            problems.error(where, '"gc.flow": "mod" 는 "gc.screen": "ak9" 인 세트에만 씁니다 [bad-flow]')
        if gc.get('show_minutes') not in (None, True, False):
            problems.error(where, '"gc.show_minutes" 는 true 또는 false 여야 합니다 [bad-minutes]')
        out['gc'] = {
            'per_session': _int(gc.get('per_session', out['ca']['per_session']), where, 'gc.per_session', problems),
            'minutes_per_item': mpi,
            'minutes_per_choice': mpc,
            'parts': gc.get('parts', 'auto'),
            'items': items,
            'scope': gc.get('scope') if isinstance(gc.get('scope'), str) else None,
            # seeded stratified selection (tools/select_gc_items.py): {seed, eligible, quotas, strata {unit: {F: {N, n}}}}
            'sampling': gc.get('sampling') if isinstance(gc.get('sampling'), dict) else None,
            # 판정 이름: '' = 충족 / 감점 (v1–v3) · 'criterion' = 감점 기준 Not met (0) / Met (−1) (보고서 문구, v4–v7) ·
            #   'deduct' = 감점 없음 / 감점 (v8~, PI 2026-12-07 「Met 은 감점 … not Met은 감점없음」). code 는 같음
            'verdict_style': gc.get('verdict_style') if gc.get('verdict_style') in ('', 'criterion', 'deduct') else '',
            # 화면 세대: '' = 세트의 kind 대로 · 'ak8' = 세트 v8~ 의 audit_check 화면 (gc/gc.js isAK8) · 'ak9' = 세트 v9~
            #   (형식 5 보고서: AI 채점과 AI 감사가 각자의 감점 근거·인용 근거, 감사의 독립 채점; gc/gc.js isAK9 — isAK8 도 참)
            'screen': gc.get('screen') if gc.get('screen') in ('ak8', 'ak9') else '',
            # 예상 시간 표시 (세트 v9~ PI 2026-12-09 「예상시간은 굳이 넣지마세요」): false → Part 의 minutes 를 null 로 (시작 화면 ·
            #   첫 화면 · QR 어디에도 시간을 쓰지 않음)
            'show_minutes': gc.get('show_minutes') is not False,
            # 진행 방식 (세트 v11~, PI 2026-12-09): '' = 답변마다 조합 하나를 고르고 그 조합만 평가 (v7–v10) · 'mod' = 환자 기록 →
            #   조합 3개 중 평가할 조합 선택 (카드를 누르면 바로 평가) → 한 조합을 마치면 다른 조합 / 다음 모델을 고르는 모듈식 (gc/gc.js isMod)
            'flow': 'mod' if gc.get('flow') == 'mod' else '',
        }
        if tracks:
            g = out['gc']
            g['tracks'] = True
            g['items_by_part'] = items_by_part or {}
            g['judges'] = _judges(gc.get('judges'), models, where, problems)
            g['parts'] = _track_parts(gc.get('parts'), g, out['units'], models, where, problems)
            g['expert'] = _expert(gc.get('expert'), where, problems)
            g['combo_groups'] = _combo_groups(gc.get('combo_groups'), out['units'], where, problems)
            pids = [p['id'] for p in g['parts']]
            extra = sorted(set(g['items_by_part']) - set(pids))
            if extra:
                problems.error(where, '"gc.items" 에 gc.parts 에 없는 Part 가 있습니다: %s [unknown-part]' % ', '.join(extra))
            for p in g['parts']:
                lst = g['items_by_part'].get(p['id']) or []
                badl = [x['id'] for x in lst if (x.get('left') in (1, 2)) != (p['kind'] in COMPARE_KINDS)]
                if badl:
                    problems.error(where, '"gc.items.%s" 의 left 가 %s: %s [bad-left]' % (
                        p['id'], '1 또는 2 여야 합니다 (비교 Part)' if p['kind'] in COMPARE_KINDS else '본평가 Part 에는 없어야 합니다',
                        ', '.join(badl[:5])), 'python3 tools/select_gc_items.py --set <세트> --write 로 다시 만드세요')
            if any(p['kind'] == 'audit_check' for p in g['parts']):
                _audit_check_rules(gc, g, where, problems)
    for k, v in (('ca', out['ca']), ('gc', out['gc'])):
        if v and out['units'] and v['per_session'] > len(out['units']):
            problems.error(where, '%s.per_session (%d) 이 단위 수 (환자 %d × 모델 %d = %d) 보다 큽니다 [per-session]' %
                           (k, v['per_session'], len(out['patients']), len(out['models']), len(out['units'])))
    return out


def _int(v, where, name, problems):
    if not isinstance(v, int) or isinstance(v, bool) or v < 1:
        problems.error(where, '"%s" 는 1 이상의 정수여야 합니다 — 받은 값 %r [bad-number]' % (name, v))
        return 2
    return v


def _range(v, where, name, problems):
    if not (isinstance(v, list) and len(v) == 2 and all(isinstance(x, (int, float)) and x > 0 for x in v) and v[1] >= v[0]):
        problems.error(where, '"%s" 는 [최소, 최대] 분이어야 합니다 (예: [10, 15]) [bad-range]' % name)
        return [10, 15]
    return v


def groups(gs, unit_keys, word, where, problems, check_balance=True):
    """Check explicit Types/Parts ([{id, sequences, label?}]). Returns the normalised list (labels filled in)."""
    if not isinstance(gs, list) or not gs:
        problems.error(where, '%s 목록이 비어 있습니다 [no-groups]' % word)
        return []
    out, ids = [], set()
    for i, g in enumerate(gs):
        w = '%s %s[%d]' % (where, word, i)
        if not isinstance(g, dict):
            problems.error(w, '객체여야 합니다 [bad-group]')
            continue
        gid = g.get('id')
        if not isinstance(gid, str) or not GROUP_ID_RE.match(gid):
            problems.error(w, 'id 는 영문·숫자 1–8자여야 합니다 (예: A) — 받은 값 %r [bad-group-id]' % (gid,))
            continue
        if gid in ids:
            problems.error(w, 'id "%s" 가 두 번 있습니다 [duplicate-group]' % gid)
            continue
        ids.add(gid)
        seqs = g.get('sequences')
        if not isinstance(seqs, list) or not seqs or not all(isinstance(s, list) and s for s in seqs):
            problems.error(w, 'sequences 는 unit 키 목록들의 목록이어야 합니다 [bad-sequences]')
            continue
        unknown = sorted(set(k for s in seqs for k in s if k not in unit_keys))
        if unknown:
            problems.error(w, '이 세트에 없는 unit: %s [unknown-unit]' % ', '.join(map(str, unknown)),
                           'unit 키 = 환자_모델 (예: P051_gpt), 세트의 patients × models 안에서만')
        first = sorted(seqs[0])
        if any(sorted(s) != first for s in seqs) or len(set(seqs[0])) != len(seqs[0]):
            problems.error(w, '모든 sequence 는 같은 unit 들의 순서만 다른 배열이어야 하고 중복이 없어야 합니다 [bad-sequences]')
        lab = g.get('label') or '%s %s' % (word, gid)
        if isinstance(lab, str):
            lab = {'ko': lab, 'en': lab}
        out.append({'id': gid, 'label': {'ko': lab.get('ko') or '%s %s' % (word, gid), 'en': lab.get('en') or lab.get('ko') or '%s %s' % (word, gid)},
                    'sequences': seqs})
    cnt = {}
    for g in out:
        for k in g['sequences'][0]:
            cnt[k] = cnt.get(k, 0) + 1
    if not check_balance:   # GC tracks: one answer is in several Parts of different kinds by design
        return out
    missing = [k for k in unit_keys if k not in cnt]
    if missing:
        problems.warn(where, '%s 에 들어가지 않은 unit: %s [unit-not-assigned]' % (word, ', '.join(missing)))
    if len(set(cnt.values())) > 1:
        problems.warn(where, '%s 마다 unit 이 나오는 횟수가 다릅니다: %s [unbalanced]' % (word, ', '.join('%s×%d' % kv for kv in sorted(cnt.items()))))
    return out


# ---------------------------------------------------------------------------------------------------------------------
# GC tracks (set v6~): Parts of different kinds (main / rater_compare / audit_compare / audit_check) — see cases_lib/tracks.py
# ---------------------------------------------------------------------------------------------------------------------
GC_KINDS = ('main', 'rater_compare', 'audit_compare', 'audit_check')
COMPARE_KINDS = ('rater_compare', 'audit_compare')   # two judges side by side: unit/item keys prefixed with the Part id, 'left'


def _audit_check_rules(gc, g, where, problems):
    """A set with 'audit_check' Parts (v7~; cases_lib/select_audit_check.py): every Part of that kind, no combination groups,
    items with one of the five cells and without 'group' / 'left', a time per combination choice, a well-formed selection rule.
    The per answer × combination limits and the cells against the reports are checked in tracks.build (it has the records)."""
    from .select_audit_check import cells_of_rule, rule_error, rule_of
    other = sorted(p['id'] for p in g['parts'] if p['kind'] != 'audit_check')
    if other:
        problems.error(where, 'audit_check Part 가 있는 세트에 다른 kind 의 Part 가 있습니다: %s — 한 세트의 Part 는 모두 audit_check 이어야 합니다 [mixed-kinds]' %
                       ', '.join(other), '다른 kind 의 Part 는 다른 세트로 만드세요')
    if gc.get('combo_groups') is not None:
        problems.error(where, '"gc.combo_groups" 는 audit_check 세트에 쓰지 않습니다 (평가자가 답변마다 조합을 고름) [combo-groups-with-audit-check]',
                       'gc.combo_groups 를 지우세요')
    if g.get('minutes_per_choice') is None and g.get('show_minutes', True):
        problems.error(where, '"gc.minutes_per_choice" (조합 고르기 1회당 예상 분, 예: 2.5) 가 필요합니다 — audit_check Part 의 예상 시간에 씁니다 [bad-minutes]')
    smp = g.get('sampling') or {}
    if smp.get('audit_check') is not None:
        err = rule_error(smp['audit_check'])
        if err:
            problems.error(where, err + ' [bad-audit-check-rule]')
    for p in g['parts']:
        if p['kind'] != 'audit_check':
            continue
        lst = g['items_by_part'].get(p['id']) or []
        grp = [x['id'] for x in lst if 'group' in x]
        if grp:
            problems.error(where, '"gc.items.%s" 에 group 이 있습니다 (audit_check 에는 조합 묶음이 없음): %s [group-in-audit-check]' % (
                p['id'], ', '.join(grp[:5])), 'python3 tools/select_gc_items.py --set <세트> --write 로 다시 만드세요')
        try:     # the rule's own cells (v9: AK9_CELLS); a malformed rule is reported above
            cells = cells_of_rule(rule_of(smp))
        except ValueError:
            cells = ()
        badc = [x['id'] for x in lst if x.get('cell') not in cells]
        if badc:
            problems.error(where, '"gc.items.%s" 의 cell 이 %s 중 하나가 아닙니다: %s [bad-cell]' % (
                p['id'], ' / '.join(cells), ', '.join(badc[:5])), 'python3 tools/select_gc_items.py --set <세트> --write 로 다시 만드세요')


def _track_items(items, where, problems):
    """{"<Part id>": [{"id": "P051_claude|C1|Q3.3-01", "cell": …, "tier": …, "left": 1|2, "why": …}, …]} → the same, checked."""
    out = {}
    for pid, lst in items.items():
        ok = isinstance(lst, list) and lst and all(isinstance(x, dict) and isinstance(x.get('id'), str) and x['id'] for x in lst)
        if not ok:
            problems.error(where, '"gc.items.%s" 는 판정 목록이어야 합니다 — 예: [{"id": "P051_claude|C1|Q3.3-01", "cell": "…"}] [bad-gc-items]' % pid)
            continue
        ids = [x['id'] for x in lst]
        dup = sorted(set(i for i in ids if ids.count(i) > 1))
        if dup:
            problems.error(where, '"gc.items.%s" 에 같은 판정이 두 번 있습니다: %s [dup-gc-item]' % (pid, ', '.join(dup)))
        out[pid] = lst
    return out


def _combo_groups(cg, unit_keys, where, problems):
    """gc.combo_groups (written by tools/select_gc_items.py, cases_lib/select_tracks.combo_groups): {answer: [screen group of
    combination 1, 2, …]} — a permutation of 1…n with combination 1 in group 1. Absent → {} (every combination in its own
    group: group = combination number)."""
    if cg is None:
        return {}
    if not isinstance(cg, dict):
        problems.error(where, '"gc.combo_groups" 는 {답변: [조합 1의 그룹, 조합 2의 그룹, …]} 이어야 합니다 [bad-combo-groups]')
        return {}
    out = {}
    for a, v in cg.items():
        if a not in unit_keys:
            problems.error(where, '"gc.combo_groups" 의 %s 이 세트의 답변(환자 × 모델)이 아닙니다 [bad-combo-groups]' % a)
            continue
        if not (isinstance(v, list) and v and all(isinstance(x, int) and not isinstance(x, bool) for x in v)
                and sorted(v) == list(range(1, len(v) + 1)) and v[0] == 1):
            problems.error(where, '"gc.combo_groups.%s" 는 1…n 의 순열이고 조합 1 이 그룹 1 이어야 합니다 — 받은 값 %r [bad-combo-groups]' % (a, v),
                           'python3 tools/select_gc_items.py --set <세트> --write 로 다시 만드세요')
            continue
        out[a] = list(v)
    return out


def _judge(code, role, models, where, name, problems):
    if not isinstance(code, str) or models.judge_by_code.get(code, {}).get('role') != role:
        problems.error(where, '"%s" 는 cases/models.json "ai_models" 의 %s code 여야 합니다 — 받은 값 %r [bad-judge]' % (
            name, {'rater': 'AI Rater', 'audit': 'AI 감사'}[role], code), '등록된 code: %s' % ', '.join(
            sorted(c for c, j in models.judge_by_code.items() if j.get('role') == role)))
        return None
    return code


def _judges(j, models, where, problems):
    """gc.judges = {"rater": <rater code>, "audits": [<audit code>, …]} — who wrote the format-3 documents' Rater column and audit
    columns (in column order). Recorded in the backend copy (sheets) only; never shown."""
    if not isinstance(j, dict):
        problems.error(where, '"gc.judges" 가 필요합니다 — 예: {"rater": "haiku", "audits": ["opus", "terra"]} [no-judges]')
        return {}
    r = _judge(j.get('rater'), 'rater', models, where, 'gc.judges.rater', problems)
    a = j.get('audits')
    if not isinstance(a, list) or not a:
        problems.error(where, '"gc.judges.audits" 는 감사 code 목록이어야 합니다 (보고서의 감사 열 순서) [bad-judge]')
        a = []
    a = [_judge(x, 'audit', models, where, 'gc.judges.audits', problems) for x in a]
    if len(set(a)) != len(a):
        problems.error(where, '"gc.judges.audits" 에 같은 감사가 두 번 있습니다 [bad-judge]')
    return {'rater': r, 'audits': a}


def _track_parts(raw, g, unit_keys, models, where, problems):
    """gc.parts of a tracks set: groups() + kind, judges, minutes_per_item."""
    if not isinstance(raw, list):
        problems.error(where, '"gc.parts" 는 Part 목록이어야 합니다 (트랙 세트: Part 마다 kind) [bad-parts]')
        return []
    norm = groups(raw, unit_keys, 'Part', where + ' gc.parts', problems, check_balance=False)
    by_id = {p.get('id'): p for p in raw if isinstance(p, dict)}
    dj = g.get('judges') or {}
    main_units = {}
    for p in norm:
        r = by_id.get(p['id']) or {}
        w = '%s gc.parts %s' % (where, p['id'])
        kind = r.get('kind', 'main')
        if kind not in GC_KINDS:
            problems.error(w, '"kind" 는 %s 중 하나여야 합니다 — 받은 값 %r [bad-kind]' % (' / '.join(GC_KINDS), kind))
            kind = 'main'
        p['kind'] = kind
        mpi = r.get('minutes_per_item')
        if mpi is not None and (not isinstance(mpi, (int, float)) or mpi <= 0):
            problems.error(w, '"minutes_per_item" 은 양수여야 합니다 [bad-minutes]')
            mpi = None
        p['minutes_per_item'] = mpi
        j = r.get('judges') or {}
        if not isinstance(j, dict):
            problems.error(w, '"judges" 는 객체여야 합니다 [bad-judge]')
            j = {}
        if kind in ('main', 'audit_check'):
            aud = j.get('audits', dj.get('audits'))
            if not isinstance(aud, list) or not aud or any(x not in (dj.get('audits') or []) for x in aud):
                problems.error(w, '본평가 Part 의 judges.audits 는 gc.judges.audits 중에서 골라야 합니다 — 받은 값 %r [bad-judge]' % (aud,))
                aud = list(dj.get('audits') or [])[:1]
            elif kind == 'audit_check' and len(aud) != 1:
                # audit_check (v7~): the physician checks one AI audit's opinion (audit first) — exactly one audit judge
                problems.error(w, 'audit_check Part 의 judges.audits 는 감사 하나여야 합니다 (화면에는 AI 감사 하나만 보임) — 받은 값 %r [bad-judge]' % (aud,),
                               '예: "judges": {"rater": "%s", "audits": ["%s"]}' % (dj.get('rater'), aud[0]))
                aud = aud[:1]
            p['judges'] = {'rater': dj.get('rater'), 'audits': aud}
            for k in p['sequences'][0]:   # unit keys of these kinds are the answer keys themselves (not prefixed)
                if k in main_units:
                    problems.error(w, '답변 %s 가 본평가 Part %s 와 %s 에 모두 있습니다 (본평가 unit 은 Part 하나에만) [unit-in-two-parts]' % (
                        k, main_units[k], p['id']))
                main_units[k] = p['id']
        elif kind == 'rater_compare':
            rs = j.get('raters')
            if not isinstance(rs, list) or len(rs) != 2 or rs[0] == rs[1]:
                problems.error(w, 'AI Rater 비교 Part 의 judges.raters 는 서로 다른 Rater code 두 개여야 합니다 [bad-judge]')
                rs = [None, None]
            rs = [_judge(x, 'rater', models, w, 'judges.raters', problems) for x in rs]
            if rs[0] != dj.get('rater'):
                problems.error(w, 'judges.raters[0] (%s) 은 보고서의 AI Rater gc.judges.rater (%s) 여야 합니다 [rc-judges]' % (rs[0], dj.get('rater')))
            p['judges'] = {'raters': rs, 'audit': _judge(j.get('audit'), 'audit', models, w, 'judges.audit', problems)}
        else:
            aud = j.get('audits')
            if not isinstance(aud, list) or len(aud) != 2 or aud[0] == aud[1] or any(x not in (dj.get('audits') or []) for x in aud):
                problems.error(w, 'AI 감사 비교 Part 의 judges.audits 는 gc.judges.audits 의 서로 다른 감사 두 개여야 합니다 [bad-judge]')
                aud = list(dj.get('audits') or [])[:2]
            p['judges'] = {'rater': dj.get('rater'), 'audits': aud}
    return norm


def _expert(e, where, problems):
    """gc.expert = {"complexity": "expert/<file>.json", "sources": "expert/<file>.json"} (paths under cases/); set v8~ also
    "translations", set v9~ "rubric" (the 「채점 기준 전체」 dialog, cases_lib/rubric.py), set v10~ "sheet" (the scoring sheet's
    reason for every shown judgment, read by rubric.py)."""
    if e is None:
        return {}
    if not isinstance(e, dict) or not all(isinstance(v, str) and v.endswith('.json') for v in e.values()) \
            or set(e) - {'complexity', 'sources', 'translations', 'rubric', 'sheet'}:
        problems.error(where, '"gc.expert" 는 {"complexity": "expert/….json", "sources": "expert/….json", "translations": "expert/….json", '
                       '"rubric": "expert/….json", "sheet": "expert/….json"} '
                       '이어야 합니다 [bad-expert]')
        return {}
    return dict(e)
