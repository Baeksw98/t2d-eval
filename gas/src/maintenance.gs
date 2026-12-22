
// ============================================================
// 테스트·연구진 응답 정리 (v6.2) — 수집 중에도 실행할 수 있다
// ============================================================
/**
 * 미리 보기: 무엇이 지워지고 무엇이 채워질지 실행 로그에만 적는다. 시트·속성은 아무것도 바꾸지 않는다.
 */
function previewTestCleanup() { return cleanTestResponses_(true); }

/**
 * 테스트·연구진 응답 삭제 + 빈 SetId / UiLang 채우기 (여러 번 실행해도 결과가 같다)
 *  1) 지금 스프레드시트 전체를 '… (백업 yyyy-MM-dd HH:mm:ss)' 사본으로 내 드라이브에 저장
 *  2) Sessions · Responses · PhaseLong · RawJSON · Visits 에서
 *       IsTest = TRUE 인 세션, 연구진 점검용 이름(TEST_NAME_HASHES · 스크립트 속성 TEST_NAMES)의 세션과 그 세션의 모든 행,
 *       테스트 기기(테스트·연구진 세션만 있는 기기)의 방문 기록
 *     만 행 단위로 지운다. 실제 응답 행의 다른 값은 건드리지 않는다. 평가자 코드(E001…)·순서 카운터도 그대로 둔다.
 *  3) 백엔드 v5 가 비워 둔 SetId · UiLang 칸을 RawJSON 원문(set_id, ui_lang)과 DataVersion 으로 채운다 (빈칸만; 있는 값은 그대로)
 *  4) 테스트 기기 목록을 스크립트 속성 TEST_DEVICES 에 적고, Summary · AnalysisLong · Codebook 을 다시 만든다
 *  응답 저장과 같은 잠금 안에서 실행하므로 그동안 들어온 응답은 잠깐 기다렸다가 저장된다(기기가 자동으로 다시 보냄).
 *  실행: Apps Script 편집기 위쪽 함수 목록에서 removeTestResponses 선택 → [실행] → 실행 로그 확인
 */
function removeTestResponses() { return cleanTestResponses_(false); }

