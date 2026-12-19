export const APPS_SCRIPT_BACKEND_CODE = `/*******************************************************
 * SUJAN GARMENTS PRICE LIST - GOOGLE APPS SCRIPT (v5)
 *
 * নতুন যেকোনো Google Sheet-এ ব্যবহারের নিয়ম (মাত্র ৩ ধাপ):
 *  ১. Extensions → Apps Script খুলে এই পুরো কোডটি পেস্ট করে Save করুন।
 *  ২. উপরের ফাংশন লিস্ট থেকে "setupSheet" সিলেক্ট করে Run চাপুন।
 *     (এতে "Products" হেডার ও "AppSettings" ট্যাব অটো তৈরি ও আপগ্রেড হবে!)
 *  ৩. Deploy → Manage deployments → Edit → New version → Deploy
 *     (নতুন শিটে: Deploy → New deployment → Web app → Execute as: Me →
 *     Who has access: Anyone → Deploy → প্রাপ্ত URL অ্যাপে বসান।)
 *
 * রিয়েল-টাইম ফিচার (v5):
 *  - যেকোনো ডিভাইস থেকে সেটিংসে পিন, রঙ (theme), দোকানের নাম, ঠিকানা, মোবাইল,
 *    অ্যাপের নাম বা Apps Script লিংক বদলালে সরাসরি Google Sheet + GitHub-এর মূল
 *    ফাইল (docs/store-config.json) অটো আপডেট হয়ে সবার ফোনে সাথে সাথে পরিবর্তন হবে!
 *  - GitHub Token কখনোই শিটে, ব্রাউজারে বা GitHub-এ থাকে না — শুধু Apps Script-এর
 *    প্রাইভেট PropertiesService-এ নিরাপদ থাকে।
 *  - সার্ভারে কখনো প্লেইনটেক্সট পিন ফেরত পাঠানো হয় না (শুধু salted SHA-256 hash)।
 *  - রিকভারি পিন কখনো Google Sheet-এ থাকে না (শুধু হ্যাশ কোডের ভেতর নিরাপদ)।
 *
 * Products শিটের কলাম অনুযায়ী:
 *  A = menu | B = item_name | C = category | D = size | E = dozen_price
 *  F = piece_price | G = note | H = image | I = stock | J = id | K = updated_at
 *  (নোট: id ও updated_at ফাঁকা রাখলেই অ্যাপ/স্ক্রিপ্ট নিজেই অটো বসিয়ে দেবে!)
 *******************************************************/

var SCRIPT_VERSION = 5;
var DEFAULT_PIN_SALT = "sg_pin_v1:";
var DEFAULT_PIN_HASH = "314c6d9a2a23155e0fdaf7ad7d26c7a01e80d6bc02baa2c6ce3dc1ee7e6b7beb";
var RECOVERY_SALT = "sg_rec_v1:";
var RECOVERY_HASH = "390c7772c63efb068de462cd811af5938a9e18db9977f15e10ce3e62d1f88ae4";
var CONFIG_PROP_KEY = "APP_CONFIG_JSON";
var FINGERPRINT_PROP_KEY = "APP_SETTINGS_FP";
var GH_REPO_PROP = "GITHUB_REPO";
var GH_BRANCH_PROP = "GITHUB_BRANCH";
var GH_TOKEN_PROP = "GITHUB_TOKEN";
var GH_PENDING_PUSH_PROP = "GITHUB_PENDING_PUSH";
var TOKEN_SAVED_MARKER = "SAVED_SECURELY";
var PRODUCTS_SHEET_NAME = "Products";
var SETTINGS_SHEET_NAME = "AppSettings";

var PRODUCT_HEADERS = [
  "menu",
  "item_name",
  "category",
  "size",
  "dozen_price",
  "piece_price",
  "note",
  "image",
  "stock",
  "id",
  "updated_at"
];

var DEFAULT_SETTINGS_ROWS = [
  ["shopName", "সুজন গার্মেন্টস", "অ্যাপের উপরের শিরোনামে দেখাবে"],
  ["shopOwner", "পরিচালনায়ঃ সুজন | মোবাইল: 019122-88470", "মেমো ও ইনভয়েসে দেখাবে"],
  ["shopAddress", "বাগানবাড়ি রোড, ভৈরব বাজার", "দোকানের ঠিকানা"],
  ["autoRefreshSeconds", "15", "অটো সিঙ্ক সময় (সেকেন্ডে)"],
  ["adminPin", "", "অ্যাডমিন পিন (এখানে বদলালেই সব ফোনে পুরোনো পিন সাথে সাথে বন্ধ হয়ে যাবে)"],
  ["themePrimary", "", "মূল রঙ (যেমন: #2563eb বা ফাঁকা = ডিফল্ট রোজ)"],
  ["themeHeaderBg", "", "উপরের হেডার রঙ (যেমন: #1d4ed8)"],
  ["themeBottomNavBg", "", "নিচের মেনু বারের রঙ (যেমন: #1e40af)"],
  ["themePageBg", "", "পেজের ব্যাকগ্রাউন্ড রঙ (যেমন: #f2f6fb)"],
  ["themeTableHeaderBg", "", "টেবিল হেডারের রঙ (যেমন: #e8f0fe)"],
  ["pwaAppName", "", "ইনস্টল করা অ্যাপের পূর্ণ নাম"],
  ["pwaShortName", "", "ফোনের হোমস্ক্রিন শর্ট নাম (সর্বোচ্চ ১৪ অক্ষর)"],
  ["pwaIconBg", "", "অ্যাপ আইকনের ব্যাকগ্রাউন্ড রঙ (যেমন: #e11d48)"],
  ["appsScriptUrl", "", "বর্তমান Apps Script /exec লিংক (/dev নয় — সব ফোনে অটো যাবে)"],
  ["githubRepo", "", "GitHub Repo (যেমন: username/repo-name — .github.io লিংক দিলেও অটো ঠিক হবে)"],
  ["githubBranch", "main", "GitHub Branch (সাধারণত main)"],
  ["githubToken", "", "এখানে Token পেস্ট করলেই গোপনে সেভ হয়ে ঘরটি অটো SAVED_SECURELY হবে ও GitHub-এ Push হবে!"],
  ["updatedAt", "", "স্বয়ংক্রিয় আপডেট সময় (হাতে পরিবর্তন করার দরকার নেই)"],
  ["securityNote", "RECOVERY_HIDDEN", "রিকভারি পিন ও আসল GitHub Token কখনো শিটে বা GitHub-এ রাখা হয় না"]
];

function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu("সুজন গার্মেন্টস")
      .addItem("১. GitHub Repo ও Token সেটআপ করুন", "setupGitHubSyncFromSheet")
      .addItem("২. এখনই GitHub-এ Push করুন", "pushSettingsToGitHubNow")
      .addItem("৩. GitHub Sync স্ট্যাটাস দেখুন", "showGitHubSyncStatus")
      .addSeparator()
      .addItem("৪. শিট অটো রেডি / আপগ্রেড করুন (setupSheet)", "setupSheet")
      .addToUi();
  } catch (err) {}
}

/**
 * GOOGLE SHEET 1-CLICK: Save GitHub Repo/Branch/Token privately inside PropertiesService
 * (Token is NEVER written into any Sheet cell or GitHub commit) and run a test push!
 */
function setupGitHubSyncFromSheet() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();
  var currentRepo = String(props.getProperty(GH_REPO_PROP) || "").trim();
  var currentBranch = String(props.getProperty(GH_BRANCH_PROP) || "main").trim() || "main";

  var repoResp = ui.prompt(
    "GitHub Repo সেটআপ (ধাপ ১/৩)",
    "আপনার GitHub রিপোজিটরি লিখুন (যেমন: username/repo-name):" + (currentRepo ? "\\nবর্তমান: " + currentRepo : ""),
    ui.ButtonSet.OK_CANCEL
  );
  if (repoResp.getSelectedButton() !== ui.Button.OK) return;
  var cleanRepo = cleanRepo_(repoResp.getResponseText() || currentRepo);
  if (!/^[^/\\s]+\\/[^/\\s]+$/.test(cleanRepo)) {
    ui.alert("সঠিক GitHub রিপোজিটরি নাম দিন (যেমন: username/repo-name)।");
    return;
  }

  var branchResp = ui.prompt(
    "GitHub Branch (ধাপ ২/৩)",
    "ব্রাঞ্চের নাম লিখুন (ফাঁকা রাখলে " + currentBranch + " ব্যবহার হবে):",
    ui.ButtonSet.OK_CANCEL
  );
  if (branchResp.getSelectedButton() !== ui.Button.OK) return;
  var cleanBranch = String(branchResp.getResponseText() || "").trim() || currentBranch;

  var tokenResp = ui.prompt(
    "GitHub Personal Access Token (ধাপ ৩/৩)",
    "Fine-grained Token (Contents: Read & Write) পেস্ট করুন।\\nনিরাপত্তার জন্য এটি শিটে রাখা হয় না — শুধু গোপন Apps Script সেটিংসে সেভ হয়:",
    ui.ButtonSet.OK_CANCEL
  );
  if (tokenResp.getSelectedButton() !== ui.Button.OK) return;
  var cleanToken = String(tokenResp.getResponseText() || "").trim();
  if (cleanToken.length < 10) {
    ui.alert("সঠিক GitHub Personal Access Token দিন।");
    return;
  }

  props.setProperty(GH_REPO_PROP, cleanRepo);
  props.setProperty(GH_BRANCH_PROP, cleanBranch);
  props.setProperty(GH_TOKEN_PROP, cleanToken);

  pushSettingsToGitHubNow();
}

/**
 * GOOGLE SHEET 1-CLICK: Push current AppSettings (shop name, theme, brand, PIN hash & Web App URL)
 * directly to GitHub docs/store-config.json!
 */
function pushSettingsToGitHubNow() {
  var ui = null;
  try { ui = SpreadsheetApp.getUi(); } catch (err) {}

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSettingsSheet_(ss);
  try {
    var preMap = readSettingsMap_(ss);
    absorbGitHubCellsFromSheet_(ss, preMap);
  } catch (err) {}

  var bridge = getGitHubBridgeInfo_();
  if (!bridge.configured) {
    var msg = "আগে AppSettings ট্যাবে githubRepo, githubBranch ও githubToken বসান (বা মেনু থেকে ১. GitHub Repo ও Token সেটআপ করুন চাপুন)।";
    if (ui) ui.alert(msg);
    return { ok: false, message: msg };
  }

  var nowTs = Date.now();
  try { writeSettingsKey_(ss, "updatedAt", String(nowTs)); } catch (err) {}

  var liveCfg = readAppConfig_(ss);
  liveCfg.updatedAt = nowTs;
  if (!isAllowedScriptUrl_(liveCfg.appsScriptUrl)) {
    try {
      var svcUrl = String(ScriptApp.getService().getUrl() || "").trim();
      if (isAllowedScriptUrl_(svcUrl)) {
        liveCfg.appsScriptUrl = svcUrl;
        writeSettingsKey_(ss, "appsScriptUrl", svcUrl);
      }
    } catch (err) {}
  }

  var res = pushConfigToGitHubFromServer_(
    liveCfg,
    "Push AppSettings & PIN directly from Google Sheet"
  );
  if (res.ok) {
    try { PropertiesService.getScriptProperties().deleteProperty(GH_PENDING_PUSH_PROP); } catch (err) {}
    var okMsg =
      "সফল! GitHub-এ আপডেট হয়েছে (" + bridge.repo + ")।\\n\\n" +
      "আপডেট ফাইল: " + (res.files || []).join(", ") + "\\n" +
      (liveCfg.appsScriptUrl ? "সক্রিয় Web App URL: " + liveCfg.appsScriptUrl + "\\n\\n" : "\\n") +
      "৩০–৬০ সেকেন্ডের মধ্যে সবার ওয়েবসাইট ও মোবাইলে নতুন সেটিংস/পিন চালু হয়ে যাবে!";
    if (ui) ui.alert(okMsg);
    return res;
  } else {
    var failMsg = "GitHub-এ Push করা যায়নি: " + (res.message || "অজানা ত্রুটি");
    if (ui) ui.alert(failMsg);
    return res;
  }
}

function showGitHubSyncStatus() {
  var ui = SpreadsheetApp.getUi();
  var bridge = getGitHubBridgeInfo_();
  var displayUrl = "";
  try {
    var sheetMap = readSettingsMap_(SpreadsheetApp.getActiveSpreadsheet());
    if (isAllowedScriptUrl_(sheetMap.appsScriptUrl)) {
      displayUrl = String(sheetMap.appsScriptUrl).trim();
    } else {
      var svcUrl = String(ScriptApp.getService().getUrl() || "").trim();
      if (isAllowedScriptUrl_(svcUrl)) displayUrl = svcUrl;
    }
  } catch (err) {}
  if (bridge.configured) {
    ui.alert(
      "✅ GitHub Auto-Sync চালু আছে!\\n\\n" +
      "Repo: " + bridge.repo + "\\n" +
      "Branch: " + bridge.branch + "\\n" +
      (displayUrl ? "Web App URL (/exec): " + displayUrl + "\\n" : "Web App URL: Deploy → Web App থেকে /exec লিংকটি AppSettings-এর appsScriptUrl ঘরে বসান\\n") +
      "Token: গোপনে Apps Script-এ সুরক্ষিত (শিটে রাখা হয়নি)।"
    );
  } else {
    ui.alert(
      "⚠️ GitHub Auto-Sync এখনো চালু হয়নি।\\n\\n" +
      "AppSettings ট্যাবে githubRepo ও githubToken পেস্ট করুন অথবা মেনু থেকে ১. GitHub Repo ও Token সেটআপ করুন চাপুন।"
    );
  }
}

/**
 * SIMPLE TRIGGER: Instantly moves pasted githubToken from the Sheet cell into private
 * PropertiesService, replaces the cell with "SAVED_SECURELY", and queues an automatic
 * push to GitHub on the very next Web App poll (usually within 15 seconds)!
 */
function onEdit(e) {
  try {
    if (!e || !e.range) return;
    var sheet = e.range.getSheet();
    if (!sheet || sheet.getName() !== SETTINGS_SHEET_NAME) return;
    var ss = sheet.getParent();
    var sheetMap = readSettingsMap_(ss);
    absorbGitHubCellsFromSheet_(ss, sheetMap);
    PropertiesService.getScriptProperties().setProperty(GH_PENDING_PUSH_PROP, "1");
  } catch (err) {}
}

/**
 * Reads githubRepo / githubBranch / githubToken cells from AppSettings.
 * Plaintext token is IMMEDIATELY wiped from the Sheet and stored ONLY in private PropertiesService!
 */
function absorbGitHubCellsFromSheet_(spreadsheet, sheetMap) {
  var props = PropertiesService.getScriptProperties();
  var changed = false;

  if (Object.prototype.hasOwnProperty.call(sheetMap, "githubRepo")) {
    var origRepo = String(sheetMap.githubRepo || "").trim();
    var rawRepo = cleanRepo_(origRepo);
    var curRepo = cleanRepo_(props.getProperty(GH_REPO_PROP) || "");
    if (rawRepo && /^[^/\\s]+\\/[^/\\s]+$/.test(rawRepo)) {
      if (rawRepo !== curRepo) {
        props.setProperty(GH_REPO_PROP, rawRepo);
        changed = true;
      }
      if (origRepo !== rawRepo) {
        try {
          writeSettingsKey_(spreadsheet, "githubRepo", rawRepo);
        } catch (err) {}
      }
    }
  }

  if (Object.prototype.hasOwnProperty.call(sheetMap, "githubBranch")) {
    var rawBranch = String(sheetMap.githubBranch || "").trim();
    var curBranch = String(props.getProperty(GH_BRANCH_PROP) || "main").trim() || "main";
    if (rawBranch && rawBranch !== curBranch) {
      props.setProperty(GH_BRANCH_PROP, rawBranch);
      changed = true;
    }
  }

  if (Object.prototype.hasOwnProperty.call(sheetMap, "githubToken")) {
    var rawToken = String(sheetMap.githubToken || "").trim();
    if (rawToken && rawToken !== TOKEN_SAVED_MARKER && rawToken.length >= 10) {
      props.setProperty(GH_TOKEN_PROP, rawToken);
      try {
        writeSettingsKey_(spreadsheet, "githubToken", TOKEN_SAVED_MARKER);
      } catch (err) {}
      changed = true;
    }
  }

  if (changed) {
    props.setProperty(GH_PENDING_PUSH_PROP, "1");
  }
  return changed;
}

/**
 * ONE-CLICK AUTO SETUP / UPGRADE:
 * Run once on any blank OR existing Google Sheet!
 * Creates Products header & adds any missing AppSettings rows safely.
 */
function setupSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var productsSheet = ensureProductsSheet_(ss);
  ensureSettingsSheet_(ss);

  try {
    ss.setActiveSheet(productsSheet);
    ss.moveActiveSheet(1);
  } catch (err) {}

  SpreadsheetApp.flush();

  try {
    SpreadsheetApp.getUi().alert(
      "অভিনন্দন! আপনার Google Sheet সফলভাবে রেডি/আপগ্রেড হয়েছে।\\n\\n" +
      "• Products ট্যাবে সব কলাম হেডার প্রস্তুত।\\n" +
      "• AppSettings ট্যাবে নাম, ঠিকানা, রঙ ও অ্যাডমিন পিন সেটিংস প্রস্তুত (রিকভারি পিন শিটে রাখা হয়নি)।\\n\\n" +
      "এখন Deploy → Manage deployments / New deployment → Web app → Who has access: Anyone দিয়ে URL অ্যাপে বসান।"
    );
  } catch (err) {}

  return "SUCCESS: Products & AppSettings tabs are ready!";
}

function setupNewSheet() {
  return setupSheet();
}

function ensureProductsSheet_(ss) {
  var sheet = ss.getSheetByName(PRODUCTS_SHEET_NAME);
  if (!sheet) {
    var first = ss.getSheets()[0];
    if (first && first.getLastRow() === 0 && first.getName() !== SETTINGS_SHEET_NAME) {
      first.setName(PRODUCTS_SHEET_NAME);
      sheet = first;
    } else {
      sheet = ss.insertSheet(PRODUCTS_SHEET_NAME);
    }
  }

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, PRODUCT_HEADERS.length).setValues([PRODUCT_HEADERS]);
    sheet.getRange(1, 1, 1, PRODUCT_HEADERS.length)
      .setBackground("#e11d48")
      .setFontColor("#ffffff")
      .setFontWeight("bold")
      .setHorizontalAlignment("center")
      .setVerticalAlignment("middle");
    sheet.setRowHeight(1, 32);
    sheet.setFrozenRows(1);

    var widths = [110, 140, 130, 95, 110, 110, 170, 210, 90, 125, 135];
    for (var i = 0; i < widths.length; i++) {
      sheet.setColumnWidth(i + 1, widths[i]);
    }
  }
  return sheet;
}

function ensureSettingsSheet_(ss) {
  var sheet = ss.getSheetByName(SETTINGS_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SETTINGS_SHEET_NAME);
  }

  if (sheet.getLastRow() === 0) {
    var rows = [["setting_key", "value", "note (নির্দেশনা)"]].concat(DEFAULT_SETTINGS_ROWS);
    sheet.getRange(1, 1, rows.length, 3).setValues(rows);
    sheet.getRange(1, 1, 1, 3)
      .setBackground("#0f172a")
      .setFontColor("#ffffff")
      .setFontWeight("bold");
    sheet.setRowHeight(1, 30);
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 175);
    sheet.setColumnWidth(2, 265);
    sheet.setColumnWidth(3, 410);
    sheet.getRange(2, 2, rows.length - 1, 1).setNumberFormat("@");
    return sheet;
  }

  // Upgrade existing AppSettings safely by appending any new missing keys
  var existingKeys = {};
  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    var vals = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < vals.length; i++) {
      var k = String(vals[i][0] || "").trim();
      if (k) existingKeys[k] = true;
    }
  }
  for (var j = 0; j < DEFAULT_SETTINGS_ROWS.length; j++) {
    var defRow = DEFAULT_SETTINGS_ROWS[j];
    if (!existingKeys[defRow[0]]) {
      var r = sheet.getLastRow() + 1;
      sheet.getRange(r, 1, 1, 3).setValues([defRow]);
      sheet.getRange(r, 2).setNumberFormat("@");
    }
  }
  return sheet;
}

function readSettingsMap_(ss) {
  var sheet = ss.getSheetByName(SETTINGS_SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 2) return {};
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
  var map = {};
  for (var i = 0; i < values.length; i++) {
    var k = String(values[i][0] || "").trim();
    if (k) {
      map[k] = String(values[i][1] !== undefined && values[i][1] !== null ? values[i][1] : "").trim();
    }
  }
  return map;
}

function writeSettingsKey_(ss, key, value) {
  var sheet = ensureSettingsSheet_(ss);
  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    var keys = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < keys.length; i++) {
      if (String(keys[i][0] || "").trim() === key) {
        var cell = sheet.getRange(i + 2, 2);
        cell.setNumberFormat("@");
        cell.setValue(String(value !== undefined && value !== null ? value : ""));
        return;
      }
    }
  }
  var newRow = sheet.getLastRow() + 1;
  sheet.getRange(newRow, 1).setValue(key);
  var valCell = sheet.getRange(newRow, 2);
  valCell.setNumberFormat("@");
  valCell.setValue(String(value !== undefined && value !== null ? value : ""));
}

function sha256Hex_(input) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(input), Utilities.Charset.UTF_8);
  var hex = "";
  for (var i = 0; i < bytes.length; i++) {
    var v = (bytes[i] + 256) % 256;
    hex += (v < 16 ? "0" : "") + v.toString(16);
  }
  return hex;
}

function normDigits_(s) {
  var bn = "০১২৩৪৫৬৭৮৯";
  var str = String(s || "").trim();
  var out = "";
  for (var i = 0; i < str.length; i++) {
    var ch = str.charAt(i);
    var idx = bn.indexOf(ch);
    out += idx >= 0 ? String(idx) : ch;
  }
  return out.replace(/\\s+/g, "");
}

function validHex_(s) {
  var t = String(s || "").trim().toLowerCase();
  return /^#[0-9a-f]{6}$/.test(t) ? t : "";
}

function readStoredPropsConfig_() {
  try {
    var raw = PropertiesService.getScriptProperties().getProperty(CONFIG_PROP_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (err) {
    return null;
  }
}

function getGitHubBridgeInfo_() {
  var props = PropertiesService.getScriptProperties();
  var storedRepo = String(props.getProperty(GH_REPO_PROP) || "").trim();
  var repo = cleanRepo_(storedRepo);
  if (repo && repo !== storedRepo && /^[^/\\s]+\\/[^/\\s]+$/.test(repo)) {
    try {
      props.setProperty(GH_REPO_PROP, repo);
      props.setProperty(GH_PENDING_PUSH_PROP, "1");
    } catch (err) {}
  }
  var branch = String(props.getProperty(GH_BRANCH_PROP) || "main").trim() || "main";
  var token = String(props.getProperty(GH_TOKEN_PROP) || "").trim();
  return {
    configured: Boolean(repo && /^[^/\\s]+\\/[^/\\s]+$/.test(repo) && token.length >= 10),
    repo: repo,
    branch: branch,
    token: token
  };
}

function cleanRepo_(raw) {
  var s = String(raw || "").trim();
  if (!s) return "";
  s = s.replace(/[?#].*$/, "").trim();
  s = s.replace(/^https?:\\/\\//i, "").replace(/^www\\./i, "");
  var ghPagesMatch = s.match(/^([^/\\s]+)\\.github\\.io\\/([^/\\s]+)/i);
  if (ghPagesMatch) {
    return ghPagesMatch[1] + "/" + ghPagesMatch[2].replace(/\\.git$/i, "");
  }
  s = s.replace(/^github\\.com\\//i, "").replace(/\\.git$/i, "").replace(/\\/+$/, "");
  var parts = s.split("/");
  var cleanParts = [];
  for (var i = 0; i < parts.length; i++) {
    if (parts[i]) cleanParts.push(parts[i]);
  }
  if (cleanParts.length >= 2) {
    return cleanParts[0] + "/" + cleanParts[1].replace(/\\.git$/i, "");
  }
  return s;
}

function isAllowedScriptUrl_(raw) {
  var u = String(raw || "").trim();
  if (!/^https:\\/\\/script\\.google(usercontent)?\\.com\\//i.test(u)) return false;
  if (/\\/dev(?:\\/|$|\\?)/i.test(u)) return false;
  return true;
}

function putGitHubFileFromServer_(bridge, filePath, contentText, commitMessage, skipIfMissing) {
  var apiUrl = "https://api.github.com/repos/" + bridge.repo + "/contents/" + filePath;
  var headers = {
    "Authorization": "Bearer " + bridge.token,
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28"
  };

  var sha = "";
  var getRes = UrlFetchApp.fetch(apiUrl + "?ref=" + encodeURIComponent(bridge.branch) + "&t=" + Date.now(), {
    method: "get",
    headers: headers,
    muteHttpExceptions: true
  });
  var getCode = getRes.getResponseCode();
  if (getCode === 200) {
    try {
      var info = JSON.parse(getRes.getContentText() || "{}");
      if (info && info.sha) sha = String(info.sha);
    } catch (err) {}
  } else if (getCode === 404) {
    if (skipIfMissing) return { updated: false, missing: true };
  } else if (getCode === 401 || getCode === 403) {
    return { updated: false, error: "GitHub Token সঠিক নয় বা Contents (Read & Write) অনুমতি নেই।" };
  } else {
    return { updated: false, error: "GitHub ফাইল যাচাই করা যায়নি (HTTP " + getCode + ")।" };
  }

  var b64 = Utilities.base64Encode(contentText, Utilities.Charset.UTF_8);
  var bodyObj = {
    message: commitMessage,
    content: b64,
    branch: bridge.branch
  };
  if (sha) bodyObj.sha = sha;

  var putRes = UrlFetchApp.fetch(apiUrl, {
    method: "put",
    contentType: "application/json",
    headers: headers,
    payload: JSON.stringify(bodyObj),
    muteHttpExceptions: true
  });
  var putCode = putRes.getResponseCode();
  if (putCode < 200 || putCode >= 300) {
    var ghErrMsg = "";
    try {
      var parsedErr = JSON.parse(putRes.getContentText() || "{}");
      if (parsedErr && parsedErr.message) ghErrMsg = String(parsedErr.message);
    } catch (err) {}
    if (putCode === 403 || putCode === 401) {
      return {
        updated: false,
        error:
          "GitHub Token-এ লেখার অনুমতি (Contents: Read and write) নেই! GitHub → Settings → Developer settings → Fine-grained tokens → Repository permissions → Contents = \\"Read and write\\" চালু করুন (Classic হলে \\"repo\\" টিক দিন)।\\n(HTTP " +
          putCode +
          (ghErrMsg ? ": " + ghErrMsg : "") +
          ")"
      };
    }
    return {
      updated: false,
      error: "GitHub-এ আপডেট করা যায়নি (HTTP " + putCode + (ghErrMsg ? ": " + ghErrMsg : "") + ")।"
    };
  }
  return { updated: true };
}

function pushConfigToGitHubFromServer_(appCfg, commitMessage) {
  var bridge = getGitHubBridgeInfo_();
  if (!bridge.configured) {
    return { ok: false, skipped: true, message: "GitHub Auto-Sync চালু নেই।" };
  }
  var fallbackScriptUrl = "";
  try {
    fallbackScriptUrl = String(appCfg.appsScriptUrl || "").trim();
    if (!isAllowedScriptUrl_(fallbackScriptUrl)) {
      var autoSvcUrl = String(ScriptApp.getService().getUrl() || "").trim();
      if (isAllowedScriptUrl_(autoSvcUrl)) fallbackScriptUrl = autoSvcUrl;
    }
  } catch (err) {}
  var payload = {
    mode: "apps_script",
    sheetUrl: "",
    sheetTabName: "",
    appsScriptUrl: isAllowedScriptUrl_(fallbackScriptUrl) ? fallbackScriptUrl : "",
    autoRefreshSeconds: typeof appCfg.autoRefreshSeconds === "number" ? appCfg.autoRefreshSeconds : 15,
    shopName: appCfg.shopName || "",
    shopOwner: appCfg.shopOwner || "",
    shopAddress: appCfg.shopAddress || "",
    configUpdatedAt: Number(appCfg.updatedAt) || Date.now()
  };
  if (appCfg.theme && typeof appCfg.theme === "object") {
    payload.theme = appCfg.theme;
  }
  if (appCfg.pwaBrand && typeof appCfg.pwaBrand === "object") {
    payload.pwaBrand = appCfg.pwaBrand;
  }
  if (appCfg.pinAuth && typeof appCfg.pinAuth === "object") {
    payload.pinAuth = appCfg.pinAuth;
  }

  var text = JSON.stringify(payload, null, 2) + "\\n";
  var msg = commitMessage || "Sync live store-config.json from Apps Script v5";
  var files = [];

  var docsRes = putGitHubFileFromServer_(bridge, "docs/store-config.json", text, msg, false);
  if (!docsRes.updated) {
    return { ok: false, message: docsRes.error || "docs/store-config.json আপডেট হয়নি।" };
  }
  files.push("docs/store-config.json");

  var pubRes = putGitHubFileFromServer_(bridge, "public/store-config.json", text, msg, true);
  if (pubRes.updated) files.push("public/store-config.json");

  return { ok: true, files: files };
}

function buildThemeFromMap_(sheetMap, storedTheme) {
  var out = {};
  var mapKeys = [
    ["themePrimary", "primary"],
    ["themeHeaderBg", "headerBg"],
    ["themeBottomNavBg", "bottomNavBg"],
    ["themePageBg", "pageBg"],
    ["themeTableHeaderBg", "tableHeaderBg"]
  ];
  var hasSheetThemeRow = false;
  for (var i = 0; i < mapKeys.length; i++) {
    var sk = mapKeys[i][0];
    var tk = mapKeys[i][1];
    if (Object.prototype.hasOwnProperty.call(sheetMap, sk)) {
      hasSheetThemeRow = true;
      var v = validHex_(sheetMap[sk]);
      if (v) out[tk] = v;
    }
  }
  if (!hasSheetThemeRow && storedTheme && typeof storedTheme === "object") {
    return storedTheme;
  }
  return Object.keys(out).length > 0 ? out : null;
}

function buildBrandFromMap_(sheetMap, storedBrand) {
  var out = {};
  var appName = String(sheetMap.pwaAppName || "").trim();
  var shortName = String(sheetMap.pwaShortName || "").trim();
  var iconBg = validHex_(sheetMap.pwaIconBg);
  var hasSheetBrandRow =
    Object.prototype.hasOwnProperty.call(sheetMap, "pwaAppName") ||
    Object.prototype.hasOwnProperty.call(sheetMap, "pwaShortName") ||
    Object.prototype.hasOwnProperty.call(sheetMap, "pwaIconBg");

  if (appName) out.appName = appName.slice(0, 80);
  if (shortName) out.shortName = shortName.slice(0, 14);
  if (iconBg) out.iconBg = iconBg;

  if (!hasSheetBrandRow && storedBrand && typeof storedBrand === "object") {
    return storedBrand;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * Authoritative live appConfig built from Google Sheet AppSettings + PropertiesService.
 * Automatically bumps updatedAt whenever ANY cell in AppSettings changes!
 * NEVER sends plaintext adminPin over HTTP — only salted SHA-256 hash.
 */
function readAppConfig_(ss) {
  var spreadsheet = ss || SpreadsheetApp.getActiveSpreadsheet();
  var props = PropertiesService.getScriptProperties();
  var stored = readStoredPropsConfig_() || {};
  var sheetMap = readSettingsMap_(spreadsheet);
  var ghCellsChanged = false;
  try {
    ghCellsChanged = absorbGitHubCellsFromSheet_(spreadsheet, sheetMap);
  } catch (err) {}
  var sheetPin = normDigits_(sheetMap.adminPin || "");

  var basePinAuth = stored.pinAuth ? JSON.parse(JSON.stringify(stored.pinAuth)) : {};
  var cfgUpdatedAt = Number(stored.updatedAt) || 0;
  var sheetTs = Number(sheetMap.updatedAt) || 0;
  if (sheetTs > cfgUpdatedAt) cfgUpdatedAt = sheetTs;

  // Hash sheet adminPin immediately if set
  if (sheetPin && sheetPin.length >= 4) {
    var derivedSalt = "a" + sha256Hex_("sg_sheet_v4:" + spreadsheet.getId() + ":" + sheetPin).slice(0, 15);
    var derivedHash = sha256Hex_(derivedSalt + ":" + sheetPin);
    if (basePinAuth.masterPinHash !== derivedHash) {
      basePinAuth.masterPinSalt = derivedSalt;
      basePinAuth.masterPinHash = derivedHash;
      var pinTs = Date.now();
      basePinAuth.updatedAt = pinTs;
      cfgUpdatedAt = pinTs;
      try {
        stored.pinAuth = basePinAuth;
        stored.updatedAt = pinTs;
        props.setProperty(CONFIG_PROP_KEY, JSON.stringify(stored));
        writeSettingsKey_(spreadsheet, "updatedAt", String(pinTs));
      } catch (err) {}
    }
  }

  var themeObj = buildThemeFromMap_(sheetMap, stored.theme || null);
  var brandObj = buildBrandFromMap_(sheetMap, stored.pwaBrand || null);

  var bridgeInfo = getGitHubBridgeInfo_();
  var cfgScriptUrl = isAllowedScriptUrl_(sheetMap.appsScriptUrl)
    ? String(sheetMap.appsScriptUrl).trim()
    : (isAllowedScriptUrl_(stored.appsScriptUrl) ? String(stored.appsScriptUrl).trim() : "");

  var result = {
    shopName: sheetMap.shopName || stored.shopName || "",
    shopOwner: sheetMap.shopOwner !== undefined && sheetMap.shopOwner !== "" ? sheetMap.shopOwner : (stored.shopOwner || ""),
    shopAddress: sheetMap.shopAddress !== undefined && sheetMap.shopAddress !== "" ? sheetMap.shopAddress : (stored.shopAddress || ""),
    autoRefreshSeconds: Number(sheetMap.autoRefreshSeconds) || stored.autoRefreshSeconds || 15,
    updatedAt: cfgUpdatedAt || 0,
    scriptVersion: SCRIPT_VERSION,
    githubAutoSync: bridgeInfo.configured,
    githubRepo: bridgeInfo.configured ? bridgeInfo.repo : ""
  };
  if (cfgScriptUrl) result.appsScriptUrl = cfgScriptUrl;

  if (
    (basePinAuth.masterPinSalt && basePinAuth.masterPinHash) ||
    basePinAuth.twoStepEnabled !== undefined ||
    basePinAuth.twoStepHash ||
    basePinAuth.updatedAt
  ) {
    result.pinAuth = basePinAuth;
  }
  var hasThemeKeys =
    Object.prototype.hasOwnProperty.call(sheetMap, "themePrimary") ||
    Object.prototype.hasOwnProperty.call(sheetMap, "themeHeaderBg") ||
    Object.prototype.hasOwnProperty.call(sheetMap, "themeBottomNavBg") ||
    Object.prototype.hasOwnProperty.call(sheetMap, "themePageBg") ||
    Object.prototype.hasOwnProperty.call(sheetMap, "themeTableHeaderBg");
  var hasBrandKeys =
    Object.prototype.hasOwnProperty.call(sheetMap, "pwaAppName") ||
    Object.prototype.hasOwnProperty.call(sheetMap, "pwaShortName") ||
    Object.prototype.hasOwnProperty.call(sheetMap, "pwaIconBg");
  if (themeObj || hasThemeKeys) result.theme = themeObj || null;
  if (brandObj || hasBrandKeys) result.pwaBrand = brandObj || null;

  // Auto-detect ANY manual edit in AppSettings sheet, bump updatedAt, and auto-push to GitHub
  var fpInput = JSON.stringify({
    n: result.shopName,
    o: result.shopOwner,
    a: result.shopAddress,
    r: result.autoRefreshSeconds,
    u: result.appsScriptUrl || "",
    t: themeObj || null,
    b: brandObj || null,
    p: basePinAuth.masterPinHash || "",
    tw: basePinAuth.twoStepHash || "",
    te: Boolean(basePinAuth.twoStepEnabled)
  });
  var fp = sha256Hex_(fpInput);
  var prevFp = props.getProperty(FINGERPRINT_PROP_KEY) || "";
  var pendingPush = props.getProperty(GH_PENDING_PUSH_PROP) === "1" || ghCellsChanged;
  if ((prevFp && prevFp !== fp) || (pendingPush && bridgeInfo.configured)) {
    var bump = Date.now();
    result.updatedAt = bump;
    if (result.pinAuth) result.pinAuth.updatedAt = bump;
    try {
      stored.shopName = result.shopName;
      stored.shopOwner = result.shopOwner;
      stored.shopAddress = result.shopAddress;
      stored.autoRefreshSeconds = result.autoRefreshSeconds;
      stored.appsScriptUrl = result.appsScriptUrl || "";
      stored.theme = themeObj;
      stored.pwaBrand = brandObj;
      stored.pinAuth = basePinAuth;
      stored.updatedAt = bump;
      props.setProperty(CONFIG_PROP_KEY, JSON.stringify(stored));
      props.setProperty(FINGERPRINT_PROP_KEY, fp);
      writeSettingsKey_(spreadsheet, "updatedAt", String(bump));
      if (bridgeInfo.configured) {
        var autoPushRes = pushConfigToGitHubFromServer_(result, "Sync AppSettings edit to store-config.json");
        if (autoPushRes && autoPushRes.ok) {
          props.deleteProperty(GH_PENDING_PUSH_PROP);
        }
      }
    } catch (err) {}
  } else if (!prevFp) {
    try {
      props.setProperty(FINGERPRINT_PROP_KEY, fp);
    } catch (err) {}
  }

  return result;
}

function verifyPinPair_(storedCfg, currentPin, currentTwoStepCode, skipTwoStep) {
  var pin = normDigits_(currentPin);
  if (!pin) return { ok: false, message: "অ্যাডমিন পিন লিখুন" };

  var pa = storedCfg && storedCfg.pinAuth ? storedCfg.pinAuth : null;
  var masterOk = false;
  if (pa && pa.masterPinSalt && pa.masterPinHash) {
    masterOk = sha256Hex_(pa.masterPinSalt + ":" + pin) === pa.masterPinHash;
  } else {
    masterOk = sha256Hex_(DEFAULT_PIN_SALT + pin) === DEFAULT_PIN_HASH;
  }
  if (!masterOk) return { ok: false, message: "পিন সঠিক নয় (অন্য ডিভাইস বা শিটে পিন বদলানো হতে পারে)" };

  var twoStepRequired = Boolean(pa && pa.twoStepEnabled && pa.twoStepSalt && pa.twoStepHash);
  if (!skipTwoStep && twoStepRequired) {
    var code = normDigits_(currentTwoStepCode);
    if (!code) {
      return { ok: false, twoStepRequired: true, message: "২য় ধাপের ভেরিফিকেশন কোড দিন" };
    }
    if (sha256Hex_(pa.twoStepSalt + ":" + code) !== pa.twoStepHash) {
      return { ok: false, twoStepRequired: true, message: "২য় ধাপের ভেরিফিকেশন কোড সঠিক নয়" };
    }
  }
  return { ok: true, twoStepRequired: twoStepRequired };
}

function verifyOwnerAuth_(storedCfg, currentPin, currentTwoStepCode, recoveryCode) {
  var rec = normDigits_(recoveryCode);
  if (rec && sha256Hex_(RECOVERY_SALT + rec) === RECOVERY_HASH) {
    return { ok: true, usedRecovery: true };
  }
  return verifyPinPair_(storedCfg, currentPin, currentTwoStepCode, false);
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var action = e && e.parameter && e.parameter.action ? String(e.parameter.action) : "";
  var appConfig = readAppConfig_(ss);

  if (action === "getConfig" || action === "pingConfig") {
    return jsonOut_({
      status: "success",
      appConfig: appConfig,
      serverTime: Date.now()
    });
  }

  var sheet = ensureProductsSheet_(ss);
  var rows = sheet.getDataRange().getValues();

  if (rows.length < 2) {
    return jsonOut_({
      lastUpdated: "",
      data: [],
      appConfig: appConfig,
      serverTime: Date.now()
    });
  }

  var headers = rows[0];
  var data = [];

  for (var i = 1; i < rows.length; i++) {
    var row = rows[i];
    var record = {};
    var hasData = false;

    for (var j = 0; j < headers.length; j++) {
      var headerName = headers[j].toString().trim();
      var cellValue = row[j];

      if (headerName !== "") {
        record[headerName] = cellValue;
        if (cellValue !== "" && cellValue !== null) {
          hasData = true;
        }
      }
    }

    if (hasData) {
      data.push(record);
    }
  }

  var lastUpdated = Utilities.formatDate(new Date(), "Asia/Dhaka", "dd/MM/yyyy hh:mm a");

  return jsonOut_({
    lastUpdated: lastUpdated,
    data: data,
    appConfig: appConfig,
    serverTime: Date.now()
  });
}

function doPost(e) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var payload = JSON.parse(e.postData.contents || "{}");
    var action = payload.action || "addPrice";

    if (action === "verifyPin") {
      var liveCfg = readAppConfig_(ss);
      var check = verifyPinPair_(liveCfg, payload.pin, payload.twoStepCode, !payload.checkTwoStep);
      if (!check.ok) {
        return jsonOut_({
          status: "error",
          valid: false,
          twoStepRequired: Boolean(check.twoStepRequired),
          message: check.message,
          appConfig: liveCfg
        });
      }
      return jsonOut_({
        status: "success",
        valid: true,
        twoStepRequired: Boolean(check.twoStepRequired),
        appConfig: liveCfg
      });
    }

    if (action === "saveGitHubBridge") {
      var curCfg = readAppConfig_(ss);
      var bridgeAuth = verifyOwnerAuth_(curCfg, payload.currentPin, payload.currentTwoStepCode, payload.recoveryCode);
      if (!bridgeAuth.ok) {
        return jsonOut_({ status: "error", message: bridgeAuth.message });
      }
      var cleanRepo = cleanRepo_(payload.repo);
      var cleanBranch = String(payload.branch || "main").trim() || "main";
      var cleanToken = String(payload.token || "").trim();
      if (!/^[^/\\s]+\\/[^/\\s]+$/.test(cleanRepo)) {
        return jsonOut_({ status: "error", message: "সঠিক GitHub Repo লিখুন (যেমন: username/my-repo)।" });
      }
      if (cleanToken.length < 10) {
        return jsonOut_({ status: "error", message: "সঠিক GitHub Personal Access Token দিন।" });
      }
      var ghProps = PropertiesService.getScriptProperties();
      ghProps.setProperty(GH_REPO_PROP, cleanRepo);
      ghProps.setProperty(GH_BRANCH_PROP, cleanBranch);
      ghProps.setProperty(GH_TOKEN_PROP, cleanToken);

      var testSync = pushConfigToGitHubFromServer_(curCfg, "Connect Apps Script v5 GitHub Auto-Sync");
      if (!testSync.ok) {
        return jsonOut_({
          status: "error",
          message: testSync.message || "GitHub Token যাচাই ব্যর্থ হয়েছে।"
        });
      }
      return jsonOut_({
        status: "success",
        githubSync: testSync,
        appConfig: readAppConfig_(ss)
      });
    }

    if (action === "clearGitHubBridge") {
      var curCfg2 = readAppConfig_(ss);
      var clearAuth = verifyOwnerAuth_(curCfg2, payload.currentPin, payload.currentTwoStepCode, payload.recoveryCode);
      if (!clearAuth.ok) {
        return jsonOut_({ status: "error", message: clearAuth.message });
      }
      var propsToClear = PropertiesService.getScriptProperties();
      propsToClear.deleteProperty(GH_REPO_PROP);
      propsToClear.deleteProperty(GH_BRANCH_PROP);
      propsToClear.deleteProperty(GH_TOKEN_PROP);
      return jsonOut_({ status: "success", appConfig: readAppConfig_(ss) });
    }

    if (action === "saveAppConfig") {
      var existing = readAppConfig_(ss);
      var auth = verifyOwnerAuth_(existing, payload.currentPin, payload.currentTwoStepCode, payload.recoveryCode);
      if (!auth.ok) {
        return jsonOut_({ status: "error", message: auth.message });
      }

      var incoming = payload.appConfig || {};
      var nowTs = Date.now();
      var nextPinAuth = incoming.pinAuth ? JSON.parse(JSON.stringify(incoming.pinAuth)) : (existing.pinAuth || null);
      if (nextPinAuth) {
        nextPinAuth.updatedAt = nowTs;
      }

      var nextTheme = incoming.theme !== undefined
        ? (incoming.theme && typeof incoming.theme === "object" ? incoming.theme : null)
        : (existing.theme || null);
      var nextBrand = incoming.pwaBrand !== undefined
        ? (incoming.pwaBrand && typeof incoming.pwaBrand === "object" ? incoming.pwaBrand : null)
        : (existing.pwaBrand || null);
      var nextScriptUrl = incoming.appsScriptUrl !== undefined && isAllowedScriptUrl_(incoming.appsScriptUrl)
        ? String(incoming.appsScriptUrl).trim()
        : (existing.appsScriptUrl || "");

      var bridgeNow = getGitHubBridgeInfo_();
      var nextCfg = {
        shopName: incoming.shopName !== undefined ? String(incoming.shopName).trim() : (existing.shopName || ""),
        shopOwner: incoming.shopOwner !== undefined ? String(incoming.shopOwner).trim() : (existing.shopOwner || ""),
        shopAddress: incoming.shopAddress !== undefined ? String(incoming.shopAddress).trim() : (existing.shopAddress || ""),
        autoRefreshSeconds: typeof incoming.autoRefreshSeconds === "number" ? incoming.autoRefreshSeconds : (existing.autoRefreshSeconds || 15),
        updatedAt: nowTs,
        pinAuth: nextPinAuth,
        theme: nextTheme,
        pwaBrand: nextBrand,
        scriptVersion: SCRIPT_VERSION,
        githubAutoSync: bridgeNow.configured,
        githubRepo: bridgeNow.configured ? bridgeNow.repo : ""
      };
      if (nextScriptUrl) nextCfg.appsScriptUrl = nextScriptUrl;

      // Save all details directly in Google Sheet AppSettings tab
      if (nextCfg.shopName) writeSettingsKey_(ss, "shopName", nextCfg.shopName);
      writeSettingsKey_(ss, "shopOwner", nextCfg.shopOwner);
      writeSettingsKey_(ss, "shopAddress", nextCfg.shopAddress);
      writeSettingsKey_(ss, "autoRefreshSeconds", String(nextCfg.autoRefreshSeconds));
      if (incoming.appsScriptUrl !== undefined && nextScriptUrl) {
        writeSettingsKey_(ss, "appsScriptUrl", nextScriptUrl);
      }
      writeSettingsKey_(ss, "updatedAt", String(nowTs));

      if (incoming.theme !== undefined) {
        writeSettingsKey_(ss, "themePrimary", nextTheme && nextTheme.primary ? validHex_(nextTheme.primary) : "");
        writeSettingsKey_(ss, "themeHeaderBg", nextTheme && nextTheme.headerBg ? validHex_(nextTheme.headerBg) : "");
        writeSettingsKey_(ss, "themeBottomNavBg", nextTheme && nextTheme.bottomNavBg ? validHex_(nextTheme.bottomNavBg) : "");
        writeSettingsKey_(ss, "themePageBg", nextTheme && nextTheme.pageBg ? validHex_(nextTheme.pageBg) : "");
        writeSettingsKey_(ss, "themeTableHeaderBg", nextTheme && nextTheme.tableHeaderBg ? validHex_(nextTheme.tableHeaderBg) : "");
      }

      if (incoming.pwaBrand !== undefined) {
        writeSettingsKey_(ss, "pwaAppName", nextBrand && nextBrand.appName ? String(nextBrand.appName).trim().slice(0, 80) : "");
        writeSettingsKey_(ss, "pwaShortName", nextBrand && nextBrand.shortName ? String(nextBrand.shortName).trim().slice(0, 14) : "");
        writeSettingsKey_(ss, "pwaIconBg", nextBrand && nextBrand.iconBg ? validHex_(nextBrand.iconBg) : "");
      }

      if (payload.newPlainPin !== undefined && String(payload.newPlainPin).trim() !== "") {
        var cleanNewPin = normDigits_(payload.newPlainPin);
        if (cleanNewPin.length >= 4) {
          writeSettingsKey_(ss, "adminPin", cleanNewPin);
          var syncedSalt = "a" + sha256Hex_("sg_sheet_v4:" + ss.getId() + ":" + cleanNewPin).slice(0, 15);
          var syncedHash = sha256Hex_(syncedSalt + ":" + cleanNewPin);
          nextCfg.pinAuth = Object.assign({}, nextCfg.pinAuth || {}, {
            masterPinSalt: syncedSalt,
            masterPinHash: syncedHash,
            updatedAt: nowTs
          });
        }
      } else if (
        incoming.pinAuth &&
        incoming.pinAuth.masterPinHash &&
        (!existing.pinAuth || incoming.pinAuth.masterPinHash !== existing.pinAuth.masterPinHash)
      ) {
        writeSettingsKey_(ss, "adminPin", "");
      }

      var props = PropertiesService.getScriptProperties();
      props.setProperty(CONFIG_PROP_KEY, JSON.stringify(nextCfg));
      var fpAfter = sha256Hex_(JSON.stringify({
        n: nextCfg.shopName,
        o: nextCfg.shopOwner,
        a: nextCfg.shopAddress,
        r: nextCfg.autoRefreshSeconds,
        u: nextCfg.appsScriptUrl || "",
        t: nextCfg.theme || null,
        b: nextCfg.pwaBrand || null,
        p: nextCfg.pinAuth ? (nextCfg.pinAuth.masterPinHash || "") : "",
        tw: nextCfg.pinAuth ? (nextCfg.pinAuth.twoStepHash || "") : "",
        te: Boolean(nextCfg.pinAuth && nextCfg.pinAuth.twoStepEnabled)
      }));
      props.setProperty(FINGERPRINT_PROP_KEY, fpAfter);

      SpreadsheetApp.flush();
      var ghPushResult = bridgeNow.configured
        ? pushConfigToGitHubFromServer_(nextCfg, String(payload.commitMessage || "Update live store-config.json"))
        : { ok: false, skipped: true };

      return jsonOut_({
        status: "success",
        appConfig: nextCfg,
        githubSync: ghPushResult
      });
    }

    var sheet = ensureProductsSheet_(ss);
    var data = sheet.getDataRange().getValues();
    var headers = data[0] || PRODUCT_HEADERS;

    var colIndex = function(keys) {
      for (var j = 0; j < headers.length; j++) {
        var h = headers[j].toString().toLowerCase();
        for (var k = 0; k < keys.length; k++) {
          if (h.indexOf(keys[k]) !== -1) return j;
        }
      }
      return -1;
    };

    var map = {
      menu: colIndex(["menu", "মেনু"]),
      company: colIndex(["item_name", "কোম্পানি", "company", "product"]),
      sub: colIndex(["category", "সাব", "ক্যাটাগরি"]),
      size: colIndex(["size", "সাইজ"]),
      dozen: colIndex(["dozen", "ডজন"]),
      piece: colIndex(["piece", "পিছ", "পিস"]),
      quality: colIndex(["quality", "কোয়ালিটি"]),
      note: colIndex(["note", "বিবরণ"]),
      image: colIndex(["image", "ছবি", "photo"]),
      stock: colIndex(["stock", "স্টক"]),
      id: colIndex(["id", "sku"]),
      updated: colIndex(["updated", "তারিখ"])
    };

    var stamp = Utilities.formatDate(new Date(), "Asia/Dhaka", "dd/MM/yyyy hh:mm a");

    if (action === "editPrice") {
      var targetId = String(payload.origId !== undefined ? payload.origId : (payload.id || "")).trim();
      var targetMenu = String(payload.origMenuGroup !== undefined ? payload.origMenuGroup : (payload.menuGroup || "")).trim();
      var targetComp = String(payload.origCategory !== undefined ? payload.origCategory : (payload.category || "")).trim();
      var targetSub = String(payload.origItemName !== undefined ? payload.origItemName : (payload.itemName || "")).trim();
      var targetSize = String(payload.origSize !== undefined ? payload.origSize : (payload.size || "")).trim();
      var targetQual = String(payload.origQuality !== undefined ? payload.origQuality : (payload.quality || "")).trim();

      for (var i = 1; i < data.length; i++) {
        var row = data[i];
        var matchId = map.id >= 0 && row[map.id] && row[map.id].toString().trim() === targetId;
        var matchFields =
          (map.menu < 0 || !targetMenu || String(row[map.menu]).trim() === targetMenu) &&
          (map.company < 0 || String(row[map.company]).trim() === targetComp) &&
          (map.sub < 0 || String(row[map.sub]).trim() === targetSub) &&
          (map.size < 0 || String(row[map.size]).trim() === targetSize) &&
          (map.quality < 0 || !targetQual || String(row[map.quality]).trim() === targetQual);

        if (matchId || matchFields) {
          var rNum = i + 1;
          if (map.menu >= 0 && payload.menuGroup !== undefined) sheet.getRange(rNum, map.menu + 1).setValue(payload.menuGroup);
          if (map.company >= 0) sheet.getRange(rNum, map.company + 1).setValue(payload.category || "");
          if (map.sub >= 0) sheet.getRange(rNum, map.sub + 1).setValue(payload.itemName || "");
          if (map.size >= 0) sheet.getRange(rNum, map.size + 1).setValue(payload.size || "");
          if (map.dozen >= 0) sheet.getRange(rNum, map.dozen + 1).setValue(payload.dozenPrice || 0);
          if (map.piece >= 0) sheet.getRange(rNum, map.piece + 1).setValue(payload.piecePrice || 0);
          if (map.quality >= 0) sheet.getRange(rNum, map.quality + 1).setValue(payload.quality || "");
          if (map.note >= 0) sheet.getRange(rNum, map.note + 1).setValue(payload.fabricNote || "");
          if (map.image >= 0) sheet.getRange(rNum, map.image + 1).setValue(payload.imageUrl || "");
          if (map.stock >= 0) sheet.getRange(rNum, map.stock + 1).setValue(payload.stockStatus || "available");
          if (map.updated >= 0) sheet.getRange(rNum, map.updated + 1).setValue(stamp);
          SpreadsheetApp.flush();
          return jsonOut_({ status: "success" });
        }
      }
    }

    var newRow = new Array(Math.max(headers.length, PRODUCT_HEADERS.length)).fill("");
    if (map.menu >= 0) newRow[map.menu] = payload.menuGroup || "";
    if (map.company >= 0) newRow[map.company] = payload.category || "";
    if (map.sub >= 0) newRow[map.sub] = payload.itemName || "";
    if (map.size >= 0) newRow[map.size] = payload.size || "";
    if (map.dozen >= 0) newRow[map.dozen] = payload.dozenPrice || 0;
    if (map.piece >= 0) newRow[map.piece] = payload.piecePrice || 0;
    if (map.quality >= 0) newRow[map.quality] = payload.quality || "";
    if (map.note >= 0) newRow[map.note] = payload.fabricNote || "";
    if (map.image >= 0) newRow[map.image] = payload.imageUrl || "";
    if (map.stock >= 0) newRow[map.stock] = payload.stockStatus || "available";
    if (map.id >= 0) newRow[map.id] = payload.id || ("PRC-" + Date.now().toString(36).toUpperCase());
    if (map.updated >= 0) newRow[map.updated] = stamp;
    sheet.appendRow(newRow);
    SpreadsheetApp.flush();

    return jsonOut_({ status: "success" });
  } catch (err) {
    return jsonOut_({ status: "error", message: err.toString() });
  }
}
`;

