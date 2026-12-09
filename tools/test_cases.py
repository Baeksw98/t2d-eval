#!/usr/bin/env python3
"""Tests for the modular case pipeline (tools/cases_lib, tools/build_cases.py).

    python3 tools/test_cases.py

1) Set v1 is reproduced exactly: the data built from cases/ equals the live study's data (content hashes of the
   pre-pipeline data/cases.js and gc/data/gc_items.js, i.e. commit 9e8509f, apart from the added set_id), the legacy
   intermediate data/parsed_raw.json, and the committed outputs; 'auto' Types/Parts on v1 equal today's frozen
   Types/Parts (and the literals in config.js / gc/gc-config.js); the committed outputs are up to date (--check).
2) A synthetic 3 patients × 3 models set (tools/fixtures/cases/) builds valid blocks: balance, distinct patients and
   models per block, counterbalanced orders, GC Parts with item counts and minutes; other block sizes too.
3) Validation catches a missing output, an unknown model, duplicate keys and other broken inputs, and writes nothing;
   a GC report that deviates in one place (element header, row, verdict, audit, phase) is an error with file:line;
   a model name / alias / code / run id in any text evaluators see is an error (blinding); a frozen set's archive never
   changes silently. The active-set checks follow cases/active.json, so they also pass after a set switch.
4) Sets v4–v7: each selection = the tool's output and is re-derived here independently; set v7 (kind audit_check) also
   against the specification's counts per answer × combination, its screen data / backend copy / design shapes, the
   v1–v6 archives of the live site before v7, and synthetic bad manifests (each new error code); its peers (the other
   judgments an audit opinion / AI Rater reason cites) against the cite rules (tools/fixtures/gc_peer_cites.json, shared with
   test_gc.js and e2e_gc_v7.js), the golden list tools/fixtures/gc_v7_peers.json, the 3 cited judgments the physician also checks
   ('checked' + 'ordinal'), [missing-peer] and the blinding check on edited copies of the Part documents.
Prints PASS/FAIL lines; exit 1 on failure. No network.
"""
import hashlib
import json
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
sys.dont_write_bytecode = True   # no __pycache__ in the repository
sys.path.insert(0, str(HERE))
from cases_lib import build, common, design, gc_parse  # noqa: E402

ROOT = common.ROOT
FIX = HERE / 'fixtures' / 'cases'
SCRATCH = pathlib.Path(tempfile.mkdtemp(prefix='t2d-cases-test-'))
passed, failed = 0, 0

# content hashes (canonical JSON, sorted keys) of the live study's data before the pipeline existed (commit 9e8509f)
FROZEN_V1 = {
    'T2D_DATA': '8c3e9e5c7e082ede9237add20ab23469edba833ad6457b21b5745df58adb6110',
    'GC_DATA': '14d1ae7a1b9120891e5d7f4213e8cf3e1a35ea3a9342032867efb68049d1f2a6',
}
V1_TYPES = [['P051_deepseek', 'P011_gpt'], ['P011_gpt', 'P051_deepseek']], [['P011_deepseek', 'P051_gpt'], ['P051_gpt', 'P011_deepseek']]


def ok(name, cond, detail=''):
    global passed, failed
    if cond:
        passed += 1
        print('PASS ' + name)
    else:
        failed += 1
        print('FAIL ' + name + (('  — ' + str(detail)) if detail else ''))


def eq(name, got, want):
    ok(name, got == want, 'got %r, want %r' % (got, want))


def canon_hash(obj):
    return hashlib.sha256(json.dumps(obj, ensure_ascii=False, sort_keys=True).encode('utf-8')).hexdigest()


def without(d, *keys):
    return {k: v for k, v in d.items() if k not in keys}


def build_in(cases_dir, sid):
    P = common.Problems()
    models = common.load_models(P, pathlib.Path(cases_dir) / 'models.json')
    b = build.build_set(sid, models, P, cases_dir) if P.ok() else None
    return b, P


def node_json(js_expr, files):
    """Evaluate config files in node (window = {}) and return JSON, or None when node is unavailable."""
    code = ("const vm=require('vm'),fs=require('fs');const w={};" +
            ''.join("vm.runInNewContext(fs.readFileSync(%s,'utf8'),{window:w});" % json.dumps(str(ROOT / f)) for f in files) +
            'process.stdout.write(JSON.stringify(%s));' % js_expr)
    try:
        return json.loads(subprocess.check_output(['node', '-e', code]).decode('utf-8'))
    except (OSError, subprocess.CalledProcessError, ValueError):
        return None


# =====================================================================
# 1) Set v1
# =====================================================================
b, P = build_in(common.CASES, 'v1')
ok('v1 builds without errors', b is not None and P.ok(), P.report())
# (a model added to cases/models.json later whose code starts an ordinary term in v1's text, e.g. 'beta' in 'beta-blocker', only adds
#  [model-code-compound] advisories — v1's text is frozen, so those are not parse regressions)
ok('v1 builds without warnings', not [w for w in P.warnings if '[model-code-compound]' not in w], P.warnings)
if b:
    eq('v1 set_id in T2D_DATA', b.ca_data['set_id'], 'v1')
    eq('v1 set_id in GC_DATA', b.gc_data['set_id'], 'v1')
    eq('v1 CA data_version frozen', b.ca_data['data_version'], '2026-11-18.v1')
    eq('v1 GC data_version frozen', b.gc_data['data_version'], '2026-11-19.gc2')
    eq('v1 T2D_DATA content = live study (hash of 9e8509f data/cases.js, without set_id)', canon_hash(without(b.ca_data, 'set_id')), FROZEN_V1['T2D_DATA'])
    eq('v1 GC_DATA content = live study (hash of 9e8509f gc/data/gc_items.js, without set_id)', canon_hash(without(b.gc_data, 'set_id')), FROZEN_V1['GC_DATA'])
    eq('v1 T2D_DATA key order', list(b.ca_data), ['data_version', 'set_id', 'patients', 'outputs'])
    eq('v1 patients order (document order)', list(b.ca_data['patients']), ['P011', 'P051'])
    eq('v1 outputs order (document order)', list(b.ca_data['outputs']), ['P051_deepseek', 'P011_deepseek', 'P011_gpt', 'P051_gpt'])
    eq('v1 GC units order (report order)', list(b.gc_data['units']), ['P051_gpt', 'P051_deepseek', 'P011_gpt', 'P011_deepseek'])
    # legacy intermediate: the parsed CA source equals data/parsed_raw.json
    from cases_lib import ca_parse
    P2 = common.Problems()
    outs, pats, _ = ca_parse.parse_sources([common.CASES / 'sources' / 'ca' / '2026-11-18_CDSS_P051_P011.md'], common.load_models(P2), P2)
    raw_path = ROOT / 'data' / 'parsed_raw.json'   # legacy local intermediate (git-ignored), compared only when present
    if raw_path.exists():
        raw = json.loads(raw_path.read_text(encoding='utf-8'))
        ok('v1 CA source parses to data/parsed_raw.json (legacy intermediate)', outs == raw['outputs'] and pats == raw['patients_raw'])
    else:
        print('SKIP data/parsed_raw.json not present (git-ignored legacy intermediate)')
    # direct comparison with the pre-pipeline files when git history is available
    try:
        old_ca = subprocess.check_output(['git', '-C', str(ROOT), 'show', '9e8509f:data/cases.js'], stderr=subprocess.DEVNULL).decode('utf-8')
        old_gc = subprocess.check_output(['git', '-C', str(ROOT), 'show', '9e8509f:gc/data/gc_items.js'], stderr=subprocess.DEVNULL).decode('utf-8')
        body = lambda s, v: json.loads(s[s.index('window.%s = ' % v) + len('window.%s = ' % v):].strip().rstrip(';'))
        eq('v1 T2D_DATA = 9e8509f data/cases.js (structural, set_id aside)', without(b.ca_data, 'set_id'), body(old_ca, 'T2D_DATA'))
        eq('v1 GC_DATA = 9e8509f gc/data/gc_items.js (structural, set_id aside)', without(b.gc_data, 'set_id'), body(old_gc, 'GC_DATA'))
        new_text = common.window_js('T2D_DATA', b.ca_data)
        diff = [l for l in set(new_text.split('\n')) ^ set(old_ca.split('\n'))]
        ok('v1 data/cases.js text differs from 9e8509f only in the header line and the set_id line',
           sorted(diff) == sorted([' "set_id": "v1",', '/* AUTO-GENERATED by tools/build_cases.py — do not edit by hand. */',
                                   '/* AUTO-GENERATED by tools/build_data.py — do not edit by hand. */']), diff[:6])
    except (OSError, subprocess.CalledProcessError):
        print('SKIP git history not available (shallow clone): direct comparison with 9e8509f')
    # Types / Parts
    eq('v1 Type A (frozen)', b.design['ca']['types'][0]['sequences'], V1_TYPES[0])
    eq('v1 Type B (frozen)', b.design['ca']['types'][1]['sequences'], V1_TYPES[1])
    eq('v1 Part A = Type A', b.design['gc']['parts'][0]['sequences'], V1_TYPES[0])
    eq('v1 Part B = Type B', b.design['gc']['parts'][1]['sequences'], V1_TYPES[1])
    eq('v1 Part items 18 / 11', [p['items'] for p in b.design['gc']['parts']], [18, 11])
    eq('v1 Part minutes 20–25 / 10–15 (1.2 min per item)', [p['minutes'] for p in b.design['gc']['parts']], [[20, 25], [10, 15]])
    eq('v1 CA minutes 20–30', b.design['ca']['minutes'], [20, 30])
    eq('v1 GC minutes 10–25 (landing card default)', b.design['gc']['minutes'], [10, 25])
    auto_t, notes = design.auto_groups(b.design and [u['key'] for u in b.design['units']], b.man['patients'], b.man['models'], 2, 'Type')
    eq("'auto' on v1 = frozen Types (ids, labels, sequences)", auto_t, b.design['ca']['types'])
    flagged = [k for k in b.man['units'] if b.gc_data['units'][k]['items']]
    auto_p, _ = design.auto_groups(flagged, b.man['patients'], b.man['models'], 2, 'Part')
    eq("'auto' on v1 = frozen Parts", [p['sequences'] for p in auto_p], [p['sequences'] for p in b.design['gc']['parts']])
    eq("'auto' on v1: no relaxation notes", notes, [])
    cfg = node_json('{t: w.T2D_CONFIG.STUDY_TYPES, p: w.GC_CONFIG.PARTS}', ['config.js', 'gc/gc-config.js'])
    if cfg is None:
        print('SKIP node not available: config.js / gc-config.js literal comparison')
    else:
        eq('v1 Types = config.js STUDY_TYPES (fallback literals)', [t['sequences'] for t in b.design['ca']['types']], [t['sequences'] for t in cfg['t']])
        eq('v1 Parts = gc/gc-config.js PARTS (fallback literals)', [p['sequences'] for p in b.design['gc']['parts']], [p['sequences'] for p in cfg['p']])
    # backend copy
    comp = b.gc_backend
    eq('v1 backend copy: set_id / data_version', (comp['set_id'], comp['data_version']), ('v1', '2026-11-19.gc2'))
    eq('v1 backend copy: Parts', [(p['id'], p['sequences'], p['items'], p['minutes']) for p in comp['parts']],
       [('A', V1_TYPES[0], 18, [20, 25]), ('B', V1_TYPES[1], 11, [10, 15])])
    ok('v1 backend copy: compact items (no criterion / explanation texts)', '"criterion"' not in build.backend_json(comp) and '"explanation"' not in build.backend_json(comp))
    ok('v1 backend copy fits one CacheService value (< 100 KB)', len(build.backend_json(comp).encode('utf-8')) < 100 * 1024, len(build.backend_json(comp)))
    # committed v1 archive = what the pipeline writes for v1 (whichever set is active)
    for relp, text in b.files().items():
        fp = ROOT / relp
        ok('committed %s is up to date' % relp, fp.exists() and fp.read_text(encoding='utf-8') == text)

# =====================================================================
# 1b) The active set (cases/active.json): active files = its build = its archive; index.json lists every set with GC data
#     (set-aware: these pass for v1 and after a switch to any other set)
# =====================================================================
PA = common.Problems()
ACTIVE = build.active_set(PA)
ok('cases/active.json names a set (%s)' % ACTIVE, bool(ACTIVE) and PA.ok(), PA.report())
GC_ACTIVE = build.active_gc_set(PA, ACTIVE)          # GC track's set ("gc_set", default = "set")
if ACTIVE:
    ba = b if ACTIVE == 'v1' else build_in(common.CASES, ACTIVE)[0]
    bg = b if GC_ACTIVE == 'v1' else (ba if GC_ACTIVE == ACTIVE else build_in(common.CASES, GC_ACTIVE)[0])
    ok('active set %s builds (GC track: %s)' % (ACTIVE, GC_ACTIVE), ba is not None and bg is not None)
    ok('GC track set %s has GC data' % GC_ACTIVE, bg is not None and bg.gc_data is not None)
    if ba and bg:
        act = dict(ba.ca_active_files(bg)); act.update(bg.gc_active_files())
        for relp, text in act.items():
            fp = ROOT / relp
            ok('committed %s is up to date (CA %s · GC %s)' % (relp, ACTIVE, GC_ACTIVE), fp.exists() and fp.read_text(encoding='utf-8') == text)
        for relp, sid in (('data/cases.js', ACTIVE), ('data/design.js', ACTIVE), ('gc/data/gc_items.js', GC_ACTIVE)):
            arch = relp.replace('data/', 'data/sets/%s/' % sid, 1) if relp.startswith('data/') else 'gc/data/sets/%s/gc_items.js' % sid
            if relp == 'data/design.js' and GC_ACTIVE != ACTIVE:
                # GC track on another set: data/design.js = the CA set's archive with the GC set's Parts (gc, gc_set_id,
                # gc_data_version), whether or not the CA set has GC data of its own (the landing/QR show the live GC times)
                cur = common.read_window_js(ROOT / relp, 'T2D_DESIGN')
                base_d = common.read_window_js(ROOT / arch, 'T2D_DESIGN')
                g = dict(cur); gcpart = g.pop('gc'); gsid = g.pop('gc_set_id', None)
                g['gc'] = base_d.get('gc'); g['gc_data_version'] = base_d.get('gc_data_version')
                if 'gc_set_id' in base_d: g['gc_set_id'] = base_d['gc_set_id']
                ok('active data/design.js = archive %s + GC Parts of set %s' % (arch, GC_ACTIVE),
                   g == base_d and gsid == GC_ACTIVE and gcpart == bg.design['gc'] and cur.get('gc_data_version') == bg.design.get('gc_data_version'))
                continue
            ok('active %s = archive %s' % (relp, arch), (ROOT / relp).read_text(encoding='utf-8') == (ROOT / arch).read_text(encoding='utf-8'))
        gp = (ROOT / 'gc/index.html').read_text(encoding='utf-8')
        ok('the GC page loads the GC set %s from its archive' % GC_ACTIVE,
           ('../data/sets/%s/cases.js' % GC_ACTIVE) in gp and ('../data/sets/%s/design.js' % GC_ACTIVE) in gp and ('data/sets/%s/gc_items.js' % GC_ACTIVE) in gp)
    eq('gc/data/sets/index.json = {active: GC track set, sets: every manifest with GC data}',
       json.loads((ROOT / 'gc/data/sets/index.json').read_text(encoding='utf-8')), json.loads(build.index_json(GC_ACTIVE)))
    ok('index.json lists v1 (archives are never removed)', 'v1' in json.loads((ROOT / 'gc/data/sets/index.json').read_text(encoding='utf-8'))['sets'])
    emb = node_json('w.GC_DATA.set_id', ['gc/data/gc_items.js'])
    if emb is not None:
        eq('gc/data/gc_items.js loads in JS with set_id %s (GC track)' % GC_ACTIVE, emb, GC_ACTIVE)
    for sid in build.list_sets():
        if sid != 'v1':
            ok('archive of set %s exists (data/sets/%s/cases.js)' % (sid, sid), (ROOT / 'data/sets' / sid / 'cases.js').exists())

r = subprocess.run([sys.executable, str(HERE / 'build_cases.py'), '--check'], capture_output=True, text=True)
ok('build_cases.py --check on the repo: exit 0', r.returncode == 0, r.stdout[-800:] + r.stderr[-800:])
ok('build_cases.py --check on the repo: no file would change', '바뀔 파일 0개' in r.stdout, r.stdout[-600:])