function cleanTestResponses_(dry) {
  dry = dry === true;
  var ss = ss_();
  var out = { dry: dry, backup: '', sessions: {}, removed: {}, kept: {}, filled: {}, testDevices: 0 };
  if (!dry) {
    var stamp = Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd HH:mm:ss');
    out.backup = ss.copy(ss.getName() + ' (백업 ' + stamp + ')').getUrl();
    Logger.log('💾 백업 사본: ' + out.backup);
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var T = {};
    dataSheets_().forEach(function (x) { T[x[0]] = mt_read_(ss, x[0], x[1], dry); });
    var S = T[SHEET.SESS], R = T[SHEET.RESP], L = T[SHEET.LONG], W = T[SHEET.RAW], V = T[SHEET.VISITS];

    // ---- 1) 지울 세션: IsTest = TRUE 또는 연구진 점검용 이름 ----
    var bad = {};
    [S, R, L].forEach(function (t) {
      t.rows.forEach(function (r) {
        if (isTrue_(mt_get_(t, r, 'IsTest')) || isTestName_(mt_get_(t, r, 'EvaluatorName'))) bad[String(mt_get_(t, r, 'SessionId'))] = 1;
      });
    });
    W.rows.forEach(function (r) { if (isTrue_(mt_get_(W, r, 'IsTest'))) bad[String(mt_get_(W, r, 'SessionId'))] = 1; });
    delete bad[''];

    // ---- 2) 테스트 기기 · 지울 방문 ----
    var devBad = {}, devGood = {}, visitBad = {};
    S.rows.forEach(function (r) {
      var dev = String(mt_get_(S, r, 'DeviceId')), vis = String(mt_get_(S, r, 'VisitId'));
      if (bad[String(mt_get_(S, r, 'SessionId'))] === 1) {
        if (dev) devBad[dev] = 1;
        if (vis) visitBad[vis] = 1;
        var who = String(mt_get_(S, r, 'EvaluatorName')) + (isTrue_(mt_get_(S, r, 'IsTest')) ? ' (IsTest)' : '') + ' · ' + String(mt_get_(S, r, 'EvaluatorCode'));
        out.sessions[who] = (out.sessions[who] || 0) + 1;
      } else if (dev) devGood[dev] = 1;
    });
    var testDev = {};
    testDeviceList_().forEach(function (d) { if (devGood[d] !== 1) testDev[d] = 1; });
    Object.keys(devBad).forEach(function (d) { if (devGood[d] !== 1) testDev[d] = 1; });
    out.testDevices = Object.keys(testDev).length;

    var del = {};
    [S, R, L, W].forEach(function (t) {
      del[t.name] = t.rows.map(function (r) {
        return bad[String(mt_get_(t, r, 'SessionId'))] === 1 || (t !== S && isTrue_(mt_get_(t, r, 'IsTest')));
      });
    });
    del[V.name] = V.rows.map(function (r) {
      return isTrue_(mt_get_(V, r, 'IsTest')) || visitBad[String(mt_get_(V, r, 'VisitId'))] === 1 || testDev[String(mt_get_(V, r, 'DeviceId'))] === 1;
    });
    [S, R, L, W, V].forEach(function (t) {
      var n = del[t.name].filter(function (x) { return x; }).length;
      out.removed[t.name] = n;
      out.kept[t.name] = t.rows.length - n;
      t.keep = t.rows.filter(function (r, i) { return !del[t.name][i]; });
    });

    // ---- 3) 빈 SetId · UiLang 채우기 (남는 행만; RawJSON 원문 → DataVersion 순) ----
    var info = mt_rawInfo_(W, bad);
    var sessSet = {}, visitSet = {}, appSet = {};
    var fills = {};   // 시트 이름 → { 컬럼 이름: 채운 칸 수 }
    var fill = function (t, r, col, val) {
      if (!t.map[col] || val === '' || val === null || val === undefined) return;
      var cur = r[t.map[col] - 1];
      if (!(cur === '' || cur === null || cur === undefined)) return;
      r[t.map[col] - 1] = val;
      (fills[t.name] = fills[t.name] || {})[col] = (fills[t.name][col] || 0) + 1;
    };
    S.keep.forEach(function (r) {
      var sid = String(mt_get_(S, r, 'SessionId')), I = info[sid] || {};
      fill(S, r, 'SetId', I.set || setFromDataVersion_(mt_get_(S, r, 'DataVersion')));
      fill(S, r, 'UiLang', I.lang || '');
      fill(S, r, 'UiLangStart', I.start || '');
      fill(S, r, 'UiLangs', I.langs || '');
      fill(S, r, 'UiLangSwitches', I.sw === undefined ? '' : I.sw);
      var set = setId_(mt_get_(S, r, 'SetId'));
      if (!set) return;
      sessSet[sid] = set;
      var vis = String(mt_get_(S, r, 'VisitId')), app = String(mt_get_(S, r, 'AppVersion'));
      if (vis) visitSet[vis] = set;
      if (app) { appSet[app] = appSet[app] || {}; appSet[app][set] = (appSet[app][set] || 0) + 1; }
    });
    R.keep.forEach(function (r) {
      var sid = String(mt_get_(R, r, 'SessionId')), I = info[sid] || {};
      var c = (I.cases || {})[String(mt_get_(R, r, 'CaseKey'))] || {};
      fill(R, r, 'SetId', sessSet[sid] || I.set || setFromDataVersion_(mt_get_(R, r, 'DataVersion')));
      fill(R, r, 'UiLang', c.lang || '');
      fill(R, r, 'UiLangs', c.langs || '');
      if (!sessSet[sid] && setId_(mt_get_(R, r, 'SetId'))) sessSet[sid] = setId_(mt_get_(R, r, 'SetId'));
    });
    L.keep.forEach(function (r) {
      var sid = String(mt_get_(L, r, 'SessionId')), I = info[sid] || {};
      var c = (I.cases || {})[String(mt_get_(L, r, 'CaseKey'))] || {};
      fill(L, r, 'SetId', sessSet[sid] || I.set || '');
      fill(L, r, 'UiLang', (c.steps || {})[String(mt_get_(L, r, 'Phase')).toUpperCase()] || c.lang || '');
    });
    // Visits: 그 방문에서 시작한 세션의 세트 → 없으면 같은 AppVersion 의 세션들이 모두 한 세트일 때 그 세트
    V.keep.forEach(function (r) {
      var set = visitSet[String(mt_get_(V, r, 'VisitId'))] || '';
      if (!set) {
        var a = appSet[String(mt_get_(V, r, 'AppVersion'))], ks = a ? Object.keys(a) : [];
        if (ks.length === 1) set = ks[0];
      }
      fill(V, r, 'SetId', set);
    });
    out.filled = fills;

    // ---- 4) 기록 ----
    if (!dry) {
      [S, R, L, W, V].forEach(function (t) {
        mt_deleteRows_(t.sh, del[t.name]);
        var cols = fills[t.name] || {};
        Object.keys(cols).forEach(function (col) {
          if (!t.keep.length) return;
          var c = t.map[col];
          t.sh.getRange(2, c, t.keep.length, 1).setValues(t.keep.map(function (r) { return [cell_(r[c - 1])]; }));
        });
      });
      var devs = Object.keys(testDev);
      PropertiesService.getScriptProperties().setProperty('TEST_DEVICES', devs.slice(Math.max(devs.length - 200, 0)).join(','));
      SpreadsheetApp.flush();
    }
  } finally {
    try { lock.releaseLock(); } catch (eRel) {}
  }

  var names = Object.keys(out.sessions).sort();
  Logger.log((dry ? '🔎 미리 보기 (바꾼 것 없음)' : '🗑️ 삭제 완료') + ' — 지우는 세션: ' +
    (names.length ? names.map(function (k) { return k + ' ' + out.sessions[k] + '개'; }).join(' / ') : '없음'));
  Logger.log('   지우는 행: ' + mt_counts_(out.removed) + ' · 테스트 기기 ' + out.testDevices + '대');
  Logger.log('   남는 행: ' + mt_counts_(out.kept));
  Logger.log('   채우는 빈칸: ' + (Object.keys(out.filled).length ? Object.keys(out.filled).map(function (n) { return n + ' ' + mt_counts_(out.filled[n]); }).join(' / ') : '없음'));
  if (!dry) {
    try { buildSummary(false); } catch (eSum) { Logger.log('⚠️ 요약 시트 갱신 실패(다음 응답 후 자동 갱신): ' + eSum); }
    Logger.log('✅ 끝. 백업은 위 링크에 있습니다.');
  }
  return out;
}

