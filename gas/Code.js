/**
 * WMS GAS BACKEND — Code.js (STANDALONE WEBHOOK FOR FONNTE & SUPABASE)
 * ====================================================================
 * Realtime & Super Cepat (< 150ms):
 * 1 Pesan WA = 1 Invoice
 * Pesan WA -> Webhook -> Tulis Raw Scan ke log_produk Supabase -> Return HTTP 200
 * (GAS MURNI PENCATAT PESAN, NOL KALKULASI STOK DI GAS)
 */

var SUPABASE_URL = 'https://ilhqerecxbywqrhfpbbc.supabase.co';
var SUPABASE_ANON_KEY = 'sb_publishable_tMgdx9b0XBAQei7WcKYvMg_QwJ-lopn';

// ===================================================
// DAFTAR GRUP WHATSAPP RESMI (ALLOWED GROUPS)
// Sesuai aturan baku Config.gs WMS Chocochips
// ===================================================
var ALLOWED_GROUPS_MUTASI = [
  "120363427883208118@g.us",
  "120363409655838712@g.us"
];

var ALLOWED_GROUPS_LOG_PRODUCT = [
  "120363426359702090@g.us",
  "120363430508883535@g.us",
  "6289651864089-1537358005@g.us",
  "120363410159735625@g.us",
  "120363410565626286@g.us"
];

/**
 * Entry point doPost
 */
function doPost(e) {
  try {
    if (!e) {
      return jsonResponse({ success: false, error: 'No request received' });
    }

    var payload = {};

    // 1. Coba parse JSON body
    if (e.postData && e.postData.contents) {
      try {
        payload = JSON.parse(e.postData.contents);
      } catch (errJson) {
        payload = e.parameter || {};
      }
    } else if (e.parameter) {
      payload = e.parameter;
    }

    if (payload.data && typeof payload.data === 'object') {
      payload = payload.data;
    }

    // 2. Intercept GDrive Image Upload (Foto komplain, bukti bayar, & backup Trello)
    if ((payload.base64File || payload.base64 || payload.trelloImageUrl) && (payload.fileName || payload.filename)) {
      return handleGDriveUpload(payload);
    }

    // 3. Intercept Send Email Notification (Pusat Resolusi & Manual Shipment)
    if (payload.action === 'sendEmail' || payload.type === 'sendEmail') {
      return handleSendEmail(payload);
    }
    if (payload.action === 'checkGmailThreadingAuth') {
      return handleCheckGmailThreadingAuth();
    }

    // 4. Action router khusus WMS Produksi Sheet Sync
    if (payload.action === 'pushPenerimaanProduksi' || payload.action === 'update_master_recount_delta') {
      return jsonResponse(handlePushPenerimaanProduksi(payload));
    }

    // 5. Action router khusus Google Calendar 2-Way Sync
    if (payload.action === 'syncCalendarEvent') {
      return handleGoogleCalendarSync(payload);
    }
    if (payload.action === 'fetchGoogleCalendar') {
      return handleGoogleCalendarFetch(payload);
    }

    return handleWhatsAppScan(payload);

  } catch (err) {
    Logger.log('doPost Error: ' + err.toString());
    return jsonResponse({ success: false, error: err.toString() });
  }
}

function doGet(e) {
  if (e && e.parameter && e.parameter.action === 'fetchGoogleCalendar') {
    return handleGoogleCalendarFetch({
      startDate: e.parameter.startDate || null,
      endDate: e.parameter.endDate || null,
    });
  }
  return jsonResponse({ success: true, status: 'WMS Webhook Active', timestamp: new Date().toISOString() });
}

/**
 * Handler utama WhatsApp scan (IN, OUT, SO)
 */
