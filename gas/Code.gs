/**
 * ============================================================================
 * 惠宇禮仁 社區經理工作日誌系統 — Google Apps Script 雲端 API 後端 (Code.gs)
 * ============================================================================
 * 適用於 GitHub Pages 前端 + Google Drive 雲端自動同步架構：
 * 1. 直接讀寫 Google Drive 內的「惠宇禮仁社區管理資料庫」資料夾
 * 2. 與電腦本機版共用同一份「經理工作日誌APP/data/logs.json」，手機/電腦自動同步
 * 3. 手機巡檢拍照自動存入 Google Drive，匯出 JPG / Word 直接存入「01_每日工作日誌」
 * 4. 可直接瀏覽「09_巡檢及照片資料庫/賴下載圖片」每日相簿
 * 5. 支援 GitHub Pages 透過 HTTP POST (JSON) 跨網域呼叫，並保留原 GAS 網頁模式相容性
 *
 * 【部署方式】
 * 1. 將此檔案內容貼入 Google Apps Script 的 Code.gs 並存檔
 * 2. 右上角「部署」→「新增部署作業」→ 類型選「網頁應用程式」
 * 3. 執行身分：「我」
 * 4. 誰可以存取：「所有人」（建議在下方設定 API_TOKEN 存取密鑰提升安全性）
 * 5. 複製部署產生的「網頁應用程式網址」（https://script.google.com/macros/s/.../exec）
 * 6. 貼入 GitHub Pages 網頁內的「☁️ 雲端設定」或 config.js 即可自動同步！
 */

const CONFIG = {
  // 已預填您 Google Drive 中使用中的「惠宇禮仁社區管理資料庫」資料夾 ID（避免同名資料夾混淆）
  // 如需改為自動搜尋名稱，留空即可
  ROOT_FOLDER_ID: '1iFW4ZStM3DGG0FPF6yelSuVsPlBKP0Vv',
  ROOT_FOLDER_NAME: '惠宇禮仁社區管理資料庫',

  // 【選填】存取密鑰 / PIN 碼（建議設定一組英文數字，例如 'Liren2026'）
  // 留空代表不驗證密鑰；若設定了密鑰，請在 GitHub Pages「☁️ 雲端設定」填寫相同密鑰
  API_TOKEN: '',
};

// ---------- HTTP API 進入點 (供 GitHub Pages 呼叫) ----------

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function verifyToken_(token) {
  const expected = String(CONFIG.API_TOKEN || '').trim();
  if (!expected) return true;
  return String(token || '').trim() === expected;
}

function dispatchAction_(action, args) {
  const a = Array.isArray(args) ? args : [];
  switch (action) {
    case 'ping':
      return { ok: true, service: 'huiyu-worklog-gas-api', version: '2.0.0' };
    case 'gasGetInitData':
      return gasGetInitData();
    case 'gasSaveLog':
      return gasSaveLog(a[0]);
    case 'gasDeleteLog':
      return gasDeleteLog(a[0]);
    case 'gasSaveTemplates':
      return gasSaveTemplates(a[0]);
    case 'gasUploadPhoto':
      return gasUploadPhoto(a[0], a[1], a[2]);
    case 'gasListPhotoFolders':
      return gasListPhotoFolders();
    case 'gasListPhotos':
      return gasListPhotos(a[0]);
    case 'gasResolvePhotos':
      return gasResolvePhotos(a[0]);
    case 'gasSaveExportFiles':
      return gasSaveExportFiles(a[0]);
    default:
      return { ok: false, error: '不支援的 API 動作：' + String(action || '') };
  }
}

function doGet(e) {
  const params = (e && e.parameter) || {};
  // 若帶有 ?action=ping 或 ?action=gasGetInitData，回傳 JSON（方便測試 API 是否存活）
  if (params.action) {
    if (!verifyToken_(params.token)) {
      return jsonResponse_({ ok: false, error: '存取密鑰錯誤，請檢查雲端設定中的密鑰' });
    }
    try {
      const args = params.args ? JSON.parse(params.args) : [];
      return jsonResponse_(dispatchAction_(params.action, args));
    } catch (err) {
      return jsonResponse_({ ok: false, error: err && err.message ? err.message : String(err) });
    }
  }

  // 若專案仍保留 Index.html，維持原本開啟網頁的相容性；否則回傳 API 狀態
  try {
    return HtmlService.createHtmlOutputFromFile('Index')
      .setTitle('惠宇禮仁｜社區經理工作日誌')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  } catch (err) {
    return jsonResponse_({
      ok: true,
      service: 'huiyu-worklog-gas-api',
      message: '惠宇禮仁經理工作日誌 API 運作正常，請由 GitHub Pages 前端網址開啟使用。',
    });
  }
}

