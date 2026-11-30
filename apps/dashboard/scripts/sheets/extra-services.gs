/** TEMPLATE (no secrets) - deployed copy: Desktop/NoLimits-ExtraServices.gs. Wall cards -> /live (Follow-Up sheet). */
var NLX_URL = "https://YOUR-DASHBOARD.vercel.app";
var NLX_SECRET = "SET-ME"; // = INGEST_SECRET

// ── Which cards to read (Leaderboard tab, row ~190) ─────────────────────────────────────────────
// Every card has a title cell ("Extra Services" or "Site Inspection"), the person's name below it,
// "Today's  n / target" and "Monthly  n", then a "Job number | Sales Rep" header with one row per job.
// The script finds them all BY THESE LABELS, so moving a card or adding a person needs no code change.
var NLX_TZ = "Australia/Sydney";
var NLX_BOARD_TAB = "Leaderboard";
var NLX_BOARD_GID = 1760907362;
var NLX_SCAN_FROM = 100;        // the cards live below this row
var NLX_MAXROWS = 20;           // job rows read under each card's header
var NLX_TARGET = 8;             // fallback target if a card's "/ n" can't be read

function nlxBoard_() {
  var ss = SpreadsheetApp.getActive();
  var s = ss.getSheetByName(NLX_BOARD_TAB);
  if (s) return s;
  var all = ss.getSheets();
  for (var i = 0; i < all.length; i++) if (all[i].getSheetId() === NLX_BOARD_GID) return all[i];
  return null;
}

function nlxNorm_(v) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim().toLowerCase(); }

function nlxReadGrid_(board) {
  var lastRow = board.getLastRow(), lastCol = board.getLastColumn();
  var rows = Math.min(lastRow, 400) - NLX_SCAN_FROM + 1;
  if (rows < 1 || lastCol < 1) return { rows: [], top: NLX_SCAN_FROM };
  return { rows: board.getRange(NLX_SCAN_FROM, 1, rows, lastCol).getDisplayValues(), top: NLX_SCAN_FROM };
}

function nlxFindAll_(grid, needle) {
  var out = [];
  for (var r = 0; r < grid.rows.length; r++)
    for (var c = 0; c < grid.rows[r].length; c++)
      if (nlxNorm_(grid.rows[r][c]).indexOf(needle) >= 0) out.push({ row: grid.top + r, col: c + 1 });
  return out;
}

function nlxCell_(grid, row, col) {
  var r = grid.rows[row - grid.top];
  return r ? String(r[col - 1] == null ? "" : r[col - 1]).trim() : "";
}

/** Numbers in a block of cells: "6", "/ 8", "6 / 8" -> [6, 8]. */
function nlxNums_(grid, r1, r2, c1, c2) {
  var nums = [];
  for (var r = r1; r <= r2; r++) for (var c = c1; c <= c2; c++) {
    var s = nlxCell_(grid, r, c), m;
    if ((m = s.match(/^(\d+)\s*(?:\/\s*(\d+))?$/))) { nums.push(parseInt(m[1], 10)); if (m[2]) nums.push(parseInt(m[2], 10)); }
    else if ((m = s.match(/^\/\s*(\d+)$/))) nums.push(parseInt(m[1], 10));
  }
  return nums;
}

/** Every card: { kind: "extra"|"inspector", name, today, target, month, jobs[] }. */
function nlxCards_(grid) {
  var titles = nlxFindAll_(grid, "extra services").map(function (t) { t.kind = "extra"; return t; })
    .concat(nlxFindAll_(grid, "site inspection").map(function (t) { t.kind = "inspector"; return t; }));
  titles.sort(function (a, b) { return a.row - b.row || a.col - b.col; });
  var jobs = nlxFindAll_(grid, "job number"), reps = nlxFindAll_(grid, "sales rep"), mons = nlxFindAll_(grid, "monthly");
  var cards = [];
  titles.forEach(function (t, k) {
    // stay inside this card: stop at the next title on the same row
    var nextCol = 1e9;
    titles.forEach(function (o) { if (o.row === t.row && o.col > t.col && o.col < nextCol) nextCol = o.col; });
    var h = null;
    jobs.forEach(function (j) { if (j.row > t.row && j.row <= t.row + 25 && j.col >= t.col - 1 && j.col < nextCol && (!h || j.col < h.col)) h = j; });
    if (!h) return;
    var rp = null;
    reps.forEach(function (r) { if (r.row === h.row && r.col > h.col && r.col < nextCol && (!rp || r.col < rp.col)) rp = r; });
    if (!rp) return;
    var mon = null;
    mons.forEach(function (m) { if (m.row > t.row && m.row < h.row && m.col > h.col && m.col < nextCol && (!mon || m.col < mon.col)) mon = m; });
    var name = "";
    for (var r = t.row + 1; r < h.row && !name; r++) { var v = nlxCell_(grid, r, t.col); if (v && !/today/i.test(v)) name = v; }
    var left = nlxNums_(grid, t.row + 1, h.row - 1, h.col, (mon ? mon.col : rp.col) - 1);
    var right = mon ? nlxNums_(grid, mon.row + 1, h.row - 1, mon.col, rp.col) : [];
    var list = [];
    for (var e = h.row + 1; e <= h.row + NLX_MAXROWS; e++) {
      var code = nlxCell_(grid, e, h.col), forRep = nlxCell_(grid, e, rp.col);
      if (code && forRep) list.push({ code: code, forRep: forRep });
    }
    cards.push({
      kind: t.kind, name: name || "?", jobs: list,
      today: left.length > 0 ? left[0] : null, target: left.length > 1 ? left[1] : NLX_TARGET,
      month: right.length > 0 ? right[0] : null, at: "r" + t.row + "c" + t.col,
    });
  });
  return cards;
}