export function buildSampleCsv(): string {
  const headers = [
    'menu (মেনু)',
    'item_name (কোম্পানি)',
    'category (সাব-ক্যাটাগরি)',
    'size (সাইজ)',
    'dozen_price (ডজন)',
    'piece_price (পিছ)',
    'note (বিবরণ)',
    'image (ছবি)',
  ];
  const rows = [
    ['গেঞ্জি', 'মারজান', 'RN', '18/19', '260', '21.67', '', ''],
    ['গেঞ্জি', 'মারজান', 'RNS', '28/30', '670', '55.83', '', ''],
    ['গেঞ্জি', 'মারজান', 'TAPE', '32/34 TP', '620', '51.67', '', ''],
    ['গেঞ্জি', 'মারজান', 'ARABIAN', '32/34 AR', '860', '71.67', '', ''],
    ['গেঞ্জি', 'কর্নেল গোল্ড', 'RN', '18/19', '260', '21.67', '', ''],
    ['গেঞ্জি', 'লন্ডন বয়', 'রং', 'ML', '1020', '85.00', '', ''],
    ['গেঞ্জি', 'লন্ডন বয়', 'RN', '20/22', '372', '31.00', '', ''],
    ['প্যান্ট', 'লন্ডন বয়', 'হাফ প্যান্ট', '20/22', '1560', '130.00', 'ডেনিম ও টুইল', ''],
  ];

  const escapeCsv = (val: string) =>
    val.includes(',') || val.includes('"') || val.includes('\n')
      ? `"${val.replace(/"/g, '""')}"`
      : val;

  return [headers, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\n');
}
