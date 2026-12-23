/**
 * WMS GAS BACKEND — fonnte_handler.gs
 * ====================================
 * Menangani request Webhook dari WhatsApp (Fonnte).
 * Format Payload: { sender, name, message }
 * 
 * Flow:
 * 1 Pesan WA = 1 Invoice
 * Pesan WA -> Webhook -> Tulis Raw Scan ke log_produk Supabase -> Return HTTP 200
 * (GAS MURNI PENCATAT PESAN, NOL KALKULASI STOK DI GAS)
 */

/**
 * Fetch helper untuk memanggil Supabase REST API dari dalam GAS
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
      var rawLine = lines[i].trim();
      if (!rawLine) continue;

      // Bersihkan pembungkus markdown WA (`...`, *...*, _..._, ~...~) agar copas `#OUT WA...` tetap terbaca
      var line = rawLine.replace(/^[`*_~\[\]]+|[`*_~\[\]]+$/g, '').trim();
      if (!line) continue;

      var upper = line.toUpperCase();

      // 0. Deteksi baris mandiri berisi kode invoice picking (misal operator ketik #OUT di baris 1 lalu scan QR WA261204... di baris 2)
      var standaloneInvMatch = upper.match(/^#?(WA\d{6}[A-Z]{2,4}[A-Z0-9]{3,10})$/);
      if (standaloneInvMatch) {
        if (!explicitInvoice) {
          explicitInvoice = standaloneInvMatch[1];
        }
        if (!currentType) {
          currentType = TYPE_OUT;
          currentDeskripsi = 'OUT';
        }
        continue;
      }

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
        var restIn = line.replace(/^#?(IN|MASUK)[:\s]*/i, '').replace(/^[`*_~\[\]]+|[`*_~\[\]]+$/g, '').trim();
        var invMatchIn = restIn.toUpperCase().match(/\bWA[A-Z0-9]{8,22}\b/);
        var onProgIn = restIn.toUpperCase().match(/^(NEW|BIS)-?([O0-9]{3})$/);
        if (invMatchIn) {
          if (!explicitInvoice) explicitInvoice = invMatchIn[0];
        } else if (onProgIn) {
          if (!currentLokasi) currentLokasi = onProgIn[1] + onProgIn[2].replace(/O/g, '0');
        } else if (restIn && !explicitInvoice && (restIn.toUpperCase().startsWith('WA') || restIn.length > 5)) {
          explicitInvoice = restIn.split(/\s+/)[0].toUpperCase();
        } else if (restIn && !currentLokasi && !/^[A-Z0-9_]{5,}$/i.test(restIn)) {
          currentLokasi = restIn;
        }
        currentDeskripsi = 'IN';
        continue;
      }

      if (/^#?(OUT|KELUAR)(\s|:|$)/i.test(line)) {
        currentType = TYPE_OUT;
        var restOut = line.replace(/^#?(OUT|KELUAR)[:\s]*/i, '').replace(/^[`*_~\[\]]+|[`*_~\[\]]+$/g, '').trim();
        var invMatchOut = restOut.toUpperCase().match(/\bWA[A-Z0-9]{8,22}\b/);
        var onProgOut = restOut.toUpperCase().match(/^(NEW|BIS)-?([O0-9]{3})$/);
        if (invMatchOut) {
          if (!explicitInvoice) explicitInvoice = invMatchOut[0];
        } else if (onProgOut) {
          if (!currentLokasi) currentLokasi = onProgOut[1] + onProgOut[2].replace(/O/g, '0');
        } else if (restOut && !explicitInvoice && (restOut.toUpperCase().startsWith('WA') || restOut.length > 5)) {
          explicitInvoice = restOut.split(/\s+/)[0].toUpperCase();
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
        /^[*_>•\-\[\]#]/.test(rawLine) ||
        /[📦🔢🚨🚚🛒🏷️📍🙏━]/.test(rawLine) ||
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

    // Sinkronisasi Otomatis 24/7 ke Tugas Picking (picking_list) berdasarkan invoice_picking yang cocok
    var pickingSyncResult = null;
    if (explicitInvoice && (typeFinal === TYPE_OUT || typeFinal === TYPE_ADJ_OUT || typeFinal === TYPE_IN || typeFinal === TYPE_ADJ_IN)) {
      try {
        pickingSyncResult = syncWaOutToPickingList(invoice, operator);
      } catch (ePickSync) {
        Logger.log('syncWaOutToPickingList warning: ' + ePickSync.toString());
      }
    }
    
    return jsonResponse({
      success: true,
      message: 'Scan berhasil dicatat ke log_produk.',
      invoice: invoice,
      type: typeFinal,
      total_items: logEntries.length,
      picking_sync: pickingSyncResult
    });
    
  } catch (err) {
    Logger.log('Fonnte handler error: ' + err.toString());
    return jsonResponse({ success: false, error: err.toString() });
  }
}

/**
 * Bersihkan nama operator WA ("Vina | 62812..." -> "Vina")
 */
function cleanWaOperatorName(rawOp) {
  var s = String(rawOp || '').trim();
  if (!s) return 'Picker WA';
  if (s.indexOf('|') > -1) {
    var left = s.split('|')[0].trim();
    if (left) return left;
  }
  return s;
}

/**
 * Sinkronisasi otomatis 24/7 saat operator submit scan WA #OUT [invoice_picking]:
 * - Mencocokkan invoice WA persis terhadap picking_list.invoice_picking
 * - Menghitung total qty_picked aktual per SKU dari seluruh log_produk ber-invoice sama
 * - Memperbarui qty_picked, lokasi rak aktual, picker_name, dan status = 'SELESAI'
 *   (termasuk kondisi kurang/sebagian agar tetap bisa diklik "Lanjutkan Sisa" di Tugas Picking)
 */
function syncWaOutToPickingList(invoice, rawOperator) {
  var invClean = String(invoice || '').trim().toUpperCase();
  if (!invClean) return null;

  var pickingRows = supabaseApiFetch(
    'picking_list?invoice_picking=ilike.' + encodeURIComponent(invClean) +
    '&select=id,no_sj,sku,qty_req,qty_picked,status,lokasi,picker_name&limit=1000',
    'GET'
  );
  if (!pickingRows || !pickingRows.length) {
    return { matched: false, invoice: invClean };
  }

  var allLogs = supabaseApiFetch(
    'log_produk?invoice=ilike.' + encodeURIComponent(invClean) +
    '&select=type,sku,qty,lokasi,operator&limit=2000',
    'GET'
  );
  if (!allLogs || !allLogs.length) {
    return { matched: true, invoice: invClean, updated: 0 };
  }

  var qtyBySku = {};
  var locMapBySku = {};
  var pickerBySku = {};
  var fallbackPicker = cleanWaOperatorName(rawOperator);
  var hasAnyOut = false;

  for (var i = 0; i < allLogs.length; i++) {
    var row = allLogs[i];
    if (!row || !row.sku) continue;
    var sku = String(row.sku).trim().toUpperCase();
    var t = String(row.type || '').trim().toUpperCase();
    var q = Number(row.qty) || 0;
    if (q <= 0) continue;

    if (!qtyBySku[sku]) qtyBySku[sku] = 0;
    if (!locMapBySku[sku]) locMapBySku[sku] = {};

    var lok = String(row.lokasi || '').trim().toUpperCase();
    if (t === 'OUT' || t === 'ADJ_OUT') {
      hasAnyOut = true;
      qtyBySku[sku] += q;
      if (lok && lok !== '-' && lok !== 'WAREHOUSE' && lok !== 'TANPA LOKASI') {
        locMapBySku[sku][lok] = (locMapBySku[sku][lok] || 0) + q;
      }
      if (row.operator) {
        pickerBySku[sku] = cleanWaOperatorName(row.operator);
      }
    } else if (t === 'IN' || t === 'ADJ_IN') {
      qtyBySku[sku] -= q;
      if (lok && locMapBySku[sku][lok]) {
        locMapBySku[sku][lok] = Math.max(0, locMapBySku[sku][lok] - q);
      }
    }
  }

  if (!hasAnyOut) {
    return { matched: true, invoice: invClean, updated: 0, skipped: 'NO_OUT_LOGS' };
  }

  var updatedCount = 0;
  var noSj = pickingRows[0].no_sj || '';

  for (var j = 0; j < pickingRows.length; j++) {
    var pRow = pickingRows[j];
    var pSku = String(pRow.sku || '').trim().toUpperCase();
    var pickedQty = Math.max(0, Number(qtyBySku[pSku]) || 0);

    var lokSummary = pRow.lokasi || '-';
    if (pickedQty > 0 && locMapBySku[pSku]) {
      var locParts = [];
      var locKeys = Object.keys(locMapBySku[pSku]);
      for (var k = 0; k < locKeys.length; k++) {
        var lk = locKeys[k];
        var lq = Number(locMapBySku[pSku][lk]) || 0;
        if (lq > 0) {
          locParts.push(locKeys.length > 1 ? (lk + ' (' + lq + ')') : lk);
        }
      }
      if (locParts.length > 0) {
        lokSummary = locParts.join(', ');
      }
    }

    var actualPicker = pickerBySku[pSku] || (pRow.picker_name ? String(pRow.picker_name).trim() : '') || fallbackPicker;

    var alreadySynced =
      String(pRow.status || '').toUpperCase() === 'SELESAI' &&
      Number(pRow.qty_picked || 0) === pickedQty &&
      String(pRow.picker_name || '').trim() === actualPicker &&
      String(pRow.lokasi || '-').trim() === lokSummary;

    if (alreadySynced) continue;

    var patchBody = {
      qty_picked: pickedQty,
      status: 'SELESAI',
      picker_name: actualPicker,
      lokasi: lokSummary
    };

    try {
      supabaseApiFetch('picking_list?id=eq.' + encodeURIComponent(String(pRow.id)), 'PATCH', patchBody);
      updatedCount++;
    } catch (ePatch) {
      Logger.log('Patch picking_list id=' + pRow.id + ' gagal: ' + ePatch.toString());
    }
  }

  // Safety sweep agar 0 baris tertinggal non-SELESAI pada invoice_picking ini
  try {
    supabaseApiFetch(
      'picking_list?invoice_picking=ilike.' + encodeURIComponent(invClean) + '&status=neq.SELESAI',
      'PATCH',
      { status: 'SELESAI', picker_name: fallbackPicker }
    );
  } catch (eSweep) {}

  Logger.log('syncWaOutToPickingList OK: invoice=' + invClean + ', no_sj=' + noSj + ', updated=' + updatedCount + '/' + pickingRows.length);
  return {
    matched: true,
    invoice: invClean,
    no_sj: noSj,
    updated: updatedCount,
    total_rows: pickingRows.length
  };
}