function mt_counts_(o) { return Object.keys(o).map(function (k) { return k + ' ' + o[k]; }).join(', ') || '0'; }

/** 시트 전체를 한 번 읽는다. dry = true 면 헤더도 추가하지 않는다(없는 시트는 빈 표). */
function mt_read_(ss, name, headers, dry) {
  var sh = dry ? ss.getSheetByName(name) : sheet_(ss, name, headers);
  var t = { name: name, sh: sh, map: {}, rows: [], keep: [] };
  if (!sh) return t;
  var lr = sh.getLastRow(), lc = sh.getLastColumn();
  if (lr < 1 || lc < 1) return t;
  var v = sh.getRange(1, 1, lr, lc).getValues();
  v[0].forEach(function (h, i) { if (h !== '' && !t.map[String(h)]) t.map[String(h)] = i + 1; });
  t.rows = v.slice(1);
  return t;
}

function mt_get_(t, r, col) {
  var c = t.map[col];
  var v = c ? r[c - 1] : '';
  return (v === null || v === undefined) ? '' : v;
}

/** 표시된 자료 행(0 = 시트 2행)을 아래에서부터 연속 구간 단위로 지운다. 지운 행 수를 돌려준다. */
function mt_deleteRows_(sh, del) {
  var total = del.filter(function (x) { return x; }).length;
  if (!sh || !total) return 0;
  // 고정된 헤더 행 아래에 행이 하나는 남아 있어야 한다
  var spare = sh.getMaxRows() - 1 - total;
  if (spare < 1) sh.insertRowsAfter(sh.getMaxRows(), 1 - spare);
  for (var i = del.length - 1; i >= 0; i--) {
    if (!del[i]) continue;
    var j = i;
    while (j > 0 && del[j - 1]) j--;
    sh.deleteRows(j + 2, i - j + 1);
    i = j;
  }
  return total;
}

/**
 * RawJSON 원문에서 남는 세션의 set_id · ui_lang 을 읽는다 (백엔드가 시트에 적는 규칙과 같게):
 *   { set, lang, start, langs, sw, cases: { CaseKey: { at, lang, langs, steps: { P1: 'en' } } } }
 * 원문이 잘려 JSON 으로 읽을 수 없으면 set_id 만 찾는다.
 */
function mt_rawInfo_(W, bad) {
  var info = {};
  W.rows.forEach(function (r) {
    var sid = String(mt_get_(W, r, 'SessionId'));
    if (!sid || bad[sid] === 1) return;
    var txt = String(mt_get_(W, r, 'Payload'));
    if (!txt) return;
    var I = info[sid] = info[sid] || { set: '', lang: '', start: '', langs: '', cases: {} };
    var p = null;
    try { p = JSON.parse(txt); } catch (eJ) { p = null; }
    if (!p || typeof p !== 'object') {
      var m = /"set_id":"([^"]*)"/.exec(txt);
      if (m && setId_(m[1])) I.set = setId_(m[1]);
      return;
    }
    if (setId_(p.set_id)) I.set = setId_(p.set_id);
    if (uiLang_(p.ui_lang)) I.lang = uiLang_(p.ui_lang);
    var s = p.session;
    if (s && typeof s === 'object') {
      if (uiLang_(s.ui_lang_start)) I.start = uiLang_(s.ui_lang_start);
      if (uiLangs_(s.ui_langs)) I.langs = uiLangs_(s.ui_langs);
      if (typeof s.ui_lang_switches === 'number') I.sw = s.ui_lang_switches;
    }
    var cs = p.action === 'case' ? [p['case']] : (p.action === 'finish' && Array.isArray(p.cases) ? p.cases : []);
    cs.forEach(function (c) {
      if (!c || !c.case_key) return;
      var at = String(c.completed_at || ''), prev = I.cases[c.case_key];
      if (prev && prev.at === at && p.action === 'finish') return;   // finish 에 다시 실린 같은 케이스는 시트에서도 다시 쓰지 않는다
      var steps = (c.metrics && c.metrics.steps) || {}, st = {};
      PHASE_KEYS.forEach(function (k) { if (steps[k] && uiLang_(steps[k].ui_lang)) st[k.toUpperCase()] = uiLang_(steps[k].ui_lang); });
      I.cases[c.case_key] = { at: at, lang: uiLang_(p.ui_lang), langs: uiLangs_(c.ui_langs), steps: st };
    });
  });
  return info;
}