function doPost(e) {
  try {
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    if (!verifyToken_(body.token)) {
      return jsonResponse_({ ok: false, error: '存取密鑰錯誤，請檢查雲端設定中的密鑰' });
    }
    const result = dispatchAction_(body.action, body.args);
    return jsonResponse_(result);
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

// ---------- Drive 資料夾與檔案工具 ----------

function getRootFolder_() {
  if (CONFIG.ROOT_FOLDER_ID) {
    try {
      return DriveApp.getFolderById(CONFIG.ROOT_FOLDER_ID);
    } catch (e) {
      // 若 ID 無效則退回依名稱搜尋
    }
  }
  const it = DriveApp.getFoldersByName(CONFIG.ROOT_FOLDER_NAME);
  if (it.hasNext()) {
    return it.next();
  }
  return DriveApp.createFolder(CONFIG.ROOT_FOLDER_NAME);
}

function getOrCreatePath_(rootFolder, segments) {
  let cur = rootFolder;
  for (let i = 0; i < segments.length; i++) {
    const name = segments[i];
    if (!name) continue;
    const it = cur.getFoldersByName(name);
    cur = it.hasNext() ? it.next() : cur.createFolder(name);
  }
  return cur;
}

function findFolderByPath_(rootFolder, segments) {
  let cur = rootFolder;
  for (let i = 0; i < segments.length; i++) {
    const name = segments[i];
    if (!name) continue;
    const it = cur.getFoldersByName(name);
    if (!it.hasNext()) return null;
    cur = it.next();
  }
  return cur;
}

function readJsonFile_(folder, filename, fallback) {
  const it = folder.getFilesByName(filename);
  if (!it.hasNext()) return fallback;
  try {
    const content = it.next().getBlob().getDataAsString('UTF-8');
    return JSON.parse(content);
  } catch (e) {
    return fallback;
  }
}

function writeJsonFile_(folder, filename, obj) {
  const jsonText = JSON.stringify(obj, null, 2);
  const it = folder.getFilesByName(filename);
  if (it.hasNext()) {
    const file = it.next();
    file.setContent(jsonText);
    return file;
  }
  return folder.createFile(filename, jsonText, MimeType.PLAIN_TEXT);
}

function writeBinaryFileOverwrite_(folder, filename, blob) {
  const it = folder.getFilesByName(filename);
  while (it.hasNext()) {
    it.next().setTrashed(true);
  }
  blob.setName(filename);
  return folder.createFile(blob);
}

function listLinePhotoFolders_(root) {
  const photosRoot = findFolderByPath_(root, ['09_巡檢及照片資料庫', '賴下載圖片']);
  if (!photosRoot) return [];
  const names = [];
  const it = photosRoot.getFolders();
  while (it.hasNext()) {
    names.push(it.next().getName());
  }
  names.sort(function (a, b) {
    return b.localeCompare(a);
  });
  return names;
}

function fileToDataUrl_(file) {
  const blob = file.getBlob();
  const mime = blob.getContentType() || 'image/jpeg';
  const b64 = Utilities.base64Encode(blob.getBytes());
  return 'data:' + mime + ';base64,' + b64;
}

// ---------- 前端呼叫 API ----------

function gasGetInitData() {
  const root = getRootFolder_();
  const dataDir = getOrCreatePath_(root, ['經理工作日誌APP', 'data']);
  const outputDir = getOrCreatePath_(root, ['01_每日工作日誌']);
  const logs = readJsonFile_(dataDir, 'logs.json', null);
  const templates = readJsonFile_(dataDir, 'templates.json', null);
  const photoFolders = listLinePhotoFolders_(root);

  return {
    ok: true,
    logs: logs,
    templates: templates,
    photoFolders: photoFolders,
    outputFolderUrl: outputDir.getUrl(),
  };
}

function gasSaveLog(logJsonString) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const log = typeof logJsonString === 'string' ? JSON.parse(logJsonString) : logJsonString;
    if (!log || !log.date || !/^\d{4}-\d{2}-\d{2}$/.test(log.date)) {
      return { ok: false, error: '無效的日期格式' };
    }
    const root = getRootFolder_();
    const dataDir = getOrCreatePath_(root, ['經理工作日誌APP', 'data']);
    const logs = readJsonFile_(dataDir, 'logs.json', {});
    log.updatedAt = new Date().toISOString();
    delete log.isBaselineSeed;
    logs[log.date] = log;
    writeJsonFile_(dataDir, 'logs.json', logs);
    return { ok: true, date: log.date, updatedAt: log.updatedAt };
  } finally {
    lock.releaseLock();
  }
}

