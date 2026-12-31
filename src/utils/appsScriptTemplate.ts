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
      const missingHeaders = headers.slice(existingCols);
      sheet.getRange(1, existingCols + 1, 1, missingHeaders.length).setValues([missingHeaders]);
      sheet.getRange(1, existingCols + 1, 1, missingHeaders.length)
        .setFontWeight('bold')
        .setBackground('#312e81')
        .setFontColor('#ffffff');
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
    'Received By Admin', 'Received At', 'Days Left', 'Created By', 'Created At', 'Order Type'
  ]);
  getOrCreateSheet(ss, SHEETS.ORDER_ITEMS, [
    'Order Number', 'Shop Prefix', 'Date', 'Model Number',
    'Colour', 'Size Name', 'Size Breakdown', 'Item Total Qty', 'Image URL',
    'Item Type', 'Category', 'Brand', 'Fabric', 'Total Model Order', 'Qty Per Size'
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
    const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
    const activeOrders = (db.orders || []).filter(o => {
      if (o.receivedByAdmin && o.receivedAt && (now - o.receivedAt) >= SEVEN_DAYS) {
        return false;
      }
      return true;
    });

    const orderRows = activeOrders.map(o => {
      let daysLeft = 'Pending';
      if (o.receivedByAdmin && o.receivedAt) {
        const rem = Math.max(0, Math.ceil((SEVEN_DAYS - (now - o.receivedAt)) / (24 * 60 * 60 * 1000)));
        daysLeft = rem + ' days left';
      }
      return [
        o.id, o.orderNumber, o.shopPrefix, o.date, o.orderQty,
        o.receivedByAdmin ? 'YES' : 'NO', o.receivedAt || '', daysLeft,
        o.createdBy || '', o.createdAt || now, o.orderType || 'REPEAT'
      ];
    });
    writeSheetRows(ss, SHEETS.ORDERS, [
      'ID', 'Order Number', 'Shop Prefix', 'Date', 'Order Qty',
      'Received By Admin', 'Received At', 'Days Left', 'Created By', 'Created At', 'Order Type'
    ], orderRows);

    const itemRows = [];
    activeOrders.forEach(o => {
      (o.items || []).forEach(item => {
        itemRows.push([
          o.orderNumber, o.shopPrefix, o.date, item.modelNumber,
          item.colour, item.sizeName, JSON.stringify(item.sizeQtys || []),
          item.totalQty, item.imageUrl || '',
          item.itemType || o.orderType || 'REPEAT',
          item.category || '',
          item.brand || '',
          item.fabric || '',
          item.modelCount || '',
          item.qtyPerSize || ''
        ]);
      });
    });
    writeSheetRows(ss, SHEETS.ORDER_ITEMS, [
      'Order Number', 'Shop Prefix', 'Date', 'Model Number',
      'Colour', 'Size Name', 'Size Breakdown', 'Item Total Qty', 'Image URL',
      'Item Type', 'Category', 'Brand', 'Fabric', 'Total Model Order', 'Qty Per Size'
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

    // Automatic clean text email alert matching the exact order summary format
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
        const isNewOrder = String(matchedOrder.orderType || '').toUpperCase() === 'NEW';
        const lines = (matchedOrder.items || []).map(function(item, idx) {
          const sizes = (item.sizeQtys || [])
            .filter(function(s) { return s.qty > 0; })
            .map(function(s) { return s.size + ':' + s.qty; })
            .join(', ');
          if (item.itemType === 'NEW' || isNewOrder) {
            return (idx + 1) + '. NEW MODEL | Size: ' + item.sizeName +
              (item.category ? ' | Cat: ' + item.category : '') +
              (item.brand ? ' | Brand: ' + item.brand : '') +
              (item.colour ? ' | Colour: ' + item.colour : '') +
              (item.fabric ? ' | Fabric: ' + item.fabric : '') +
              (item.modelCount ? ' | Total Model Order: ' + item.modelCount : '') +
              ' | ' + sizes + ' (Total: ' + item.totalQty + ')';
          }
          return (idx + 1) + '. ' + item.modelNumber + ' | Colour: ' + item.colour + ' | ' + sizes + ' (Total: ' + item.totalQty + ')';
        }).join('\\n');

        const orderHeading = isNewOrder ? 'Sara New Model Order' : 'Sara Repeat Model Order';
        const plainBody =
          orderHeading + '\\n' +
          'Order No: ' + matchedOrder.orderNumber + '\\n' +
          'Shop: ' + matchedOrder.shopPrefix + '\\n' +
          'Date: ' + matchedOrder.date + '\\n' +
          'Total Qty: ' + matchedOrder.orderQty + '\\n\\n' +
          lines;

        emails.forEach(function(email) {
          try {
            MailApp.sendEmail(
              String(email).trim(),
              orderHeading + ': ' + matchedOrder.orderNumber + ' (' + matchedOrder.shopPrefix + ') - Qty ' + matchedOrder.orderQty,
              plainBody
            );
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
