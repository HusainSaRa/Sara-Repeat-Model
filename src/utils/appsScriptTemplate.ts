export const GOOGLE_APPS_SCRIPT_CODE = `/**
 * Sara Repeat Model Requirements - Real-Time Google Sheets Sync Script
 * Paste this complete code into Extensions > Apps Script inside your Google Sheet.
 * Then Deploy > New Deployment > Web App > Execute as: Me > Who has access: Anyone.
 */

const SHEETS = {
  CREDENTIALS: 'Credentials',
  SHOPS: 'Shops',
  SIZES: 'Sizes',
  MASTER: 'Master',
  ORDERS: 'Orders',
  ORDER_ITEMS: 'OrderItems',
  SETTINGS: 'Settings',
};

// Run this function once in Apps Script editor to grant Sheet + Email permissions
function authorizeEmail() {
  SpreadsheetApp.getActiveSpreadsheet();
  const quota = MailApp.getRemainingDailyQuota();
  Logger.log('Email permission granted! Remaining daily email quota: ' + quota);
}

function getOrCreateSheet(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    if (headers && headers.length > 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length)
        .setFontWeight('bold')
        .setBackground('#312e81')
        .setFontColor('#ffffff');
      sheet.setFrozenRows(1);
    }
  } else if (headers && headers.length > 0) {
    const existingCols = sheet.getLastColumn();
    if (existingCols < headers.length) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length)
        .setFontWeight('bold')
        .setBackground('#312e81')
        .setFontColor('#ffffff');
    } else {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    }
  }
  return sheet;
}

function initAllSheets(ss) {
  getOrCreateSheet(ss, SHEETS.CREDENTIALS, ['ID', 'S.No', 'Shop', 'User ID', 'Password', 'Role', 'Status']);
  getOrCreateSheet(ss, SHEETS.SHOPS, ['ID', 'S.No', 'Shop Name', 'Shop Prefix', 'Status']);
  getOrCreateSheet(ss, SHEETS.SIZES, ['ID', 'S.No', 'Size Name', 'Sizes (Sorted)', 'Status']);
  getOrCreateSheet(ss, SHEETS.MASTER, ['ID', 'S.No', 'Category', 'Model', 'Colour', 'Size']);
  getOrCreateSheet(ss, SHEETS.ORDERS, [
    'ID', 'Order Number', 'Shop Prefix', 'Date', 'Order Qty',
    'Received By Admin', 'Received At', 'Order Retention', 'Created By', 'Created At', 'Order Type',
    'Goods Received', 'Goods Received At', 'Goods Received Date', 'Goods Received By'
  ]);
  getOrCreateSheet(ss, SHEETS.ORDER_ITEMS, [
    'Order Number', 'Shop Prefix', 'Date', 'Model Number',
    'Colour', 'Size Name', 'Size Breakdown', 'Item Total Qty', 'Image URL',
    'Item Type', 'Category', 'Brand', 'Fabric', 'Total No. of Model Order', 'Qty Per Model', 'Note'
  ]);
  getOrCreateSheet(ss, SHEETS.SETTINGS, ['Key', 'Value']);
}

function doGet(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    initAllSheets(ss);

    const action = (e && e.parameter && e.parameter.action) || 'ping';
    if (action === 'ping') {
      return ContentService.createTextOutput(JSON.stringify({
        ok: true,
        message: 'Sara Repeat Model Requirements Google Script Connected!',
        spreadsheetName: ss.getName(),
        timestamp: Date.now()
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'getAll') {
      const readRows = (sheetName) => {
        const sheet = ss.getSheetByName(sheetName);
        if (!sheet || sheet.getLastRow() <= 1) return [];
        const data = sheet.getDataRange().getValues();
        return data.slice(1);
      };

      const credentials = readRows(SHEETS.CREDENTIALS)
        .filter(r => r[0] || r[3])
        .map(r => ({
          id: String(r[0] || Utilities.getUuid()),
          shop: String(r[2] || 'ALL'),
          userId: String(r[3] || ''),
          password: String(r[4] || ''),
          role: String(r[5] || 'STORE') === 'ADMIN' ? 'ADMIN' : 'STORE',
          status: String(r[6] || 'ACTIVE') === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
        }));

      const shops = readRows(SHEETS.SHOPS)
        .filter(r => r[0] || r[2])
        .map(r => ({
          id: String(r[0] || Utilities.getUuid()),
          shopName: String(r[2] || ''),
          shopPrefix: String(r[3] || '').toUpperCase(),
          status: String(r[4] || 'ACTIVE') === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
        }));

      const sizes = readRows(SHEETS.SIZES)
        .filter(r => r[0] || r[2])
        .map(r => ({
          id: String(r[0] || Utilities.getUuid()),
          sizeName: String(r[2] || ''),
          sizes: String(r[3] || '').split(',').map(s => s.trim()).filter(Boolean),
          status: String(r[4] || 'ACTIVE') === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
        }));

      const skipMaster = e && e.parameter && e.parameter.skipMaster === '1';
      const master = skipMaster
        ? null
        : readRows(SHEETS.MASTER)
            .filter(r => r[0] || r[3])
            .map(r => ({
              id: String(r[0] || Utilities.getUuid()),
              category: String(r[2] || ''),
              model: String(r[3] || '').toUpperCase(),
              colour: String(r[4] || '').toUpperCase(),
              size: String(r[5] || '').toUpperCase(),
            }));

      const itemRows = readRows(SHEETS.ORDER_ITEMS);
      const itemsByOrder = {};
      itemRows.forEach((r, idx) => {
        const orderNo = String(r[0] || '');
        if (!orderNo) return;
        let sizeQtys = [];
        try {
          sizeQtys = JSON.parse(String(r[6] || '[]'));
        } catch (err) {
          sizeQtys = [];
        }
        if (!itemsByOrder[orderNo]) itemsByOrder[orderNo] = [];
        itemsByOrder[orderNo].push({
          id: 'item-' + idx + '-' + orderNo,
          modelNumber: String(r[3] || ''),
          colour: String(r[4] || ''),
          sizeName: String(r[5] || ''),
          sizeQtys: sizeQtys,
          totalQty: Number(r[7] || 0),
          imageUrl: String(r[8] || ''),
          itemType: String(r[9] || '').toUpperCase() === 'NEW' ? 'NEW' : 'REPEAT',
          category: String(r[10] || ''),
          brand: String(r[11] || ''),
          fabric: String(r[12] || ''),
          modelCount: r[13] ? Number(r[13]) : undefined,
          qtyPerSize: r[14] ? Number(r[14]) : undefined,
          qtyPerModel: r[14] ? Number(r[14]) : undefined,
          note: String(r[15] || ''),
        });
      });

      const orders = readRows(SHEETS.ORDERS)
        .filter(r => r[0] || r[1])
        .map(r => {
          const orderNo = String(r[1] || '');
          const received = String(r[5]).toUpperCase() === 'YES' || r[5] === true;
          const receivedAt = r[6] ? Number(r[6]) : null;
          const formattedDate = r[3] instanceof Date
            ? Utilities.formatDate(r[3], ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd')
            : String(r[3] || '');
          const goodsReceived = String(r[11] || '').toUpperCase() === 'RECEIVED' || String(r[11] || '').toUpperCase() === 'YES' || r[11] === true;
          const goodsReceivedAt = r[12] ? Number(r[12]) : null;
          const goodsReceivedDate = r[13] instanceof Date
            ? Utilities.formatDate(r[13], ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd')
            : String(r[13] || '');
          const goodsReceivedBy = String(r[14] || '');
          const orderItems = itemsByOrder[orderNo] || [];
          const rawOrderType = String(r[10] || '').toUpperCase();
          const detectedType = rawOrderType === 'NEW'
            ? 'NEW'
            : (orderItems.length > 0 && orderItems.every(it => it.itemType === 'NEW') ? 'NEW' : 'REPEAT');
          return {
            id: String(r[0] || Utilities.getUuid()),
            orderType: detectedType,
            orderNumber: orderNo,
            shopPrefix: String(r[2] || ''),
            date: formattedDate,
            orderQty: Number(r[4] || 0),
            receivedByAdmin: received,
            receivedAt: receivedAt,
            goodsReceived: goodsReceived,
            goodsReceivedAt: goodsReceivedAt,
            goodsReceivedDate: goodsReceivedDate || null,
            goodsReceivedBy: goodsReceivedBy || null,
            createdBy: String(r[8] || 'admin'),
            createdAt: r[9] ? Number(r[9]) : Date.now(),
            items: orderItems,
          };
        });

      const settingRows = readRows(SHEETS.SETTINGS);
      const settingsMap = {};
      settingRows.forEach(r => { settingsMap[String(r[0])] = String(r[1] || ''); });

      const responseData = {
        credentials,
        shops,
        sizes,
        orders,
        settings: {
          notifyEmail1: settingsMap.notifyEmail1 || '',
          notifyEmail2: settingsMap.notifyEmail2 || '',
          notifyEmail3: settingsMap.notifyEmail3 || '',
          notifyEmail4: settingsMap.notifyEmail4 || '',
          notifyEmail5: settingsMap.notifyEmail5 || '',
          emailWebhookUrl: settingsMap.emailWebhookUrl || settingsMap.whatsappWebhookUrl || '',
          loginPhotoUrl: settingsMap.loginPhotoUrl || '',
          backgroundPhotoUrl: settingsMap.backgroundPhotoUrl || '',
        }
      };
      if (!skipMaster) {
        responseData.master = master;
      }

      return ContentService.createTextOutput(JSON.stringify({
        ok: true,
        data: responseData
      })).setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Unknown action' }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function writeSheetRows(ss, sheetName, headers, rows) {
  const sheet = getOrCreateSheet(ss, sheetName, headers);
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, headers.length).clearContent();
  }
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
  }
}

function doPost(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    initAllSheets(ss);

    const payload = JSON.parse(e.postData.contents);

    // Handle direct Test Email button from Admin Settings
    if (payload.action === 'testEmail') {
      const emails = Array.isArray(payload.emails) ? payload.emails.filter(Boolean) : [];
      if (emails.length === 0) {
        return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'No emails provided' }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      emails.forEach(function(email) {
        MailApp.sendEmail(
          String(email).trim(),
          'Test Email - Sara Repeat Model Requirements',
          'Congratulations! Your Auto-Email notification via Google Apps Script is working perfectly.'
        );
      });
      return ContentService.createTextOutput(JSON.stringify({ ok: true, sentTo: emails }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // Master-only save/import (supports chunked replace/append): NEVER touch Orders, OrderItems, Credentials, Shops, Sizes, or Settings
    if (payload.action === 'syncMaster') {
      const mode = payload.mode === 'append' ? 'append' : 'replace';
      const rawRows = Array.isArray(payload.rows)
        ? payload.rows
        : (payload.data && Array.isArray(payload.data.master) ? payload.data.master : []).map((m) => [
            m.category || '', m.model || '', m.colour || '', m.size || ''
          ]);
      const startIndex = Number(payload.startIndex || 0);
      const sheet = getOrCreateSheet(ss, SHEETS.MASTER, ['ID', 'S.No', 'Category', 'Model', 'Colour', 'Size']);
      if (mode === 'replace') {
        const lastRow = sheet.getLastRow();
        if (lastRow > 1) {
          sheet.getRange(2, 1, lastRow - 1, 6).clearContent();
        }
      }
      if (rawRows.length > 0) {
        const baseRow = mode === 'append' ? Math.max(2, sheet.getLastRow() + 1) : 2;
        const baseSerial = startIndex > 0 ? startIndex : (mode === 'append' ? Math.max(0, baseRow - 2) : 0);
        const nowTs = Date.now();
        const formatted = rawRows.map((r, i) => [
          'mst-' + nowTs + '-' + (baseSerial + i),
          baseSerial + i + 1,
          String(r[0] || ''),
          String(r[1] || ''),
          String(r[2] || ''),
          String(r[3] || ''),
        ]);
        sheet.getRange(baseRow, 1, formatted.length, 6).setValues(formatted);
      }
      return ContentService.createTextOutput(JSON.stringify({
        ok: true,
        syncedAt: Date.now(),
        counts: { master: rawRows.length },
        mode: mode
      })).setMimeType(ContentService.MimeType.JSON);
    }

    const db = payload.data;
    if (!db) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Missing data payload' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // Settings-only save: NEVER touch Orders, OrderItems, Credentials, Shops, or Sizes
    if (payload.action === 'syncSettings' || payload.reason === 'Settings Updated') {
      const onlySettings = db.settings || {};
      const onlyPhoto = String(onlySettings.loginPhotoUrl || '');
      const onlyBgPhoto = String(onlySettings.backgroundPhotoUrl || '');
      writeSheetRows(ss, SHEETS.SETTINGS, ['Key', 'Value'], [
        ['notifyEmail1', onlySettings.notifyEmail1 || ''],
        ['notifyEmail2', onlySettings.notifyEmail2 || ''],
        ['notifyEmail3', onlySettings.notifyEmail3 || ''],
        ['notifyEmail4', onlySettings.notifyEmail4 || ''],
        ['notifyEmail5', onlySettings.notifyEmail5 || ''],
        ['emailWebhookUrl', onlySettings.emailWebhookUrl || ''],
        ['loginPhotoUrl', onlyPhoto.length <= 48000 ? onlyPhoto : ''],
        ['backgroundPhotoUrl', onlyBgPhoto.length <= 48000 ? onlyBgPhoto : ''],
        ['lastUpdated', new Date().toISOString()]
      ]);
      return ContentService.createTextOutput(JSON.stringify({ ok: true, syncedAt: Date.now() }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // (syncMaster handled above before db check)

    const credRows = (db.credentials || []).map((c, i) => [
      c.id, i + 1, c.shop, c.userId, c.password, c.role, c.status
    ]);
    writeSheetRows(ss, SHEETS.CREDENTIALS,
      ['ID', 'S.No', 'Shop', 'User ID', 'Password', 'Role', 'Status'], credRows);

    const shopRows = (db.shops || []).map((s, i) => [
      s.id, i + 1, s.shopName, s.shopPrefix, s.status
    ]);
    writeSheetRows(ss, SHEETS.SHOPS,
      ['ID', 'S.No', 'Shop Name', 'Shop Prefix', 'Status'], shopRows);

    const sizeRows = (db.sizes || []).map((sz, i) => [
      sz.id, i + 1, sz.sizeName, (sz.sizes || []).join(', '), sz.status
    ]);
    writeSheetRows(ss, SHEETS.SIZES,
      ['ID', 'S.No', 'Size Name', 'Sizes (Sorted)', 'Status'], sizeRows);

    const masterList = Array.isArray(db.master) ? db.master : [];
    const masterRows = masterList.map((m, i) => [
      m.id, i + 1, m.category || '', m.model || '', m.colour || '', m.size || ''
    ]);
    if (masterRows.length > 0) {
      writeSheetRows(ss, SHEETS.MASTER,
        ['ID', 'S.No', 'Category', 'Model', 'Colour', 'Size'], masterRows);
    }

    const now = Date.now();
    // Orders are now PERMANENT once received by Admin (no 7-day auto-delete).
    const activeOrders = db.orders || [];

    const orderRows = activeOrders.map(o => {
      const retentionLabel = o.receivedByAdmin ? 'Permanent' : 'Pending Admin';
      const goodsStatus = o.receivedByAdmin
        ? (o.goodsReceived ? 'RECEIVED' : 'PENDING')
        : 'LOCKED';
      return [
        o.id, o.orderNumber, o.shopPrefix, o.date, o.orderQty,
        o.receivedByAdmin ? 'YES' : 'NO', o.receivedAt || '', retentionLabel,
        o.createdBy || '', o.createdAt || now, o.orderType || 'REPEAT',
        goodsStatus,
        o.goodsReceivedAt || '',
        o.goodsReceivedDate || '',
        o.goodsReceivedBy || ''
      ];
    });
    writeSheetRows(ss, SHEETS.ORDERS, [
      'ID', 'Order Number', 'Shop Prefix', 'Date', 'Order Qty',
      'Received By Admin', 'Received At', 'Order Retention', 'Created By', 'Created At', 'Order Type',
      'Goods Received', 'Goods Received At', 'Goods Received Date', 'Goods Received By'
    ], orderRows);

    const itemRows = [];
    activeOrders.forEach(o => {
      (o.items || []).forEach(item => {
        const qtyPerModelVal = item.qtyPerModel || item.qtyPerSize || '';
        itemRows.push([
          o.orderNumber, o.shopPrefix, o.date, item.modelNumber,
          item.colour, item.sizeName, JSON.stringify(item.sizeQtys || []),
          item.totalQty, item.imageUrl || '',
          item.itemType || o.orderType || 'REPEAT',
          item.category || '',
          item.brand || '',
          item.fabric || '',
          item.modelCount || '',
          qtyPerModelVal,
          item.note || ''
        ]);
      });
    });
    writeSheetRows(ss, SHEETS.ORDER_ITEMS, [
      'Order Number', 'Shop Prefix', 'Date', 'Model Number',
      'Colour', 'Size Name', 'Size Breakdown', 'Item Total Qty', 'Image URL',
      'Item Type', 'Category', 'Brand', 'Fabric', 'Total No. of Model Order', 'Qty Per Model', 'Note'
    ], itemRows);

    const settings = db.settings || {};
    const safePhoto = String(settings.loginPhotoUrl || '');
    const safeBgPhoto = String(settings.backgroundPhotoUrl || '');
    writeSheetRows(ss, SHEETS.SETTINGS, ['Key', 'Value'], [
      ['notifyEmail1', settings.notifyEmail1 || ''],
      ['notifyEmail2', settings.notifyEmail2 || ''],
      ['notifyEmail3', settings.notifyEmail3 || ''],
      ['notifyEmail4', settings.notifyEmail4 || ''],
      ['notifyEmail5', settings.notifyEmail5 || ''],
      ['emailWebhookUrl', settings.emailWebhookUrl || ''],
      ['loginPhotoUrl', safePhoto.length <= 48000 ? safePhoto : ''],
      ['backgroundPhotoUrl', safeBgPhoto.length <= 48000 ? safeBgPhoto : ''],
      ['lastUpdated', new Date().toISOString()]
    ]);

    // Automatic clean HTML table email alert (with neat plain-text fallback)
    if (payload.reason && String(payload.reason).indexOf('Order ') === 0) {
      const emails = [
        settings.notifyEmail1,
        settings.notifyEmail2,
        settings.notifyEmail3,
        settings.notifyEmail4,
        settings.notifyEmail5
      ].filter(Boolean);
      const orderNo = String(payload.reason).replace('Order ', '').trim();
      const matchedOrder = activeOrders.filter(o => o.orderNumber === orderNo)[0];
      if (emails.length > 0 && matchedOrder) {
        const escHtml = function(val) {
          return String(val === undefined || val === null ? '' : val)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
        };
        const isNewOrder = String(matchedOrder.orderType || '').toUpperCase() === 'NEW';
        const orderBrandPart = isNewOrder ? 'Sara New Model' : 'Sara Repeat Model';
        const orderHeading = orderBrandPart + ' Order';
        const brandColor = isNewOrder ? '#059669' : '#4f46e5';
        const accentBg = isNewOrder ? '#ecfdf5' : '#eef2ff';
        const accentBorder = isNewOrder ? '#a7f3d0' : '#c7d2fe';
        const accentText = isNewOrder ? '#065f46' : '#312e81';
        const shopPrefixUpper = String(matchedOrder.shopPrefix || '').trim().toUpperCase();
        const matchedShop = (db.shops || []).filter(function(s) {
          return String(s.shopPrefix || '').trim().toUpperCase() === shopPrefixUpper;
        })[0];
        const fullShopName = matchedShop && matchedShop.shopName
          ? String(matchedShop.shopName).trim()
          : shopPrefixUpper;
        const labelStyle = 'font-weight:700;color:#64748b;font-size:11px;letter-spacing:0.4px;text-transform:uppercase;padding:8px 12px;border:1px solid #e2e8f0;background:#f8fafc;width:20%;';
        const valueStyle = 'font-weight:700;color:#0f172a;font-size:13px;padding:8px 12px;border:1px solid #e2e8f0;background:#ffffff;width:30%;';

        // Logo resolution: prefer Settings loginPhotoUrl (supports base64 inline CID or https URL), fallback to Sara logo URL
        const inlineImages = {};
        let logoSrc = 'https://sara-repeat-order.vercel.app/assets/aistudio/WhatsApp_Image_2026-12-09_at_3.37.23_PM_7979aeec.jpeg';
        const rawLogo = String(settings.loginPhotoUrl || '').trim();
        if (rawLogo.indexOf('data:image/') === 0 && rawLogo.indexOf(';base64,') !== -1) {
          try {
            const parts = rawLogo.split(';base64,');
            const mime = parts[0].replace('data:', '') || 'image/jpeg';
            const ext = mime.split('/')[1] || 'jpg';
            inlineImages.saraLogo = Utilities.newBlob(Utilities.base64Decode(parts[1]), mime, 'sara-logo.' + ext);
            logoSrc = 'cid:saraLogo';
          } catch (logoErr) {}
        } else if (rawLogo.toLowerCase().indexOf('https://') === 0 || rawLogo.toLowerCase().indexOf('http://') === 0) {
          logoSrc = rawLogo;
        }

        const plainLines = (matchedOrder.items || []).map(function(item, idx) {
          const activeSizes = (item.sizeQtys || []).filter(function(s) { return Number(s.qty) > 0; });
          const sizeRow = activeSizes.map(function(s) { return s.size + ': ' + s.qty; }).join('  |  ');
          if (item.itemType === 'NEW' || isNewOrder) {
            const qpm = (item.qtyPerModel && Number(item.qtyPerModel) > 0)
              ? item.qtyPerModel
              : ((item.qtyPerSize && Number(item.qtyPerSize) > 0)
                ? item.qtyPerSize
                : Math.round(Number(item.totalQty || 0) / Math.max(1, Number(item.modelCount || 1))));
            return (
              (idx + 1) + '. NEW MODEL\\n' +
              'Category: ' + (item.category || '-') + '\\n' +
              'Brand: ' + (item.brand || '-') + '\\n' +
              'Total No. of Model Order: ' + (item.modelCount || 1) + '\\n' +
              'Qty Per Model: ' + qpm + '\\n' +
              (item.note ? 'Note: ' + item.note + '\\n' : '') +
              'Item Total: ' + item.totalQty
            );
          }
          return (
            (idx + 1) + '. ' + (item.modelNumber || '-') + '\\n' +
            'Colour: ' + (item.colour || '-') + '\\n' +
            'Size Group: ' + (item.sizeName || '-') + '\\n\\n' +
            'Sizes: ' + sizeRow + '\\n' +
            'Item Total: ' + item.totalQty
          );
        }).join('\\n\\n------------------------\\n\\n');

        const plainBody =
          orderHeading + '\\n' +
          'Order Summary & Size Breakdown\\n' +
          fullShopName + ' (' + shopPrefixUpper + ')\\n\\n' +
          'Order No: ' + matchedOrder.orderNumber + '\\n' +
          'Shop: ' + shopPrefixUpper + '\\n' +
          'Date: ' + matchedOrder.date + '\\n' +
          'Total Qty: ' + matchedOrder.orderQty + '\\n\\n' +
          plainLines + '\\n\\n' +
          'Thanks,\\n' +
          'Regards from ' + shopPrefixUpper + '\\n' +
          'Please approve our order and dispatch it as soon as possible.';

        const itemCardsHtml = (matchedOrder.items || []).map(function(item, idx) {
          const isNewItem = item.itemType === 'NEW' || isNewOrder;
          const activeSizes = (item.sizeQtys || []).filter(function(s) { return Number(s.qty) > 0; });

          // Chunk sizes into clean horizontal tables (max 8 sizes per row for crisp Gmail readability)
          const sizeTables = [];
          const chunkSize = 8;
          if (activeSizes.length > 0) {
            for (let c = 0; c < activeSizes.length; c += chunkSize) {
              const slice = activeSizes.slice(c, c + chunkSize);
              const isLastChunk = c + chunkSize >= activeSizes.length;
              let sizeHeaderCells = '<th style="padding:7px 10px;border:1px solid #cbd5e1;background:#f1f5f9;color:#64748b;font-size:11px;font-weight:700;text-align:center;">SIZE</th>';
              let sizeQtyCells = '<td style="padding:8px 10px;border:1px solid #cbd5e1;background:#f8fafc;color:#64748b;font-size:11px;font-weight:700;text-align:center;">QTY</td>';
              slice.forEach(function(s) {
                sizeHeaderCells += '<th style="padding:7px 10px;border:1px solid #cbd5e1;background:#f1f5f9;color:#475569;font-size:12px;font-weight:700;text-align:center;">' + escHtml(s.size) + '</th>';
                sizeQtyCells += '<td style="padding:8px 10px;border:1px solid #cbd5e1;background:#ffffff;color:#0f172a;font-size:14px;font-weight:700;text-align:center;">' + escHtml(s.qty) + '</td>';
              });
              if (isLastChunk) {
                sizeHeaderCells += '<th style="padding:7px 12px;border:1px solid #cbd5e1;background:' + accentBg + ';color:' + accentText + ';font-size:11px;font-weight:700;text-align:center;">TOTAL</th>';
                sizeQtyCells += '<td style="padding:8px 12px;border:1px solid #cbd5e1;background:' + accentBg + ';color:' + accentText + ';font-size:14px;font-weight:700;text-align:center;">' + escHtml(item.totalQty) + '</td>';
              }
              sizeTables.push(
                '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin-top:' + (c === 0 ? '0' : '8px') + ';">' +
                  '<tr>' + sizeHeaderCells + '</tr>' +
                  '<tr>' + sizeQtyCells + '</tr>' +
                '</table>'
              );
            }
          }

          const qpmHtml = (item.qtyPerModel && Number(item.qtyPerModel) > 0)
            ? item.qtyPerModel
            : ((item.qtyPerSize && Number(item.qtyPerSize) > 0)
              ? item.qtyPerSize
              : Math.round(Number(item.totalQty || 0) / Math.max(1, Number(item.modelCount || 1))));

          const detailsRowsHtml = isNewItem
            ? (
                '<tr>' +
                  '<td style="' + labelStyle + '">CATEGORY</td>' +
                  '<td style="' + valueStyle + '">' + escHtml(item.category || '-') + '</td>' +
                  '<td style="' + labelStyle + '">BRAND</td>' +
                  '<td style="' + valueStyle + '">' + escHtml(item.brand || '-') + '</td>' +
                '</tr>' +
                '<tr>' +
                  '<td style="' + labelStyle + '">TOTAL NO. OF MODEL ORDER</td>' +
                  '<td style="' + valueStyle + '">' + escHtml(item.modelCount || 1) + '</td>' +
                  '<td style="' + labelStyle + '">QTY PER MODEL</td>' +
                  '<td style="' + valueStyle + '">' + escHtml(qpmHtml) + '</td>' +
                '</tr>' +
                (item.note
                  ? ('<tr>' +
                      '<td style="' + labelStyle + '">NOTE</td>' +
                      '<td colspan="3" style="' + valueStyle + '">' + escHtml(item.note) + '</td>' +
                    '</tr>')
                  : '')
              )
            : (
                '<tr>' +
                  '<td style="' + labelStyle + '">MODEL</td>' +
                  '<td style="' + valueStyle + '">' + escHtml(item.modelNumber || '-') + '</td>' +
                  '<td style="' + labelStyle + '">COLOUR</td>' +
                  '<td style="' + valueStyle + '">' + escHtml(item.colour || '-') + '</td>' +
                '</tr>' +
                '<tr>' +
                  '<td style="' + labelStyle + '">SIZE GROUP</td>' +
                  '<td colspan="3" style="' + valueStyle + '">' + escHtml(item.sizeName || '-') + '</td>' +
                '</tr>'
              );

          const cardTitle = isNewItem
            ? ('#' + (idx + 1) + ' &nbsp; NEW MODEL' + (item.category ? ' — ' + escHtml(item.category) : ''))
            : ('#' + (idx + 1) + ' &nbsp; ' + escHtml(item.modelNumber || 'MODEL'));

          const sizeSectionHtml = (!isNewItem && sizeTables.length > 0)
            ? ('<div style="height:14px;line-height:14px;font-size:14px;">&nbsp;</div>' + sizeTables.join(''))
            : '';

          return (
            '<div style="margin-top:16px;border:1px solid #cbd5e1;border-radius:10px;overflow:hidden;background:#ffffff;">' +
              '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;background:' + accentBg + ';border-bottom:1px solid ' + accentBorder + ';">' +
                '<tr>' +
                  '<td style="padding:9px 14px;font-size:13px;font-weight:700;color:' + accentText + ';">' + cardTitle + '</td>' +
                  '<td style="padding:9px 14px;font-size:12px;font-weight:700;color:' + accentText + ';text-align:right;">Total: ' + escHtml(item.totalQty) + ' pcs</td>' +
                '</tr>' +
              '</table>' +
              '<div style="padding:12px;">' +
                '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">' +
                  detailsRowsHtml +
                '</table>' +
                sizeSectionHtml +
              '</div>' +
            '</div>'
          );
        }).join('');

        const htmlBody =
          '<!DOCTYPE html><html><body style="margin:0;padding:18px;background:#f4f6fb;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">' +
            '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:660px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">' +
              '<tr><td style="padding:18px 22px;background:' + accentBg + ';border-bottom:1px solid ' + accentBorder + ';">' +
                '<table role="presentation" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">' +
                  '<tr>' +
                    '<td style="vertical-align:middle;padding-right:14px;">' +
                      '<div style="width:52px;height:52px;background:#ffffff;border:1px solid ' + accentBorder + ';border-radius:12px;text-align:center;line-height:52px;overflow:hidden;">' +
                        '<img src="' + escHtml(logoSrc) + '" alt="Sara" width="44" height="44" style="display:inline-block;vertical-align:middle;object-fit:contain;border:0;" />' +
                      '</div>' +
                    '</td>' +
                    '<td style="vertical-align:middle;">' +
                      '<div style="font-size:20px;font-weight:800;line-height:1.25;">' +
                        '<span style="color:' + brandColor + ';">' + escHtml(orderBrandPart) + '</span>' +
                        '<span style="color:#0f172a;"> Order</span>' +
                      '</div>' +
                      '<div style="font-size:12px;color:#64748b;margin-top:2px;font-weight:600;">Order Summary &amp; Size Breakdown</div>' +
                      '<div style="font-size:15px;font-weight:800;color:#4338ca;margin-top:4px;">' +
                        escHtml(fullShopName) + (fullShopName.toUpperCase() !== shopPrefixUpper ? ' (' + escHtml(shopPrefixUpper) + ')' : '') +
                      '</div>' +
                    '</td>' +
                  '</tr>' +
                '</table>' +
              '</td></tr>' +
              '<tr><td style="padding:16px 22px 20px 22px;">' +
                '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">' +
                  '<tr>' +
                    '<td style="padding:9px 12px;border:1px solid #e2e8f0;background:#f8fafc;width:25%;">' +
                      '<div style="font-size:10px;font-weight:700;color:#64748b;letter-spacing:0.5px;">ORDER NO</div>' +
                      '<div style="font-size:14px;font-weight:700;color:#0f172a;margin-top:2px;">' + escHtml(matchedOrder.orderNumber) + '</div>' +
                    '</td>' +
                    '<td style="padding:9px 12px;border:1px solid #e2e8f0;background:#f8fafc;width:20%;">' +
                      '<div style="font-size:10px;font-weight:700;color:#64748b;letter-spacing:0.5px;">SHOP</div>' +
                      '<div style="font-size:14px;font-weight:700;color:#0f172a;margin-top:2px;">' + escHtml(shopPrefixUpper) + '</div>' +
                    '</td>' +
                    '<td style="padding:9px 12px;border:1px solid #e2e8f0;background:#f8fafc;width:30%;">' +
                      '<div style="font-size:10px;font-weight:700;color:#64748b;letter-spacing:0.5px;">DATE</div>' +
                      '<div style="font-size:14px;font-weight:700;color:#0f172a;margin-top:2px;">' + escHtml(matchedOrder.date) + '</div>' +
                    '</td>' +
                    '<td style="padding:9px 12px;border:1px solid ' + accentBorder + ';background:' + accentBg + ';width:25%;">' +
                      '<div style="font-size:10px;font-weight:700;color:' + accentText + ';letter-spacing:0.5px;">TOTAL QTY</div>' +
                      '<div style="font-size:16px;font-weight:700;color:' + accentText + ';margin-top:2px;">' + escHtml(matchedOrder.orderQty) + '</div>' +
                    '</td>' +
                  '</tr>' +
                '</table>' +
                itemCardsHtml +
                '<div style="margin-top:20px;padding:16px 18px;border-radius:12px;background:linear-gradient(135deg,#eef2ff 0%,#ecfdf5 100%);background-color:#f8fafc;border:1px solid ' + accentBorder + ';text-align:center;">' +
                  '<div style="font-size:15px;font-weight:800;color:' + brandColor + ';">Thanks,</div>' +
                  '<div style="font-size:14px;font-weight:800;color:#4338ca;margin-top:3px;">Regards from ' + escHtml(shopPrefixUpper) + '</div>' +
                  '<div style="font-size:12px;color:#475569;margin-top:6px;line-height:1.5;font-weight:600;">' +
                    'Please approve our order <strong style="color:#0f172a;">' + escHtml(matchedOrder.orderNumber) + '</strong> and dispatch it as soon as possible.' +
                  '</div>' +
                '</div>' +
              '</td></tr>' +
            '</table>' +
          '</body></html>';

        const emailSubject = orderHeading + ': ' + matchedOrder.orderNumber + ' (' + shopPrefixUpper + ') - Qty ' + matchedOrder.orderQty;

        emails.forEach(function(email) {
          try {
            const mailPayload = {
              to: String(email).trim(),
              subject: emailSubject,
              body: plainBody,
              htmlBody: htmlBody
            };
            if (inlineImages.saraLogo) {
              mailPayload.inlineImages = inlineImages;
            }
            MailApp.sendEmail(mailPayload);
          } catch (mailErr) {}
        });
      }
    }

    return ContentService.createTextOutput(JSON.stringify({
      ok: true,
      syncedAt: Date.now(),
      counts: {
        credentials: credRows.length,
        shops: shopRows.length,
        sizes: sizeRows.length,
        master: masterRows.length,
        orders: orderRows.length
      }
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
`;