function nlxPost_(path, body) {
  var res, code;
  for (var attempt = 1; attempt <= 3; attempt++) {
    res = UrlFetchApp.fetch(NLX_URL.replace(/\/$/, "") + path, {
      method: "post", contentType: "application/json", headers: { Authorization: "Bearer " + NLX_SECRET },
      payload: JSON.stringify(body), muteHttpExceptions: true,
    });
    code = res.getResponseCode();
    if (code < 300) return res.getContentText();
    if (code < 500) break;
    Utilities.sleep(3000);
  }
  throw new Error(path + " failed " + code + ": " + res.getContentText());
}

/** Reads every card and pushes: Extra Services -> /api/ingest/extra-services, Site Inspection -> /api/ingest/inspectors. */
function nlxPush() {
  var board = nlxBoard_();
  if (!board) throw new Error('Tab "' + NLX_BOARD_TAB + '" not found.');
  var cards = nlxCards_(nlxReadGrid_(board));
  var asOf = Utilities.formatDate(new Date(), NLX_TZ, "yyyy-MM-dd");
  cards.forEach(function (c) {
    Logger.log(c.kind + " " + c.name + " @" + c.at + ": today " + c.today + "/" + c.target + ", month " + c.month + ", jobs " + JSON.stringify(c.jobs));
  });
  var out = [];
  cards.filter(function (c) { return c.kind === "extra"; }).forEach(function (c) {
    out.push(nlxPost_("/api/ingest/extra-services", {
      name: c.name, today: c.today, target: c.target, monthCount: c.month == null ? 0 : c.month, jobs: c.jobs, asOfDate: asOf,
    }));
  });
  var insp = cards.filter(function (c) { return c.kind === "inspector"; });
  if (insp.length) {
    out.push(nlxPost_("/api/ingest/inspectors", {
      asOfDate: asOf,
      rows: insp.map(function (c) { return { name: c.name, today: c.today, target: c.target, monthCount: c.month == null ? 0 : c.month, jobs: c.jobs }; }),
    }));
  }
  if (!cards.length) Logger.log("No cards found - check the titles 'Extra Services' / 'Site Inspection' are still on the Leaderboard tab.");
  return out.join(" | ");
}

/** Any edit on the Leaderboard tab around the cards -> push now (the 1-minute timer is the backstop). */
function nlxOnEdit(e) {
  if (!e || !e.range || e.range.getSheet().getName() !== NLX_BOARD_TAB) return;
  if (e.range.getLastRow() < NLX_SCAN_FROM) return;
  nlxPush();
}

/** RUN THIS ONE. Removes this script's triggers AND the old site-inspection script's triggers (so the two
 *  can't overwrite each other), installs edit + every-minute triggers, and pushes now. Safe to re-run. */
function nlxStart() {
  var remove = { nlxOnEdit: 1, nlxPush: 1, nlOnInspectionEdit: 1, nlPushInspections: 1, onInspectionEdit: 1, pushInspections: 1 };
  ScriptApp.getProjectTriggers().forEach(function (t) { if (remove[t.getHandlerFunction()]) ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("nlxOnEdit").forSpreadsheet(SpreadsheetApp.getActive()).onEdit().create();
  ScriptApp.newTrigger("nlxPush").timeBased().everyMinutes(1).create();
  return nlxPush();
}