function gasDeleteLog(dateIso) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const root = getRootFolder_();
    const dataDir = getOrCreatePath_(root, ['經理工作日誌APP', 'data']);
    const logs = readJsonFile_(dataDir, 'logs.json', {});
    delete logs[dateIso];
    writeJsonFile_(dataDir, 'logs.json', logs);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function gasSaveTemplates(tplJsonString) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const root = getRootFolder_();
    const dataDir = getOrCreatePath_(root, ['經理工作日誌APP', 'data']);
    const templates = typeof tplJsonString === 'string' ? JSON.parse(tplJsonString) : tplJsonString;
    writeJsonFile_(dataDir, 'templates.json', templates);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function gasUploadPhoto(dateIso, dataUrl, filenameStem) {
  const match = String(dataUrl || '').match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) {
    return { ok: false, error: '無效的圖片格式' };
  }
  const mime = match[1];
  const bytes = Utilities.base64Decode(match[2]);
  const ext = mime.indexOf('png') >= 0 ? '.png' : mime.indexOf('webp') >= 0 ? '.webp' : '.jpg';
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(dateIso || '') ? dateIso : 'misc';
  const safeStem = String(filenameStem || 'photo').replace(/[^a-zA-Z0-9_\u4e00-\u9fff-]/g, '').slice(0, 32) || 'photo';
  const outName = Date.now() + '_' + safeStem + ext;

  const root = getRootFolder_();
  const targetDir = getOrCreatePath_(root, ['經理工作日誌APP', 'data', 'photos', safeDate]);
  const blob = Utilities.newBlob(bytes, mime, outName);
  const file = targetDir.createFile(blob);
  const rel = '經理工作日誌APP/data/photos/' + safeDate + '/' + outName;

  return {
    ok: true,
    name: outName,
    rel: rel,
    driveId: file.getId(),
  };
}

function gasListPhotoFolders() {
  const root = getRootFolder_();
  return { ok: true, folders: listLinePhotoFolders_(root) };
}

function gasListPhotos(folderName) {
  if (!folderName) return { ok: true, folder: '', photos: [] };
  const root = getRootFolder_();
  const targetDir = findFolderByPath_(root, ['09_巡檢及照片資料庫', '賴下載圖片', folderName]);
  if (!targetDir) return { ok: true, folder: folderName, photos: [] };

  const photos = [];
  const it = targetDir.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    const mime = f.getMimeType() || '';
    if (mime.indexOf('image/') !== 0) continue;
    if (photos.length >= 30) break;
    const name = f.getName();
    photos.push({
      name: name,
      rel: '09_巡檢及照片資料庫/賴下載圖片/' + folderName + '/' + name,
      driveId: f.getId(),
      dataUrl: fileToDataUrl_(f),
    });
  }
  photos.sort(function (a, b) {
    return a.name.localeCompare(b.name);
  });
  return { ok: true, folder: folderName, photos: photos };
}

function gasResolvePhotos(items) {
  const root = getRootFolder_();
  const map = {};
  if (!Array.isArray(items)) return { ok: true, map: map };
  for (let i = 0; i < items.length; i++) {
    const req = items[i];
    try {
      let file = null;
      if (req.driveId) {
        try {
          file = DriveApp.getFileById(req.driveId);
        } catch (e) {
          file = null;
        }
      }
      if (!file && req.rel) {
        const parts = String(req.rel).replace(/\\/g, '/').split('/').filter(Boolean);
        const fileName = parts.pop();
        const folder = findFolderByPath_(root, parts);
        if (folder && fileName) {
          const it = folder.getFilesByName(fileName);
          if (it.hasNext()) file = it.next();
        }
      }
      if (file) {
        map[req.key] = fileToDataUrl_(file);
      }
    } catch (e) {
      // 忽略單張找不到的圖片
    }
  }
  return { ok: true, map: map };
}

function gasSaveExportFiles(files) {
  if (!files || !files.length) {
    return { ok: false, error: '沒有要儲存的檔案' };
  }
  const root = getRootFolder_();
  const outDir = getOrCreatePath_(root, ['01_每日工作日誌']);
  const saved = [];

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const filename = String(f.filename || '').trim();
    if (!filename || !f.base64) continue;
    const lower = filename.toLowerCase();
    let mime = 'application/octet-stream';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) mime = 'image/jpeg';
    else if (lower.endsWith('.png')) mime = 'image/png';
    else if (lower.endsWith('.docx')) {
      mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    }
    const cleanB64 = String(f.base64).replace(/^data:[^;]+;base64,/, '');
    const bytes = Utilities.base64Decode(cleanB64);
    const blob = Utilities.newBlob(bytes, mime, filename);
    const created = writeBinaryFileOverwrite_(outDir, filename, blob);
    saved.push({ filename: filename, id: created.getId(), url: created.getUrl() });
  }

  return {
    ok: true,
    folderUrl: outDir.getUrl(),
    saved: saved,
  };
}
