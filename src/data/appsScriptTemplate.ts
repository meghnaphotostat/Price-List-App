export const APPS_SCRIPT_BACKEND_CODE = `/*******************************************************
 * SUJAN GARMENTS PRICE LIST - GOOGLE APPS SCRIPT (v3)
 *
 * নতুন যেকোনো Google Sheet-এ ব্যবহারের নিয়ম (মাত্র ৩ ধাপ):
 *  ১. Extensions → Apps Script খুলে এই পুরো কোডটি পেস্ট করে Save করুন।
 *  ২. উপরের ফাংশন লিস্ট থেকে "setupSheet" সিলেক্ট করে Run চাপুন।
 *     (এতে "Products" হেডার ও "AppSettings" ট্যাব অটো তৈরি ও সাজিয়ে দেবে!)
 *  ৩. Deploy → New deployment → Web app → Execute as: Me →
 *     Who has access: Anyone → Deploy → প্রাপ্ত URL অ্যাপে বসান।
 *
 * নিরাপত্তা:
 *  - অ্যাডমিন পিন Google Sheet-এর "AppSettings" ট্যাবে রাখা/বদলানো যাবে।
 *  - সার্ভারে কখনো প্লেইনটেক্সট পিন ফেরত পাঠানো হয় না (শুধু salted SHA-256 hash)।
 *  - রিকভারি পিন কখনো Google Sheet-এ থাকে না (শুধু হ্যাশ কোডের ভেতর নিরাপদ)।
 *
 * Products শিটের কলাম অনুযায়ী:
 *  A = menu | B = item_name | C = category | D = size | E = dozen_price
 *  F = piece_price | G = note | H = image | I = stock | J = id | K = updated_at
 *  (নোট: id ও updated_at ফাঁকা রাখলেই অ্যাপ/স্ক্রিপ্ট নিজেই অটো বসিয়ে দেবে!)
 *******************************************************/

var DEFAULT_PIN_SALT = "sg_pin_v1:";
var DEFAULT_PIN_HASH = "314c6d9a2a23155e0fdaf7ad7d26c7a01e80d6bc02baa2c6ce3dc1ee7e6b7beb";
var RECOVERY_SALT = "sg_rec_v1:";
var RECOVERY_HASH = "390c7772c63efb068de462cd811af5938a9e18db9977f15e10ce3e62d1f88ae4";
var CONFIG_PROP_KEY = "APP_CONFIG_JSON";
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

/**
 * Custom menu inside Google Sheets for 1-click auto setup.
 */
function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu("সুজন গার্মেন্টস")
      .addItem("শিট অটো রেডি করুন (setupSheet)", "setupSheet")
      .addToUi();
  } catch (err) {
    // Ignore when triggered outside UI
  }
}

/**
 * ONE-CLICK AUTO SETUP: Run this once on any blank Google Sheet!
 * Creates & formats Products + AppSettings tabs automatically.
 */
function setupSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var productsSheet = ensureProductsSheet_(ss);
  ensureSettingsSheet_(ss);

  // Move Products tab first for easy daily use
  try {
    ss.setActiveSheet(productsSheet);
    ss.moveActiveSheet(1);
  } catch (err) {}

  SpreadsheetApp.flush();

  try {
    SpreadsheetApp.getUi().alert(
      "অভিনন্দন! আপনার নতুন Google Sheet সফলভাবে রেডি হয়েছে।\\n\\n" +
      "• Products ট্যাবে সব কলাম হেডার তৈরি হয়েছে।\\n" +
      "• AppSettings ট্যাবে দোকানের তথ্য ও অ্যাডমিন পিন সেটিংস তৈরি হয়েছে (রিকভারি পিন শিটে রাখা হয়নি)।\\n\\n" +
      "এখন Deploy → New deployment → Web app → Who has access: Anyone দিয়ে URL কপি করে অ্যাপে বসান।"
    );
  } catch (err) {
    // Triggered from Apps Script editor (no sheet alert UI)
  }

  return "SUCCESS: Products & AppSettings tabs are ready!";
}

// Alias for convenience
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
    var headerRange = sheet.getRange(1, 1, 1, PRODUCT_HEADERS.length);
    headerRange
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
    var rows = [
      ["setting_key", "value", "note (নির্দেশনা)"],
      ["shopName", "সুজন গার্মেন্টস", "অ্যাপের উপরের শিরোনামে দেখাবে"],
      ["shopOwner", "পরিচালনায়ঃ সুজন | মোবাইল: 019122-88470", "মেমো ও ইনভয়েসে দেখাবে"],
      ["shopAddress", "বাগানবাড়ি রোড, ভৈরব বাজার", "দোকানের ঠিকানা"],
      ["autoRefreshSeconds", "15", "অটো সিঙ্ক সময় (সেকেন্ডে)"],
      ["adminPin", "", "অ্যাডমিন পিন (এখানে বদলালেই সব ফোনে সাথে সাথে বদলে যাবে; ফাঁকা থাকলে ডিফল্ট বা অ্যাপের পিন চলবে)"],
      ["updatedAt", String(Date.now()), "স্বয়ংক্রিয় আপডেট সময় (পরিবর্তন করবেন না)"],
      ["securityNote", "RECOVERY_HIDDEN", "রিকভারি পিন নিরাপত্তার জন্য শিটে রাখা হয় না"]
    ];
    sheet.getRange(1, 1, rows.length, 3).setValues(rows);
    sheet.getRange(1, 1, 1, 3)
      .setBackground("#0f172a")
      .setFontColor("#ffffff")
      .setFontWeight("bold");
    sheet.setRowHeight(1, 30);
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 170);
    sheet.setColumnWidth(2, 260);
    sheet.setColumnWidth(3, 390);
    sheet.getRange(2, 2, rows.length - 1, 1).setNumberFormat("@");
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

function readStoredPropsConfig_() {
  try {
    var raw = PropertiesService.getScriptProperties().getProperty(CONFIG_PROP_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (err) {
    return null;
  }
}

/**
 * Builds authoritative live appConfig from AppSettings sheet + PropertiesService.
 * NEVER exposes plaintext adminPin over HTTP — only salted SHA-256 hash!
 */
function readAppConfig_(ss) {
  var spreadsheet = ss || SpreadsheetApp.getActiveSpreadsheet();
  var stored = readStoredPropsConfig_() || {};
  var sheetMap = readSettingsMap_(spreadsheet);
  var sheetPin = normDigits_(sheetMap.adminPin || "");

  var basePinAuth = stored.pinAuth ? JSON.parse(JSON.stringify(stored.pinAuth)) : {};
  var cfgUpdatedAt = Number(stored.updatedAt) || 0;
  var sheetTs = Number(sheetMap.updatedAt) || 0;
  if (sheetTs > cfgUpdatedAt) cfgUpdatedAt = sheetTs;

  // If adminPin is set directly in Google Sheet AppSettings tab, hash it immediately
  // so editing the cell in Google Sheet instantly updates every phone globally!
  if (sheetPin && sheetPin.length >= 4) {
    var derivedSalt = "a" + sha256Hex_("sg_sheet_v3:" + spreadsheet.getId() + ":" + sheetPin).slice(0, 15);
    var derivedHash = sha256Hex_(derivedSalt + ":" + sheetPin);
    if (basePinAuth.masterPinHash !== derivedHash) {
      basePinAuth.masterPinSalt = derivedSalt;
      basePinAuth.masterPinHash = derivedHash;
      var bumped = Date.now();
      basePinAuth.updatedAt = bumped;
      cfgUpdatedAt = bumped;
      try {
        writeSettingsKey_(spreadsheet, "updatedAt", String(bumped));
        stored.pinAuth = basePinAuth;
        stored.updatedAt = bumped;
        PropertiesService.getScriptProperties().setProperty(CONFIG_PROP_KEY, JSON.stringify(stored));
      } catch (err) {}
    }
  }

  var hasPinAuth = Boolean(
    (basePinAuth.masterPinSalt && basePinAuth.masterPinHash) ||
    basePinAuth.twoStepEnabled !== undefined ||
    basePinAuth.twoStepHash ||
    basePinAuth.updatedAt
  );

  var result = {
    shopName: sheetMap.shopName || stored.shopName || "",
    shopOwner: sheetMap.shopOwner !== undefined && sheetMap.shopOwner !== "" ? sheetMap.shopOwner : (stored.shopOwner || ""),
    shopAddress: sheetMap.shopAddress !== undefined && sheetMap.shopAddress !== "" ? sheetMap.shopAddress : (stored.shopAddress || ""),
    autoRefreshSeconds: Number(sheetMap.autoRefreshSeconds) || stored.autoRefreshSeconds || 15,
    updatedAt: cfgUpdatedAt || 0,
    ...(hasPinAuth ? { pinAuth: basePinAuth } : {})
  };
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

  // Ultra-fast lightweight endpoint for instant online-only Settings PIN verification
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

    // Server-side live PIN & 2-step check (old cached PINs ALWAYS fail here!)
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

      var nextCfg = {
        shopName: incoming.shopName !== undefined ? String(incoming.shopName).trim() : (existing.shopName || ""),
        shopOwner: incoming.shopOwner !== undefined ? String(incoming.shopOwner).trim() : (existing.shopOwner || ""),
        shopAddress: incoming.shopAddress !== undefined ? String(incoming.shopAddress).trim() : (existing.shopAddress || ""),
        autoRefreshSeconds: typeof incoming.autoRefreshSeconds === "number" ? incoming.autoRefreshSeconds : (existing.autoRefreshSeconds || 15),
        updatedAt: nowTs,
        pinAuth: nextPinAuth
      };

      // Sync to PropertiesService
      PropertiesService.getScriptProperties().setProperty(CONFIG_PROP_KEY, JSON.stringify(nextCfg));

      // Mirror non-secret info & adminPin to Google Sheet AppSettings tab
      if (nextCfg.shopName) writeSettingsKey_(ss, "shopName", nextCfg.shopName);
      writeSettingsKey_(ss, "shopOwner", nextCfg.shopOwner);
      writeSettingsKey_(ss, "shopAddress", nextCfg.shopAddress);
      writeSettingsKey_(ss, "autoRefreshSeconds", String(nextCfg.autoRefreshSeconds));
      writeSettingsKey_(ss, "updatedAt", String(nowTs));

      if (payload.newPlainPin !== undefined && String(payload.newPlainPin).trim() !== "") {
        var cleanNewPin = normDigits_(payload.newPlainPin);
        if (cleanNewPin.length >= 4) {
          writeSettingsKey_(ss, "adminPin", cleanNewPin);
          var syncedSalt = "a" + sha256Hex_("sg_sheet_v3:" + ss.getId() + ":" + cleanNewPin).slice(0, 15);
          var syncedHash = sha256Hex_(syncedSalt + ":" + cleanNewPin);
          nextCfg.pinAuth = Object.assign({}, nextCfg.pinAuth || {}, {
            masterPinSalt: syncedSalt,
            masterPinHash: syncedHash,
            updatedAt: nowTs
          });
          PropertiesService.getScriptProperties().setProperty(CONFIG_PROP_KEY, JSON.stringify(nextCfg));
        }
      } else if (incoming.pinAuth && incoming.pinAuth.masterPinHash) {
        // Clear old sheet adminPin so a stale sheet value can never override the new app PIN
        writeSettingsKey_(ss, "adminPin", "");
      }

      SpreadsheetApp.flush();
      return jsonOut_({ status: "success", appConfig: nextCfg });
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
