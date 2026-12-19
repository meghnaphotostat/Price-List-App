export const APPS_SCRIPT_BACKEND_CODE = `/*******************************************************
 * SUJAN GARMENTS PRICE LIST - GOOGLE APPS SCRIPT (v2)
 * ফিচার:
 *  - লাইভ গুগল শিট ডাটা পড়া ও সরাসরি এডিট/যোগ করা
 *  - গ্লোবাল অ্যাপের নাম, মালিক, ঠিকানা, পিন ও ২-স্টেপ কোড
 *    রিয়েল-টাইমে সব মোবাইলে সিঙ্ক করা (শুধুমাত্র হ্যাশ সংরক্ষিত)
 *
 * Products শিটের কলাম অনুযায়ী:
 * A = menu (মেনু বার বাটন, যেমন: গেঞ্জি, প্যান্ট)
 * B = item_name (কোম্পানি / প্রোডাক্ট, যেমন: লন্ডন বয়, মারজান)
 * C = category (সাব-ক্যাটাগরি, যেমন: RN, RNS, রং, TAPE)
 * D = size (সাইজ)
 * E = dozen_price (ডজন)
 * F = piece_price (পিছ)
 * G = quality (কোয়ালিটি) [ঐচ্ছিক]
 * H = note (বিবরণ) [ঐচ্ছিক]
 * I = image (ছবি / ড্রাইভ লিংক) [ঐচ্ছিক]
 *******************************************************/

var DEFAULT_PIN_SALT = "sg_pin_v1:";
var DEFAULT_PIN_HASH = "314c6d9a2a23155e0fdaf7ad7d26c7a01e80d6bc02baa2c6ce3dc1ee7e6b7beb";
var RECOVERY_SALT = "sg_rec_v1:";
var RECOVERY_HASH = "390c7772c63efb068de462cd811af5938a9e18db9977f15e10ce3e62d1f88ae4";
var CONFIG_PROP_KEY = "APP_CONFIG_JSON";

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

function readAppConfig_() {
  try {
    var raw = PropertiesService.getScriptProperties().getProperty(CONFIG_PROP_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (err) {
    return null;
  }
}

function verifyOwnerAuth_(storedCfg, currentPin, currentTwoStepCode, recoveryCode) {
  var rec = normDigits_(recoveryCode);
  if (rec && sha256Hex_(RECOVERY_SALT + rec) === RECOVERY_HASH) {
    return { ok: true };
  }

  var pin = normDigits_(currentPin);
  if (!pin) return { ok: false, message: "বর্তমান অ্যাডমিন পিন বা সঠিক রিকভারি পিন দিন" };

  var pa = storedCfg && storedCfg.pinAuth ? storedCfg.pinAuth : null;
  var masterOk = false;
  if (pa && pa.masterPinSalt && pa.masterPinHash) {
    masterOk = sha256Hex_(pa.masterPinSalt + ":" + pin) === pa.masterPinHash;
  } else {
    masterOk = sha256Hex_(DEFAULT_PIN_SALT + pin) === DEFAULT_PIN_HASH;
  }
  if (!masterOk) return { ok: false, message: "বর্তমান অ্যাডমিন পিন সঠিক নয়" };

  if (pa && pa.twoStepEnabled && pa.twoStepSalt && pa.twoStepHash) {
    var code = normDigits_(currentTwoStepCode);
    if (!code || sha256Hex_(pa.twoStepSalt + ":" + code) !== pa.twoStepHash) {
      return { ok: false, message: "বর্তমান ২য় ধাপের ভেরিফিকেশন কোড সঠিক নয়" };
    }
  }
  return { ok: true };
}

function doGet(e) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("Products") || ss.getSheets()[0];
  var rows = sheet.getDataRange().getValues();
  var appConfig = readAppConfig_();

  if (rows.length < 2) {
    return ContentService.createTextOutput(JSON.stringify({ lastUpdated: "", data: [], appConfig: appConfig }))
      .setMimeType(ContentService.MimeType.JSON);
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

  return ContentService.createTextOutput(JSON.stringify({
    lastUpdated: lastUpdated,
    data: data,
    appConfig: appConfig
  })).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents || "{}");
    var action = payload.action || "addPrice";

    if (action === "saveAppConfig") {
      var existing = readAppConfig_() || {};
      var auth = verifyOwnerAuth_(existing, payload.currentPin, payload.currentTwoStepCode, payload.recoveryCode);
      if (!auth.ok) {
        return ContentService.createTextOutput(JSON.stringify({ status: "error", message: auth.message }))
          .setMimeType(ContentService.MimeType.JSON);
      }

      var incoming = payload.appConfig || {};
      var nextCfg = {
        shopName: incoming.shopName !== undefined ? String(incoming.shopName).trim() : (existing.shopName || ""),
        shopOwner: incoming.shopOwner !== undefined ? String(incoming.shopOwner).trim() : (existing.shopOwner || ""),
        shopAddress: incoming.shopAddress !== undefined ? String(incoming.shopAddress).trim() : (existing.shopAddress || ""),
        autoRefreshSeconds: typeof incoming.autoRefreshSeconds === "number" ? incoming.autoRefreshSeconds : (existing.autoRefreshSeconds || 15),
        updatedAt: Date.now(),
        pinAuth: incoming.pinAuth ? incoming.pinAuth : (existing.pinAuth || null)
      };

      PropertiesService.getScriptProperties().setProperty(CONFIG_PROP_KEY, JSON.stringify(nextCfg));
      return ContentService.createTextOutput(JSON.stringify({ status: "success", appConfig: nextCfg }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("Products") || ss.getSheets()[0];
    var data = sheet.getDataRange().getValues();
    var headers = data[0] || [];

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
      id: colIndex(["id", "sku"])
    };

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
          SpreadsheetApp.flush();
          return ContentService.createTextOutput(JSON.stringify({ status: "success" })).setMimeType(ContentService.MimeType.JSON);
        }
      }
    }

    var newRow = new Array(Math.max(headers.length, 9)).fill("");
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
    if (map.id >= 0) newRow[map.id] = payload.id || "";
    sheet.appendRow(newRow);
    SpreadsheetApp.flush();

    return ContentService.createTextOutput(JSON.stringify({ status: "success" }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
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
    'quality (কোয়ালিটি)',
    'note (বিবরণ)',
    'image (ছবি)',
  ];
  const rows = [
    ['গেঞ্জি', 'মারজান', 'RN', '18/19', '260', '21.67', '', '', ''],
    ['গেঞ্জি', 'মারজান', 'RNS', '28/30', '670', '55.83', '', '', ''],
    ['গেঞ্জি', 'মারজান', 'TAPE', '32/34 TP', '620', '51.67', '', '', ''],
    ['গেঞ্জি', 'মারজান', 'ARABIAN', '32/34 AR', '860', '71.67', '', '', ''],
    ['গেঞ্জি', 'কর্নেল গোল্ড', 'RN', '18/19', '260', '21.67', '', '', ''],
    ['গেঞ্জি', 'লন্ডন বয়', 'রং', 'ML', '1020', '85.00', '', '', ''],
    ['গেঞ্জি', 'লন্ডন বয়', 'RN', '20/22', '372', '31.00', '', '', ''],
    ['প্যান্ট', 'লন্ডন বয়', 'হাফ প্যান্ট', '20/22', '1560', '130.00', '', 'ডেনিম ও টুইল', ''],
  ];

  const escapeCsv = (val: string) =>
    val.includes(',') || val.includes('"') || val.includes('\n')
      ? `"${val.replace(/"/g, '""')}"`
      : val;

  return [headers, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\n');
}