function handleWhatsAppScan(payload) {
  try {
    var sender = payload.sender || payload.pengirim || payload.from || payload.phone || '';
    var rawMember = String(payload.member || payload.participant || payload.author || payload.member_phone || '').trim().replace(/@(s\.whatsapp\.net|c\.us|lid)$/i, '');
    var actualSender = (rawMember && rawMember.indexOf('@g.us') === -1) ? rawMember : sender;
    var name = payload.pushname || payload.name || actualSender;
    var message = (payload.message || payload.pesan || payload.text || '').trim();
    
    if (!message) {
      return jsonResponse({ success: true, message: 'Empty message ignored.' });
    }

    if (message === 'PING TEST WEBHOOK') {
      return jsonResponse({ success: true, message: 'PING OK - Webhook Standalone Aktif' });
    }

    // Abaikan pesan informasi tugas picking, surat jalan, atau format broadcast pengiriman
    var upperMsg = message.toUpperCase();
    if (
      upperMsg.indexOf('TUGAS PICKING') > -1 ||
      upperMsg.indexOf('PICKING LIST') > -1 ||
      upperMsg.indexOf('DAFTAR BARANG YANG HARUS DIAMBIL') > -1 ||
      upperMsg.indexOf('SENT VIA FONNTE') > -1 ||
      upperMsg.indexOf('MOHON PICKER') > -1 ||
      upperMsg.indexOf('EKSPEDISI:') > -1 ||
      upperMsg.indexOf('*EKSPEDISI') > -1 ||
      upperMsg.indexOf('*ORDER ') > -1 ||
      upperMsg.indexOf('*NO SJ:*') > -1 ||
      upperMsg.indexOf('*ASAL:*') > -1 ||
      upperMsg.indexOf('SURAT JALAN') > -1
    ) {
      Logger.log('Pesan WA diabaikan: Format broadcast tugas picking / surat jalan bukan format scan.');
      return jsonResponse({ success: true, message: 'IGNORED_PICKING_TASK_BROADCAST' });
    }

    // 1. Ekstraksi dan Validasi Group ID (@g.us)
    var groupId = null;
    var candidates = [
      payload.group,
      payload.group_id,
      payload.chatId,
      payload.chat_id,
      payload.target,
      payload.sender,
      payload.pengirim,
      payload.from
    ];
    for (var g = 0; g < candidates.length; g++) {
      var cand = String(candidates[g] || '').trim();
      if (!cand) continue;
      if (cand.indexOf('@g.us') > -1) {
        groupId = cand;
        break;
      }
      if (cand.length >= 15 && /^[\d-]+$/.test(cand)) {
        var withSuffix = cand + '@g.us';
        if (ALLOWED_GROUPS_LOG_PRODUCT.indexOf(withSuffix) > -1 || ALLOWED_GROUPS_MUTASI.indexOf(withSuffix) > -1) {
          groupId = withSuffix;
          break;
        }
      }
    }

    // Wajib berasal dari grup WhatsApp resmi yang terdaftar
    var isGroupSo = ALLOWED_GROUPS_LOG_PRODUCT.indexOf(groupId) > -1;
    var isGroupMutasi = ALLOWED_GROUPS_MUTASI.indexOf(groupId) > -1;

    if (!groupId || (!isGroupSo && !isGroupMutasi)) {
      Logger.log('Pesan WA diabaikan: groupId=' + groupId + ' tidak terdaftar dalam grup resmi.');
      return jsonResponse({ success: true, message: 'IGNORED_UNAUTHORIZED_GROUP' });
    }

    // 2. Deduplikasi Webhook via CacheService (TTL 120s)
    var msgId = payload.id || payload.message_id || '';
    var dedupKey = msgId ? ('DEDUP_ID_' + msgId) : ('DEDUP_MSG_' + String(groupId).replace(/[^a-zA-Z0-9]/g, '') + '_' + message.length + '_' + encodeURIComponent(message.slice(0, 30)));
    try {
      var cache = CacheService.getScriptCache();
      if (cache && dedupKey.length > 8) {
        var existing = cache.get(dedupKey);
        if (existing) {
          Logger.log('Duplicate WA message ignored: ' + dedupKey);
          return jsonResponse({ success: true, message: 'Duplicate webhook ignored.' });
        }
        cache.put(dedupKey, 'PROCESSED', 120);
      }
    } catch (eDedup) {}
    
    var lines = message.split('\n');
    var currentType = '';
    var currentDeskripsi = '';
    var currentLokasi = '';
    var explicitInvoice = '';
    var rawItems = [];
    var operator = name + ' | ' + (actualSender || sender || groupId);
    
    var TYPE_IN = 'IN';
    var TYPE_OUT = 'OUT';
    var TYPE_SO = 'SO';
    var TYPE_ADJ_IN = 'ADJ_IN';
    var TYPE_ADJ_OUT = 'ADJ_OUT';
    
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      
      var upper = line.toUpperCase();
      
      // 1. Deteksi Header Tag (Harus diawali tag # atau kata perintah di awal baris)
      if (/^#?(SO|STOCK OPNAME|OPNAME)(\s|:|$)/i.test(line)) {
        currentType = TYPE_SO;
        var restSo = line.replace(/^#?(SO|STOCK OPNAME|OPNAME)[:\s]*/i, '').trim();
        if (restSo && !currentLokasi) currentLokasi = restSo;
        currentDeskripsi = 'Stock Opname WA';
        continue;
      }
      
      if (/^#?(IN|MASUK)(\s|:|$)/i.test(line)) {
        currentType = TYPE_IN;
        var restIn = line.replace(/^#?(IN|MASUK)[:\s]*/i, '').trim();
        var onProgIn = restIn.toUpperCase().match(/^(NEW|BIS)-?([O0-9]{3})$/);
        if (onProgIn) {
          if (!currentLokasi) currentLokasi = onProgIn[1] + onProgIn[2].replace(/O/g, '0');
        } else if (restIn && (restIn.toUpperCase().startsWith('WA') || restIn.length > 5)) {
           explicitInvoice = restIn.toUpperCase();
        } else if (restIn && !currentLokasi && !/^[A-Z0-9_]{5,}$/i.test(restIn)) {
           currentLokasi = restIn;
        }
        currentDeskripsi = 'IN';
        continue;
      }
      
      if (/^#?(OUT|KELUAR)(\s|:|$)/i.test(line)) {
        currentType = TYPE_OUT;
        var restOut = line.replace(/^#?(OUT|KELUAR)[:\s]*/i, '').trim();
        var onProgOut = restOut.toUpperCase().match(/^(NEW|BIS)-?([O0-9]{3})$/);
        if (onProgOut) {
          if (!currentLokasi) currentLokasi = onProgOut[1] + onProgOut[2].replace(/O/g, '0');
        } else if (restOut && (restOut.toUpperCase().startsWith('WA') || restOut.length > 5)) {
           explicitInvoice = restOut.toUpperCase();
        } else if (restOut && !currentLokasi && !/^[A-Z0-9_]{5,}$/i.test(restOut)) {
           currentLokasi = restOut;
        }
        currentDeskripsi = 'OUT';
        continue;
      }

      if (/^#?ADJ[-_]IN(\s|:|$)/i.test(line)) {
        currentType = TYPE_ADJ_IN;
        continue;
      }

      if (/^#?ADJ[-_]OUT(\s|:|$)/i.test(line)) {
        currentType = TYPE_ADJ_OUT;
        continue;
      }
      
      // 2. Deteksi Lokasi eksplisit (#LOK / #LOKASI / LOKASI / LOK)
      if (/^#?LOK(ASI)?[:\s]/i.test(line)) {
        currentLokasi = line.replace(/^#?LOK[ASI:]*\s*/i, '').trim();
        continue;
      }
      
      // 3. Deteksi Keterangan (#KET / KET)
      if (/^#?KET[:\s]/i.test(line)) {
        currentDeskripsi = line.replace(/^#?KET[:\s]*/i, '').trim();
        continue;
      }
      
      // 4. Deteksi jika baris awal adalah nama lokasi mandiri
      if (!currentLokasi && (upper.match(/^[A-Z][0-9]{2,4}$/) || upper.match(/^(NEW|BIS)-?[O0-9]{3}$/) || upper === 'SHOPEE' || upper === 'TIKTOK' || upper.indexOf('BLOK') === 0 || upper === 'STUDIO' || upper === 'PERBAIKAN')) {
        var normStandalone = upper.match(/^(NEW|BIS)-?([O0-9]{3})$/);
        currentLokasi = normStandalone ? (normStandalone[1] + normStandalone[2].replace(/O/g, '0')) : line;
        continue;
      }

      // 5. Abaikan baris obrolan, header broadcast, footer watermark, emoji, atau teks non-SKU
      if (
        /^[*_>•\-\[\]#]/.test(line) ||
        /[📦🔢🚨🚚🛒🏷️📍🙏━]/.test(line) ||
        /\b(QTY|PCS|ORDER|EXPEDISI|EKSPEDISI|TOTAL|KURIR|REKAP|SURAT JALAN|SENT VIA|BARCODE)\b/i.test(line)
      ) {
        continue;
      }
      
      // 6. Baris Item SKU & QTY
      var itemSku = upper;
      var itemQty = 1;
      
      if (upper.indexOf('|') > -1) {
        var partsPipe = upper.split('|');
        itemSku = partsPipe[0].trim();
        var parsedQtyPipe = parseInt(partsPipe[1].trim(), 10);
        if (!isNaN(parsedQtyPipe) && parsedQtyPipe > 0) {
          itemQty = parsedQtyPipe;
        }
      } else {
        var matchQty = upper.match(/^(.*?)\s+(\d+)$/);
        if (matchQty && matchQty[1] && matchQty[2]) {
          var qVal = parseInt(matchQty[2], 10);
          if (qVal > 0 && qVal <= 1000) {
            itemSku = matchQty[1].trim();
            itemQty = qVal;
          }
        }
      }

      // Validasi ketat SKU: SKU tidak boleh mengandung kalimat panjang (maks 2 kata jika ada spasi)
      if (itemSku.length < 2 || itemSku.length > 40 || (itemSku.indexOf(' ') > -1 && itemSku !== 'KOLI KARGO' && itemSku.split(' ').length > 2)) {
        continue;
      }
      
      var rawItemLoc = currentLokasi ? currentLokasi.trim() : 'Warehouse';
      var itemOnProg = rawItemLoc.toUpperCase().match(/^(NEW|BIS)-?([O0-9]{3})$/);
      var itemLokasi = itemOnProg ? (itemOnProg[1] + itemOnProg[2].replace(/O/g, '0')) : rawItemLoc;
      var itemType = currentType ? currentType : 'ANOMALI';
      var itemDeskripsi = currentDeskripsi || (itemType === 'ANOMALI' ? 'Scan Tanpa Tipe (Anomali)' : (itemType === TYPE_SO ? 'Stock Opname WA' : itemType));
      var itemArea = getArea(itemLokasi);

      // Cek apakah item dengan SKU, Lokasi, dan Tipe yang sama sudah ada di rawItems (Aggregasi Otomatis)
      var existingIdx = -1;
      for (var r = 0; r < rawItems.length; r++) {
        if (rawItems[r].sku === itemSku && rawItems[r].lokasi === itemLokasi && rawItems[r].type === itemType) {
          existingIdx = r;
          break;
        }
      }
      
      if (existingIdx > -1) {
        rawItems[existingIdx].qty += itemQty; // Jumlahkan Qty
      } else {
        rawItems.push({
          sku: itemSku,
          qty: itemQty,
          lokasi: itemLokasi,
          type: itemType,
          deskripsi: itemDeskripsi,
          area: itemArea
        });
      }
    }
    
    // Jika tidak ada tipe transaksi maupun lokasi valid yang terdeteksi,
    // abaikan pesan karena merupakan obrolan biasa di grup
    if (!currentType && !currentLokasi) {
      Logger.log('Pesan WA diabaikan: obrolan grup biasa (bukan format scan WMS).');
      return jsonResponse({ success: true, message: 'IGNORED_NON_SCAN_MESSAGE' });
    }
    
    if (rawItems.length === 0) {
      return jsonResponse({ success: true, message: 'Tidak ada baris SKU produk yang valid.' });
    }
    
    var lokasiFinal = currentLokasi ? currentLokasi.trim() : 'Warehouse';
    var typeFinal = currentType ? currentType : 'ANOMALI';
    var deskripsiFinal = currentDeskripsi || (typeFinal === 'ANOMALI' ? 'Scan Tanpa Tipe (Anomali)' : (typeFinal === TYPE_SO ? 'Stock Opname WA' : typeFinal));
    var areaFinal = getArea(lokasiFinal);
    
    // 1 PESAN WA = 1 INVOICE
    var invoice = explicitInvoice ? explicitInvoice : generateInvoice();
    var nowIso = new Date().toISOString();
    
    // Batch lookup metadata produk (1 request kilat jika <= 50 sku)
    var uniqueSkus = [];
    var skuSeen = {};
    for (var k = 0; k < rawItems.length; k++) {
      var s = rawItems[k].sku;
      if (!skuSeen[s]) {
        skuSeen[s] = true;
        uniqueSkus.push(s);
      }
    }
    
    var metaMap = {};
    if (uniqueSkus.length > 0) {
      try {
        var metaChunkSize = 40;
        for (var mi = 0; mi < uniqueSkus.length; mi += metaChunkSize) {
          var skuSlice = uniqueSkus.slice(mi, mi + metaChunkSize);
          var inClause = skuSlice.map(function(itemSku) { 
            return '"' + itemSku.replace(/"/g, '""') + '"'; 
          }).join(',');
          var metaResults = supabaseApiFetch('master_produk?sku=in.(' + encodeURIComponent(inClause) + ')&select=sku,nama_produk,size', 'GET');
          if (metaResults && metaResults.length > 0) {
            for (var m = 0; m < metaResults.length; m++) {
              var metaRow = metaResults[m];
              if (metaRow && metaRow.sku) {
                metaMap[metaRow.sku.toUpperCase()] = metaRow;
              }
            }
          }
        }
      } catch (eMeta) {
        Logger.log('Batch meta lookup warning: ' + eMeta.toString());
      }
    }
    
    var logEntries = [];
    for (var j = 0; j < rawItems.length; j++) {
      var it = rawItems[j];
      var meta = metaMap[it.sku];
      var nama_produk = meta ? meta.nama_produk : (it.sku === 'KOLI' ? 'Koli Kargo' : it.sku);
      var size = meta ? (meta.size || '-') : '-';
      
      logEntries.push({
        type: it.type || typeFinal,
        invoice: invoice,
        sku: it.sku,
        nama_produk: nama_produk,
        size: size,
        area: it.area || areaFinal,
        lokasi: it.lokasi || lokasiFinal,
        qty: it.qty,
        operator: operator,
        keterangan: it.deskripsi || deskripsiFinal,
        created_at: nowIso
      });
    }
    
    // Tulis ke log_produk Supabase (NOL KALKULASI DI GAS)
    supabaseApiFetch('log_produk', 'POST', logEntries);
    Logger.log('Insert log_produk success. Invoice=' + invoice + ', Items=' + logEntries.length);
    
    return jsonResponse({
      success: true,
      message: 'Scan berhasil dicatat ke log_produk.',
      invoice: invoice,
      type: typeFinal,
      total_items: logEntries.length
    });
    
  } catch (err) {
    Logger.log('Fonnte handler error: ' + err.toString());
    return jsonResponse({ success: false, error: err.toString() });
  }
}


/**
 * Fetch helper ke Supabase REST API
 */
function supabaseApiFetch(endpoint, method, payload) {
  var url = SUPABASE_URL + '/rest/v1/' + endpoint;
  var options = {
    method: method || 'GET',
    headers: {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': 'Bearer ' + SUPABASE_ANON_KEY,
      'Content-Type': 'application/json'
    },
    muteHttpExceptions: true
  };
  
  if (payload) {
    if (method === 'POST' || method === 'PATCH') {
      options.headers['Prefer'] = 'return=minimal';
    }
    options.payload = JSON.stringify(payload);
  }
  
  var response = UrlFetchApp.fetch(url, options);
  if (response.getResponseCode() >= 400) {
    throw new Error('Supabase API Error (' + response.getResponseCode() + '): ' + response.getContentText());
  }
  
  var text = response.getContentText();
  return text ? JSON.parse(text) : null;
}

function getArea(lokasi) {
  var l = String(lokasi || '').trim().toUpperCase();
  if (!l) return 'Anomali';
  var onProgMatch = l.match(/^(NEW|BIS)-?([O0-9]{3})$/);
  if (onProgMatch) {
    l = onProgMatch[1] + onProgMatch[2].replace(/O/g, '0');
  }
  if (/^[ABCDE]-?\d{1,4}$/.test(l)) return 'Warehouse';
  if (/^[FGHI]-?\d{1,4}$/.test(l)) return 'Warehouse 2';
  if (l === 'ONLINE' || l === 'OFFLINE') return 'Staging';
  if (/^(BELT|CARD|GIFT|BOX)(\d*|-?\d+)$/.test(l) || l === 'BELT' || l === 'CARD' || l === 'GIFT' || l === 'BOX') return 'Aksesoris';
  if (l === 'X' || /^X-?\d*$/.test(l) || l === 'TRANSIT' || l.indexOf('TRANSIT') === 0) return 'Transit';
  if (/^[RVZ]-?\d+$/.test(l) || l.indexOf('KOLI') === 0) return 'Kolian';
  if (/^(TIKTOK|SHOPEE|STUDIO|IGLIVE)$/.test(l) || l.indexOf('BLOK F') > -1 || l.indexOf('SHOPEE') > -1 || l.indexOf('TIKTOK') > -1 || l.indexOf('STUDIO') > -1 || l.indexOf('IGLIVE') > -1 || l.indexOf('IG LIVE') > -1) return 'Blok F';
  if (/^(NEW|BIS)\d{3}$/.test(l)) return 'OnProgress';
  if (l === 'SORTIR' || /^(CC|PMK|DF)-?\d*$/.test(l) || /^ST-?\d+$/.test(l) || l.indexOf('PERBAIKAN') > -1 || l.indexOf('CUCI') > -1 || l.indexOf('PERMAK') > -1 || l.indexOf('DEFECT') > -1 || l.indexOf('SORTIR') > -1) return 'Perbaikan';
  return 'Anomali';
}

function generateInvoice() {
  var dt = new Date();
  var pad = function(n) { return n < 10 ? '0' + n : n; };
  var randomStr = Math.random().toString(36).substring(2, 6).toUpperCase();
  return "WA" + dt.getFullYear() + pad(dt.getMonth()+1) + pad(dt.getDate()) + randomStr;
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Push data riwayat produksi ke Google Spreadsheet dengan formula =IMAGE(...)
 * Spreadsheet ID: 1fnW49pCI8X8-lYtmXljxB0GsZWKkQtKshV2R5-mlodk
 */
function handlePushPenerimaanProduksi(data) {
  try {
    var ssId = data.spreadsheetId || '1fnW49pCI8X8-lYtmXljxB0GsZWKkQtKshV2R5-mlodk';
    var targetSheetName = data.sheetName || 'Riwayat Produksi';

    var ss;
    try {
      ss = SpreadsheetApp.openById(ssId);
    } catch (eOpen) {
      ss = SpreadsheetApp.getActiveSpreadsheet();
      if (!ss) throw new Error('Tidak dapat membuka Spreadsheet dengan ID: ' + ssId + '. Pastikan script memiliki izin akses.');
    }

    var sheet = ss.getSheetByName(targetSheetName);
    if (!sheet) {
      sheet = ss.insertSheet(targetSheetName);
    }

    var headers = [
      'No',
      'Tanggal Penerimaan',
      'Kategori',
      'No Surat Jalan',
      'Kode Produksi',
      'Warna',
      'Size',
      'Qty (Pcs)',
      'Foto Produk',
      'Keterangan',
      'Operator',
      'Waktu Dibuat'
    ];

    if (sheet.getLastRow() === 0) {
      sheet.appendRow(headers);
      var headerRange = sheet.getRange(1, 1, 1, headers.length);
      headerRange.setBackground('#059669');
      headerRange.setFontColor('#FFFFFF');
      headerRange.setFontWeight('bold');
      headerRange.setHorizontalAlignment('center');
      headerRange.setVerticalAlignment('middle');
      sheet.setFrozenRows(1);
      sheet.setRowHeight(1, 36);

      sheet.setColumnWidth(1, 45);
      sheet.setColumnWidth(2, 120);
      sheet.setColumnWidth(3, 95);
      sheet.setColumnWidth(4, 140);
      sheet.setColumnWidth(5, 130);
      sheet.setColumnWidth(6, 110);
      sheet.setColumnWidth(7, 75);
      sheet.setColumnWidth(8, 80);
      sheet.setColumnWidth(9, 100);
      sheet.setColumnWidth(10, 180);
      sheet.setColumnWidth(11, 120);
      sheet.setColumnWidth(12, 140);
    }

    var items = data.items || [];
    if (!items || items.length === 0) {
      return { success: true, message: 'Tidak ada baris data item untuk ditambahkan.', count: 0 };
    }

    var startRow = sheet.getLastRow() + 1;
    var rowsToAdd = [];

    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var rowNumber = startRow + i;

      var fotoFormula = '-';
      var rawFoto = String(it.foto_url || '').trim();
      if (rawFoto && (rawFoto.indexOf('http://') === 0 || rawFoto.indexOf('https://') === 0)) {
        fotoFormula = '=IMAGE("' + rawFoto + '", 4, 60, 60)';
      }

      rowsToAdd.push([
        rowNumber - 1,
        it.tanggal_penerimaan || '',
        it.kategori || 'Lokal CMT',
        it.no_surat_jalan || '',
        it.kode_produksi || '',
        it.warna || '',
        it.size || '',
        Number(it.qty) || 0,
        fotoFormula,
        it.keterangan || '',
        it.operator || 'Operator',
        it.created_at || new Date().toISOString()
      ]);
    }

    if (rowsToAdd.length > 0) {
      var range = sheet.getRange(startRow, 1, rowsToAdd.length, headers.length);
      range.setValues(rowsToAdd);

      for (var r = 0; r < rowsToAdd.length; r++) {
        var cRow = startRow + r;
        sheet.setRowHeight(cRow, 65);
      }

      sheet.getRange(startRow, 1, rowsToAdd.length, 1).setHorizontalAlignment('center');
      sheet.getRange(startRow, 2, rowsToAdd.length, 1).setHorizontalAlignment('center');
      sheet.getRange(startRow, 3, rowsToAdd.length, 1).setHorizontalAlignment('center');
      sheet.getRange(startRow, 7, rowsToAdd.length, 2).setHorizontalAlignment('center');
      sheet.getRange(startRow, 9, rowsToAdd.length, 1).setHorizontalAlignment('center');
      sheet.getRange(startRow, 1, rowsToAdd.length, headers.length).setVerticalAlignment('middle');

      sheet.getRange(startRow, 1, rowsToAdd.length, headers.length).setBorder(
        true, true, true, true, true, true,
        '#E2E8F0', SpreadsheetApp.BorderStyle.SOLID
      );
    }

    return {
      success: true,
      message: 'Sukses menulis ' + rowsToAdd.length + ' baris dengan gambar ke Google Sheet!',
      count: rowsToAdd.length,
      sheetUrl: 'https://docs.google.com/spreadsheets/d/' + ssId + '/edit#gid=' + sheet.getSheetId()
    };
  } catch (err) {
    Logger.log('handlePushPenerimaanProduksi error: ' + err.toString());
    return {
      success: false,
      error: err.toString(),
      message: 'Gagal menulis ke Google Sheet: ' + err.toString()
    };
  }
}

function isValidTrelloAttachmentUrl(url) {
  var u = String(url || '').replace(/^\s+|\s+$/g, '');
  var isAllowedPrefix =
    u.indexOf('https://trello.com/1/cards/') === 0 ||
    u.indexOf('https://api.trello.com/1/cards/') === 0;
  return isAllowedPrefix && u.indexOf('/attachments/') > -1;
}

/**
 * Handle GDrive File Upload (Image: Bukti Bayar, Komplain, & Backup Trello)
 */
function handleGDriveUpload(payload) {
  try {
    payload = payload || {};
    var folderId = payload.folderId || '1oFx9WFm8Ch_DlOxw66WRy4nH-kIAXwcw';
    
    var folder;
    try {
      folder = DriveApp.getFolderById(folderId);
    } catch (fErr) {
      Logger.log('Folder ID tidak valid, menggunakan root folder: ' + fErr.toString());
      folder = DriveApp.getRootFolder();
    }

    if (payload.subFolderName) {
      try {
        var subFolders = folder.getFoldersByName(String(payload.subFolderName).trim());
        if (subFolders.hasNext()) {
          folder = subFolders.next();
        } else {
          folder = folder.createFolder(String(payload.subFolderName).trim());
          try {
            folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
          } catch (shareErr) {}
        }
      } catch (subErr) {
        Logger.log('Warning create subFolder: ' + subErr.toString());
      }
    }

    var fileName = payload.fileName || payload.filename || ('Upload_' + new Date().getTime() + '.jpg');
    var data = payload.base64File || payload.base64 || '';
    var trelloUrl = payload.trelloImageUrl || '';
    var blob;

    if (data) {
      if (data.indexOf(',') > -1) {
        data = data.split(',')[1];
      }
      var mimeType = payload.mimeType || 'image/jpeg';
      var decoded = Utilities.base64Decode(data);
      blob = Utilities.newBlob(decoded, mimeType, fileName);
    } else if (trelloUrl) {
      if (!isValidTrelloAttachmentUrl(trelloUrl)) {
        return jsonResponse({ success: false, error: 'URL lampiran Trello tidak valid.' });
      }
      var authHeader = payload.trelloAuthHeader ||
        'OAuth oauth_consumer_key="d4d21774e001c525d41aabbbb9b9940a", oauth_token="ATTA24c8656d86fe6a0499a0e81d8c8f2f0f200ec6e7d52a9259646c1e84e03943ac56487FCC"';
      var trelloRes = UrlFetchApp.fetch(trelloUrl, {
        method: 'get',
        headers: { Authorization: authHeader },
        muteHttpExceptions: true,
        followRedirects: true
      });
      var statusCode = trelloRes.getResponseCode();
      if (statusCode !== 200) {
        return jsonResponse({ success: false, error: 'Gagal mengambil foto Trello (HTTP ' + statusCode + ')' });
      }
      blob = trelloRes.getBlob();
      var fetchedType = String(blob.getContentType() || '').toLowerCase();
      if (fetchedType.indexOf('image/') !== 0) {
        return jsonResponse({ success: false, error: 'Respon Trello bukan file gambar (' + fetchedType + ')' });
      }
      blob.setName(fileName);
    } else {
      return jsonResponse({ success: false, error: 'Tidak ada data file base64 atau trelloImageUrl yang dikirim.' });
    }

    var file = folder.createFile(blob);
    
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (shareErr) {
      Logger.log('Warning sharing: ' + shareErr.toString());
    }
    
    return jsonResponse({
      success: true,
      url: file.getUrl(),
      id: file.getId(),
      fileId: file.getId(),
      name: file.getName()
    });
  } catch (err) {
    Logger.log('GDrive upload error: ' + err.toString());
    return jsonResponse({ success: false, error: err.toString() });
  }
}

/**
 * Helper: Jalankan 1x dari Apps Script Editor untuk menyetujui izin GmailApp (threading balasan email).
 */
function authorizeGmailThreading() {
  var threads = GmailApp.search('subject:"[RETUR BARANG]"', 0, 1);
  Logger.log('GmailApp threading authorized OK. Sample matched threads: ' + threads.length);
  return { authorized: true, matched: threads.length };
}

/**
 * Diagnostic read-only: cek apakah GmailApp sudah memiliki izin OAuth pada deployment ini.
 */
function handleCheckGmailThreadingAuth() {
  try {
    GmailApp.search('in:sent', 0, 1);
    return jsonResponse({ success: true, authorized: true });
  } catch (err) {
    return jsonResponse({ success: true, authorized: false, error: err.toString() });
  }
}

function normalizeEmailSubjectForMatch_(subj) {
  var s = String(subj || '').trim();
  while (/^(re|fwd|fw)\s*:\s*/i.test(s)) {
    s = s.replace(/^(re|fwd|fw)\s*:\s*/i, '').trim();
  }
  return s.replace(/\s+/g, ' ').toLowerCase();
}

function findExistingGmailThread_(replyThreadKey, replyBaseSubject) {
  var cleanKey = String(replyThreadKey || '').replace(/"/g, '').trim();
  if (cleanKey) {
    var keyThreads = GmailApp.search('subject:"' + cleanKey + '"', 0, 10) || [];
    var fallbackKeyThread = null;
    for (var i = keyThreads.length - 1; i >= 0; i--) {
      var th = keyThreads[i];
      var thSubj = String(th.getFirstMessageSubject() || '');
      if (thSubj.indexOf(cleanKey) === -1) continue;
      if (!/^re\s*:/i.test(thSubj.trim())) {
        return th;
      }
      if (!fallbackKeyThread) {
        fallbackKeyThread = th;
      }
    }
    if (fallbackKeyThread) {
      return fallbackKeyThread;
    }
  }

  var cleanBase = String(replyBaseSubject || '').replace(/"/g, '').trim();
  if (cleanBase) {
    var normalizedTarget = normalizeEmailSubjectForMatch_(cleanBase);
    var baseThreads = GmailApp.search('subject:"' + cleanBase + '"', 0, 5) || [];
    var fallbackBaseThread = null;
    for (var j = baseThreads.length - 1; j >= 0; j--) {
      var bth = baseThreads[j];
      var bSubj = String(bth.getFirstMessageSubject() || '');
      if (normalizeEmailSubjectForMatch_(bSubj) !== normalizedTarget) continue;
      if (!/^re\s*:/i.test(bSubj.trim())) {
        return bth;
      }
      if (!fallbackBaseThread) {
        fallbackBaseThread = bth;
      }
    }
    if (fallbackBaseThread) {
      return fallbackBaseThread;
    }
  }

  return null;
}

/**
 * Handle Pengiriman Email Notifikasi Resmi Chocochips (Pusat Resolusi & Manual Shipment)
 */
function handleSendEmail(payload) {
  try {
    payload = payload || {};
    var rawTo = String(payload.to || '');
    var toList = rawTo
      .split(/[,;\n]+/)
      .map(function(e) { return e.trim(); })
      .filter(function(e) { return e.indexOf('@') > 0; });
    var to = toList.join(',');

    var rawCc = String(payload.cc || '');
    var ccList = rawCc
      .split(/[,;\n]+/)
      .map(function(e) { return e.trim(); })
      .filter(function(e) { return e.indexOf('@') > 0; });
    var cc = ccList.join(',');

    var rawBcc = String(payload.bcc || '');
    var bccList = rawBcc
      .split(/[,;\n]+/)
      .map(function(e) { return e.trim(); })
      .filter(function(e) { return e.indexOf('@') > 0; });
    var bcc = bccList.join(',');

    var subject = payload.subject || 'Notifikasi Pesanan Chocochips';
    var htmlBody = payload.htmlBody || payload.body || '';
    var fromName = payload.fromName || 'Chocochips - Pusat Resolusi';

    if (!to || !htmlBody) {
      return jsonResponse({ success: false, error: 'Target email (to) dan isi pesan (htmlBody) harus diisi.' });
    }

    var inlineImages = {};
    var inlineImageCount = 0;
    if (payload.inlineImageUrls && typeof payload.inlineImageUrls === 'object') {
      var cidKeys = Object.keys(payload.inlineImageUrls);
      var maxInline = Math.min(cidKeys.length, 35);
      for (var k = 0; k < maxInline; k++) {
        var cid = cidKeys[k];
        var rawUrl = String(payload.inlineImageUrls[cid] || '').trim();
        if (!cid || !rawUrl) continue;
        var resolvedBlob = null;
        var driveMatch =
          rawUrl.match(/googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/) ||
          rawUrl.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) ||
          rawUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
        var driveFileId = driveMatch && driveMatch[1] ? driveMatch[1] : '';

        if (driveFileId) {
          try {
            var thumbRes = UrlFetchApp.fetch('https://lh3.googleusercontent.com/d/' + driveFileId + '=w240', {
              muteHttpExceptions: true
            });
            if (thumbRes.getResponseCode() === 200) {
              var tb = thumbRes.getBlob();
              var tbType = String(tb.getContentType() || '').toLowerCase();
              if (tbType.indexOf('image/') === 0) {
                resolvedBlob = tb.setName(cid + '.jpg');
              }
            }
          } catch (thumbErr) {
            Logger.log('Inline thumb fetch warn (' + cid + '): ' + thumbErr);
          }
          if (!resolvedBlob) {
            try {
              resolvedBlob = DriveApp.getFileById(driveFileId).getBlob().setName(cid + '.jpg');
            } catch (driveErr) {
              Logger.log('DriveApp inline image warn (' + cid + '): ' + driveErr);
            }
          }
        } else if (rawUrl.indexOf('http') === 0) {
          try {
            var imgRes = UrlFetchApp.fetch(rawUrl, { muteHttpExceptions: true });
            if (imgRes.getResponseCode() === 200) {
              var ib = imgRes.getBlob();
              var ibType = String(ib.getContentType() || '').toLowerCase();
              if (ibType.indexOf('image/') === 0) {
                resolvedBlob = ib.setName(cid + '.jpg');
              }
            }
          } catch (httpErr) {
            Logger.log('HTTP inline image warn (' + cid + '): ' + httpErr);
          }
        }

        if (resolvedBlob) {
          inlineImages[cid] = resolvedBlob;
          inlineImageCount++;
        } else {
          var fallbackImgUrl = driveFileId
            ? 'https://lh3.googleusercontent.com/d/' + driveFileId + '=w240'
            : rawUrl;
          htmlBody = htmlBody.split('cid:' + cid).join(fallbackImgUrl);
        }
      }
      if (cidKeys.length > maxInline) {
        for (var rem = maxInline; rem < cidKeys.length; rem++) {
          var remCid = cidKeys[rem];
          var remUrl = String(payload.inlineImageUrls[remCid] || '').trim();
          if (remCid && remUrl) {
            htmlBody = htmlBody.split('cid:' + remCid).join(remUrl);
          }
        }
      }
    }

    var attachmentBlobs = [];
    if (Array.isArray(payload.attachments) && payload.attachments.length > 0) {
      for (var i = 0; i < payload.attachments.length; i++) {
        var att = payload.attachments[i];
        if (!att || !att.base64) continue;
        var cleanB64 = String(att.base64).replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
        if (!cleanB64) continue;
        var decodedBytes = Utilities.base64Decode(cleanB64);
        var mimeType = att.mimeType || 'application/octet-stream';
        var fileName = att.fileName || ('lampiran_' + (i + 1) + '.xlsx');
        attachmentBlobs.push(Utilities.newBlob(decodedBytes, mimeType, fileName));
      }
    }

    var wantReply = payload.replyToThread === true || payload.replyToThread === 'true';
    var replyThreadKey = String(payload.replyThreadKey || '').trim();
    var replyBaseSubject = String(payload.replyBaseSubject || '').trim();
    var fallbackReason = '';
    var gmailAuthRequired = false;
    var gmailError = '';

    var mailOpts = {
      to: to,
      subject: subject,
      htmlBody: htmlBody,
      name: fromName
    };
    if (cc) {
      mailOpts.cc = cc;
    }
    if (bcc) {
      mailOpts.bcc = bcc;
    }
    if (payload.replyTo) {
      mailOpts.replyTo = payload.replyTo;
    }
    if (inlineImageCount > 0) {
      mailOpts.inlineImages = inlineImages;
    }
    if (attachmentBlobs.length > 0) {
      mailOpts.attachments = attachmentBlobs;
    }

    if (wantReply && (replyThreadKey || replyBaseSubject)) {
      try {
        var existingThread = findExistingGmailThread_(replyThreadKey, replyBaseSubject);
        if (existingThread) {
          var threadMsgs = existingThread.getMessages();
          var targetMsg = threadMsgs[threadMsgs.length - 1];
          var origRecipientsLower = (
            String(targetMsg.getTo() || '') + ',' +
            String(targetMsg.getCc() || '') + ',' +
            String(targetMsg.getFrom() || '')
          ).toLowerCase();

          var replyCcSeen = {};
          var replyCcList = [];
          for (var ci = 0; ci < ccList.length; ci++) {
            var ccEmail = ccList[ci];
            var ccLow = ccEmail.toLowerCase();
            if (!replyCcSeen[ccLow]) {
              replyCcSeen[ccLow] = true;
              replyCcList.push(ccEmail);
            }
          }
          for (var ti = 0; ti < toList.length; ti++) {
            var toEmail = toList[ti];
            var toLow = toEmail.toLowerCase();
            if (!replyCcSeen[toLow] && origRecipientsLower.indexOf(toLow) === -1) {
              replyCcSeen[toLow] = true;
              replyCcList.push(toEmail);
            }
          }

          var replyOpts = {
            htmlBody: htmlBody,
            name: fromName
          };
          if (replyCcList.length > 0) {
            replyOpts.cc = replyCcList.join(',');
          }
          if (bcc) {
            replyOpts.bcc = bcc;
          }
          if (payload.replyTo) {
            replyOpts.replyTo = payload.replyTo;
          }
          if (inlineImageCount > 0) {
            replyOpts.inlineImages = inlineImages;
          }
          if (attachmentBlobs.length > 0) {
            replyOpts.attachments = attachmentBlobs;
          }

          targetMsg.replyAll('Lihat detail pembaruan pada tampilan HTML email ini.', replyOpts);

          return jsonResponse({
            success: true,
            repliedInThread: true,
            threadId: existingThread.getId(),
            attachmentCount: attachmentBlobs.length,
            inlineImageCount: inlineImageCount,
            message: 'Email balasan terkirim dalam utas yang sama ke ' + to + (replyCcList.length ? ' (CC: ' + replyCcList.join(',') + ')' : '')
          });
        } else {
          fallbackReason = 'THREAD_NOT_FOUND';
          if (replyBaseSubject) {
            mailOpts.subject = replyBaseSubject;
          }
        }
      } catch (gmailErr) {
        gmailError = gmailErr.toString();
        gmailAuthRequired = /permission|authoriz|scope|mail\.google\.com|izin/i.test(gmailError);
        fallbackReason = gmailAuthRequired ? 'GMAIL_AUTH_REQUIRED' : 'GMAIL_REPLY_ERROR';
        Logger.log('GmailApp replyAll fallback (' + fallbackReason + '): ' + gmailError);
      }
    }

    MailApp.sendEmail(mailOpts);

    var sendRes = {
      success: true,
      repliedInThread: false,
      gmailAuthRequired: gmailAuthRequired,
      attachmentCount: attachmentBlobs.length,
      inlineImageCount: inlineImageCount,
      message: 'Email berhasil terkirim ke ' + to + (cc ? ' (CC: ' + cc + ')' : '') + (attachmentBlobs.length ? ' dengan ' + attachmentBlobs.length + ' lampiran' : '')
    };
    if (fallbackReason) {
      sendRes.fallbackReason = fallbackReason;
    }
    if (gmailError) {
      sendRes.gmailError = gmailError;
    }
    return jsonResponse(sendRes);
  } catch (err) {
    Logger.log('handleSendEmail error: ' + err.toString());
    return jsonResponse({ success: false, error: err.toString() });
  }
}

/**
 * Sinkronisasi Event Agenda WMS ke Google Calendar (Create, Update, Delete)
 */
function handleGoogleCalendarSync(payload) {
  try {
    var cal = CalendarApp.getDefaultCalendar();
    if (!cal) {
      return jsonResponse({ success: false, error: 'Google Calendar default tidak ditemukan.' });
    }

    var data = payload.eventData || payload;
    var googleEventId = data.google_event_id;

    // Aksi hapus event
    if (data.is_delete) {
      if (googleEventId) {
        try {
          var evToDelete = cal.getEventById(googleEventId);
          if (evToDelete) {
            evToDelete.deleteEvent();
          }
        } catch (delErr) {
          Logger.log('Gagal hapus event di Google Calendar: ' + delErr.toString());
        }
      }
      return jsonResponse({ success: true, action: 'deleted', google_event_id: null });
    }

    if (!data.start_date) {
      return jsonResponse({ success: false, error: 'Tanggal mulai (start_date) harus diisi.' });
    }

    var title = (data.title || 'Agenda WMS').trim();
    var descParts = [];
    if (data.description) descParts.push(data.description.trim());
    if (data.pic) descParts.push('PIC: ' + data.pic.trim());
    if (data.category) descParts.push('Kategori: ' + data.category);
    descParts.push('[WMS-ID: ' + (data.id || '') + ']');

    var options = {
      description: descParts.join('\n'),
      location: (data.location || '').trim()
    };

    var startParts = data.start_date.split('-');
    var sYear = parseInt(startParts[0], 10);
    var sMonth = parseInt(startParts[1], 10) - 1;
    var sDay = parseInt(startParts[2], 10);

    var endParts = (data.end_date || data.start_date).split('-');
    var eYear = parseInt(endParts[0], 10);
    var eMonth = parseInt(endParts[1], 10) - 1;
    var eDay = parseInt(endParts[2], 10);

    var targetEvent = null;
    if (googleEventId) {
      try {
        targetEvent = cal.getEventById(googleEventId);
      } catch (findErr) {
        Logger.log('Event id tidak ditemukan di Google Calendar: ' + findErr.toString());
      }
    }

    // Jika google_event_id tidak disediakan / tidak ditemukan, cari event yang sudah ada berdasarkan WMS-ID atau judul + rentang tanggal
    if (!targetEvent && data.id) {
      try {
        var searchStart = new Date(sYear, sMonth, sDay - 1);
        var searchEnd = new Date(eYear, eMonth, eDay + 2);
        var rangeEvents = cal.getEvents(searchStart, searchEnd);
        for (var rIdx = 0; rIdx < rangeEvents.length; rIdx++) {
          var evCand = rangeEvents[rIdx];
          var evDesc = evCand.getDescription() || '';
          if (evDesc.indexOf('[WMS-ID: ' + data.id + ']') > -1) {
            targetEvent = evCand;
            break;
          }
          if (evCand.getTitle().trim().toLowerCase() === title.toLowerCase()) {
            targetEvent = evCand;
            break;
          }
        }
      } catch (searchErr) {
        Logger.log('Pencarian event Google Calendar fallback error: ' + searchErr.toString());
      }
    }

    var isAllDay = Boolean(data.is_all_day || !data.start_time);

    if (isAllDay) {
      var dStart = new Date(sYear, sMonth, sDay);
      var dEnd = new Date(eYear, eMonth, eDay);
      // Di Google Calendar, end date untuk all-day event bersifat exclusive (tambah 1 hari)
      dEnd.setDate(dEnd.getDate() + 1);

      if (targetEvent) {
        targetEvent.setTitle(title);
        targetEvent.setAllDayDates(dStart, dEnd);
        targetEvent.setDescription(options.description);
        targetEvent.setLocation(options.location);
      } else {
        targetEvent = cal.createAllDayEvent(title, dStart, dEnd, options);
      }
    } else {
      var sTimeParts = (data.start_time || '09:00').split(':');
      var sHour = parseInt(sTimeParts[0], 10) || 9;
      var sMin = parseInt(sTimeParts[1], 10) || 0;

      var eTimeParts = (data.end_time || (sHour + 1) + ':' + sMin).split(':');
      var eHour = parseInt(eTimeParts[0], 10) || (sHour + 1);
      var eMin = parseInt(eTimeParts[1], 10) || 0;

      var dtStart = new Date(sYear, sMonth, sDay, sHour, sMin, 0);
      var dtEnd = new Date(eYear, eMonth, eDay, eHour, eMin, 0);

      // Pastikan dtEnd >= dtStart
      if (dtEnd <= dtStart) {
        dtEnd = new Date(dtStart.getTime() + (60 * 60 * 1000));
      }

      if (targetEvent) {
        targetEvent.setTitle(title);
        targetEvent.setTime(dtStart, dtEnd);
        targetEvent.setDescription(options.description);
        targetEvent.setLocation(options.location);
      } else {
        targetEvent = cal.createEvent(title, dtStart, dtEnd, options);
      }
    }

    return jsonResponse({
      success: true,
      google_event_id: targetEvent ? targetEvent.getId() : null,
      message: 'Berhasil disinkronkan dengan Google Calendar'
    });
  } catch (err) {
    Logger.log('handleGoogleCalendarSync error: ' + err.toString());
    return jsonResponse({ success: false, error: err.toString() });
  }
}

/**
 * Menarik daftar event dari Google Calendar ke WMS
 */
function handleGoogleCalendarFetch(payload) {
  try {
    var cal = CalendarApp.getDefaultCalendar();
    if (!cal) {
      return jsonResponse({ success: false, error: 'Google Calendar default tidak ditemukan.' });
    }

    var now = new Date();
    // Default rentang: 30 hari ke belakang s/d 90 hari ke depan
    var startTime = payload.startDate ? new Date(payload.startDate) : new Date(now.getTime() - (60 * 24 * 3600 * 1000));
    var endTime = payload.endDate ? new Date(payload.endDate) : new Date(now.getTime() + (180 * 24 * 3600 * 1000));

    var events = cal.getEvents(startTime, endTime);
    var list = [];

    var pad = function(n) { return (n < 10 ? '0' : '') + n; };

    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      var isAllDay = ev.isAllDayEvent();
      var sDate = ev.getStartTime();
      var eDate = ev.getEndTime();

      var desc = ev.getDescription() || '';
      var wmsIdMatch = desc.match(/\[WMS-ID:\s*([^\]]+)\]/);
      var wmsId = wmsIdMatch ? wmsIdMatch[1].trim() : null;

      var sDateStr = sDate.getFullYear() + '-' + pad(sDate.getMonth() + 1) + '-' + pad(sDate.getDate());
      var eDateStr = '';
      if (isAllDay) {
        // Kurangi 1 hari karena Google Calendar menyimpan end date all-day secara exclusive (+1 hari)
        var adjEnd = new Date(eDate.getTime() - (24 * 3600 * 1000));
        if (adjEnd < sDate) adjEnd = sDate;
        eDateStr = adjEnd.getFullYear() + '-' + pad(adjEnd.getMonth() + 1) + '-' + pad(adjEnd.getDate());
      } else {
        eDateStr = eDate.getFullYear() + '-' + pad(eDate.getMonth() + 1) + '-' + pad(eDate.getDate());
      }

      var sTimeStr = isAllDay ? '' : (pad(sDate.getHours()) + ':' + pad(sDate.getMinutes()));
      var eTimeStr = isAllDay ? '' : (pad(eDate.getHours()) + ':' + pad(eDate.getMinutes()));

      var lastUpdatedStr = '';
      try {
        if (ev.getLastUpdated) {
          lastUpdatedStr = ev.getLastUpdated().toISOString();
        }
      } catch (upErr) {}

      var cleanDesc = desc;
      var picMatch = desc.match(/PIC:\s*([^\n\r]+)/i);
      var picVal = picMatch ? picMatch[1].trim() : '';
      var catMatch = desc.match(/Kategori:\s*([^\n\r]+)/i);
      var catVal = catMatch ? catMatch[1].trim() : '';

      cleanDesc = cleanDesc
        .replace(/\[WMS-ID:\s*[^\\\]]+\]/gi, '')
        .replace(/PIC:\s*[^\n\r]+/gi, '')
        .replace(/Kategori:\s*[^\n\r]+/gi, '')
        .trim();

      list.push({
        google_event_id: ev.getId(),
        wms_id: wmsId,
        title: ev.getTitle() || 'Tanpa Judul',
        description: cleanDesc,
        location: ev.getLocation() || '',
        start_date: sDateStr,
        end_date: eDateStr,
        start_time: sTimeStr,
        end_time: eTimeStr,
        is_all_day: isAllDay,
        pic: picVal,
        category: catVal,
        updated_at: lastUpdatedStr
      });
    }

    return jsonResponse({
      success: true,
      events: list,
      count: list.length
    });
  } catch (err) {
    Logger.log('handleGoogleCalendarFetch error: ' + err.toString());
    return jsonResponse({ success: false, error: err.toString() });
  }
}