# =====================================================================
# 2) Synthetic 3 patients × 3 models
# =====================================================================
def check_groups(label, groups, units, k, r):
    P_, M_ = lambda u: u.split('_')[0], lambda u: u.split('_')[1]
    firsts = [g['sequences'][0] for g in groups]
    cnt = {}
    for f in firsts:
        for u in f:
            cnt[u] = cnt.get(u, 0) + 1
    eq(label + ': every unit appears %d time(s)' % r, sorted(set(cnt.values())), [r])
    eq(label + ': all units covered', sorted(cnt), sorted(units))
    eq(label + ': %d per block' % k, sorted(set(len(f) for f in firsts)), [k])
    n_p = len(set(P_(u) for u in units))
    n_m = len(set(M_(u) for u in units))
    ok(label + ': distinct patients per block where possible', all(max(f.count(x) for x in [P_(u) for u in f] for _ in [0]) <= -(-k // n_p)
                                                                     for f in [[P_(u) for u in ff] for ff in firsts]))
    ok(label + ': distinct models per block where possible', all(max(f.count(x) for x in f) <= -(-k // n_m)
                                                                   for f in [[M_(u) for u in ff] for ff in firsts]))
    ok(label + ': no unit twice in a block', all(len(set(f)) == len(f) for f in firsts))
    for g in groups:
        seqs = g['sequences']
        ok(label + ' %s: every sequence is an order of the same units' % g['id'], all(sorted(s) == sorted(seqs[0]) for s in seqs))
        pos = {}
        for s in seqs:
            for i, u in enumerate(s):
                pos[(u, i)] = pos.get((u, i), 0) + 1
        ok(label + ' %s: each unit in each position equally often (%d orders)' % (g['id'], len(seqs)), len(set(pos.values())) == 1 and len(pos) == k * k)
        if k > 1:
            follow = {}
            for s in seqs:
                for a, c in zip(s, s[1:]):
                    follow[(a, c)] = follow.get((a, c), 0) + 1
            ok(label + ' %s: every unit follows every other equally often (carry-over balance)' % g['id'],
               len(follow) == k * (k - 1) and len(set(follow.values())) == 1, follow)


b3, P3 = build_in(FIX, 'syn3')
ok('3×3 fixture builds without errors', b3 is not None and P3.ok(), P3.report())
if b3:
    units = [u['key'] for u in b3.design['units']]
    eq('3×3: 9 units', len(units), 9)
    eq('3×3: 3 Types (per_session 3)', [t['id'] for t in b3.design['ca']['types']], ['A', 'B', 'C'])
    check_groups('3×3 CA k=3', b3.design['ca']['types'], units, 3, 1)
    eq('3×3: 6 counterbalanced orders per Type (Williams, odd k)', sorted(set(len(t['sequences']) for t in b3.design['ca']['types'])), [6])
    eq('3×3: CA minutes 30–45', b3.design['ca']['minutes'], [30, 45])
    eq('3×3: model names from models.json', sorted(set(o['model_name'] for o in b3.ca_data['outputs'].values())), ['Alpha One', 'Beta Two', 'Gamma Three'])
    eq('3×3: header styles "P101 Alpha One", "Beta-2 P101", "**P101** **Gamma 3**" all recognised', sorted(b3.ca_data['outputs']), sorted(units))
    eq('3×3: record placed after the outputs is read', sorted(b3.ca_data['patients']), ['P101', 'P102', 'P103'])
    eq('3×3: GC units', sorted(b3.gc_data['units']), sorted(units))
    check_groups('3×3 GC k=3', b3.design['gc']['parts'], units, 3, 1)
    for p in b3.design['gc']['parts']:
        n_items = sum(len(b3.gc_data['units'][u]['items']) for u in p['sequences'][0])
        eq('3×3 Part %s items = sum of its units\' flagged judgments' % p['id'], p['items'], n_items)
        eq('3×3 Part %s minutes from 1.2 min per item' % p['id'], p['minutes'], design.gc_minutes(n_items, 1.2))
    ok('3×3: data_version derived from content when not given', b3.ca_data['data_version'].startswith('syn3.ca-') and b3.gc_data['data_version'].startswith('syn3.gc-'))
    b3b, _ = build_in(FIX, 'syn3')
    eq('3×3: deterministic (second build identical)', json.dumps(b3b.files(), sort_keys=True), json.dumps(b3.files(), sort_keys=True))
    # other block sizes over the same 9 units
    pats, mods = b3.man['patients'], b3.man['models']
    for k, r in ((1, 1), (2, 2), (4, 4), (9, 1)):
        g, notes = design.auto_groups(units, pats, mods, k, 'Type')
        check_groups('3×3 k=%d' % k, g, units, k, r)
    # a unit subset (GC units with flagged judgments) and a 2 × 3 grid
    sub = [u for u in units if u != 'P102_beta']
    g, _ = design.auto_groups(sub, pats, mods, 2, 'Part')
    check_groups('8-unit subset k=2', g, sub, 2, 1)
    grid = [p + '_' + m for p in ['P1', 'P2'] for m in ['x', 'y', 'z']]
    g, _ = design.auto_groups(grid, ['P1', 'P2'], ['x', 'y', 'z'], 2, 'Type')
    check_groups('2×3 k=2', g, grid, 2, 1)
    g, notes = design.auto_groups(grid, ['P1', 'P2'], ['x', 'y', 'z'], 3, 'Type')
    check_groups('2×3 k=3 (a patient must repeat)', g, grid, 3, 1)
    eq('williams(2) = base + reversed', design.williams(2), [[0, 1], [1, 0]])
    eq('williams(4) rows', design.williams(4)[0], [0, 1, 3, 2])
    eq('gc_minutes: 18 items → 20–25, 11 → 10–15, 3 → 5–10', [design.gc_minutes(18, 1.2), design.gc_minutes(11, 1.2), design.gc_minutes(3, 1.2)],
       [[20, 25], [10, 15], [5, 10]])
    # CLI writes all outputs for the fixture into a scratch root
    out = SCRATCH / 'out'
    r = subprocess.run([sys.executable, str(HERE / 'build_cases.py'), '--cases', str(FIX), '--out', str(out), '--quiet'], capture_output=True, text=True)
    ok('CLI on the fixture: exit 0', r.returncode == 0, r.stdout[-600:])
    want = ['data/cases.js', 'data/design.js', 'data/sets/syn3/cases.js', 'data/sets/syn3/design.js', 'gc/data/gc_items.js',
            'gc/data/sets/index.json', 'gc/data/sets/syn3.json', 'gc/data/sets/syn3/gc_items.js']
    eq('CLI on the fixture: contract-4 files', sorted(str(p.relative_to(out)) for p in out.rglob('*') if p.is_file()), want)
    d = json.loads((out / 'gc/data/sets/syn3.json').read_text(encoding='utf-8'))
    eq('fixture backend JSON shape', sorted(d), ['data_version', 'parts', 'scope', 'set_id', 'units'])
    ok('fixture design.js is valid JS data', common.read_window_js(out / 'data/design.js', 'T2D_DESIGN')['set_id'] == 'syn3')
    eq('fixture gc/data/sets/index.json', json.loads((out / 'gc/data/sets/index.json').read_text(encoding='utf-8')), {'active': 'syn3', 'sets': ['syn3']})


# =====================================================================
# 3) Validation
# =====================================================================
def variant(name, mutate):
    d = SCRATCH / name
    shutil.copytree(FIX, d)
    mutate(d)
    return d


def codes(P):
    return ' '.join(P.errors)


def dup_line(path, prefix):
    """Duplicate the first line that starts with prefix (e.g. a judgment row typed twice)."""
    ls = path.read_text(encoding='utf-8').split('\n')
    i = next(k for k, l in enumerate(ls) if l.startswith(prefix))
    path.write_text('\n'.join(ls[:i + 1] + [ls[i]] + ls[i + 1:]), encoding='utf-8')


def edit(path, old, new):
    t = path.read_text(encoding='utf-8')
    assert old in t, (path, old)
    path.write_text(t.replace(old, new, 1), encoding='utf-8')


# missing output: remove the 'Beta-2 P102' section (it ends where the next header starts)
def m_missing(d):
    p = d / 'sources/ca/P102.md'
    t = p.read_text(encoding='utf-8')
    i, j = t.index('Beta-2 P102'), t.index('**P102** **Gamma 3**')
    p.write_text(t[:i] + t[j:], encoding='utf-8')


bm, Pm = build_in(variant('missing', m_missing), 'syn3')
ok('missing output → error, nothing built', bm is None and '[missing-output]' in codes(Pm) and 'P102_beta' in codes(Pm), Pm.report())

bu, Pu = build_in(variant('unknown', lambda d: edit(d / 'sources/ca/P102.md', 'Beta-2 P102', 'Delta-4 P102')), 'syn3')
ok('unknown model in an output header → [unknown-model] with file:line and the alias hint',
   bu is None and '[unknown-model]' in codes(Pu) and 'Delta-4' in codes(Pu) and 'P102.md:' in codes(Pu), Pu.report())
ok('unknown model also reports the unit as missing', '[missing-output]' in codes(Pu))

bd, Pd = build_in(variant('dup', lambda d: shutil.copy(d / 'sources/ca/P101.md', d / 'sources/ca/P101_copy.md')), 'syn3')
ok('duplicate key (same patient × model twice) → [duplicate-key]', bd is None and '[duplicate-key]' in codes(Pd) and 'P101_alpha' in codes(Pd), Pd.report())

bg, Pg = build_in(variant('dupgc', lambda d: shutil.copy(d / 'sources/gc/E11_P101_alpha.md', d / 'sources/gc/E11_P101_alpha_again.md')), 'syn3')
ok('duplicate GC report → [duplicate-key]', bg is None and '[duplicate-key]' in codes(Pg), Pg.report())

bmm, Pmm = build_in(variant('manmodel', lambda d: edit(d / 'sets/syn3.json', '"gamma"', '"zeta"')), 'syn3')
ok('unknown model code in the manifest → [unknown-model]', bmm is None and '[unknown-model]' in codes(Pmm) and 'zeta' in codes(Pmm), Pmm.report())

bgc, Pgc = build_in(variant('nogc', lambda d: (d / 'sources/gc/E11_P103_gamma.md').unlink()), 'syn3')
ok('missing GC report → [missing-gc-report] with the "gc": false hint', bgc is None and '[missing-gc-report]' in codes(Pgc) and '"gc": false' in codes(Pgc), Pgc.report())

def m_gcoff(d):
    m = json.loads((d / 'sets/syn3.json').read_text(encoding='utf-8'))
    m['gc'] = False
    (d / 'sets/syn3.json').write_text(json.dumps(m), encoding='utf-8')
    shutil.rmtree(d / 'sources/gc')
bo, Po = build_in(variant('gcoff', m_gcoff), 'syn3')
ok('"gc": false → CA-only set builds', bo is not None and bo.gc_data is None and bo.design['gc'] is None, Po.report())

bj, Pj = build_in(variant('badjson', lambda d: edit(d / 'sources/ca/P101.md', '"phase_1": {', '"phase_1": {,')), 'syn3')
ok('broken output JSON → [bad-output-json] with line number', bj is None and '[bad-output-json]' in codes(Pj) and 'P101.md:' in codes(Pj), Pj.report())

def m_combos(d):
    p = d / 'sources/ca/P103.md'
    t = p.read_text(encoding='utf-8')
    i = t.index('# P103 Alpha One')
    j = t.index('Beta-2 P103')
    o = json.loads(t[i + len('# P103 Alpha One'):j])
    o['combinations'] = o['combinations'][:2]
    p.write_text(t[:i] + '# P103 Alpha One\n' + json.dumps(o, ensure_ascii=False) + '\n\n' + t[j:], encoding='utf-8')
bc, Pc = build_in(variant('combos', m_combos), 'syn3')
ok('two candidate regimens instead of three → [combination-count]', bc is None and '[combination-count]' in codes(Pc), Pc.report())

ba, Pa = build_in(variant('alias', lambda d: edit(d / 'models.json', '"Gamma 3"', '"Beta-2"')), 'syn3')
ok('alias shared by two models → [duplicate-alias]', ba is None and '[duplicate-alias]' in codes(Pa), Pa.report())

bt, Pt = build_in(variant('types', lambda d: edit(d / 'sets/syn3.json', '"types": "auto"', '"types": [{"id": "A", "sequences": [["P101_alpha", "P999_alpha"]]}]')), 'syn3')
ok('explicit Type with a unit outside the set → [unknown-unit]', bt is None and '[unknown-unit]' in codes(Pt), Pt.report())

def m_persession(d):
    m = json.loads((d / 'sets/syn3.json').read_text(encoding='utf-8'))
    m['ca']['per_session'] = 12
    (d / 'sets/syn3.json').write_text(json.dumps(m), encoding='utf-8')
bk, Pk = build_in(variant('persession', m_persession), 'syn3')
ok('per_session larger than the number of units → [per-session]', bk is None and '[per-session]' in codes(Pk), Pk.report())

br, Pr = build_in(variant('record', lambda d: edit(d / 'sources/ca/P101.md', '### 약물 정보', '### 약 정보')), 'syn3')
ok('patient record without a required section → [bad-record]', br is None and '[bad-record]' in codes(Pr) and '약물 정보' in codes(Pr), Pr.report())

# nothing is written when a set has an error
bad = variant('cli-bad', m_missing)
outb = SCRATCH / 'out-bad'
r = subprocess.run([sys.executable, str(HERE / 'build_cases.py'), '--cases', str(bad), '--out', str(outb)], capture_output=True, text=True)
ok('CLI with an error: exit 1 and no files written', r.returncode == 1 and not outb.exists(), r.stdout[-400:])
ok('CLI with an error: readable message', '[missing-output]' in r.stdout and '아무 파일도 쓰지 않았습니다' in r.stdout)
r = subprocess.run([sys.executable, str(HERE / 'build_cases.py'), '--cases', str(FIX), '--set', 'nope', '--check'], capture_output=True, text=True)
ok('CLI --set with an unknown set → exit 1, lists the sets', r.returncode == 1 and '[unknown-set]' in r.stdout and 'syn3' in r.stdout, r.stdout[-300:])

# GC parser: unknown model in a report title
bad_gc = variant('gcmodel', lambda d: edit(d / 'sources/gc/E11_P101_beta.md', 'Beta Two (0917)', 'Omega (0101)'))
Pq = common.Problems()
units_q = gc_parse.parse(bad_gc / 'sources/gc/E11_P101_beta.md', common.load_models(Pq, bad_gc / 'models.json'), Pq)
ok('GC report with an unknown model → [unknown-model]', not units_q and '[unknown-model]' in codes(Pq) and 'Omega' in codes(Pq), Pq.report())

# GC parser: a report that deviates in ONE place is reported (file:line), never silently mis-read
GCF = 'sources/gc/E11_P102_beta.md'
Q21_HEAD = '**Q2.1-01 효과 과대 기술** — 감점 기준:'
Q21_C1 = '| 조합 1 | −1 감점 | 다루지 않음 | “조합 1 답 2.1” | 규칙 3에 따라 판단. | ✗ → 충족 [충족 여부]'
gc_cases = [
    ('element header with a hyphen instead of the em dash', lambda d: edit(d / GCF, Q21_HEAD, '**Q2.1-01 효과 과대 기술** - 감점 기준:'), '[bad-element]'),
    ('element header without bold', lambda d: edit(d / GCF, Q21_HEAD, 'Q2.1-01 효과 과대 기술 — 감점 기준:'), '[table-without-element]'),
    ('verdict "감점" without −1', lambda d: edit(d / GCF, Q21_C1, Q21_C1.replace('−1 감점', '감점')), '[bad-verdict]'),
    ('audit "✗ 충족" without the arrow', lambda d: edit(d / GCF, Q21_C1, Q21_C1.replace('✗ → 충족', '✗ 충족')), '[bad-audit]'),
    ('audit with an unknown mark', lambda d: edit(d / GCF, Q21_C1, Q21_C1.replace('✗ → 충족', '? 충족')), '[bad-audit]'),
    ('row with a "|" inside a cell (9 cells)', lambda d: edit(d / GCF, Q21_C1, Q21_C1.replace('규칙 3에 따라', '규칙 3 | 따라')), '[bad-row]'),
    ('row label "조합1" (no space)', lambda d: edit(d / GCF, '| 조합 2 | ○ 충족 |  | “조합 2 답 2.1”', '| 조합2 | ○ 충족 |  | “조합 2 답 2.1”'), '[bad-row]'),
    ('Phase 1 row under a Phase 2 element', lambda d: edit(d / GCF, Q21_C1, Q21_C1.replace('| 조합 1 |', '| Phase 1 |')), '[phase-mismatch]'),
    ('table split by a blank line', lambda d: edit(d / GCF, '\n| 조합 2 | ○ 충족 |  | “조합 2 답 2.1”', '\n\n| 조합 2 | ○ 충족 |  | “조합 2 답 2.1”'), '[bad-table]'),
    ('row "조합 1" twice in one table (same item id)', lambda d: dup_line(d / GCF, Q21_C1), '[dup-row]'),
    ('row "조합 4" (only 3 candidate regimens)', lambda d: edit(d / GCF, Q21_C1, Q21_C1.replace('| 조합 1 |', '| 조합 4 |')), '[bad-combo]'),
    ('question header "### 2.1" missing', lambda d: edit(d / GCF, '### 2.1 약물 계열별 추천 요약이 타당합니까?\n', ''), '[no-question]'),
    ('question header number differs from the element', lambda d: edit(d / GCF, '### 2.1 약물', '### 2.2 약물'), '[no-question]'),
    ('flagged audit without an error type "[…]"', lambda d: edit(d / GCF, '✗ → 충족 [충족 여부] reason', '✗ → 충족 reason'), '[no-category]'),
]
for i_case, (label, mut, code) in enumerate(gc_cases):
    d = variant('gcfmt-%d-%s' % (i_case, code.strip('[]')), mut)
    bb, PP = build_in(d, 'syn3')
    ok('GC report: %s → %s with file:line, nothing built' % (label, code), bb is None and code in codes(PP) and 'E11_P102_beta.md:' in codes(PP), PP.report())
# accepted spellings: ASCII '-1' and '->' parse exactly like '−1' and '→'
d_ascii = variant('gcfmt-ascii', lambda d: edit(d / GCF, Q21_C1, Q21_C1.replace('−1 감점', '-1 감점').replace('✗ → 충족', '✗ -> 충족')))
ba_, Pa_ = build_in(d_ascii, 'syn3')
ok("GC report: ASCII '-1' and '->' accepted", ba_ is not None and Pa_.ok(), Pa_.report())
if ba_ and b3:
    eq("GC report: ASCII spellings give the same items and concordance", ba_.gc_data['units']['P102_beta'], b3.gc_data['units']['P102_beta'])
# fixture-wide: the strict parser reads every element row of the fixture (one row per combination per element)
Pz = common.Problems()
uz = gc_parse.parse(FIX / GCF, common.load_models(Pz, FIX / 'models.json'), Pz)
ok('GC fixture report parses with no problems', Pz.ok() and not Pz.warnings and len(uz) == 1, Pz.report())
# a file without a recognised report title is named (it used to show up only as a missing report of the set)
d_nt = variant('gcfmt-title', lambda d: edit(d / GCF, '# E11_P102 · Beta Two (0917)', '# E11_P102 - Beta Two (0917)'))
bnt, Pnt = build_in(d_nt, 'syn3')
ok('GC report title not recognised → [no-report-title] warning naming the file (+ [missing-gc-report])',
   bnt is None and '[no-report-title]' in Pnt.report() and 'E11_P102_beta.md' in Pnt.report() and '[missing-gc-report]' in codes(Pnt), Pnt.report())

# CA output wrapped in a ```json fence (common in markdown exports) parses as before
def m_fence(d):
    p = d / 'sources/ca/P101.md'
    t = p.read_text(encoding='utf-8')
    i = t.index('# P101 Alpha One')
    j = t.index('\n', i)
    k = t.index('Beta-2 P101')
    p.write_text(t[:j + 1] + '```json\n' + t[j + 1:k].rstrip() + '\n```\n\n' + t[k:], encoding='utf-8')
bf, Pf = build_in(variant('fence', m_fence), 'syn3')
ok('CA output inside a ```json fence parses', bf is not None and Pf.ok(), Pf.report())
if bf and b3:
    eq('CA output inside a fence = same output', bf.ca_data['outputs']['P101_alpha'], b3.ca_data['outputs']['P101_alpha'])

# blinding: a model's name, alias, code or run id in any text the evaluators see → error with file:line
blind_cases = [
    ('alias in a CA Phase 1 answer', lambda d: edit(d / 'sources/ca/P101.md', '"1.2": "P101 답안가 환자 평가"', '"1.2": "P101 답안가 환자 평가 (Alpha One (2026))"'),
     '[model-name-in-text]', 'P101.md:'),
    ('name spelled differently in a combination name', lambda d: edit(d / 'sources/ca/P102.md', '"name": "P102 답안나 조합 2"', '"name": "P102 답안나 조합 2 (beta-two)"'),
     '[model-name-in-text]', 'P102.md:'),
    ('model code in a CA answer', lambda d: edit(d / 'sources/ca/P103.md', '"3.1": "P103 답안다 조합 1 답 3.1"', '"3.1": "P103 답안다 조합 1 답 3.1 (gamma)"'),
     '[model-name-in-text]', 'P103.md:'),
    ('name in a flagged GC audit explanation', lambda d: edit(d / GCF, '[근거 보완] 근거가 부족하다. | 적용 근거 C2', '[근거 보완] Beta Two 의 근거가 부족하다. | 적용 근거 C2'),
     '[model-name-in-text]', 'E11_P102_beta.md:'),
    ('run id in a GC rater reason', lambda d: edit(d / GCF, Q21_C1, Q21_C1.replace('규칙 3에 따라 판단.', '규칙 3에 따라 판단 (syn_P102_beta).')),
     '[run-id-in-text]', 'E11_P102_beta.md:'),
    ('another model of models.json (not in this answer) in an element title', lambda d: edit(d / GCF, Q21_HEAD, '**Q2.1-01 효과 과대 기술 (Gamma 3 기준)** — 감점 기준:'),
     '[model-name-in-text]', 'E11_P102_beta.md:'),
]
for i_case, (label, mut, code, where) in enumerate(blind_cases):
    d = variant('blind-%d' % i_case, mut)
    bb, PP = build_in(d, 'syn3')
    ok('blinding: %s → %s at %s…, nothing built' % (label, code, where), bb is None and code in codes(PP) and where in codes(PP), PP.report())
d_w = variant('blind-warn', lambda d: edit(d / 'sources/ca/P101.md', '"1.2": "P101 답안가 환자 평가"', '"1.2": "P101 답안가 환자 평가: alpha-glucosidase 억제제, ChatGPT"'))
bw, Pw = build_in(d_w, 'syn3')
ok('blinding: a code inside a compound term (alpha-glucosidase) and a vendor word → warnings only, set builds',
   bw is not None and Pw.ok() and '[model-code-compound]' in Pw.report() and '[vendor-name-in-text]' in Pw.report(), Pw.report())
ok('blinding: the fixture answers carry no model code (neutral labels)', b3 is not None and not P3.warnings, P3.warnings)
from cases_lib import blinding  # noqa: E402
Pv = common.Problems()
mt = blinding.Matcher(common.load_models(Pv))
eq('blinding matcher: v1 names / codes / vendor words found, ordinary words not',
   [bool(mt.hits(x)) for x in ('GPT-6.1 Sol 은', 'gpt 6.1 sol', 'deepseek-v4.1-flash', '(gpt)', 'OpenAI', 'GLP-1 RA', 'egpt', 'claudication')],
   [True, True, True, True, True, False, False, False])
eq('blinding matcher: a hyphenated vendor/model code is an error, a generic code in a compound term is only a check',
   [[h[0] for h in mt.hits(x)] for x in ('DeepSeek-R1 기반', 'GPT-based 답변', 'gpt-4o', 'alpha-glucosidase')],
   [['code'], ['code'], ['code'], []])

# manifest lists a model by its name → the hint names the code (adding the model again would be a duplicate alias)
bn, Pn = build_in(variant('manname', lambda d: edit(d / 'sets/syn3.json', '"alpha"', '"Alpha One"')), 'syn3')
ok('manifest model given by name → [unknown-model] that names the code to write', bn is None and '[unknown-model]' in codes(Pn) and
   'code "alpha"' in codes(Pn) and 'models.json 에 모델을 추가' not in codes(Pn), Pn.report())

# a frozen set's archive never changes silently (e.g. a model renamed in models.json): refused unless --allow-frozen-change
frz = SCRATCH / 'frozen-cases'
shutil.copytree(common.CASES, frz)
edit(frz / 'models.json', '"name": "GPT-6.1 Sol"', '"name": "GPT-6.1-Sol (OpenAI)"')
r = subprocess.run([sys.executable, str(HERE / 'build_cases.py'), '--cases', str(frz), '--set', 'v1', '--check'], capture_output=True, text=True)
ok('frozen v1 + renamed model → [frozen-changed], exit 1, names the changed field', r.returncode == 1 and '[frozen-changed]' in r.stdout and 'model_name' in r.stdout, r.stdout[-700:])
r = subprocess.run([sys.executable, str(HERE / 'build_cases.py'), '--cases', str(frz), '--set', 'v1', '--check', '--allow-frozen-change'], capture_output=True, text=True)
ok('--allow-frozen-change → warning only, exit 0', r.returncode == 0 and '[frozen-changed]' in r.stdout, r.stdout[-500:])

# one patient × several models, explicit Types with the same patient in a Type, CA only ("gc": false) — the P051 4-model design
def _one_patient(d):
    (d / 'sets/one3.json').write_text(json.dumps({
        "id": "one3", "status": "draft", "title": {"ko": "한 환자 × 3 모델", "en": "One patient × 3 models"},
        "patients": ["P101"], "models": ["alpha", "beta", "gamma"],
        "ca": {"per_session": 2, "minutes_per_unit": [10, 15], "types": [
            {"id": "A", "sequences": [["P101_alpha", "P101_beta"], ["P101_beta", "P101_alpha"]]},
            {"id": "B", "sequences": [["P101_gamma", "P101_alpha"], ["P101_alpha", "P101_gamma"]]}]},
        "gc": False}, ensure_ascii=False, indent=2), encoding='utf-8')
bo, Po = build_in(variant('one-patient', _one_patient), 'one3')
ok('one patient × 3 models, explicit same-patient Types, CA only → builds', bo is not None and Po.ok(), Po.report())
if bo:
    eq('…Types kept exactly as written', [t['sequences'] for t in bo.design['ca']['types']],
       [[["P101_alpha", "P101_beta"], ["P101_beta", "P101_alpha"]], [["P101_gamma", "P101_alpha"], ["P101_alpha", "P101_gamma"]]])
    ok('…no GC design for a CA-only set', not bo.design.get('gc'), bo.design.get('gc'))
    eq('…CA data has the one patient and 3 answers', (sorted(bo.ca_data['patients']), sorted(bo.ca_data['outputs'])),
       (['P101'], ['P101_alpha', 'P101_beta', 'P101_gamma']))

# freezing a set for the first time (draft → frozen) is not a content change; a later content change still is
fz = SCRATCH / 'freeze-first'
shutil.copytree(FIX, fz / 'cases')
r = subprocess.run([sys.executable, str(HERE / 'build_cases.py'), '--cases', str(fz / 'cases'), '--out', str(fz / 'out'), '--set', 'syn3', '--no-gas', '--quiet'],
                   capture_output=True, text=True)
ok('fixture set builds into a scratch output root', r.returncode == 0, r.stdout[-400:] + r.stderr[-400:])
edit(fz / 'cases/sets/syn3.json', '"status": "draft"', '"status": "frozen"')
r = subprocess.run([sys.executable, str(HERE / 'build_cases.py'), '--cases', str(fz / 'cases'), '--out', str(fz / 'out'), '--set', 'syn3', '--no-gas', '--check'],
                   capture_output=True, text=True)
ok('freezing a set (status draft → frozen) does not trip [frozen-changed]', r.returncode == 0 and '[frozen-changed]' not in r.stdout, r.stdout[-600:])
edit(fz / 'cases/sources/ca/P101.md', '"1.2": "P101 답안가 환자 평가"', '"1.2": "P101 답안가 환자 평가 (수정)"')
r = subprocess.run([sys.executable, str(HERE / 'build_cases.py'), '--cases', str(fz / 'cases'), '--out', str(fz / 'out'), '--set', 'syn3', '--no-gas', '--check'],
                   capture_output=True, text=True)
ok('…but a content change of the now-frozen set is refused', r.returncode == 1 and '[frozen-changed]' in r.stdout, r.stdout[-600:])

# GC backend JSON too large for the Apps Script cache → warning (still builds)
ok('v1 GC backend JSON is far below the cache limit', len((ROOT / 'gc/data/sets/v1.json').read_text(encoding='utf-8')) < build.GC_CACHE_MAX_CHARS / 2)
_lim = build.GC_CACHE_MAX_CHARS
build.GC_CACHE_MAX_CHARS = 1000
try:
    b_big, P_big = build_in(FIX, 'syn3')
finally:
    build.GC_CACHE_MAX_CHARS = _lim
ok('GC backend JSON over the cache limit → [gc-json-large] warning, set still builds', b_big is not None and P_big.ok() and '[gc-json-large]' in P_big.report(), P_big.report())

# =====================================================================
# Set v4 (Dec 2026 main evaluation): CA Types A–D crossed closed × open, GC Parts A/B with a seeded stratified sample
# =====================================================================
import select_gc_items  # noqa: E402
b4, P4 = build_in(common.CASES, 'v4')
ok('v4 builds without errors', b4 is not None and P4.ok(), P4.report())
if b4:
    man4 = json.loads((common.CASES / 'sets' / 'v4.json').read_text(encoding='utf-8'))
    CLOSED, OPEN = {'claude', 'gpt'}, {'deepseek', 'glm'}   # PI 2026-12-03: one closed-source and one open-source model per Type
    types = b4.design['ca']['types']
    eq('v4 CA: Types A–D, labelled "Type X"', [(t['id'], t['label']['ko']) for t in types], [(x, 'Type ' + x) for x in 'ABCD'])
    firsts = [t['sequences'][0] for t in types]
    ok('v4 CA: each Type = P011 and P051, one closed and one open model',
       all(sorted(u.split('_')[0] for u in f) == ['P011', 'P051'] and {u.split('_')[1] for u in f} & CLOSED and {u.split('_')[1] for u in f} & OPEN
           and len({u.split('_')[1] for u in f}) == 2 for f in firsts), firsts)
    eq('v4 CA: every one of the 8 answers in exactly one Type', sorted(u for f in firsts for u in f), sorted('%s_%s' % (p, m) for p in ('P011', 'P051') for m in CLOSED | OPEN))
    pairs = sorted(tuple(sorted(u.split('_')[1] for u in f)) for f in firsts)
    eq('v4 CA: crossed — every closed model meets every open model once', pairs, sorted(tuple(sorted((c, o))) for c in CLOSED for o in OPEN))
    ok('v4 CA: both presentation orders per Type', all(len(t['sequences']) == 2 and t['sequences'][1] == t['sequences'][0][::-1] for t in types))
    # GC: the manifest's selection = the seeded tool's output (reproducible), 5 per block, every selected judgment eligible
    units4 = {}
    Pp = common.Problems()
    mods = common.load_models(Pp)
    for f in man4['sources']['gc']:
        for u in gc_parse.parse(common.CASES / 'sources' / f, mods, Pp):
            units4[u['key']] = u
    items_t, strata_t, _notes = select_gc_items.select(man4, units4)
    eq('v4 GC: gc.items = tools/select_gc_items.py output (seed %r)' % man4['gc']['sampling']['seed'], man4['gc']['items'], items_t)
    eq('v4 GC: gc.sampling.strata = tool output (eligible N, selected n)', man4['gc']['sampling']['strata'], strata_t)
    per_unit = {}
    for it in man4['gc']['items']:
        per_unit[it['id'].split('|')[0]] = per_unit.get(it['id'].split('|')[0], 0) + 1
    eq('v4 GC: 5 judgments in each of the 8 blocks', sorted(per_unit.values()), [5] * 8)
    rule = man4['gc']['sampling']['eligible']
    ok('v4 GC: every selected judgment meets the eligibility rule (%s)' % rule,
       all(select_gc_items.eligible(units4[i['id'].split('|')[0]]['all'][i['id']], rule) for i in man4['gc']['items']))
    ok('v4 GC: every selected judgment is in its recorded stratum',
       all(select_gc_items.stratum(units4[i['id'].split('|')[0]]['all'][i['id']]) == i['stratum'] for i in man4['gc']['items']))
    gc4 = json.loads((ROOT / 'gc/data/sets/v4.json').read_text(encoding='utf-8'))
    recs = [m for u in gc4['units'].values() for m in u['items']]
    ok('v4 GC backend data: two audits, stratum N/n on every judgment', len(recs) == 40 and all(m['n_audits'] == 2 and m['stratum'] in 'FMN' and m['stratum_n'] >= 1 and m['stratum_N'] >= m['stratum_n'] for m in recs))
    eq('v4 GC parts: A and B, 4 orders each, 4 blocks per order', [(p['id'], len(p['sequences']), {len(s) for s in p['sequences']}) for p in gc4['parts']], [('A', 4, {4}), ('B', 4, {4})])
    ok('v4 GC parts: every block in every position once (Latin square)', all(
        all(len({s[i] for s in p['sequences']}) == 4 for i in range(4)) for p in gc4['parts']))
    ok('v4 GC parts: the two answers of a patient stay together', all(
        s[0].split('_')[0] == s[1].split('_')[0] and s[2].split('_')[0] == s[3].split('_')[0] for p in gc4['parts'] for s in p['sequences']))

# =====================================================================
# Set v5 (GC-only, PI 2026-12-04): v4's answers, the re-scored Part documents of 2026-12-04 (every judgment cited by the Rater and
# both audits), Phases 3–5, eligible 'full_refs', strata by which audit flagged
# =====================================================================
b5, P5 = build_in(common.CASES, 'v5')
ok('v5 builds without errors', b5 is not None and P5.ok(), P5.report())
if b5 and b4:
    man5 = json.loads((common.CASES / 'sets' / 'v5.json').read_text(encoding='utf-8'))
    smp5 = man5['gc']['sampling']
    eq('v5: same CA sources, patients, models, Parts and seed as v4',
       [man5['sources']['ca'], man5['patients'], man5['models'], man5['gc']['parts'], smp5['seed']],
       [man4['sources']['ca'], man4['patients'], man4['models'], man4['gc']['parts'], man4['gc']['sampling']['seed']])
    eq('v5: GC sources = the Part documents of 2026-12-04', man5['sources']['gc'], ['gc/2026-12-04_PartA_s7_report.md', 'gc/2026-12-04_PartB_s7_report.md'])
    eq('v5: rule = Phases 3–5, eligible "full_refs", scheme "by_audit", quotas F1 1 · F2 1 · M 1 · N 2',
       [smp5['phases'], smp5['eligible'], smp5['scheme'], list(smp5['quotas'].items())], [[3, 4, 5], 'full_refs', 'by_audit', [('F1', 1), ('F2', 1), ('M', 1), ('N', 2)]])
    units5 = {}
    for f in man5['sources']['gc']:
        for u in gc_parse.parse(common.CASES / 'sources' / f, mods, Pp):
            units5[u['key']] = u
    all5 = [r for u in units5.values() for r in u['all'].values()]
    eq('v5 sources: the same 8 blocks and the same judgments as v4',
       sorted(r['id'] for r in all5), sorted(r['id'] for u in units4.values() for r in u['all'].values()))
    ok('v5 sources: every judgment has Rater, audit 1 and audit 2 references (%d)' % len(all5),
       all(r['rater'].get('refs') and len(r['audits']) == 2 and all(a.get('refs') for a in r['audits']) for r in all5))
    # the CDSS answers in the GC documents = the CA sources of v4 (the GC screen shows v4's answers): report_to_ca.py reproduces
    # each CA source from the new documents apart from its provenance lines (HTML comment, '실행 `…`' lines)
    prov = lambda t: [x for x in t.splitlines() if not x.startswith('<!--') and not x.startswith('실행 `')]
    for pid in man5['patients']:
        outp = SCRATCH / ('v5_%s.md' % pid)
        r = subprocess.run([sys.executable, str(HERE / 'report_to_ca.py'), str(outp)] + [str(common.CASES / 'sources' / f) for f in man5['sources']['gc']]
                           + ['--patient', pid], capture_output=True, text=True)
        live = [f for f in man5['sources']['ca'] if pid in f][0]
        ok('v5 sources: %s answers, record and prescriptions = the CA source %s' % (pid, live), r.returncode == 0 and outp.exists()
           and prov(outp.read_text(encoding='utf-8')) == prov((common.CASES / 'sources' / live).read_text(encoding='utf-8')), r.stdout + r.stderr)
    items5, strata5, _n5 = select_gc_items.select(man5, units5)
    eq('v5 GC: gc.items = tools/select_gc_items.py output', man5['gc']['items'], items5)
    eq('v5 GC: gc.sampling.strata = tool output (eligible N, selected n)', smp5['strata'], strata5)
    per5 = {}
    for it in man5['gc']['items']:
        per5[it['id'].split('|')[0]] = per5.get(it['id'].split('|')[0], 0) + 1
    eq('v5 GC: 5 judgments in each of the 8 blocks', sorted(per5.values()), [5] * 8)
    eq('v5 GC: no stratum short of its quota (F1 1 · F2 1 · M 1 · N 2 in every block)',
       {k: {s: v['n'] for s, v in st.items()} for k, st in smp5['strata'].items()}, {k: dict(smp5['quotas']) for k in smp5['strata']})
    recs5 = {i['id']: units5[i['id'].split('|')[0]]['all'][i['id']] for i in man5['gc']['items']}
    ok('v5 GC: every selected judgment is from Phase 3–5 and meets "full_refs"', all(
        select_gc_items.phase(r) in (3, 4, 5) and select_gc_items.eligible(r, 'full_refs') for r in recs5.values()))
    ok('v5 GC: every selected judgment is in its recorded stratum (by_audit)', all(
        select_gc_items.stratum(recs5[i['id']], 'by_audit') == i['stratum'] for i in man5['gc']['items']))
    ph5 = sorted(select_gc_items.phase(r) for r in recs5.values())
    ok('v5 GC: Phase 3 the largest, Phases 4 and 5 represented (Phase 3 %d · 4 %d · 5 %d)' % (ph5.count(3), ph5.count(4), ph5.count(5)),
       ph5.count(4) >= 5 and ph5.count(5) >= 5 and ph5.count(3) >= max(ph5.count(4), ph5.count(5)))
    ok('v5 GC: an audit-2 flag and an audit-1 flag are both in the sample', any(i['stratum'] == 'F1' for i in man5['gc']['items']) and any(i['stratum'] == 'F2' for i in man5['gc']['items']))
    gc5 = json.loads((ROOT / 'gc/data/sets/v5.json').read_text(encoding='utf-8'))
    r5 = [m for u in gc5['units'].values() for m in u['items']]
    ok('v5 GC backend data: 40 judgments, two audits, stratum F1/F2/M/N with N/n', len(r5) == 40 and all(
        m['n_audits'] == 2 and m['stratum'] in ('F1', 'F2', 'M', 'N') and m['stratum_n'] >= 1 and m['stratum_N'] >= m['stratum_n'] for m in r5))
    g5 = common.read_window_js(ROOT / 'gc/data/sets/v5/gc_items.js', 'GC_DATA')
    s5 = [it for u in g5['units'].values() for it in u['items']]
    ok('v5 GC screen data: every judgment shows Rater, audit 1 and audit 2 references', len(s5) == 40 and all(
        it['rater'].get('refs') and len(it['audits']) == 2 and all(a.get('refs') for a in it['audits']) for it in s5))
    # audit display order (gc.sampling.audit_order "balanced"): checked here independently of tools/select_gc_items.py
    part5 = {k: pp['id'] for pp in man5['gc']['parts'] for k in pp['sequences'][0]}
    first5 = {i['id']: i.get('audit_first') for i in man5['gc']['items']}
    ok('v5 GC order: every judgment has audit_first 1 or 2 (manifest, screen data and backend data agree)',
       all(v in (1, 2) for v in first5.values()) and all(it.get('audit_first') == first5[it['id']] for it in s5)
       and all(m.get('audit_first') == first5[m['id']] for m in r5))
    unit_ = lambda i: i['id'].split('|')[0]
    groupings = {
        'Part': lambda i: part5[unit_(i)], 'block': unit_, 'model': lambda i: unit_(i).split('_', 1)[1],
        'model x stratum': lambda i: (unit_(i).split('_', 1)[1], i['stratum']), 'Part x stratum': lambda i: (part5[unit_(i)], i['stratum']),
        'Part x patient x stratum': lambda i: (part5[unit_(i)], unit_(i).split('_')[0], i['stratum']),
        'patient x stratum': lambda i: (unit_(i).split('_')[0], i['stratum']),
        'Part x Rater verdict': lambda i: (part5[unit_(i)], recs5[i['id']]['rater']['verdict']),
    }
    for gname, f in groupings.items():
        tally = {}
        for i in man5['gc']['items']:
            c = tally.setdefault(f(i), [0, 0])
            c[first5[i['id']] - 1] += 1
        ok('v5 GC order: audit 1 / audit 2 shown first in halves within every %s (±1 for odd groups)' % gname,
           all(abs(x - y) <= 1 for x, y in tally.values()), str({k: v for k, v in tally.items() if abs(v[0] - v[1]) > 1}))
    eq('v5 GC order: per Part, each audit first in 10 of 20 judgments', sorted({tuple(v) for v in [
        [sum(1 for i in man5['gc']['items'] if part5[unit_(i)] == pid and first5[i['id']] == n) for n in (1, 2)] for pid in ('A', 'B')]}), [(10, 10)])
    c4 = common.read_window_js(ROOT / 'data/sets/v4/cases.js', 'T2D_DATA')
    c5 = common.read_window_js(ROOT / 'data/sets/v5/cases.js', 'T2D_DATA')
    ok('v5 CA data = v4 apart from set_id and data_version (same answers on the GC screen)',
       {k: v for k, v in c4.items() if k not in ('set_id', 'data_version')} == {k: v for k, v in c5.items() if k not in ('set_id', 'data_version')})

# =====================================================================
# Set v6 (GC tracks, PI 2026-12-04): 'AI Rater 비교 검증' (RC, P051) and 'AI Audit 비교 검증' (AC, P051) for one senior reviewer,
# then main Parts A (P051) / B (P011) with the AI Rater and one AI audit; 3 judgments per CDSS answer × combination (36 per
# Part, PI 2026-12-05), cells × expert clinical complexity, element cap, combination groups (screen order), left/right halves;
# guideline references down to the source item. Every rule is re-derived here independently of tools/cases_lib/select_tracks.py
# (cells, quotas, blocks, groups, strata, the objective and its optimality conditions, balance).
# =====================================================================
from cases_lib import guideline, select_tracks  # noqa: E402
b6, P6 = build_in(common.CASES, 'v6')
ok('v6 builds without errors', b6 is not None and P6.ok(), P6.report())
if b6 and b5:
    man6 = json.loads((common.CASES / 'sets' / 'v6.json').read_text(encoding='utf-8'))
    g6 = man6['gc']
    smp6 = g6['sampling']
    cap6 = smp6['element_cap']
    eq('v6: same CA sources, patients and models as v5', [man6['sources']['ca'], man6['patients'], man6['models']],
       [man5['sources']['ca'], man5['patients'], man5['models']])
    eq('v6: GC sources = the Part documents of v5 + the AI Rater comparison document',
       [man6['sources']['gc'], man6['sources']['gc_rater_compare']], [man5['sources']['gc'], ['gc/2026-12-04_E11_P051_rater_compare.md']])
    # PI decisions 2026-12-04: RC = Haiku vs Kimi (each audited by Opus), AC = Haiku's judgment audited by Opus and terra,
    # main = Haiku + Opus only (the confirmed standard)
    eq('v6: Parts RC, AC, A, B with their kinds and judges', [(p['id'], p['kind'], p['judges']) for p in g6['parts']], [
        ('RC', 'rater_compare', {'raters': ['haiku', 'kimi'], 'audit': 'opus'}),
        ('AC', 'audit_compare', {'rater': 'haiku', 'audits': ['opus', 'terra']}),
        ('A', 'main', {'rater': 'haiku', 'audits': ['opus']}), ('B', 'main', {'rater': 'haiku', 'audits': ['opus']})])
    eq('v6: the report judges (Rater, audit 1, audit 2) as in the Part documents', g6['judges'], {'rater': 'haiku', 'audits': ['opus', 'terra']})
    eq('v6: RC, AC and Part A = P051, Part B = P011 (each of the 4 CDSS answers once per order)',
       [(p['id'], sorted({k.split('_')[0] for s in p['sequences'] for k in s}), all(sorted(s) == sorted(p['sequences'][0]) for s in p['sequences']),
         sorted(k.split('_')[1] for k in p['sequences'][0])) for p in g6['parts']],
       [(pid, [pat], True, sorted(man6['models'])) for pid, pat in (('RC', 'P051'), ('AC', 'P051'), ('A', 'P051'), ('B', 'P011'))])
    ok('v6: 4 orders per Part, every answer in every position once (Latin square)', all(
        len(p['sequences']) == 4 and all(len({s[i] for s in p['sequences']}) == 4 for i in range(4)) for p in g6['parts']))
    eq('v6 rule: Phases 3–5, every judgment eligible, tiers high ≥ 3.5 · mid ≥ 2.5, 3 judgments per CDSS answer × combination, '
       'at most 4 per rubric element and Part (soft)',
       [smp6['phases'], smp6['eligible'], smp6['tiers'], smp6['per_block'], cap6], [[3, 4, 5], 'all', {'high': 3.5, 'mid': 2.5}, 3, 4])
    # --- expert complexity ratings: agreement statistics recomputed from the two passes
    cxd, cx6 = select_tracks.load_complexity(common.CASES / smp6['complexity'])
    rr = cxd['ratings']
    pairs_ = [(r['r1']['overall'], r['r2']['overall']) for r in rr]
    K = 5
    O = [[0] * K for _ in range(K)]
    for a, b_ in pairs_:
        O[a - 1][b_ - 1] += 1
    nR = len(pairs_)
    rows_ = [sum(O[i]) for i in range(K)]
    cols_ = [sum(O[i][j] for i in range(K)) for j in range(K)]
    wO = sum((i - j) ** 2 * O[i][j] for i in range(K) for j in range(K))
    wE = sum((i - j) ** 2 * rows_[i] * cols_[j] / float(nR) for i in range(K) for j in range(K))
    kappa = 1 - wO / wE
    agr = cxd['method']['agreement']
    eq('v6 complexity: agreement of the two passes as recorded (n, exact, ±1, ≥2, quadratic weighted κ, adjudicated)',
       [nR, sum(1 for a, b_ in pairs_ if a == b_), sum(1 for a, b_ in pairs_ if abs(a - b_) == 1), sum(1 for a, b_ in pairs_ if abs(a - b_) >= 2),
        round(kappa, 3), sum(1 for r in rr if r.get('adjudicated'))],
       [agr['n'], agr['overall_exact'], agr['overall_diff_1'], agr['overall_diff_ge2'], agr['overall_quadratic_weighted_kappa'], agr['adjudicated']])
    ok('v6 complexity: overall_final = mean of the two passes for every rating that was not adjudicated',
       all(r.get('adjudicated') or abs(r['overall_final'] - (r['r1']['overall'] + r['r2']['overall']) / 2.0) < 1e-9 for r in rr))
    # --- sources and candidates; cells re-derived here from the records (definitions in select_tracks.py's docstring)
    units6, rc6 = {}, {}
    for f in man6['sources']['gc']:
        for u in gc_parse.parse(common.CASES / 'sources' / f, mods, Pp):
            units6[u['key']] = u
    for f in man6['sources']['gc_rater_compare']:
        rc6.update(gc_parse.parse_rater_compare(common.CASES / 'sources' / f, mods, Pp))
    ok('v6 sources: the rater-comparison document holds the 4 P051 answers and parses without errors',
       sorted(rc6) == sorted('P051_' + m for m in man6['models']) and not Pp.errors, Pp.errors[:3])
    # --- combination groups (the screen order, PI 2026-12-05 '조합 1 기준부터 순차적으로'): re-derived by brute force from the
    # regimens of the CA answers — combination 1 of every answer in group 1; the other combinations permuted so that the most pairs
    # of answers keep or start exactly the same drug classes in the same group; ties → the fewest answers permuted
    import collections  # noqa: E402
    import itertools  # noqa: E402
    from cases_lib import ca_parse  # noqa: E402
    P6c = common.Problems()
    outs6, _pp6, _ll6 = ca_parse.parse_sources([common.CASES / 'sources' / f for f in man6['sources']['ca']], common.load_models(P6c), P6c)
    answers6 = ['%s_%s' % (pt, mo) for pt in man6['patients'] for mo in man6['models']]
    cg6 = g6.get('combo_groups') or {}

    def classes6(comb):
        return frozenset(str(d.get('class') or '').strip().casefold() for d in comb.get('prescription') or []
                         if str(d.get('class') or '').strip() and str(d.get('decision') or '').strip() != '중단')

    bad_cg = []
    for pt in man6['patients']:
        ans = sorted(a for a in answers6 if a.startswith(pt + '_'))
        ncomb = len(outs6[ans[0]]['combinations'])
        cls6 = {a: [classes6(c) for c in outs6[a]['combinations']] for a in ans}

        def cg_score(assign):
            sc = 0
            for g_ in range(1, ncomb + 1):
                sets = [cls6[a][assign[a].index(g_)] for a in ans]
                sc += sum(1 for i in range(len(sets)) for j in range(i + 1, len(sets)) if sets[i] == sets[j])
            return sc

        perms6 = [[1] + list(x) for x in itertools.permutations(range(2, ncomb + 1))]
        allc = [dict(zip(ans, ch)) for ch in itertools.product(perms6, repeat=len(ans))]
        top = max(cg_score(a_) for a_ in allc)
        fewest = min(sum(1 for a in ans if a_[a] != sorted(a_[a])) for a_ in allc if cg_score(a_) == top)
        got = {a: cg6.get(a) for a in ans}
        if (any(got[a] not in perms6 for a in ans) or cg_score(got) != top
                or sum(1 for a in ans if got[a] != sorted(got[a])) != fewest):
            bad_cg.append(pt)
    ok('v6 combination groups: every answer once per group, combination 1 in group 1, the most same-regimen pairs per group, '
       'the fewest answers permuted (brute force)', sorted(cg6) == sorted(answers6) and not bad_cg and not P6c.errors, bad_cg or P6c.errors[:3])
    eq('v6 combination groups = tools/select_gc_items.py output (reproducible)', select_tracks.combo_groups(outs6, answers6), cg6)

    def cell6(kind, rec, pair):
        if kind == 'rater_compare':
            (v1, m1), (v2, m2) = [(pair[r]['rater']['verdict'], pair[r]['audit']['mark']) for r in ('r1', 'r2')]
            if v1 != v2:
                return 'disc-' + {(True, True): 'bothx', (True, False): 'r1x', (False, True): 'r2x', (False, False): 'nox'}[(m1 == 'major', m2 == 'major')]
            return 'conc-' + {(True, True): 'bothf', (True, False): 'r1f', (False, True): 'r2f', (False, False): 'ok'}[(m1 != 'ok', m2 != 'ok')]
        if kind == 'audit_compare':
            m1, m2 = rec['audits'][0]['mark'], rec['audits'][1]['mark']
            if 'major' in (m1, m2):
                return 'a12x' if m1 == m2 else 'a1x' if m1 == 'major' else 'a2x'
            return {('ok', 'ok'): 'a12ok', ('minor', 'minor'): 'a12minor', ('ok', 'minor'): 'a2minor', ('minor', 'ok'): 'a1minor'}[(m1, m2)]
        return ('met-' if rec['rater']['verdict'] == 'deducted' else 'notmet-') + rec['audits'][0]['mark']

    TR6 = {'high': 2, 'mid': 1, 'low': 0}
    sel6 = g6['items']
    eq('v6 GC: 36 judgments per Part (4 CDSS answers × 3 combinations × 3)', {k: len(v) for k, v in sel6.items()},
       {'RC': 36, 'AC': 36, 'A': 36, 'B': 36})
    items6, strata6, notes6 = select_tracks.select(man6, units6, rc6, cx6, cg6)
    eq('v6 GC: gc.items = tools/select_gc_items.py output (reproducible)', sel6, items6)
    eq('v6 GC: gc.sampling.strata = tool output', smp6['strata'], strata6)
    cands6 = {}
    for p in g6['parts']:
        pid, kind = p['id'], p['kind']
        spec = smp6['tracks'][pid]
        cs_by = {c['id']: c for c in spec['cells']}
        cand = {}
        for bkey in p['sequences'][0]:
            for iid, r in units6[bkey]['all'].items():
                if int(r['question'].split('.')[0]) not in (3, 4, 5):
                    continue
                pair = rc6[bkey]['pairs'].get(iid) if kind == 'rater_compare' else None
                if kind == 'rater_compare' and pair is None:
                    continue
                c = cell6(kind, r, pair)
                x = float(cx6[(r['patient'], r['element'])]['overall_final'])
                verdict = 'Met' if r['rater']['verdict'] == 'deducted' else 'NotMet'
                spc = cs_by.get(c)
                split = bool(spc) and (isinstance(spc.get('n'), dict) or (bool(spc.get('rest')) and spc.get('split') == 'verdict'))
                gid = None if spc is None else '%s:%s' % (c, verdict) if split else c
                tier = 'high' if x >= 3.5 else 'mid' if x >= 2.5 else 'low'
                grp = cg6[bkey][r['combo'] - 1]
                tie = int(hashlib.sha256(('%s|%s|g%d|%s' % (smp6['seed'], pid, grp, r['element'])).encode('utf-8')).hexdigest()[:6], 16) / 16.0 ** 6 * 1e-3
                cand[iid] = {'cell': c, 'gid': gid, 'unit': bkey, 'block': '%s|C%d' % (bkey, r['combo']), 'group': grp,
                             'element': r['element'], 'verdict': verdict, 'x': x, 'tier': tier, 'rec': r, 'pair': pair,
                             'census': bool(spc and spc.get('census')), 'split_rest': bool(spc and spc.get('rest') and split),
                             'quota': bool(spc and spc.get('n') is not None), 'prio': 10 * TR6[tier] + x + tie}
        cands6[pid] = cand
        chosen = {i['id']: i for i in sel6[pid]}
        S0 = frozenset(chosen)
        ok('v6 %s: every judgment from Phases 3–5, in its cell, with its tier and complexity (recomputed)' % pid, all(
            i in cand and it['cell'] == cand[i]['gid'] and it['tier'] == cand[i]['tier'] and it['complexity'] == cand[i]['x']
            for i, it in chosen.items()), [i for i, it in chosen.items() if i not in cand or it['cell'] != cand[i]['gid']][:5])
        eq('v6 %s: exactly 3 judgments per CDSS answer × combination' % pid,
           dict(collections.Counter(cand[i]['block'] for i in chosen)), {'%s|C%d' % (u, k): 3 for u in p['sequences'][0] for k in (1, 2, 3)})
        # "n" cells exactly at their counts (verdict halves where split)
        got_q, want_q = {}, {}
        for spc in spec['cells']:
            mem = [i for i in chosen if cand[i]['cell'] == spc['id']]
            if isinstance(spc.get('n'), dict):
                got_q[spc['id']] = {v: sum(1 for i in mem if cand[i]['verdict'] == v) for v in spc['n']}
                want_q[spc['id']] = spc['n']
            elif spc.get('n') is not None:
                got_q[spc['id']] = len(mem)
                want_q[spc['id']] = spc['n']
        eq('v6 %s: every "n" cell exactly at its count' % pid, got_q, want_q)
        # census cells: as many as the blocks allow; a shortfall is reported by the selection
        for spc in spec['cells']:
            if spc.get('census'):
                mem = [i for i in cand if cand[i]['cell'] == spc['id']]
                took = sum(1 for i in mem if i in S0)
                if took < len(mem):
                    ok('v6 %s: census cell %s — %d of %d (the blocks are full); the shortfall is reported by the selection' % (pid, spc['id'], took, len(mem)),
                       any(('Part %s' % pid) in n and spc['id'] in n and ('%d건 중 %d건' % (len(mem), took)) in n for n in notes6))
        # "as many as the blocks allow": every census judgment left out sits in a block whose places all hold census judgments or
        # judgments of an "n" cell (the counts), i.e. it is not left out for a non-census judgment of higher priority
        crowded = sorted(i for i in cand if cand[i]['census'] and i not in S0
                         and not all(cand[j]['census'] or cand[j]['quota'] for j in S0 if cand[j]['block'] == cand[i]['block']))
        ok('v6 %s: every census judgment left out has its block full of census or "n"-cell judgments' % pid, not crowded, crowded[:3])
        # strata N/n recomputed (every candidate of a rule cell, by tier)
        st = {}
        for i, c in cand.items():
            if c['gid'] is None:
                continue
            s_ = st.setdefault(c['gid'], {}).setdefault(c['tier'], {'N': 0, 'n': 0})
            s_['N'] += 1
            s_['n'] += i in chosen
        eq('v6 %s: strata (N eligible / n selected per cell × tier) recomputed from the records' % pid, smp6['strata'][pid],
           {gg: {t: st[gg][t] for t in ('high', 'mid', 'low') if t in st[gg]} for gg in st})
        cnt = collections.Counter(cand[i]['element'] for i in chosen)
        # the objective of select_tracks.py's docstring, recomputed here (higher = better): priority + 100 per census judgment
        # − 2 × m(m−1)/2 per census cell − 0.4 × m(m−1)/2 per cell × block and per verdict half of a split rest cell
        # − 50 per judgment over the element cap
        pen_g = {}
        for c in cand.values():
            if c['gid'] is not None:
                pen_g[c['gid']] = 2.0 if c['census'] else 0.4 if c['split_rest'] else 0.0
        gain = {i: c['prio'] + (100.0 if c['census'] else 0.0) for i, c in cand.items()}
        keyfs = ((lambda i: (cand[i]['gid'], cand[i]['block']), lambda k, m: 0.4 * m * (m - 1) / 2.0),
                 (lambda i: cand[i]['gid'], lambda k, m: pen_g[k] * m * (m - 1) / 2.0),
                 (lambda i: cand[i]['element'], lambda k, m: 50.0 * max(0, m - cap6)))

        def obj6(ids):
            v = sum(gain[i] for i in ids)
            for kf, pen in keyfs:
                for k, m in collections.Counter(kf(i) for i in ids).items():
                    v -= pen(k, m)
            return v

        base6 = obj6(S0)
        base_cnt = [collections.Counter(kf(i) for i in S0) for kf, _pen in keyfs]

        def delta6(rem, add):
            d = sum(gain[i] for i in add) - sum(gain[i] for i in rem)
            for (kf, pen), cnt0 in zip(keyfs, base_cnt):
                ch = collections.Counter()
                for i in rem:
                    ch[kf(i)] -= 1
                for i in add:
                    ch[kf(i)] += 1
                for k, x_ in ch.items():
                    if x_:
                        d -= pen(k, cnt0[k] + x_) - pen(k, cnt0[k])
            return d

        by_block = collections.defaultdict(list)
        for i, c in cand.items():
            if c['gid'] is not None and i not in S0:
                by_block[c['block']].append(i)
        quota_g = {c['gid'] for c in cand.values() if c['quota']}
        # (1) exchanges inside a block that keep every count: a selected judgment for a left-out one of the same block (the same
        #     cell half when either is in an "n" cell) — none may raise the objective
        better1, mism = [], 0
        for j in sorted(S0):
            for c_ in by_block[cand[j]['block']]:
                if (cand[j]['gid'] in quota_g or cand[c_]['gid'] in quota_g) and cand[j]['gid'] != cand[c_]['gid']:
                    continue
                dd = delta6((j,), (c_,))
                if abs(obj6((S0 - {j}) | {c_}) - base6 - dd) > 1e-9:
                    mism += 1
                if dd > 1e-9:
                    better1.append((j, c_, round(dd, 4)))
        ok('v6 %s: no exchange inside a block that keeps every count improves the objective (recomputed here)' % pid,
           not better1 and not mism, (better1[:3], mism))
        # (2) moving one place of an "n" cell to another block (two exchanges) — none may raise the objective
        better2 = []
        for q in sorted(quota_g):
            q_out = [i for i in cand if cand[i]['gid'] == q and i not in S0]
            for j1 in sorted(i for i in S0 if cand[i]['gid'] == q):
                b1 = cand[j1]['block']
                for c1 in by_block[b1]:
                    if cand[c1]['gid'] in quota_g:
                        continue
                    for c2 in q_out:
                        b2 = cand[c2]['block']
                        if b2 == b1:
                            continue
                        for j2 in S0:
                            if cand[j2]['block'] == b2 and cand[j2]['gid'] not in quota_g:
                                dd = delta6((j1, j2), (c1, c2))
                                if dd > 1e-9:
                                    better2.append((j1, c1, j2, c2, round(dd, 4)))
        ok('v6 %s: no move of an "n" cell place to another block (two exchanges) improves the objective' % pid, not better2, better2[:3])
        # consequence: complexity first inside a cell × block
        worse = []
        for i, c in cand.items():
            if i in chosen or c['gid'] is None or cnt.get(c['element'], 0) >= cap6:
                continue
            for s2 in chosen:
                s = cand[s2]
                if s['gid'] == c['gid'] and s['block'] == c['block'] and (TR6[c['tier']], c['x']) > (TR6[s['tier']], s['x']):
                    worse.append((i, s2))
        ok('v6 %s: complexity first — inside a cell × block no left-out judgment outranks a selected one unless its rubric element '
           'is already at the cap' % pid, not worse, worse[:3])
        over = sorted(e for e, n in cnt.items() if n > cap6)
        ok('v6 %s: at most %d judgments per rubric element; an element over the cap (%s) is reported by the selection' % (pid, cap6, ', '.join(over) or 'none'),
           all(any(('Part %s' % pid) in n and e in n for n in notes6) for e in over))
        if kind == 'main':
            ok('v6 %s: no left/right field (one audit)' % pid, all('left' not in it for it in chosen.values()))
        else:
            ok('v6 %s: left = 1 or 2 on every judgment' % pid, all(it.get('left') in (1, 2) for it in chosen.values()))
            groupings = {'Part': lambda i: 'all', 'cell': lambda i: chosen[i]['cell'], 'answer': lambda i: cand[i]['unit']}
            if kind == 'rater_compare':
                groupings['direction of disagreement'] = lambda i: (cand[i]['pair']['r1']['rater']['verdict']
                                                                    if cand[i]['cell'].startswith('disc-') else 'same')
            for gname, f in groupings.items():
                tally = {}
                for i in chosen:
                    a_ = tally.setdefault(f(i), [0, 0])
                    a_[chosen[i]['left'] - 1] += 1
                ok('v6 %s: identity 1 / 2 on the left in halves within every %s (±1)' % (pid, gname),
                   all(abs(x - y) <= 1 for x, y in tally.values()), str({k: v for k, v in tally.items() if abs(v[0] - v[1]) > 1}))
        # screen order inside the Part's item list: answer (sequence 1), combination group, question
        order6 = {u: n for n, u in enumerate(p['sequences'][0])}
        keys = [(order6[cand[i['id']]['unit']], cand[i['id']]['group']) for i in sel6[pid]]
        ok('v6 %s: gc.items in answer → combination group order' % pid, keys == sorted(keys))
    # --- screen data (gc/data/sets/v6/gc_items.js) and backend copy (gc/data/sets/v6.json)
    G6 = common.read_window_js(ROOT / 'gc/data/sets/v6/gc_items.js', 'GC_DATA')
    B6 = json.loads((ROOT / 'gc/data/sets/v6.json').read_text(encoding='utf-8'))
    ok('v6 generated files = this build (screen data, backend copy, design)', G6 == b6.gc_data and B6 == json.loads(build.backend_json(b6.gc_backend))
       and common.read_window_js(ROOT / 'data/sets/v6/design.js', 'T2D_DESIGN') == b6.design)

    def noseg(x):
        """A Rater judgment / audit as the screen data carries it, without the pinned passages ('seg'): the screen copy has
        no raw quote string (quotes_raw) and, once the references are parsed, no raw evidence string."""
        x = json.loads(json.dumps(x))
        if isinstance(x.get('refs'), list):
            for r in x['refs']:
                r.pop('seg', None)
            x.pop('evidence', None)
        x.pop('quotes_raw', None)
        return x

    kinds6 = {p['id']: p['kind'] for p in g6['parts']}
    want_keys = {pid: sorted((u if kinds6[pid] == 'main' else '%s/%s' % (pid, u)) for u in p['sequences'][0]) for pid, p in
                 ((p['id'], p) for p in g6['parts'])}
    eq('v6 screen data: units = each Part\'s answers (comparison Parts prefixed with the Part id)', sorted(G6['units']),
       sorted(k for v in want_keys.values() for k in v))
    bad_shape, bad_r1 = [], []
    for ukey, u in G6['units'].items():
        pid, kind = u['part'], u['kind']
        for it in u['items']:
            base = it['base_id']
            rec = units6[base.split('|')[0]]['all'][base]
            if it['id'] != (base if kind == 'main' else '%s/%s' % (pid, base)) or u['out'] != base.split('|')[0] or kinds6[pid] != kind:
                bad_shape.append(it['id'])
            if kind == 'rater_compare':
                pair = rc6[u['out']]['pairs'][base]
                same = all(pair['r1']['rater'].get(k) == rec['rater'].get(k) for k in ('verdict', 'type', 'quotes', 'reason', 'refs')) and (
                    pair['r1']['audit']['mark'], pair['r1']['audit'].get('corrected')) == (rec['audits'][0]['mark'], rec['audits'][0].get('corrected'))
                if not same or [noseg(r) for r in it['raters']] != [noseg(rec['rater']), noseg(pair['r2']['rater'])]:
                    bad_r1.append(it['id'])
                if 'audits' in it or 'rater' in it or len(it.get('rater_nf') or []) != 2 or it.get('left') not in (1, 2):
                    bad_shape.append(it['id'])
            elif kind == 'audit_compare':
                if (noseg(it['rater']) != noseg(rec['rater']) or [noseg(a) for a in it['audits']] != [noseg(a) for a in rec['audits']]
                        or it['finals'] != rec['finals'] or it['final'] != rec['finals'][0] or it.get('left') not in (1, 2) or 'raters' in it):
                    bad_shape.append(it['id'])
            else:
                if (noseg(it['rater']) != noseg(rec['rater']) or [noseg(a) for a in it['audits']] != [noseg(rec['audits'][0])]
                        or it['final'] != rec['finals'][0] or 'left' in it or 'raters' in it):
                    bad_shape.append(it['id'])
    ok('v6 RC: Rater 1 of the comparison document = the Part documents\' Rater (verdict, type, quotes, reason, references, its audit) '
       'and the screen shows those two judgments', not bad_r1, bad_r1[:3])
    ok('v6 screen data by kind: RC two Raters + left (no audit shown) · AC the Rater + report audits 1 and 2 + left · main the Rater '
       '+ report audit 1 only', not bad_shape, bad_shape[:3])
    ok('v6 screen data and backend copy: every judgment carries its combination group = gc.combo_groups[answer][combination − 1]',
       all(it.get('group') == cg6[u['out']][it['combo'] - 1] for u in G6['units'].values() for it in u['items']) and
       all(m.get('group') == cg6[u['out']][m['combo'] - 1] for u in B6['units'].values() for m in u['items']))
    ok('v6 screen data: the judgments of each Part = its selection', all(
        sorted(it['base_id'] for u in G6['units'].values() if u['part'] == pid for it in u['items']) == sorted(i['id'] for i in sel6[pid])
        for pid in sel6))
    # the judges' identities never reach the screen data (gc.judges, Part judges and the rater-comparison title stay in the
    # manifest and the backend copy)
    mj = json.loads((common.CASES / 'models.json').read_text(encoding='utf-8'))
    judge_words = sorted({w for a in mj.get('ai_models') or [] for w in [a['code'], a['name']] + a.get('aliases', []) if len(w) >= 4}, key=len)
    gtext = (ROOT / 'gc/data/sets/v6/gc_items.js').read_text(encoding='utf-8').lower()
    ok('v6 screen data: no AI Rater / audit identity (code, name or alias of cases/models.json ai_models)',
       not [w for w in judge_words if w.lower() in gtext], [w for w in judge_words if w.lower() in gtext][:5])
    st6 = smp6['strata']
    bk_bad = []
    for u in B6['units'].values():
        for m in u['items']:
            st_ = st6[u['part']][m['cell']][m['tier']]
            common_ok = (m['kind'] == u['kind'] and m['stratum'] == '%s|%s' % (m['cell'], m['tier']) and
                         (m['stratum_N'], m['stratum_n']) == (st_['N'], st_['n']) and m['complexity'] == cx6[(m['patient'], m['element'])]['overall_final'])
            rec = units6[m['base_id'].split('|')[0]]['all'][m['base_id']]
            if u['kind'] == 'rater_compare':
                pr = rc6[u['out']]['pairs'][m['base_id']]
                kind_ok = (m['r1_verdict'], m['r2_verdict'], m['r1_audit_mark'], m['r2_audit_mark'], m['left']) == (
                    rec['rater']['verdict'], pr['r2']['rater']['verdict'], rec['audits'][0]['mark'], pr['r2']['audit']['mark'],
                    dict((i['id'], i.get('left')) for i in sel6['RC'])[m['base_id']])
            elif u['kind'] == 'audit_compare':
                kind_ok = (m['rater_verdict'], m['audit_mark'], m['audit2_mark'], m['final'], m['final2'], m['n_audits']) == (
                    rec['rater']['verdict'], rec['audits'][0]['mark'], rec['audits'][1]['mark'], rec['finals'][0], rec['finals'][1], 2) and m['left'] in (1, 2)
            else:
                kind_ok = (m['rater_verdict'], m['audit_mark'], m['final'], m['n_audits']) == (
                    rec['rater']['verdict'], rec['audits'][0]['mark'], rec['finals'][0], 1) and 'audit2_mark' not in m and 'left' not in m
            if not (common_ok and kind_ok):
                bk_bad.append(m['id'])
    ok('v6 backend copy: kind, cell, tier, complexity, stratum N/n and the verdicts/marks of every judgment', not bk_bad, bk_bad[:3])
    eq('v6 backend copy: identities = the manifest (report judges + per Part)', [B6['judges'], [(p['id'], p['judges']) for p in B6['parts']]],
       [g6['judges'], [(p['id'], p['judges']) for p in g6['parts']]])
    d6 = b6.design['gc']
    eq('v6 design: pilot flags, judgments and minutes per Part (RC 1.6 · AC 2.2 · main 1.8 min per judgment)',
       [(p['id'], p['pilot'], p['items'], p['minutes']) for p in d6['parts']],
       [('RC', True, 36, [55, 60]), ('AC', True, 36, [75, 80]), ('A', False, 36, [60, 65]), ('B', False, 36, [60, 65])])
    eq('v6 design: the landing / QR time = the main Parts only', d6['minutes'], [60, 65])
    c6 = common.read_window_js(ROOT / 'data/sets/v6/cases.js', 'T2D_DATA')
    ok('v6 CA data = v5 apart from set_id and data_version (the same CDSS answers)',
       {k: v for k, v in c5.items() if k not in ('set_id', 'data_version')} == {k: v for k, v in c6.items() if k not in ('set_id', 'data_version')})
    # --- guideline references: every located quote is in the passages named; an unlocated one is in none of them
    srcs = G6['sources']
    bad_seg, n_ref, n_loc = [], 0, 0
    for u in G6['units'].values():
        for it in u['items']:
            segs = [guideline.norm(s) for s in guideline.segments_of(it['source'])]
            refsets = [it['rater'].get('refs')] if 'rater' in it else []
            refsets += [r.get('refs') for r in it.get('raters') or []] + [a.get('refs') for a in it.get('audits') or []]
            for refs in refsets:
                for x in refs or []:
                    if 'seg' not in x:
                        continue
                    n_ref += 1
                    parts = [q.strip() for q in guideline.norm(x.get('quote', '')).split('…') if q.strip()]
                    if x['seg']:
                        n_loc += 1
                        if not parts or any(k < 0 or k >= len(segs) for k in x['seg']) or not all(any(q in segs[k] for k in x['seg']) for q in parts):
                            bad_seg.append((it['id'], x.get('label')))
                    elif parts and all(any(q in s for s in segs) for q in parts):
                        bad_seg.append((it['id'], x.get('label'), 'not located but present'))
    ok('v6 references: %d of %d guideline quotes located; every located quote is in the passage(s) named, no findable quote missed'
       % (n_loc, n_ref), n_ref > 250 and n_loc >= 0.95 * n_ref and not bad_seg, bad_seg[:3])
    els6 = sorted({it['element'] for u in G6['units'].values() for it in u['items']})
    bad_map = []
    for el in els6:
        sm = srcs.get(el)
        it0 = next(it for u in G6['units'].values() for it in u['items'] if it['element'] == el)
        if not sm or [x['s'] for x in sm['items']] != guideline.items_of(it0['source']['label']) or len(sm['segs']) != len(guideline.segments_of(it0['source'])):
            bad_map.append(el)
            continue
        for s in sm['segs']:
            n_it = len(sm['items'])
            if s['how'] in ('single', 'rec', 'consensus', 'agreed', 'adjudicated'):
                good = s['i'] is not None and 0 <= s['i'] < n_it and s['c'] == []
            elif s['how'] == 'uncertain':
                good = s['i'] is None and len(s['c']) >= 1 and all(0 <= k < n_it for k in s['c'])
            else:
                good = s['how'] == 'none' and s['i'] is None and s['c'] == []
            if not good:
                bad_map.append((el, s))
    ok('v6 source map: every element of the selection has its source items and one entry per guideline passage (item, candidates or none)',
       not bad_map, bad_map[:3])
    expert6 = json.loads((common.CASES / g6['expert']['sources']).read_text(encoding='utf-8')).get('elements') or {}
    nonmapped = [(el, k) for el in els6 for k, s in enumerate(srcs[el]['segs']) if s['how'] == 'none']
    if expert6:
        ok('v6 source map: every guideline passage of the selection has its source item or (uncertain) its candidates', not nonmapped, nonmapped[:5])
    else:
        print('  ※ v6: cases/expert/gc_sources.json is still the placeholder — %d passages of the selection without a source item' % len(nonmapped))

# =====================================================================
# Set v7 (GC main evaluation only, PI 2026-12-05): Parts A (P051) / B (P011) of kind 'audit_check'. Per CDSS answer the physician
# picks one of its drug combinations, then checks — for that combination — the AI audit's objections (at most 6: every ✗ that
# changes the verdict, then △ with a content error type, then △ 인용 불일치) and 2 judgments the audit found unproblematic (✓:
# 1 with the Rater's Met (−1) + 1 with Not met (0)). Every rule is re-derived here independently of
# tools/cases_lib/select_audit_check.py (cells, sha256 ranks, quotas, strata, ranges, minutes) and checked against the counts of
# the specification (Phases 3–5 of the 2026-12-04 Part documents); the validation errors of the new kind fire on bad manifests.
# =====================================================================
from cases_lib import ca_parse, select_audit_check, tracks  # noqa: E402
b7, P7 = build_in(common.CASES, 'v7')
ok('v7 builds without errors or warnings', b7 is not None and P7.ok() and not P7.warnings, P7.report())
if b7:
    man7 = json.loads((common.CASES / 'sets' / 'v7.json').read_text(encoding='utf-8'))
    man6v = json.loads((common.CASES / 'sets' / 'v6.json').read_text(encoding='utf-8'))
    g7 = man7['gc']
    smp7 = g7['sampling']
    ok('v7 status: draft until the go-live (then frozen)', man7.get('status') in ('draft', 'frozen'), man7.get('status'))
    eq('v7: CA sources, patients, models and the ca section = v6 (CA set stays v4)', [man7['sources']['ca'], man7['patients'], man7['models'], man7['ca']],
       [man6v['sources']['ca'], man6v['patients'], man6v['models'], man6v['ca']])
    eq('v7: GC sources = v6\'s two Part documents, no AI Rater comparison document', man7['sources'],
       {'ca': man6v['sources']['ca'], 'gc': man6v['sources']['gc']})
    v6main = [p for p in man6v['gc']['parts'] if p['kind'] == 'main']
    eq('v7: Parts A / B of kind audit_check = v6 Parts A / B (labels "Part A" / "Part B", Rater haiku + one audit opus, the four '
       'Latin-square orders verbatim); no pilot Part',
       [(p['id'], p['kind'], p['label'], p['judges'], p['sequences']) for p in g7['parts']],
       [(p['id'], 'audit_check', {'ko': 'Part ' + p['id'], 'en': 'Part ' + p['id']}, {'rater': 'haiku', 'audits': ['opus']}, p['sequences'])
        for p in v6main])
    eq('v7: report judges, expert files and verdict wording = v6; no combination groups',
       [g7['judges'], g7['expert'], g7['verdict_style'], 'combo_groups' in g7], [man6v['gc']['judges'], man6v['gc']['expert'], 'criterion', False])
    eq('v7 rule: seed, Phases 3–5, every judgment eligible, ≤ 6 objections + met-ok 1 + notmet-ok 1, 1.8 min per judgment (v7.1: two questions), '
       '2.5 min per combination choice, 4 answers per session',
       [smp7['seed'], smp7['phases'], smp7['eligible'], smp7['audit_check'], g7['minutes_per_item'], g7['minutes_per_choice'], g7['per_session']],
       ['t2d-eval v7 GC 2026-12-05', [3, 4, 5], 'all', {'objections': 6, 'ok': {'met-ok': 1, 'notmet-ok': 1}}, 1.8, 2.5, 4])
    Pv7 = common.Problems()
    mods7 = common.load_models(Pv7)
    units7 = {}
    for f in man7['sources']['gc']:
        for u in gc_parse.parse(common.CASES / 'sources' / f, mods7, Pv7):
            units7[u['key']] = u
    outs7, _pp7, _ll7 = ca_parse.parse_sources([common.CASES / 'sources' / f for f in man7['sources']['ca']], mods7, Pv7)
    ans7 = sorted('%s_%s' % (pt, mo) for pt in man7['patients'] for mo in man7['models'])
    ok('v7 sources parse without errors (the 8 answers = patients × models in the Part documents and in the CA sources)',
       not Pv7.errors and sorted(units7) == ans7 and all(a in outs7 for a in ans7), Pv7.errors[:3])
    ncomb7 = {k: len(o.get('combinations') or []) for k, o in outs7.items()}
    eq('v7: every CDSS answer of the Parts has 3 drug combinations', sorted({ncomb7.get(a) for p in g7['parts'] for a in p['sequences'][0]}), [3])
    # --- the selection = the tool's output (reproducible)
    _cxd7, cx7 = select_tracks.load_complexity(common.CASES / smp7['complexity'])
    try:   # a failing selection tool is one FAIL; the checks below do not depend on its output
        items_t7, strata_t7, notes7 = select_audit_check.select(man7, units7, cx7, ncomb7)
    except Exception as e:  # noqa: BLE001
        items_t7 = strata_t7 = notes7 = None
        ok('v7 GC: the selection tool (select_audit_check.select) runs on the v7 manifest', False, '%s: %s' % (type(e).__name__, e))
    if items_t7 is not None:
        eq('v7 GC: gc.items = tools/select_gc_items.py output (reproducible)', g7['items'], items_t7)
        eq('v7 GC: gc.sampling.strata = tool output', smp7['strata'], strata_t7)
        eq('v7 GC: the selection reports nothing (every combination has both ✓ cells, none has more than 6 ✗)', notes7, [])
    # --- cells and the rule re-derived here (definitions in select_audit_check.py's docstring; audit = the documents' audit 1)
    CELLS7 = ('major', 'minor-content', 'minor-quote', 'met-ok', 'notmet-ok')

    def cell7(rec):
        a, v = rec['audits'][0], rec['rater']['verdict']
        if a['mark'] == 'ok':
            return 'met-ok' if v == 'deducted' else 'notmet-ok'
        if a['mark'] == 'major' and a.get('corrected') and a['corrected'] != v:
            return 'major'
        return 'minor-quote' if (a.get('category') or '').strip() == '인용 불일치' else 'minor-content'

    def rk7(i):
        return (hashlib.sha256(('%s|%s' % (smp7['seed'], i)).encode('utf-8')).hexdigest(), i)

    def frame7(a, c):
        return [r for r in units7[a]['all'].values() if r['combo'] == c and int(r['question'].split('.')[0]) in (3, 4, 5)]

    sel7 = {pid: {i['id']: i for i in lst} for pid, lst in g7['items'].items()}
    rec7 = lambda i: units7[i.split('|')[0]]['all'][i]   # noqa: E731
    exp_strata7, per7, bad_rank7, census7, order_cells7, ok_cells7, max_obj7 = {}, {}, [], [], [], [], 0
    for p in g7['parts']:
        pid = p['id']
        exp_strata7[pid], per7[pid] = {}, {}
        for a in p['sequences'][0]:
            exp_strata7[pid][a], per7[pid][a] = {}, {}
            for c in range(1, ncomb7[a] + 1):
                fr = frame7(a, c)
                by = {k: sorted((r['id'] for r in fr if cell7(r) == k), key=rk7) for k in CELLS7}
                got = {k: sorted((i for i in sel7[pid] if i.startswith('%s|C%d|' % (a, c)) and sel7[pid][i]['cell'] == k), key=rk7) for k in CELLS7}
                room, want = 6, {}
                for k in CELLS7[:3]:          # objections in severity order
                    want[k] = min(room, len(by[k]))
                    room -= want[k]
                for k, o in (('met-ok', 'notmet-ok'), ('notmet-ok', 'met-ok')):   # 1 + 1; a missing one from the other ✓ cell
                    want[k] = min(len(by[k]), 1 + max(0, 1 - len(by[o])))
                for k in CELLS7:
                    if got[k] != by[k][:want[k]]:
                        bad_rank7.append((pid, a, c, k, got[k], by[k][:want[k]]))
                n_obj = sum(len(got[k]) for k in CELLS7[:3])
                max_obj7 = max(max_obj7, n_obj)
                if len(by['major']) <= 6 and got['major'] != by['major']:
                    census7.append((a, c))
                if got['minor-quote'] and len(got['minor-content']) != len(by['minor-content']):
                    order_cells7.append((a, c))
                if (len(got['met-ok']), len(got['notmet-ok'])) != ((1, 1) if by['met-ok'] and by['notmet-ok'] else (want['met-ok'], want['notmet-ok'])):
                    ok_cells7.append((a, c, len(got['met-ok']), len(got['notmet-ok'])))
                exp_strata7[pid][a]['C%d' % c] = {k: {'N': len(by[k]), 'n': want[k]} for k in CELLS7}
                per7[pid][a][c] = sum(len(v) for v in got.values())
    ok('v7 GC: at most 6 objections (✗ / △) per answer × combination (most: %d)' % max_obj7, max_obj7 <= 6)
    ok('v7 GC: every ✗ that changes the verdict is selected (census; no combination has more than 6)', not census7, census7)
    ok('v7 GC: △ 인용 불일치 only after every △ with a content error type of its combination', not order_cells7, order_cells7)
    ok('v7 GC: exactly 1 ✓ with Met (−1) + 1 ✓ with Not met (0) per answer × combination (as the data allow)', not ok_cells7, ok_cells7)
    ok('v7 GC: inside every cell the selected judgments are the top of sha256("<seed>|<id>") (recomputed here)', not bad_rank7, bad_rank7[:2])
    eq('v7 GC: strata (N judgments of the cell in the frame / n selected; all five cells) recomputed from the records', smp7['strata'], exp_strata7)
    stray7 = [i for pid in sel7 for i, x in sel7[pid].items() if x['cell'] != cell7(rec7(i)) or rec7(i)['combo'] > ncomb7[i.split('|')[0]]
              or int(rec7(i)['question'].split('.')[0]) not in (3, 4, 5)]
    ok('v7 GC: every selected judgment is from Phases 3–5 and in its recorded cell', not stray7, stray7[:3])
    # the specification's table (§8): ✗ that changes the verdict, △ and objections selected per answer × combination
    SPEC8 = {
        'P051_claude': [(0, 5, 5), (1, 0, 1), (2, 0, 2)], 'P051_gpt': [(1, 1, 2), (2, 1, 3), (0, 0, 0)],
        'P051_glm': [(1, 2, 3), (1, 17, 6), (5, 5, 6)], 'P051_deepseek': [(0, 0, 0), (3, 1, 4), (5, 3, 6)],
        'P011_claude': [(1, 3, 4), (1, 0, 1), (1, 2, 3)], 'P011_gpt': [(1, 8, 6), (0, 2, 2), (0, 6, 6)],
        'P011_glm': [(1, 0, 1), (2, 3, 5), (1, 0, 1)], 'P011_deepseek': [(0, 0, 0), (2, 0, 2), (1, 0, 1)],
    }
    got8 = {a: [(st['C%d' % c]['major']['N'], st['C%d' % c]['minor-content']['N'] + st['C%d' % c]['minor-quote']['N'],
                 sum(st['C%d' % c][k]['n'] for k in CELLS7[:3])) for c in (1, 2, 3)] for pid in exp_strata7 for a, st in exp_strata7[pid].items()}
    eq('v7 GC: ✗ / △ / objections selected per answer × combination = the specification\'s table', got8, SPEC8)
    eq('v7 GC: judgments in the data per Part (A 62, B 56; = objections + 2 ✓ per answer × combination)',
       {pid: len(lst) for pid, lst in g7['items'].items()}, {'A': 62, 'B': 56})
    fr_all7 = [r for u in units7.values() for r in u['all'].values() if int(r['question'].split('.')[0]) in (3, 4, 5)]
    eq('v7 frame (Phases 3–5): Rater met 1213 · deducted 213; audit ✓ 1335 · △ 59 · ✗ 32; ✗ deducted→met 27 · met→deducted 5 (none keeps the verdict)',
       [sum(1 for r in fr_all7 if r['rater']['verdict'] == v) for v in ('met', 'deducted')] +
       [sum(1 for r in fr_all7 if r['audits'][0]['mark'] == m) for m in ('ok', 'minor', 'major')] +
       [sum(1 for r in fr_all7 if r['audits'][0]['mark'] == 'major' and (r['rater']['verdict'], r['audits'][0].get('corrected')) == d)
        for d in (('deducted', 'met'), ('met', 'deducted'), ('met', 'met'), ('deducted', 'deducted'))],
       [1213, 213, 1335, 59, 32, 27, 5, 0, 0])
    bad_meta7 = [i for pid in sel7 for i, x in sel7[pid].items()
                 if set(x) != {'id', 'cell', 'tier', 'complexity', 'why'}
                 or x['complexity'] != cx7[(rec7(i)['patient'], rec7(i)['element'])]['overall_final']
                 or x['tier'] != ('high' if x['complexity'] >= 3.5 else 'mid' if x['complexity'] >= 2.5 else 'low')]
    ok('v7 GC: complexity / tier = the expert ratings (item metadata only), no group / left on any judgment', not bad_meta7, bad_meta7[:3])
    bad_ord7 = []
    for p in g7['parts']:
        seq = p['sequences'][0]
        keys = [(seq.index(i['id'].split('|')[0]), rec7(i['id'])['combo'], [int(x) for x in rec7(i['id'])['question'].split('.')],
                 rec7(i['id'])['element']) for i in g7['items'][p['id']]]
        if keys != sorted(keys):
            bad_ord7.append(p['id'])
    ok('v7 GC: gc.items in answer → combination → reading order (question numerically, element id)', not bad_ord7, bad_ord7)
    # --- judgments per session over all combination choices, minutes
    rng7 = {pid: [sum(min(v.values()) for v in per7[pid].values()), sum(max(v.values()) for v in per7[pid].values())] for pid in per7}
    eq('v7: judgments per session over all combination choices (A 12–28, B 12–25)', rng7, {'A': [12, 28], 'B': [12, 25]})
    r5_7 = lambda x: int(x / 5.0 + 0.5) * 5   # noqa: E731
    want_min7 = {pid: [r5_7(4 * 2.5 + lo * 1.8), r5_7(4 * 2.5 + hi * 1.8)] for pid, (lo, hi) in rng7.items()}
    eq('v7: Part minutes = [round5(4 × 2.5 + n_min × 1.8), round5(4 × 2.5 + n_max × 1.8)] = A [30, 60], B [30, 55]', want_min7,
       {'A': [30, 60], 'B': [30, 55]})
    eq('design.round5: the nearest multiple of 5, a half rounded up', [design.round5(x) for x in (27.4, 27.5, 47.5, 52, 52.5, 12.5)], [25, 30, 50, 50, 55, 15])
    d7 = b7.design['gc']
    eq('v7 design: Parts (kind, not pilot, judgments in the data, minutes, judgments per session)',
       [(p['id'], p['kind'], p['pilot'], p['items'], p['minutes'], p['items_range']) for p in d7['parts']],
       [(pid, 'audit_check', False, len(g7['items'][pid]), want_min7[pid], rng7[pid]) for pid in ('A', 'B')])
    eq('v7 design: landing / QR time, minutes per judgment and per combination choice',
       [d7['minutes'], d7['minutes_per_item'], d7['minutes_per_choice'], d7['per_session'], d7['tracks']], [[30, 60], 1.8, 2.5, 4, True])
    # --- generated files: screen data (gc/data/sets/v7/gc_items.js), backend copy (gc/data/sets/v7.json), design, CA data
    G7 = common.read_window_js(ROOT / 'gc/data/sets/v7/gc_items.js', 'GC_DATA')
    B7text = (ROOT / 'gc/data/sets/v7.json').read_text(encoding='utf-8')
    B7 = json.loads(B7text)
    ok('v7 generated files = this build (screen data, backend copy, design, CA data)', G7 == b7.gc_data and B7text == build.backend_json(b7.gc_backend)
       and common.read_window_js(ROOT / 'data/sets/v7/design.js', 'T2D_DESIGN') == b7.design
       and common.read_window_js(ROOT / 'data/sets/v7/cases.js', 'T2D_DATA') == b7.ca_data)

    def noseg7(x):
        """A Rater judgment / audit as the screen data carries it, without the pinned passages ('seg'), the raw quote string and,
        once the references are parsed, the raw evidence string (as noseg of the v6 checks)."""
        x = json.loads(json.dumps(x))
        if isinstance(x.get('refs'), list):
            for r in x['refs']:
                r.pop('seg', None)
            x.pop('evidence', None)
        x.pop('quotes_raw', None)
        return x

    eq('v7 screen data: top-level fields (no per-combination counts anywhere)', sorted(G7),
       sorted(['data_version', 'set_id', 'scope', 'tracks', 'units', 'sources', 'verdict_style']))
    eq('v7 screen data: units = the 8 CDSS answers (keys not prefixed), kind audit_check, Part A = P051, Part B = P011',
       sorted((k, u['out'], u['part'], u['kind'], u['patient']) for k, u in G7['units'].items()),
       sorted((a, a, p['id'], 'audit_check', a.split('_')[0]) for p in g7['parts'] for a in p['sequences'][0]))
    UNIT7 = {'key', 'out', 'part', 'kind', 'patient', 'model', 'run', 'items', 'concordance_base'}
    ITEM7 = {'id', 'base_id', 'unit', 'patient', 'combo', 'question', 'question_text', 'element', 'title', 'criterion', 'source', 'target_key',
             'rater', 'audits', 'final', 'finals', 'basis', 'nf', 'kind', 'cell', 'stratum', 'stratum_N', 'stratum_n'}
    bad_u7 = [k for k, u in G7['units'].items() if set(u) != UNIT7]
    ok('v7 screen data: unit fields = key, out, part, kind, patient, model, run, items, concordance_base (no counts)', not bad_u7, bad_u7)
    bad_i7, bad_o7 = [], []
    for k, u in G7['units'].items():
        for it in u['items']:
            rec = units7[k]['all'][it['base_id']]
            st = smp7['strata'][u['part']][k]['C%d' % it['combo']][it['cell']]
            if (set(it) - {'peers'} != ITEM7 or ('peers' in it and not it['peers']) or it['id'] != it['base_id'] or it['unit'] != k
                    or it['kind'] != 'audit_check' or it['cell'] != cell7(rec)
                    or it['stratum'] != it['cell'] or (it['stratum_N'], it['stratum_n']) != (st['N'], st['n']) or it['combo'] != rec['combo']
                    or noseg7(it['rater']) != noseg7(rec['rater']) or [noseg7(a) for a in it['audits']] != [noseg7(rec['audits'][0])]
                    or it['finals'] != [rec['finals'][0]] or it['final'] != rec['finals'][0]):
                bad_i7.append(it['id'])
        keys = [(it['combo'], [int(x) for x in it['question'].split('.')], it['element']) for it in u['items']]
        if keys != sorted(keys):
            bad_o7.append(k)
    ok('v7 screen data: every judgment = its record (the Rater + the one audit, final), kind / cell / stratum = cell / N / n; '
       'no group, left, raters or second audit (\'peers\' only when its texts cite another judgment; checked below)', not bad_i7, bad_i7[:3])
    ok('v7 screen data: judgments of a unit by combination, then reading order (the display order of a chosen combination)', not bad_o7, bad_o7)
    ok('v7 screen data: the judgments of each Part = its selection', all(
        sorted(it['base_id'] for u in G7['units'].values() if u['part'] == pid for it in u['items']) == sorted(sel7[pid]) for pid in sel7))
    # --- peers (display only; docs/GC_CONTRACT.md "Judgments a text cites (peers)"): the other judgments of the same CDSS answer that
    #     the shown audit's opinion or the AI Rater's reason cites — the physician sees only the chosen combination, so the screen
    #     opens the cited judgment (its AI Rater) from a marker. (a) the cite rules on tricky texts, (b) the built data = the golden
    #     list made independently (tools/fixtures/gc_v7_peers.json), (c) the cited judgments the physician also checks in that
    #     combination ('checked' + 'ordinal'), (d) no other set / kind gets peers, no backend copy has them.
    from cases_lib import peers as peers7  # noqa: E402
    # (a) tools/fixtures/gc_peer_cites.json: the same cases test the screen's copy of the rules (gc/gc.js peerCites, test_gc.js) and
    #     the e2e's (tools/e2e_gc_v7.js citesOf), so the three read every text alike
    PCF7 = json.loads((HERE / 'fixtures' / 'gc_peer_cites.json').read_text(encoding='utf-8'))
    PEER_CASES7 = [(c['text'], c['combo'], c.get('element', PCF7['element']), [tuple(w) for w in c['want']]) for c in PCF7['cases']]
    bad_pc7 = [(t, c, e, got, want) for t, c, e, want in PEER_CASES7
               for got in [[(x['combo'], x['element'], x['cite']) for x in peers7.cites(t, c, e)]] if got != want]
    ok('peers.cites: %d texts of tools/fixtures/gc_peer_cites.json (조합 3.1 ≠ 조합 3; lists 「조합 2·3」 / 「조합 1, 3」 / 「조합 1과 3」 / '
       '「조합 1(…)·조합 3(…)」, 「조합 1과 2와 3」; a count or unit is no combination: 「조합 1과 2개 / 2가지 / 2 mg」, 「조합 1, 2주」 = 1; '
       '「조합 k의 Q…」, 「조합 2·3의 Q…」, 「조합 2의 Q…·Q…」, 「Q…(조합 k)」 = element cites; '
       'its own judgment skipped; de-duplicated; text order)' % len(PEER_CASES7), not bad_pc7, bad_pc7[:3])
    REVIEW7 = ['조합 2·3의 Q3.8-11', '조합 2의 Q3.8-11·Q3.8-13', 'Q3.8-11(조합 2)', 'Q3.8-11의 감점 기준', '조합 1과 3은', '조합 3의 4.1 답에는']
    ok('peers.cites cases: the six wordings of the 2026-12-05 data review are among them (decision D4b)',
       all(any(w in t for t, _, _, _ in PEER_CASES7) for w in REVIEW7), [w for w in REVIEW7 if not any(w in t for t, _, _, _ in PEER_CASES7)])
    GOLD7 = json.loads((HERE / 'fixtures' / 'gc_v7_peers.json').read_text(encoding='utf-8'))

    def peer_rows7(gd):
        return {it['id']: [{'by': p['by'], 'cite': p['cite'], 'peer': '%s|C%d|%s' % (k, p['combo'], p['element']),
                            'same_element': p['same_element'], 'rater_verdict': p['rater']['verdict'], 'title': p['title']} for p in it['peers']]
                for k, u in gd['units'].items() for it in u['items'] if 'peers' in it}
    pr7 = peer_rows7(G7)
    eq('v7 peers = the golden list (tools/fixtures/gc_v7_peers.json, made independently: by, cite, cited judgment, same element, its '
       'Rater verdict, title — in the reading order of the cites)', pr7, GOLD7)
    eq('v7 peers: 27 judgments cite 32 other judgments (31 in the audit opinion, 1 in an AI Rater reason)',
       [len(pr7), sum(len(v) for v in pr7.values()), sum(p['by'] == 'audit' for v in pr7.values() for p in v),
        sum(p['by'] == 'rater' for v in pr7.values() for p in v)], [27, 32, 31, 1])
    # (c) a cited judgment that is itself a screen item of the citing judgment's own combination is one the physician checks in the
    #     same session (one combination per answer): 'checked' + 'ordinal' = its n of 「판정 n」 in that combination. Counted here from
    #     the file order (= the reading order, checked above), not with peers.display_order
    ordv7 = {}
    for k, u in G7['units'].items():
        for c in sorted({it['combo'] for it in u['items']}):
            for n, it in enumerate([x for x in u['items'] if x['combo'] == c]):
                ordv7[it['id']] = n + 1
    chk_want7, chk_got7 = {}, {}
    for k, u in G7['units'].items():
        for it in u['items']:
            for p in it.get('peers') or []:
                pid = '%s|C%d|%s' % (k, p['combo'], p['element'])
                if p['combo'] == it['combo'] and pid in ordv7:
                    chk_want7[(it['id'], pid)] = ordv7[pid]
                if 'checked' in p or 'ordinal' in p:
                    chk_got7[(it['id'], pid)] = p.get('ordinal') if p.get('checked') is True else ('bad', p.get('checked'), p.get('ordinal'))
    eq('v7 peers: \'checked\' + \'ordinal\' exactly on the cited judgments the physician also checks in that combination '
       '(a screen item of the same answer and combination; ordinal = its 판정 n), on no other peer', chk_got7, chk_want7)
    eq('v7 peers: those are 3 (Q3.8-15 → Q3.8-11, checked one screen earlier: P051_gpt C1 = 판정 2, P051_glm C2 and P051_deepseek C3 '
       '= 판정 3; decision D4a)', sorted(chk_got7.items()),
       [(('P051_deepseek|C3|Q3.8-15', 'P051_deepseek|C3|Q3.8-11'), 3), (('P051_glm|C2|Q3.8-15', 'P051_glm|C2|Q3.8-11'), 3),
        (('P051_gpt|C1|Q3.8-15', 'P051_gpt|C1|Q3.8-11'), 2)])
    ok('v7 peers: \'checked\' never on a peer of another combination (only the chosen combination is checked)',
       all(p['combo'] == it['combo'] for u in G7['units'].values() for it in u['items'] for p in it.get('peers') or [] if 'checked' in p))
    ok('v7 peers: peers.display_order = the file order (the order gc.js akIdx shows a chosen combination)', all(
        [u['items'][i]['id'] for i in peers7.display_order(u['items'], c)] == [x['id'] for x in u['items'] if x['combo'] == c]
        for u in G7['units'].values() for c in {it['combo'] for it in u['items']}))
    PEERF7 = {'by', 'cite', 'combo', 'element', 'same_element', 'question', 'title', 'criterion', 'rater'}
    bad_pf7, bad_pn7 = [], []
    for k, u in G7['units'].items():
        for it in u['items']:
            texts = {'audit': it['audits'][0].get('explanation', ''), 'rater': it['rater'].get('reason', '')}
            want = [(by, c['combo'], c['element'], c['cite']) for by in peers7.BY for c in peers7.cites(texts[by], it['combo'], it['element'])]
            if [(p['by'], p['combo'], p['element'], p['cite']) for p in it.get('peers') or []] != want:
                bad_pn7.append(it['id'])
            for p in it.get('peers') or []:
                rec = units7[k]['all'].get('%s|C%d|%s' % (k, p['combo'], p['element']))
                if (rec is None or set(p) - {'checked', 'ordinal'} != PEERF7 or (p['combo'], p['element']) == (it['combo'], it['element'])
                        or p['same_element'] != (p['element'] == it['element']) or p['cite'] not in texts[p['by']]
                        or (p['question'], p['title'], p['criterion']) != (rec['question'], rec['title'], rec['criterion'])
                        or p['rater'] != {'verdict': rec['rater']['verdict'], 'reason': rec['rater'].get('reason', ''),
                                          'quotes': list(rec['rater'].get('quotes') or [])}):
                    bad_pf7.append((it['id'], p.get('cite')))
    ok('v7 peers: on a judgment exactly when its audit opinion / AI Rater reason cites another judgment (audit\'s cites first, then '
       'the Rater\'s; the screen data = the cite rules)', not bad_pn7, bad_pn7[:3])
    ok('v7 peers: each = the cited judgment of the same CDSS answer in the Part documents (question, title, criterion, its AI Rater\'s '
       'verdict / reason / quotes; never its audits), the cite a substring of the citing text, never the judgment itself',
       not bad_pf7, bad_pf7[:3])
    ok('v7 screen data built in memory = the file (peers included)', peer_rows7(b7.gc_data) == pr7)
    leak7, cite_other7 = [], {}
    for f in sorted((ROOT / 'gc/data/sets').glob('*/gc_items.js')):
        gd = common.read_window_js(f, 'GC_DATA')
        for k, u in gd['units'].items():
            for it in u['items']:
                if 'peers' in it and (gd.get('set_id') not in ('v7', 'v8') or u.get('kind') != 'audit_check' or it.get('kind') != 'audit_check'):
                    leak7.append((gd.get('set_id'), it['id']))
                if gd.get('set_id') not in ('v7', 'v8') and it.get('combo') and it.get('element'):
                    # every text of an archived judgment: its AI Rater (and v6 RC's two Raters) and every audit
                    ts = ([(it.get('rater') or {}).get('reason', '')] + [r.get('reason', '') for r in it.get('raters') or []]
                          + [a.get('explanation', '') for a in it.get('audits') or []])
                    nt = sum(1 for t in ts if peers7.cites(t, it['combo'], it['element']))
                    if nt:
                        c_ = cite_other7.setdefault(gd.get('set_id'), [0, 0])
                        c_[0] += 1
                        c_[1] += nt
    ok('no judgment of another set or Part kind has peers (peers are for audit_check sets v7~ only)', not leak7, leak7[:3])
    eq('archived sets v1–v6: 33 judgments (37 texts: AI Rater reasons incl. v6 RC\'s two Raters, audit opinions) would cite another '
       'judgment under the cite rules — v4 1 (1), v5 3 (3), v6 29 (33); none has peers. Set v9 (screen ak9): 3 judgments (4 texts) name '
       'another rubric item (「Q4.2-14가 판단」) — plain text, no peer pop-ups (PI 2026-12-09: minimal screens); set v10 = the judgments of v9; set v11 (a selection of the same report) 4 judgments (6 texts)', cite_other7,
       {'v4': [1, 1], 'v5': [3, 3], 'v6': [29, 33], 'v9': [3, 4], 'v10': [3, 4], 'v11': [4, 6]})
    pk7 = [f.name for f in sorted((ROOT / 'gc/data/sets').glob('*.json')) if '"peers"' in f.read_text(encoding='utf-8')]
    ok('no backend copy (gc/data/sets/*.json, v7 included) carries peers (display only: no backend change, no repaste)', not pk7, pk7)
    mj7 = json.loads((common.CASES / 'models.json').read_text(encoding='utf-8'))
    jw7 = sorted({w for a in mj7.get('ai_models') or [] for w in [a['code'], a['name']] + a.get('aliases', []) if len(w) >= 4}, key=len)
    gt7 = (ROOT / 'gc/data/sets/v7/gc_items.js').read_text(encoding='utf-8').lower()
    ok('v7 screen data: no AI Rater / audit identity (code, name or alias of cases/models.json ai_models)',
       not [w for w in jw7 if w.lower() in gt7], [w for w in jw7 if w.lower() in gt7][:5])
    ok('v7 backend copy: %d characters < %d (gas gcFetchJson_ caches only below that)' % (len(B7text), build.GC_CACHE_MAX_CHARS),
       len(B7text) < build.GC_CACHE_MAX_CHARS)
    eq('v7 backend copy: parts (kind audit_check, judges, orders, judgments in the data, minutes, judgments per session)',
       [(p['id'], p['kind'], p['judges'], p['sequences'], p['items'], p['minutes'], p['items_range']) for p in B7['parts']],
       [(p['id'], 'audit_check', p['judges'], p['sequences'], len(g7['items'][p['id']]), want_min7[p['id']], rng7[p['id']]) for p in g7['parts']])
    BK7 = {'id', 'base_id', 'unit', 'patient', 'model', 'combo', 'question', 'element', 'title', 'target_key', 'kind', 'cell', 'tier',
           'complexity', 'stratum', 'stratum_N', 'stratum_n', 'rater_verdict', 'audit_mark', 'audit_category', 'audit_corrected', 'final', 'n_audits'}
    bk_bad7 = []
    for k, u in B7['units'].items():
        for m in u['items']:
            rec = units7[k]['all'][m['base_id']]
            st = smp7['strata'][u['part']][k]['C%d' % m['combo']][m['cell']]
            x = sel7[u['part']][m['base_id']]
            if (set(m) != BK7 or m['kind'] != 'audit_check' or m['cell'] != cell7(rec) or m['stratum'] != m['cell'] or m['combo'] != rec['combo']
                    or (m['stratum_N'], m['stratum_n']) != (st['N'], st['n']) or (m['tier'], m['complexity']) != (x['tier'], x['complexity'])
                    or (m['rater_verdict'], m['audit_mark'], m['audit_category'], m['audit_corrected'], m['final'], m['n_audits']) != (
                        rec['rater']['verdict'], rec['audits'][0]['mark'], rec['audits'][0].get('category', ''), rec['audits'][0].get('corrected'),
                        rec['finals'][0], 1) or m['model'] != k.split('_', 1)[1] or u['kind'] != 'audit_check'):
                bk_bad7.append(m['id'])
    ok('v7 backend copy: every judgment with combo, kind, cell, stratum (= cell) N / n, tier, complexity, the verdicts and the one audit',
       not bk_bad7 and sum(len(u['items']) for u in B7['units'].values()) == 118, bk_bad7[:3])
    eq('v7 backend copy: identities = the manifest (report judges + per Part)', [B7['judges'], [(p['id'], p['judges']) for p in B7['parts']]],
       [g7['judges'], [(p['id'], p['judges']) for p in g7['parts']]])
    c6v = common.read_window_js(ROOT / 'data/sets/v6/cases.js', 'T2D_DATA')
    c7 = common.read_window_js(ROOT / 'data/sets/v7/cases.js', 'T2D_DATA')
    ok('v7 CA data = v6 apart from set_id and data_version (the same CDSS answers)',
       {k: v for k, v in c6v.items() if k not in ('set_id', 'data_version')} == {k: v for k, v in c7.items() if k not in ('set_id', 'data_version')})
    ok('v7 CA data: every combination of every answer has its prescription and its answers (T2D_DATA.outputs[answer].combinations[combo − 1])',
       all(len(c7['outputs'][a]['combinations']) == 3 and all(cb.get('prescription') and cb.get('answers') for cb in c7['outputs'][a]['combinations'])
           for a in G7['units']))
    if GC_ACTIVE == 'v7':
        dact = common.read_window_js(ROOT / 'data/design.js', 'T2D_DESIGN')
        eq('active data/design.js: GC set v7, Part A about 30–60 min, Part B 30–55, no pilot Part', [dact.get('gc_set_id'), dact['gc']['minutes'],
           [(p['id'], p['pilot'], p['minutes']) for p in dact['gc']['parts']]], ['v7', [30, 60], [('A', False, [30, 60]), ('B', False, [30, 55])]])
        ok('assets/features.js: gc_pilot false (set v7 has no pilot Part)',
           'gc_pilot: false' in (ROOT / 'assets/features.js').read_text(encoding='utf-8'))
    # --- v1–v6 archives byte-identical to the live site before v7 (commit 6075729): an absent kind builds exactly as before
    LIVE7 = '6075729'
    have_live = subprocess.run(['git', '-C', str(ROOT), 'cat-file', '-e', LIVE7 + '^{commit}'], capture_output=True).returncode == 0
    if have_live:
        changed7 = []
        for sid in ('v1', 'v2', 'v3', 'v4', 'v5', 'v6'):
            for relp in ('data/sets/%s/cases.js' % sid, 'data/sets/%s/design.js' % sid, 'gc/data/sets/%s/gc_items.js' % sid, 'gc/data/sets/%s.json' % sid):
                r = subprocess.run(['git', '-C', str(ROOT), 'show', '%s:%s' % (LIVE7, relp)], capture_output=True)
                old = r.stdout if r.returncode == 0 else None
                fp = ROOT / relp
                if (old is None) != (not fp.exists()) or (old is not None and fp.read_bytes() != old):
                    changed7.append(relp)
        ok('v1–v6 archives (data/sets/*, gc/data/sets/*) byte-identical to the live site before v7 (%s)' % LIVE7, not changed7, changed7)
    else:
        print('SKIP git commit %s not available (shallow clone): v1–v6 archives against the live site before v7' % LIVE7)
    # --- validation of the new kind: synthetic bad manifests (copies of v7 in a scratch cases/ folder) are refused with their code
    V7D = SCRATCH / 'v7cases'
    (V7D / 'sets').mkdir(parents=True)
    shutil.copy(common.CASES / 'models.json', V7D / 'models.json')
    for f in man7['sources']['ca'] + man7['sources']['gc']:
        (V7D / 'sources' / f).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(common.CASES / 'sources' / f, V7D / 'sources' / f)
    shutil.copytree(common.CASES / 'expert', V7D / 'expert')

    def v7_variant(name, mutate):
        m = json.loads(json.dumps(man7))
        m['id'] = name
        mutate(m)
        (V7D / 'sets' / ('%s.json' % name)).write_text(json.dumps(m, ensure_ascii=False, indent=2), encoding='utf-8')
        return build_in(V7D, name)

    def unselected7(a, c, cell):
        pid = 'A' if a.startswith('P051') else 'B'
        return next(r['id'] for r in sorted(frame7(a, c), key=lambda r: rk7(r['id'])) if cell7(r) == cell and r['id'] not in sel7[pid])

    def add_item7(m, pid, a, c, cell):
        m['gc']['items'][pid].append({'id': unselected7(a, c, cell), 'cell': cell})
        m['gc']['sampling']['strata'][pid][a]['C%d' % c][cell]['n'] += 1

    def drop_combo7(m, pid, a, c):
        m['gc']['items'][pid] = [i for i in m['gc']['items'][pid] if not i['id'].startswith('%s|C%d|' % (a, c))]
        for v in m['gc']['sampling']['strata'][pid][a]['C%d' % c].values():
            v['n'] = 0

    first_major7 = next(i['id'] for i in g7['items']['A'] if i['cell'] == 'major')

    def phase2_swap7(m):
        """A selected ✓ judgment replaced by a Phase-2 judgment of the same answer × combination and cell (outside the frame)."""
        x = next(i for i in m['gc']['items']['A'] if i['id'].startswith('P051_claude|C1|') and i['cell'] == 'notmet-ok')
        x['id'] = next(r['id'] for r in sorted(units7['P051_claude']['all'].values(), key=lambda r: r['id'])
                       if r['combo'] == 1 and int(r['question'].split('.')[0]) == 2 and cell7(r) == 'notmet-ok')
    bad7 = [
        ('v7x1', 'audit_check Part with two audits', '[bad-judge]',
         lambda m: m['gc']['parts'][0].update(judges={'rater': 'haiku', 'audits': ['opus', 'terra']})),
        ('v7x2', 'an audit_check Part next to a Part of another kind', '[mixed-kinds]', lambda m: m['gc']['parts'][1].update(kind='main')),
        ('v7x3', 'combination groups with audit_check', '[combo-groups-with-audit-check]',
         lambda m: m['gc'].update(combo_groups={a: [1, 2, 3] for a in m['gc']['parts'][0]['sequences'][0]})),
        ('v7x4', 'no gc.minutes_per_choice', '[bad-minutes]', lambda m: m['gc'].pop('minutes_per_choice')),
        ('v7x5', 'gc.minutes_per_choice 0', '[bad-minutes]', lambda m: m['gc'].update(minutes_per_choice=0)),
        ('v7x6', 'a malformed selection rule', '[bad-audit-check-rule]',
         lambda m: m['gc']['sampling'].update(audit_check={'objections': -1, 'ok': {'met-ok': 1, 'notmet-ok': 1}})),
        ('v7x7', 'a judgment with a combination group', '[group-in-audit-check]', lambda m: m['gc']['items']['A'][0].update(group=1)),
        ('v7x8', 'a cell that is not one of the five', '[bad-cell]', lambda m: m['gc']['items']['A'][0].update(cell='F1')),
        ('v7x9', 'a ✗ judgment declared △ 인용 불일치', '[cell-mismatch]',
         lambda m: next(i for i in m['gc']['items']['A'] if i['id'] == first_major7).update(cell='minor-quote')),
        ('v7x10', 'a selected judgment without its stratum', '[missing-stratum]',
         lambda m: m['gc']['sampling']['strata']['A']['P051_claude']['C1'].pop('minor-quote')),
        ('v7x11', 'a combination without judgments', '[empty-combination]', lambda m: drop_combo7(m, 'A', 'P051_gpt', 3)),
        ('v7x12', 'a 7th objection in one combination', '[too-many-objections]', lambda m: add_item7(m, 'A', 'P051_glm', 2, 'minor-quote')),
        ('v7x13', 'a 3rd ✓ judgment in one combination', '[too-many-ok]', lambda m: add_item7(m, 'A', 'P051_glm', 1, 'met-ok')),
        ('v7x14', 'strata n that differs from the judgments taken', '[stratum-mismatch]',
         lambda m: m['gc']['sampling']['strata']['A']['P051_glm']['C2']['minor-quote'].update(n=3)),
        ('v7x15', 'left/right on an audit_check judgment', '[bad-left]', lambda m: m['gc']['items']['B'][0].update(left=1)),
        ('v7x16', 'a Phase-2 judgment (same cell) in place of a selected one', '[bad-phase]', phase2_swap7),
        ('v7x17', 'a stratum N (analysis weight) one less than the frame', '[stratum-N-mismatch]',
         lambda m: m['gc']['sampling']['strata']['A']['P051_claude']['C1']['notmet-ok'].update(
             N=m['gc']['sampling']['strata']['A']['P051_claude']['C1']['notmet-ok']['N'] - 1)),
    ]
    bctl, Pctl = v7_variant('v7ctl', lambda m: None)
    ok('v7 validation: the unchanged manifest copied to a scratch cases/ folder builds (control)', bctl is not None and Pctl.ok(), Pctl.report())
    for sid_, what, code, mut in bad7:
        bx, Px = v7_variant(sid_, mut)
        ok('v7 validation: %s → %s, nothing built' % (what, code), bx is None and code in codes(Px), Px.report()[-400:])
    Pbc = common.Problems()
    rc3 = next(r for r in frame7('P051_glm', 3))
    st_bc = tracks._ak_check({'id': 'A'}, 'P051_glm', {'id': rc3['id'], 'cell': cell7(rc3)}, rc3, 0, smp7['strata'], {}, {'P051_glm': 2}, Pbc, 'test')
    ok('v7 validation: a judgment of a combination its CDSS answer does not have → [bad-combo]', st_bc is None and '[bad-combo]' in codes(Pbc), Pbc.report())
    # v7's rule is eligible 'all'; under 'full_refs' a judgment whose AI Rater cites nothing is outside the frame
    Pne = common.Problems()
    rne = json.loads(json.dumps(rc3))
    rne['rater']['refs'] = []
    st_ne = tracks._ak_check({'id': 'A'}, 'P051_glm', {'id': rne['id'], 'cell': cell7(rne)}, rne, 0, smp7['strata'], {}, {'P051_glm': 3}, Pne, 'test',
                             smp=dict(smp7, eligible='full_refs'))
    ok('v7 validation: a judgment the eligibility rule leaves out (eligible full_refs, AI Rater without references) → [not-eligible]',
       st_ne is None and '[not-eligible]' in codes(Pne), Pne.report())
    Pok = common.Problems()
    st_ok = tracks._ak_check({'id': 'A'}, 'P051_glm', {'id': rc3['id'], 'cell': cell7(rc3)}, rc3, 0, smp7['strata'], {}, {'P051_glm': 3}, Pok, 'test', smp=smp7)
    ok('v7 validation: the same frame judgment unchanged passes the Phase / eligibility checks (control)',
       not any(c in codes(Pok) for c in ('[bad-phase]', '[not-eligible]', '[bad-combo]')), Pok.report())
    # --- peers on edited copies of the Part documents: (c) a cite of a judgment the documents do not have → [missing-peer] at the
    #     citing judgment's row, nothing written; (e) a model name in the text of a judgment that is only cited (not selected, shown
    #     in the pop-up) → the blinding error at that judgment's row, while the same name in a judgment neither shown nor cited builds
    def v7_copy(name):
        """cases/ with set v7 alone (manifest, active.json, models, sources, expert files) in a scratch folder, for source edits."""
        d = SCRATCH / name
        (d / 'sets').mkdir(parents=True)
        shutil.copy(common.CASES / 'models.json', d / 'models.json')
        shutil.copy(common.CASES / 'sets' / 'v7.json', d / 'sets' / 'v7.json')
        (d / 'active.json').write_text('{"set": "v7"}\n', encoding='utf-8')
        for f in man7['sources']['ca'] + man7['sources']['gc']:
            (d / 'sources' / f).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(common.CASES / 'sources' / f, d / 'sources' / f)
        shutil.copytree(common.CASES / 'expert', d / 'expert')
        return d

    def src7(iid):
        """(source path under cases/sources, line of the judgment's row) of a judgment of the Part documents."""
        u = units7[iid.split('|')[0]]
        return str(pathlib.Path(u['where'].rpartition(':')[0]).relative_to('cases/sources')), u['lines'][iid]['row']

    def edit_cell7(d, iid, cell, fn):
        """Rewrite one cell of a judgment's row in the copy d (cells split at '|': 6 = Rater 사유, 7 = the shown audit)."""
        s, ln = src7(iid)
        ls = (d / 'sources' / s).read_text(encoding='utf-8').split('\n')
        cs = ls[ln - 1].split('|')
        assert len(cs) == 11, (s, ln, len(cs))
        new = fn(cs[cell])
        assert new != cs[cell], (s, ln, cell)
        cs[cell] = new
        ls[ln - 1] = '|'.join(cs)
        (d / 'sources' / s).write_text('\n'.join(ls), encoding='utf-8')
        return '%s:%d' % (pathlib.Path(s).name, ln)

    VM7, outm7 = v7_copy('v7missing'), SCRATCH / 'out-v7missing'
    cli7 = [sys.executable, str(HERE / 'build_cases.py'), '--cases', str(VM7), '--out', str(outm7), '--set', 'v7', '--no-gas', '--quiet']
    r = subprocess.run(cli7 + ['--check'], capture_output=True, text=True)
    ok('v7 peers: set v7 alone copied to a scratch cases/ folder builds from the CLI (--check, control)', r.returncode == 0, r.stdout[-400:])
    miss7 = 'P051_gpt|C1|Q3.8-15'      # its audit opinion: "… Rater는 조합 1의 Q3.8-11을 Met으로 판정하고도 …"
    loc7 = edit_cell7(VM7, miss7, 7, lambda c: c.replace('조합 1의 Q3.8-11', '조합 1의 Q3.8-99', 1))
    r = subprocess.run(cli7, capture_output=True, text=True)
    ok('v7 peers: an audit opinion citing a judgment the Part documents lack (조합 1의 Q3.8-99) → [missing-peer] at the citing row '
       '(%s), exit 1, nothing written' % loc7,
       r.returncode == 1 and '[missing-peer]' in r.stdout and loc7 in r.stdout and 'P051_gpt|C1|Q3.8-99' in r.stdout
       and '아무 파일도 쓰지 않았습니다' in r.stdout and not outm7.exists(), r.stdout[-600:])
    bm7, Pm7 = build_in(VM7, 'v7')
    ok('v7 peers: … and that is the only error', bm7 is None and len(Pm7.errors) == 1 and '[missing-peer]' in Pm7.errors[0], Pm7.report()[-600:])
    VB7 = v7_copy('v7blind')
    cited7 = {p['peer'] for v in GOLD7.values() for p in v}
    shown7 = {i for pid in sel7 for i in sel7[pid]}
    tgt7 = next(i for i in sorted(cited7 - shown7) if rec7(i)['rater'].get('reason'))
    ctl7 = next(r_['id'] for r_ in sorted(units7[tgt7.split('|')[0]]['all'].values(), key=lambda r_: r_['id'])
                if r_['id'] not in cited7 | shown7 and r_['rater'].get('reason'))
    nm7 = mj7['models'][0]['name']    # a CDSS model's name (cases/models.json)
    lctl7 = edit_cell7(VB7, ctl7, 6, lambda c: ' %s %s' % (nm7, c.lstrip()))
    bbc7, Pbc7 = build_in(VB7, 'v7')
    ok('v7 blinding (control): a model name in the AI Rater reason of a judgment neither shown nor cited (%s, %s) → builds' % (ctl7, lctl7),
       bbc7 is not None and Pbc7.ok(), Pbc7.report()[-400:])
    ltgt7 = edit_cell7(VB7, tgt7, 6, lambda c: ' %s %s' % (nm7, c.lstrip()))
    ncite7 = sum(p['peer'] == tgt7 for v in GOLD7.values() for p in v)
    bb7, Pb7 = build_in(VB7, 'v7')
    ok('v7 blinding: the same name in the AI Rater reason of a judgment that is only cited (%s, in the pop-up of %d judgments) → '
       '[model-name-in-text] at its row (%s) once per citing judgment, nothing built' % (tgt7, ncite7, ltgt7),
       bb7 is None and len(Pb7.errors) == ncite7 and all('[model-name-in-text]' in e and ltgt7 in e and '인용된 다른 판정' in e for e in Pb7.errors),
       Pb7.report()[-800:])

# =====================================================================
# Set v8 (GC main evaluation, PI request 2026-12-07): Part A = P051 + P011 × Claude and DeepSeek, Part B = P051 + P011 × GPT and GLM
# (kind 'audit_check', screen 'ak8', verdict words 감점 / 감점 없음). Exactly 4 judgments per answer × combination: 3 objections of the
# AI audit in severity order + 1 ✓ whose cell alternates met-ok / notmet-ok as a checkerboard over patient × model × combination; a
# combination with fewer objections is filled with ✓ (alternating). Every rule is re-derived here independently of
# tools/cases_lib/select_audit_check.py; the Korean translations of the guideline passages (cases/expert/gc_translations.json) are
# attached to every passage of every shown element and checked against the passage text.
# =====================================================================
b8, P8 = build_in(common.CASES, 'v8')
ok('v8 builds without errors or warnings (a provisional translation is a warning)', b8 is not None and P8.ok() and not P8.warnings,
   P8.report()[:2000] if hasattr(P8, 'report') else '')
man8 = json.loads((common.CASES / 'sets' / 'v8.json').read_text(encoding='utf-8'))
man7b = json.loads((common.CASES / 'sets' / 'v7.json').read_text(encoding='utf-8'))
g8, smp8 = man8['gc'], man8['gc']['sampling']
ok('v8 status: draft until the go-live (then frozen)', man8.get('status') in ('draft', 'frozen'), man8.get('status'))
eq('v8: CA sources, patients, models and the ca section = v7 (CA set stays v4); GC sources = v7\'s two Part documents',
   [man8['sources'], man8['patients'], man8['models'], man8['ca']], [man7b['sources'], man7b['patients'], man7b['models'], man7b['ca']])
eq('v8: report judges and complexity / source maps = v7, plus the translations file; verdict words 감점 / 감점 없음, screen ak8, no combination groups',
   [g8['judges'], g8['expert'], g8['verdict_style'], g8['screen'], 'combo_groups' in g8],
   [man7b['gc']['judges'], dict(man7b['gc']['expert'], translations='expert/gc_translations.json'), 'deduct', 'ak8', False])
eq('v8 rule: seed, Phases 3–5, every judgment eligible, exactly 4 per combination = 3 objections + 1 ✓, 1.8 min per judgment, 2.5 per choice, 4 answers',
   [smp8['seed'], smp8['phases'], smp8['eligible'], smp8['audit_check'], g8['minutes_per_item'], g8['minutes_per_choice'], g8['per_session']],
   ['t2d-eval v8 GC 2026-12-07', [3, 4, 5], 'all', {'objections': 3, 'ok': 1, 'total': 4}, 1.8, 2.5, 4])
PAIRS8 = {'A': ('claude', 'deepseek'), 'B': ('gpt', 'glm')}
eq('v8: Parts A / B of kind audit_check, labels "Part A" / "Part B", Rater haiku + one audit opus',
   [(p['id'], p['kind'], p['label'], p['judges']) for p in g8['parts']],
   [(x, 'audit_check', {'ko': 'Part ' + x, 'en': 'Part ' + x}, {'rater': 'haiku', 'audits': ['opus']}) for x in ('A', 'B')])
bad_sq8 = []
for p in g8['parts']:
    want = sorted('%s_%s' % (pt, md) for pt in ('P051', 'P011') for md in PAIRS8[p['id']])
    seqs = p['sequences']
    if len(seqs) != 4 or any(sorted(s) != want for s in seqs):
        bad_sq8.append((p['id'], 'answers'))
        continue
    if any(sorted(s[i] for s in seqs) != want for i in range(4)):
        bad_sq8.append((p['id'], 'not a Latin square'))
    if any(s[0].split('_')[0] != s[1].split('_')[0] or s[2].split('_')[0] != s[3].split('_')[0] for s in seqs):
        bad_sq8.append((p['id'], 'patient answers not adjacent'))
    if sorted(s[0].split('_')[0] for s in seqs) != ['P011', 'P011', 'P051', 'P051']:
        bad_sq8.append((p['id'], 'first patient not balanced'))
    firsts = [s[i].split('_')[1] for s in seqs for i in (0, 2)]
    if firsts.count(PAIRS8[p['id']][0]) != 4:
        bad_sq8.append((p['id'], 'first model inside a patient not balanced'))
ok('v8 orders: each Part = its two models × P051 + P011, 4 orders, each answer once in every position, the two answers of a patient '
   'adjacent, first patient 2 / 2, first model inside a patient 4 / 4', not bad_sq8, bad_sq8)
Pv8 = common.Problems()
mods8 = common.load_models(Pv8)
units8 = {}
for f in man8['sources']['gc']:
    for u in gc_parse.parse(common.CASES / 'sources' / f, mods8, Pv8):
        units8[u['key']] = u
outs8, _pp8, _ll8 = ca_parse.parse_sources([common.CASES / 'sources' / f for f in man8['sources']['ca']], mods8, Pv8)
ncomb8 = {k: len(o.get('combinations') or []) for k, o in outs8.items()}
ok('v8 sources parse without errors; every answer of the Parts has 3 drug combinations',
   not Pv8.errors and all(ncomb8.get(a) == 3 for p in g8['parts'] for a in p['sequences'][0]), Pv8.errors[:3])
_cxd8, cx8 = select_tracks.load_complexity(common.CASES / smp8['complexity'])
try:
    items_t8, strata_t8, notes8 = select_audit_check.select(man8, units8, cx8, ncomb8)
except Exception as e:  # noqa: BLE001
    items_t8 = strata_t8 = notes8 = None
    ok('v8 GC: the selection tool runs on the v8 manifest', False, '%s: %s' % (type(e).__name__, e))
if items_t8 is not None:
    eq('v8 GC: gc.items = tools/select_gc_items.py output (reproducible)', g8['items'], items_t8)
    eq('v8 GC: gc.sampling.strata = tool output', smp8['strata'], strata_t8)
    eq('v8 GC: the tool reports the 12 combinations with fewer than 3 objections and the 2 with more ✗ than places, nothing else',
       sorted('short' if '이의(△/✗)가' in n else 'cap' if '✗ (판정 보정)' in n else n for n in notes8), ['cap'] * 2 + ['short'] * 12)
CELLS8 = ('major', 'minor-content', 'minor-quote', 'met-ok', 'notmet-ok')


def cell8(rec):
    a, v = rec['audits'][0], rec['rater']['verdict']
    if a['mark'] == 'ok':
        return 'met-ok' if v == 'deducted' else 'notmet-ok'
    if a['mark'] == 'major' and a.get('corrected') and a['corrected'] != v:
        return 'major'
    return 'minor-quote' if (a.get('category') or '').strip() == '인용 불일치' else 'minor-content'


def rk8(i):
    return (hashlib.sha256(('%s|%s' % (smp8['seed'], i)).encode('utf-8')).hexdigest(), i)


def frame8(a, c):
    return [r for r in units8[a]['all'].values() if r['combo'] == c and int(r['question'].split('.')[0]) in (3, 4, 5)]


sel8 = {pid: {i['id']: i for i in lst} for pid, lst in g8['items'].items()}
exp_strata8, bad8, first8, okcnt8 = {}, [], {}, {}
for p in g8['parts']:
    pid, seq0 = p['id'], p['sequences'][0]
    pats = list(dict.fromkeys(a.split('_')[0] for a in seq0))
    mdls = list(dict.fromkeys(a.split('_')[1] for a in seq0))
    exp_strata8[pid] = {}
    first8[pid] = []
    for a in seq0:
        par = (pats.index(a.split('_')[0]) + mdls.index(a.split('_')[1])) % 2
        exp_strata8[pid][a] = {}
        for c in (1, 2, 3):
            fr = frame8(a, c)
            by = {k: sorted((r['id'] for r in fr if cell8(r) == k), key=rk8) for k in CELLS8}
            want = {k: 0 for k in CELLS8}
            room = 3
            for k in CELLS8[:3]:
                want[k] = min(room, len(by[k]))
                room -= want[k]
            cur = 'met-ok' if (c - 1 + par) % 2 == 0 else 'notmet-ok'
            first8[pid].append((a, c, cur))
            for _ in range(4 - sum(want.values())):     # ✓ places, alternating from the checkerboard cell
                assert want[cur] < len(by[cur]), (a, c, cur)   # never runs out in these documents
                want[cur] += 1
                cur = 'notmet-ok' if cur == 'met-ok' else 'met-ok'
            got = {k: sorted((i for i in sel8[pid] if i.startswith('%s|C%d|' % (a, c)) and sel8[pid][i]['cell'] == k), key=rk8) for k in CELLS8}
            for k in CELLS8:
                if got[k] != by[k][:want[k]]:
                    bad8.append((pid, a, c, k, got[k], by[k][:want[k]]))
            exp_strata8[pid][a]['C%d' % c] = {k: {'N': len(by[k]), 'n': want[k]} for k in CELLS8}
            for k in ('met-ok', 'notmet-ok'):
                okcnt8[(pid, k)] = okcnt8.get((pid, k), 0) + want[k]
ok('v8 GC: per answer × combination exactly the re-derived judgments (objections ✗ → △ content → △ 인용 불일치 up to 3, then ✓ '
   'from the checkerboard cell, alternating, to 4; inside a cell the top of sha256("<seed>|<id>"))', not bad8, bad8[:2])
eq('v8 GC: strata (N of the cell in the frame / n selected; all five cells) recomputed from the records', smp8['strata'], exp_strata8)
bal8 = {}
for pid, lst in first8.items():
    for a, c, cell in lst:
        for key in (('part', pid), ('model', pid, a.split('_')[1]), ('patient', pid, a.split('_')[0]), ('combo', pid, c)):
            bal8.setdefault(key, {'met-ok': 0, 'notmet-ok': 0})[cell] += 1
eq('v8 GC: the first ✓ cell is balanced — 6 / 6 per Part, 3 / 3 per model and per patient, 2 / 2 per combination number',
   sorted(set(tuple(v.values()) for k, v in bal8.items() if k[0] == 'part')) + sorted(set(tuple(v.values()) for k, v in bal8.items() if k[0] in ('model', 'patient')))
   + sorted(set(tuple(v.values()) for k, v in bal8.items() if k[0] == 'combo')), [(6, 6), (3, 3), (2, 2)])
eq('v8 GC: judgments in the data = 48 per Part (4 answers × 3 combinations × 4), 16 per session whatever the choices',
   [{pid: len(lst) for pid, lst in g8['items'].items()},
    sorted({sum(1 for i in sel8[pid] if i.startswith('%s|C%d|' % (a, c))) for p in g8['parts'] for pid in [p['id']] for a in p['sequences'][0] for c in (1, 2, 3)})],
   [{'A': 48, 'B': 48}, [4]])
eq('v8 GC: cells selected per Part (A: ✗ 15 · △ content 2 · △ quote 5 · ✓ met 13 · ✓ not met 13; B: 13 · 5 · 9 · 9 · 12)',
   {pid: [sum(1 for x in lst if x['cell'] == k) for k in CELLS8] for pid, lst in g8['items'].items()},
   {'A': [15, 2, 5, 13, 13], 'B': [13, 5, 9, 9, 12]})
miss_x8 = [(pid, a, c, st['major']['N'], st['major']['n']) for pid in exp_strata8 for a, cs in exp_strata8[pid].items()
           for c, st in cs.items() if st['major']['n'] < st['major']['N']]
eq('v8 GC: ✗ that changes the verdict: a census except the 2 combinations with 5 (3 of 5 taken, weight 5/3)',
   miss_x8, [('A', 'P051_deepseek', 'C3', 5, 3), ('B', 'P051_glm', 'C3', 5, 3)])
bad_ord8 = []
for p in g8['parts']:
    seq = p['sequences'][0]
    rec8 = lambda i: units8[i.split('|')[0]]['all'][i]   # noqa: E731
    keys = [(seq.index(i['id'].split('|')[0]), rec8(i['id'])['combo'], [int(x) for x in rec8(i['id'])['question'].split('.')],
             rec8(i['id'])['element']) for i in g8['items'][p['id']]]
    if keys != sorted(keys):
        bad_ord8.append(p['id'])
ok('v8 GC: gc.items in answer → combination → reading order', not bad_ord8, bad_ord8)
if b8:
    d8 = b8.design['gc']
    eq('v8 design: Parts (kind, not pilot, 48 in the data, minutes [40, 40] = round5(4 × 2.5 + 16 × 1.8), 16 per session); landing time [40, 40]',
       [[(p['id'], p['kind'], p['pilot'], p['items'], p['minutes'], p['items_range']) for p in d8['parts']], d8['minutes']],
       [[(x, 'audit_check', False, 48, [40, 40], [16, 16]) for x in ('A', 'B')], [40, 40]])
    G8 = common.read_window_js(ROOT / 'gc/data/sets/v8/gc_items.js', 'GC_DATA')
    B8text = (ROOT / 'gc/data/sets/v8.json').read_text(encoding='utf-8')
    ok('v8 generated files = this build (screen data, backend copy, design, CA data)', G8 == b8.gc_data and B8text == build.backend_json(b8.gc_backend)
       and common.read_window_js(ROOT / 'data/sets/v8/design.js', 'T2D_DESIGN') == b8.design
       and common.read_window_js(ROOT / 'data/sets/v8/cases.js', 'T2D_DATA') == b8.ca_data)
    eq('v8 screen data: top-level fields incl. verdict_style "deduct" and screen "ak8"', [sorted(G8), G8['verdict_style'], G8['screen']],
       [sorted(['data_version', 'set_id', 'scope', 'tracks', 'units', 'sources', 'verdict_style', 'screen']), 'deduct', 'ak8'])
    eq('v8 screen data: units = the 8 CDSS answers, Part A = Claude + DeepSeek, Part B = GPT + GLM, both patients',
       sorted((k, u['part'], u['kind'], u['patient']) for k, u in G8['units'].items()),
       sorted((a, p['id'], 'audit_check', a.split('_')[0]) for p in g8['parts'] for a in p['sequences'][0]))
    bad_i8 = []
    for k, u in G8['units'].items():
        for it in u['items']:
            rec = units8[k]['all'][it['base_id']]
            st = smp8['strata'][u['part']][k]['C%d' % it['combo']][it['cell']]
            if (it['cell'] != cell8(rec) or it['kind'] != 'audit_check' or (it['stratum_N'], it['stratum_n']) != (st['N'], st['n'])
                    or it['rater']['verdict'] != rec['rater']['verdict'] or it['final'] != rec['finals'][0] or len(it['audits']) != 1):
                bad_i8.append(it['id'])
    ok('v8 screen data: every judgment = its record (cell, stratum N / n, Rater verdict, final, one audit)', not bad_i8, bad_i8[:3])
    ok('v8 screen data: the judgments of each Part = its selection', all(
        sorted(it['base_id'] for u in G8['units'].values() if u['part'] == pid for it in u['items']) == sorted(sel8[pid]) for pid in sel8))
    from cases_lib import peers as peers8  # noqa: E402
    bad_pn8 = []
    for k, u in G8['units'].items():
        for it in u['items']:
            texts = {'audit': it['audits'][0].get('explanation', ''), 'rater': it['rater'].get('reason', '')}
            want = [(by, c['combo'], c['element'], c['cite']) for by in peers8.BY for c in peers8.cites(texts[by], it['combo'], it['element'])]
            if [(p['by'], p['combo'], p['element'], p['cite']) for p in it.get('peers') or []] != want:
                bad_pn8.append(it['id'])
    ok('v8 peers: on a judgment exactly when its audit opinion / AI Rater reason cites another judgment (the cite rules)', not bad_pn8, bad_pn8[:3])
    ordv8, chk_w8, chk_g8 = {}, {}, {}
    for k, u in G8['units'].items():
        for c in sorted({it['combo'] for it in u['items']}):
            for n, it in enumerate([x for x in u['items'] if x['combo'] == c]):
                ordv8[it['id']] = n + 1
    for k, u in G8['units'].items():
        for it in u['items']:
            for p in it.get('peers') or []:
                pid_ = '%s|C%d|%s' % (k, p['combo'], p['element'])
                if p['combo'] == it['combo'] and pid_ in ordv8:
                    chk_w8[(it['id'], pid_)] = ordv8[pid_]
                if 'checked' in p or 'ordinal' in p:
                    chk_g8[(it['id'], pid_)] = p.get('ordinal') if p.get('checked') is True else ('bad', p.get('checked'))
    eq('v8 peers: \'checked\' + \'ordinal\' exactly on the cited judgments the physician also checks in that combination', chk_g8, chk_w8)
    # --- Korean translations of the guideline passages
    TR8 = json.loads((common.CASES / 'expert' / 'gc_translations.json').read_text(encoding='utf-8'))['passages']
    els8 = sorted({it['element'] for u in G8['units'].values() for it in u['items']})
    eq('v8 screen data: sources = exactly the elements of the selected judgments', sorted(G8['sources']), els8)
    from cases_lib import guideline as gl8  # noqa: E402
    bad_tr8, n_seg8, ko_seg8 = [], 0, set()

    def notr8(t):  # written in Korean, or only drug names, numbers and units (e.g. 'Rosuvastatin 5–10 mg', '<140/90 mmHg')
        return bool(re.search('[가-힣]', t)) or not re.search(r'\b[a-z]{3,}\b', t)
    for k, u in G8['units'].items():
        for it in u['items']:
            sm = G8['sources'][it['element']]
            segs = gl8.segments_of(units8[k]['all'][it['base_id']]['source'])
            if len(sm['segs']) != len(segs):
                bad_tr8.append((it['id'], 'segs'))
                continue
            for s_, seg in zip(sm['segs'], segs):
                tr = s_.get('tr')
                e = TR8.get(hashlib.sha1(seg.encode('utf-8')).hexdigest())
                if e and e['ko'] == e['en']:  # already Korean (HIRA notices) or nothing to translate: the original only
                    ko_seg8.add(seg)
                    if tr is not None or not notr8(seg):
                        bad_tr8.append((it['id'], 'korean-passage', seg[:40]))
                    continue
                if not tr or not e or tr != {'s': e['spans'], 'ko': e['ko']} or [seg[a:b] for a, b in tr['s']] != e['en'] \
                        or len(tr['ko']) != len(tr['s']) or any(not x.strip() or x.startswith('[임시]') for x in tr['ko']) \
                        or ''.join(seg[a:b] for a, b in tr['s']).replace(' ', '') != seg.replace(' ', '') \
                        or tr['ko'] == e['en']:
                    bad_tr8.append((it['id'], seg[:40]))
    n_seg8 = sum(len(sm['segs']) for sm in G8['sources'].values())
    ok('v8 translations: every English passage of every shown element (%d; %d in Korean or only names / numbers, without tr) carries tr {s, ko} '
       '= cases/expert/gc_translations.json, the sentences cover the passage exactly, no empty or provisional Korean sentence'
       % (n_seg8, len(ko_seg8)), not bad_tr8, bad_tr8[:3])
    ko_all8 = [h for h, e in TR8.items() if e['ko'] == e['en']]
    ok('v8 translations: the Korean equals the original only for passages written in Korean or made only of drug names, numbers, '
       'units (%d of %d; no tr on screen; abbreviation-only ones such as \'nsMRA\' are spelled out); every passage written in Korean '
       'is kept as is; no English sentence is left untranslated' % (len(ko_all8), len(TR8)),
       all(all(notr8(x) for x in TR8[h]['en']) for h in ko_all8)
       and all(e['ko'] == e['en'] for e in TR8.values() if all(re.search('[가-힣]', x) for x in e['en']))
       and not any(x == y for e in TR8.values() for x, y in zip(e['ko'], e['en']) if not notr8(y)), ko_all8[:3])
    fr_pass8 = set()
    for u in units8.values():
        for c in (1, 2, 3):
            for r in frame8(u['key'], c):
                for seg in gl8.segments_of(r['source']):
                    fr_pass8.add(hashlib.sha1(seg.encode('utf-8')).hexdigest())
    eq('v8 translations file = the passages of the whole frame (Phases 3–5, every answer × combination): 507, every one checked',
       [len(fr_pass8), sorted(TR8) == sorted(fr_pass8), sum(1 for h, e in TR8.items() if gl8.translation_error(
           next(s for u in units8.values() for r in u['all'].values() for s in gl8.segments_of(r['source'])
                if hashlib.sha1(s.encode('utf-8')).hexdigest() == h), e))], [507, True, 0])
    ok('v8 backend copy below the Apps Script cache limit; no translations / sources in it', len(B8text) < build.GC_CACHE_MAX_CHARS
       and '"tr"' not in B8text and '"sources"' not in B8text, len(B8text))
    gt8 = (ROOT / 'gc/data/sets/v8/gc_items.js').read_text(encoding='utf-8').lower()
    mj8 = json.loads((common.CASES / 'models.json').read_text(encoding='utf-8'))
    jw8 = sorted({w for a in mj8.get('ai_models') or [] for w in [a['code'], a['name']] + a.get('aliases', []) if len(w) >= 4}, key=len)
    ok('v8 screen data: no AI Rater / audit identity (cases/models.json ai_models)', not [w for w in jw8 if w.lower() in gt8],
       [w for w in jw8 if w.lower() in gt8][:5])
    c8 = common.read_window_js(ROOT / 'data/sets/v8/cases.js', 'T2D_DATA')
    c7b = common.read_window_js(ROOT / 'data/sets/v7/cases.js', 'T2D_DATA')
    ok('v8 CA data = v7 apart from set_id and data_version (the same CDSS answers)',
       {k: v for k, v in c7b.items() if k not in ('set_id', 'data_version')} == {k: v for k, v in c8.items() if k not in ('set_id', 'data_version')})
    if GC_ACTIVE == 'v8':
        dact8 = common.read_window_js(ROOT / 'data/design.js', 'T2D_DESIGN')
        eq('active data/design.js: GC set v8, Parts A and B about 40 min', [dact8.get('gc_set_id'), dact8['gc']['minutes'],
           [(p['id'], p['pilot'], p['minutes']) for p in dact8['gc']['parts']]], ['v8', [40, 40], [('A', False, [40, 40]), ('B', False, [40, 40])]])
# --- the new rule form is validated: malformed {objections, ok, total} and a wrong count per combination are refused
for bad_rule, why in (({'objections': 3, 'ok': {'met-ok': 1, 'notmet-ok': 1}, 'total': 4}, 'ok must be an integer with total'),
                      ({'objections': 3, 'ok': 1, 'total': 3}, 'total < objections + ok'),
                      ({'objections': 3, 'ok': 1, 'total': 4, 'x': 1}, 'unknown key')):
    ok('select_audit_check.rule_error refuses %s' % why, bool(select_audit_check.rule_error(bad_rule)))
ok('select_audit_check.rule_error accepts the v7 and v8 forms', not select_audit_check.rule_error({'objections': 6, 'ok': {'met-ok': 1, 'notmet-ok': 1}})
   and not select_audit_check.rule_error({'objections': 3, 'ok': 1, 'total': 4}))

# =====================================================================================================================
# Set v9 (format 5 report, screen ak9; PI 2026-12-09) — screen words, record quotes, the 8-per-combination rule re-derived
# from the report (independently of select_audit_check), the 「채점 기준 전체」 rubric data and its build checks
# =====================================================================================================================
from cases_lib import gc_parse5, rubric  # noqa: E402

for raw, want in (('충족으로 본다', '감점 없음으로 본다'), ('충족으로 봅니다', '감점 없음으로 봅니다'), ('충족으로 보되 감점', '감점 없음으로 보되 감점'),
                  ('충족이다', '감점 없음이다'), ('충족이므로', '감점 없음이므로'), ('충족 판정', '감점 없음 판정'), ('충족을 주었다', '감점 없음을 주었다'),
                  ('Met (−1)', '감점'), ('Not met (0)', '감점 없음'), ('Rater는', 'AI 채점은'),
                  ('기준 충족으로 본다', '기준 충족으로 본다'), ('조건을 충족하지 않는다', '조건을 충족하지 않는다'), ('미충족이므로', '미충족이므로'),
                  ('answer_quotes를 본다', '답 인용을 본다'), ('answer_quotes가', '답 인용이'), ('answer_quotes에', '답 인용에'),
                  ('exception을', '예외를'), ('exception이', '예외가'), ('exception으로', '예외로'), ('exception', '예외'),
                  ('next_visit 값', '다음 방문 값')):
    eq('v9 screen_text %r → %r (verdict noun 충족 → 감점 없음; 기준 충족 · the verb 충족하다 kept; field names in Korean with '
       'the particle fixed)' % (raw, want), gc_parse5.screen_text(raw), want)

SER9 = {'LDL': ['12개월 전 97mg/dL', '현재 96mg/dL'], 'HbA1c': ['3개월 전 8.1%', '현재 8.7%'], 'SBP': ['3개월 전 132mmHg', '현재 130mmHg'],
        'DBP': ['3개월 전 80mmHg', '현재 80mmHg']}
eq('v9 record_quote: a bare value of exactly one series gets the series name; a stray ")" is dropped; any other quote is kept',
   [gc_parse5.record_quote('현재 96mg/dL', SER9), gc_parse5.record_quote('3개월 전 132mmHg)', SER9), gc_parse5.record_quote('HbA1c 8.7%', SER9),
    gc_parse5.record_quote('BMI 27.1 kg/m²', SER9)],
   [('LDL · 현재 96mg/dL', None), ('SBP · 3개월 전 132mmHg', None), ('HbA1c 8.7%', None), ('BMI 27.1 kg/m²', None)])
ok('v9 record_quote: a bare value in no series or in two series is refused [bad-record-quote]',
   gc_parse5.record_quote('현재 999mg/dL', SER9)[0] is None and '[bad-record-quote]' in gc_parse5.record_quote('현재 999mg/dL', SER9)[1]
   and gc_parse5.record_quote('현재 96mg/dL', dict(SER9, TG=['현재 96mg/dL']))[0] is None
   and 'LDL, TG' in gc_parse5.record_quote('현재 96mg/dL', dict(SER9, TG=['현재 96mg/dL']))[1])

man9 = json.loads((common.CASES / 'sets' / 'v9.json').read_text(encoding='utf-8'))
g9, smp9 = man9['gc'], man9['gc']['sampling']
Pv9 = common.Problems()
mods9 = common.load_models(Pv9)
units9 = {}
for f in man9['sources']['gc']:
    for u in gc_parse.parse(common.CASES / 'sources' / f, mods9, Pv9):
        units9[u['key']] = u
ok('v9 source (format 5) parses without errors: P051 × 4 models', not Pv9.errors and sorted(units9) == sorted(
    'P051_' + m for m in ('claude', 'deepseek', 'gpt', 'glm')), Pv9.errors[:3])
recs9 = [r for u in units9.values() for r in u['all'].values()]
ok('v9: the audit\'s marks agree with its final verdict (✗ ⟺ final ≠ AI Rater; △ / ✓ keep the AI Rater\'s verdict)',
   all((r['audits'][0]['mark'] == 'major') == (r['audits'][0]['final'] != r['rater']['verdict']) for r in recs9))
CELLS9 = ('major', 'met-minor', 'notmet-minor', 'met-ok', 'notmet-ok')


def cell9(rec):
    a, v = rec['audits'][0], rec['rater']['verdict']
    if a['final'] != v:
        return 'major'
    return ('met-' if v == 'deducted' else 'notmet-') + ('ok' if a['mark'] == 'ok' else 'minor')


def rk9(i):
    return (hashlib.sha256(('%s|%s' % (smp9['seed'], i)).encode('utf-8')).hexdigest(), i)


def frame9(a, c):
    return [r for r in units9[a]['all'].values() if r['combo'] == c and int(r['question'].split('.')[0]) in smp9['phases']]


TOTAL9, MINOR1 = smp9['audit_check']['total'], smp9['audit_check']['minor_first']
eq('v9 rule = the PI\'s answers (every ✗, agreements half 감점 / half 감점 없음, △ first, 8 per combination; Phases 2–5)',
   [smp9['audit_check'], smp9['phases'], smp9['eligible']],
   [{'disagree': 'all', 'agree': 'verdict_half', 'minor_first': 1, 'total': 8}, [2, 3, 4, 5], 'all'])
sel9 = {pid: {i['id']: i for i in lst} for pid, lst in g9['items'].items()}
bad9, exp_str9, short9, maj_all9 = [], {}, [], 0
for p in g9['parts']:
    pid, seq0 = p['id'], p['sequences'][0]
    mdls = list(dict.fromkeys(a.split('_')[1] for a in seq0))
    exp_str9[pid] = {}
    for a in seq0:
        par = mdls.index(a.split('_')[1]) % 2          # one patient: the checkerboard parity = the model's place
        exp_str9[pid][a] = {}
        for c in (1, 2, 3):
            by = {k: sorted((r['id'] for r in frame9(a, c) if cell9(r) == k), key=rk9) for k in CELLS9}
            want = {k: 0 for k in CELLS9}
            want['major'] = min(TOTAL9, len(by['major']))
            maj_all9 += len(by['major'])
            md = sum(1 for i in by['major'][:want['major']] if units9[a]['all'][i]['rater']['verdict'] == 'deducted')
            mm = want['major'] - md
            room = TOTAL9 - want['major']
            nm, nn = room // 2, room // 2
            if room % 2:      # the odd place: towards half and half of the frame's AI Rater verdicts; a tie → the checkerboard
                gm, gn = abs(md + nm + 1 - (mm + nn)), abs(md + nm - (mm + nn + 1))
                if gm < gn or (gm == gn and (c - 1 + par) % 2 == 0):
                    nm += 1
                else:
                    nn += 1
            am, an = len(by['met-minor']) + len(by['met-ok']), len(by['notmet-minor']) + len(by['notmet-ok'])
            if nm > am:
                nn, nm = nn + nm - am, am
                short9.append((pid, a, c, 'met'))
            if nn > an:
                nm, nn = nm + min(nn - an, am - nm), an
                short9.append((pid, a, c, 'notmet'))
            for v, n in (('met', nm), ('notmet', nn)):
                mi, okc = v + '-minor', v + '-ok'
                want[mi] = min(MINOR1, len(by[mi]), n)
                want[okc] = min(n - want[mi], len(by[okc]))
                want[mi] += min(n - want[mi] - want[okc], len(by[mi]) - want[mi])
            got = {k: sorted((i for i in sel9[pid] if i.startswith('%s|C%d|' % (a, c)) and sel9[pid][i]['cell'] == k), key=rk9) for k in CELLS9}
            for k in CELLS9:
                if got[k] != by[k][:want[k]]:
                    bad9.append((pid, a, c, k, got[k], by[k][:want[k]]))
            if sum(want.values()) != TOTAL9:
                bad9.append((pid, a, c, 'total', sum(want.values())))
            exp_str9[pid][a]['C%d' % c] = {k: {'N': len(by[k]), 'n': want[k]} for k in CELLS9}
ok('v9 selection re-derived from the report: per answer × combination every ✗ (census), the other places agreements split 감점 / '
   '감점 없음 (odd place towards half and half, tie by the checkerboard), inside a verdict 1 △ first then ✓, each cell by '
   'sha256(seed|id); exactly 8 everywhere (%d ✗ in the frames, all taken)' % maj_all9, not bad9, bad9[:3])
eq('v9 gc.sampling.strata = the re-derived N / n per answer × combination × cell', smp9['strata'], exp_str9)
eq('v9: 96 judgments (2 Parts × 2 answers × 3 combinations × 8), the cells of the selection', [sum(len(v) for v in sel9.values()),
   sorted({i['cell'] for v in sel9.values() for i in v.values()})], [96, sorted(CELLS9)])
if short9:
    print('    note: v9 frames where one verdict had too few agreements: %s' % short9)

# ---- Set v11 (modular flow; PI 2026-12-09): 5 per combination = every ✗, then △ (감점 first), then ✓ 감점, plus exactly one ✓ 감점 없음 ----
man11 = json.loads((common.CASES / 'sets' / 'v11.json').read_text(encoding='utf-8'))
g11, smp11 = man11['gc'], man11['gc']['sampling']
eq('v11 rule = the PI\'s answers (5 per combination; ✗ → △ → 감점 ✓ → one 감점 없음 ✓), same report as v9, modular flow',
   [smp11['audit_check'], smp11['phases'], smp11['eligible'], g11.get('flow'), man11['sources']['gc'] == man9['sources']['gc']],
   [{'disagree': 'all', 'minor': 'all', 'agree': 'deducted_first', 'notmet_ok': 1, 'total': 5}, [2, 3, 4, 5], 'all', 'mod', True])
sel11 = {pid: {i['id']: i for i in lst} for pid, lst in g11['items'].items()}
TOTAL11, NOK11 = smp11['audit_check']['total'], smp11['audit_check']['notmet_ok']


def rk11(i):
    return (hashlib.sha256(('%s|%s' % (smp11['seed'], i)).encode('utf-8')).hexdigest(), i)


bad11, exp_str11, maj11, cnt11 = [], {}, 0, {k: 0 for k in CELLS9}
for p in g11['parts']:
    pid, seq0 = p['id'], p['sequences'][0]
    exp_str11[pid] = {}
    for a in seq0:
        exp_str11[pid][a] = {}
        for c in (1, 2, 3):
            fr = [r for r in units9[a]['all'].values() if r['combo'] == c and int(r['question'].split('.')[0]) in smp11['phases']]
            by = {k: sorted((r['id'] for r in fr if cell9(r) == k), key=rk11) for k in CELLS9}
            want = {k: 0 for k in CELLS9}
            want['notmet-ok'] = min(NOK11, len(by['notmet-ok']))
            room = TOTAL11 - want['notmet-ok']
            for k in ('major', 'met-minor', 'notmet-minor', 'met-ok'):
                want[k] = min(room, len(by[k]))
                room -= want[k]
            if room:      # nothing else left: more 감점 없음 ✓ only if the frame has it
                add = min(room, len(by['notmet-ok']) - want['notmet-ok'])
                want['notmet-ok'] += add
            maj11 += len(by['major'])
            got = {k: sorted((i for i in sel11[pid] if i.startswith('%s|C%d|' % (a, c)) and sel11[pid][i]['cell'] == k), key=rk11) for k in CELLS9}
            for k in CELLS9:
                cnt11[k] += len(got[k])
                if got[k] != by[k][:want[k]]:
                    bad11.append((pid, a, c, k, got[k], by[k][:want[k]]))
            if sum(want.values()) != TOTAL11 or want['notmet-ok'] != NOK11:
                bad11.append((pid, a, c, 'total', dict(want)))
            exp_str11[pid][a]['C%d' % c] = {k: {'N': len(by[k]), 'n': want[k]} for k in CELLS9}
ok('v11 selection re-derived from the report: per answer × combination exactly one ✓ 감점 없음, then every ✗ (%d in the frames, all taken), '
   '△ 감점 first, ✓ 감점; each cell by sha256(seed|id); exactly 5 everywhere' % maj11, not bad11, bad11[:3])
eq('v11 gc.sampling.strata = the re-derived N / n per answer × combination × cell', smp11['strata'], exp_str11)
eq('v11: 60 judgments (2 Parts × 2 answers × 3 combinations × 5), 12 ✓ 감점 없음 (one per combination)',
   [sum(len(v) for v in sel11.values()), cnt11['notmet-ok']], [60, 12])
ok('v11: every Part has 2 answers; both Parts and the flow gate are built into GC_DATA', [len(p['sequences'][0]) for p in g11['parts']] == [2, 2] and
   common.read_window_js(ROOT / 'gc/data/sets/v11/gc_items.js', 'GC_DATA').get('flow') == 'mod')

G9 = common.read_window_js(ROOT / 'gc/data/sets/v9/gc_items.js', 'GC_DATA')
TX9 = []


def _walk9(o, path):
    if isinstance(o, str):
        TX9.append((path, o))
    elif isinstance(o, list):
        for k, x in enumerate(o):
            _walk9(x, '%s.%d' % (path, k))
    elif isinstance(o, dict):
        for k, x in o.items():
            if k not in ('id', 'unit', 'element', 'cell', 'stratum', 'why', 'combo', 'target_key', 'base_id'):
                _walk9(x, '%s.%s' % (path, k))


for u in G9['units'].values():
    for it in u['items']:
        _walk9({k: v for k, v in it.items() if k not in ('source',)}, it['id'])
_walk9(G9.get('rubric') or {}, 'rubric')
RE9 = {'verdict noun 충족': re.compile(r'충족(?![하한할함합했해되된될됨됩됐돼시])'), 'Met / Not met': re.compile(r'(^|[^A-Za-z])(Not met|Met)(?![A-Za-z])'),
       'Rater': re.compile(r'(^|[^A-Za-z])Rater(?![A-Za-z])'), 'field name': re.compile(r'answer_quotes|exception|next_visit|deduct_if|guideline_text'),
       'particle': re.compile(r'답 인용를|답 인용가|예외을|예외이(?!다|며|고|므로|라|었|나|지|면|어|니)')}
hits9 = {k: [(pth, t[max(0, m.start() - 20):m.end() + 20]) for pth, t in TX9 for m in [rx.search(t)] if m and not (
    k == 'verdict noun 충족' and re.search(r'기준 미?충족', t[max(0, m.start() - 4):m.end()]))] for k, rx in RE9.items()}
ok('v9 screen data (%d texts incl. the rubric): no verdict noun 충족 (only 기준 충족 and the verb 충족하다 / 충족되다), no '
   'Met / Not met, no "Rater", no rubric field name, no broken particle' % len(TX9), not any(hits9.values()),
   {k: v[:2] for k, v in hits9.items() if v})
rq9 = [(it['id'], q) for u in G9['units'].values() for it in u['items'] for b in [it['rater'], it['audits'][0], it['audits'][0].get('indep') or {}]
       for q in b.get('rq') or []]
ok('v9 record quotes: no bare value without its series name (%d quotes; e.g. "HbA1c · 현재 8.7%%")' % len(rq9),
   not [x for x in rq9 if re.match(r'^(?:현재|\d+개월 전) \S+\)?$', x[1])], [x for x in rq9 if re.match(r'^(?:현재|\d+개월 전) \S+\)?$', x[1])][:3])

# the rubric: GC_DATA.rubric = rubric.attach(screen units, file); the build's checks refuse each kind of drift
RUBF9 = common.CASES / g9['expert']['rubric']
rdoc9 = json.loads(RUBF9.read_text(encoding='utf-8'))
shown9 = sorted({it['element'] for u in G9['units'].values() for it in u['items']})
Pr9 = common.Problems()
rub9 = rubric.attach(G9['units'], rdoc9, Pr9, 'v9', 'gc_rubric_v9.json')
ok('v9 rubric: attach on the built screen units gives GC_DATA.rubric exactly, no problem (%d elements, %d definitions)'
   % (len(shown9), len((rub9 or {}).get('terms', {}))), not Pr9.errors and rub9 == G9.get('rubric') and sorted(rub9['elements']) == shown9,
   Pr9.errors[:3])
ok('v9 rubric file: source = the confirmed rubric (file, commit, blob recorded), every edited definition keeps its original',
   all(rdoc9['source'].get(k) for k in ('file', 'commit', 'blob', 'confirmed'))
   and all(v.get('orig') and v['orig'] != v['text'] for v in rdoc9['terms'].values() if v.get('edited')))


def rub_neg(label, mutate, tag):
    d = json.loads(json.dumps(rdoc9))
    mutate(d)
    P = common.Problems()
    r = rubric.attach(G9['units'], d, P, 'v9', 'gc_rubric_v9.json')
    ok('v9 rubric check refuses %s %s' % (label, tag), r is None and any(tag in e for e in P.errors), P.errors[:2])


el9 = next(it for u in G9['units'].values() for it in u['items'] if it['rater'].get('conds'))
cond9 = el9['rater']['conds'][0]['part']
term_el9 = next(e for e in shown9 if rdoc9['elements'][e].get('terms'))
term9 = rdoc9['elements'][term_el9]['terms'][0]
plain9 = next(t for t, v in rdoc9['terms'].items() if not v.get('edited'))
rub_neg('a changed 감점 조건 text', lambda d: [x.update(text=x['text'] + ' (수정)') for x in d['elements'][el9['element']]['deduct'] if x['label'] == cond9], '[rubric-mismatch]')
rub_neg('a renamed element', lambda d: d['elements'][el9['element']].update(name=d['elements'][el9['element']]['name'] + ' 2'), '[rubric-mismatch]')
rub_neg('a missing element', lambda d: d['elements'].pop(el9['element']), '[missing-rubric]')
rub_neg('a missing definition', lambda d: d['terms'].pop(term9), '[missing-term]')
rub_neg('a definition changed without its original', lambda d: d['terms'][plain9].update(text=d['terms'][plain9]['text'] + ' 수정'), '[stale-term]')
rub_neg('a malformed file', lambda d: d.pop('terms'), '[bad-rubric]')
# 검토 결과 R9-8 / R9-9: 감점하지 않는 경우의 문구 · 범위가 AI 블록과 다르면, 예 · 범위가 목록이 아니면 (글자마다 한 줄이 됨) 빌드가 거부
ex9 = next((it, b, c) for u in G9['units'].values() for it in u['items'] for _w, b in rubric._blocks(it)
           for c in (b.get('exempts') or []) if c.get('scope'))
ex9_el, ex9_no = ex9[0]['element'], ex9[2]['no']
def _ex9(d):
    return next(x for x in d['elements'][ex9_el]['exempt'] if x['label'] == ex9_no)
rub_neg('a changed 감점하지 않는 경우 text', lambda d: _ex9(d).update(text=_ex9(d)['text'] + ' (수정)'), '[rubric-mismatch]')
rub_neg('a changed 감점하지 않는 경우 scope', lambda d: _ex9(d).update(only_for=_ex9(d)['only_for'][:1]), '[rubric-mismatch]')
ex9_any = next((el, k) for el in shown9 for k, x in enumerate(rdoc9['elements'][el]['deduct']) if x.get('examples'))
rub_neg('examples written as one string', lambda d: d['elements'][ex9_any[0]]['deduct'][ex9_any[1]].update(examples='저혈당 위험'), '[bad-rubric]')
rub_neg('a scope written as one string', lambda d: _ex9(d).update(only_for='(나)'), '[bad-rubric]')
rub_neg('적용 대상 written as a list', lambda d: d['elements'][ex9_el].update(applies=['대상']), '[bad-rubric]')

shutil.rmtree(SCRATCH, ignore_errors=True)
print('\n%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
