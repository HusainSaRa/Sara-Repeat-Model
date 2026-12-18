export const GOOGLE_APPS_SCRIPT_CODE = `/**
 * Sara Repeat Model Requirements - Real-Time Google Sheets Sync Script
 * Paste this complete code into Extensions > Apps Script inside your Google Sheet.
 * Then Deploy > New Deployment > Web App > Execute as: Me > Who has access: Anyone.
 */

const SHEETS = {
  CREDENTIALS: 'Credentials',
  SHOPS: 'Shops',
  SIZES: 'Sizes',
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
  }
  return sheet;
}

function initAllSheets(ss) {
  getOrCreateSheet(ss, SHEETS.CREDENTIALS, ['ID', 'S.No', 'Shop', 'User ID', 'Password', 'Role', 'Status']);
  getOrCreateSheet(ss, SHEETS.SHOPS, ['ID', 'S.No', 'Shop Name', 'Shop Prefix', 'Status']);
  getOrCreateSheet(ss, SHEETS.SIZES, ['ID', 'S.No', 'Size Name', 'Sizes (Sorted)', 'Status']);
  getOrCreateSheet(ss, SHEETS.ORDERS, [
    'ID', 'Order Number', 'Shop Prefix', 'Date', 'Order Qty',
    'Received By Admin', 'Received At', 'Days Left', 'Created By', 'Created At'
  ]);
  getOrCreateSheet(ss, SHEETS.ORDER_ITEMS, [
    'Order Number', 'Shop Prefix', 'Date', 'Model Number',
    'Colour', 'Size Name', 'Size Breakdown', 'Item Total Qty', 'Image URL'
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
          return {
            id: String(r[0] || Utilities.getUuid()),
            orderNumber: orderNo,
            shopPrefix: String(r[2] || ''),
            date: formattedDate,
            orderQty: Number(r[4] || 0),
            receivedByAdmin: received,
            receivedAt: receivedAt,
            createdBy: String(r[8] || 'admin'),
            createdAt: r[9] ? Number(r[9]) : Date.now(),
            items: itemsByOrder[orderNo] || [],
          };
        });

      const settingRows = readRows(SHEETS.SETTINGS);
      const settingsMap = {};
      settingRows.forEach(r => { settingsMap[String(r[0])] = String(r[1] || ''); });

      return ContentService.createTextOutput(JSON.stringify({
        ok: true,
        data: {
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
        }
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

    const db = payload.data;
    if (!db) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Missing data payload' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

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
        o.createdBy || '', o.createdAt || now
      ];
    });
    writeSheetRows(ss, SHEETS.ORDERS, [
      'ID', 'Order Number', 'Shop Prefix', 'Date', 'Order Qty',
      'Received By Admin', 'Received At', 'Days Left', 'Created By', 'Created At'
    ], orderRows);

    const itemRows = [];
    activeOrders.forEach(o => {
      (o.items || []).forEach(item => {
        itemRows.push([
          o.orderNumber, o.shopPrefix, o.date, item.modelNumber,
          item.colour, item.sizeName, JSON.stringify(item.sizeQtys || []),
          item.totalQty, item.imageUrl
        ]);
      });
    });
    writeSheetRows(ss, SHEETS.ORDER_ITEMS, [
      'Order Number', 'Shop Prefix', 'Date', 'Model Number',
      'Colour', 'Size Name', 'Size Breakdown', 'Item Total Qty', 'Image URL'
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

    // Automatic rich HTML email alert matching the Order View layout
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
          return String(val == null ? '' : val)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
        };

        const lines = (matchedOrder.items || []).map(function(item, idx) {
          const sizes = (item.sizeQtys || []).filter(s => s.qty > 0).map(s => s.size + ':' + s.qty).join(', ');
          return (idx + 1) + '. ' + item.modelNumber + ' | Colour: ' + item.colour + ' | ' + sizes + ' (Qty: ' + item.totalQty + ')\\n   Photo: ' + (item.imageUrl || '');
        }).join('\\n\\n');
        const plainBody = 'New Repeat Model Order Received\\n\\n' +
          'Order Number: ' + matchedOrder.orderNumber + '\\n' +
          'Shop Prefix: ' + matchedOrder.shopPrefix + '\\n' +
          'Date: ' + matchedOrder.date + '\\n' +
          'Total Qty: ' + matchedOrder.orderQty + '\\n\\n' + lines;

        const cardsHtml = (matchedOrder.items || []).map(function(item, idx) {
          const sizeBoxes = (item.sizeQtys || []).map(function(sq) {
            return '<div style="display:inline-block;margin:3px;border:1px solid #c7d2fe;background:#eef2ff;border-radius:8px;padding:7px 10px;text-align:center;min-width:52px;vertical-align:top;">' +
              '<div style="font-size:11px;font-weight:700;color:#312e81;">' + escHtml(sq.size) + '</div>' +
              '<div style="font-size:15px;font-weight:800;color:#0f172a;font-family:monospace;">' + escHtml(sq.qty) + '</div>' +
            '</div>';
          }).join('');

          const imgUrl = escHtml(item.imageUrl || '');
          return '<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:16px;border:1px solid #c7d2fe;border-radius:12px;overflow:hidden;background:#ffffff;">' +
            '<tr>' +
              '<td width="190" style="width:190px;padding:12px;background:#f8fafc;border-right:1px solid #e0e7ff;text-align:center;vertical-align:middle;">' +
                (imgUrl
                  ? '<img src="' + imgUrl + '" alt="' + escHtml(item.modelNumber) + '" style="max-width:170px;max-height:210px;border-radius:8px;display:block;margin:0 auto;" />'
                  : '<div style="padding:30px 10px;color:#4f46e5;font-weight:700;">' + escHtml(item.modelNumber) + '</div>') +
              '</td>' +
              '<td style="padding:16px;vertical-align:top;">' +
                '<table width="100%" cellpadding="0" cellspacing="0" style="border-bottom:1px solid #e0e7ff;padding-bottom:10px;margin-bottom:10px;">' +
                  '<tr>' +
                    '<td style="vertical-align:top;">' +
                      '<div style="font-size:11px;font-weight:700;color:#4338ca;text-transform:uppercase;">MODEL #' + (idx + 1) + '</div>' +
                      '<div style="font-size:20px;font-weight:800;color:#1e1b4b;font-family:monospace;">' + escHtml(item.modelNumber) + '</div>' +
                    '</td>' +
                    '<td style="text-align:right;vertical-align:top;font-size:12px;color:#475569;">' +
                      '<div>Colour: <strong style="color:#0f172a;">' + escHtml(item.colour) + '</strong></div>' +
                      '<div>Size Group: <strong style="color:#1e1b4b;">' + escHtml(item.sizeName) + '</strong></div>' +
                    '</td>' +
                  '</tr>' +
                '</table>' +
                '<div style="margin-bottom:12px;">' + sizeBoxes + '</div>' +
                '<table width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e0e7ff;padding-top:10px;">' +
                  '<tr>' +
                    '<td style="font-size:13px;font-weight:700;color:#475569;">Model Total Quantity</td>' +
                    '<td style="text-align:right;font-size:18px;font-weight:800;color:#0f766e;font-family:monospace;">' + escHtml(item.totalQty) + '</td>' +
                  '</tr>' +
                '</table>' +
              '</td>' +
            '</tr>' +
          '</table>';
        }).join('');

        const htmlBody = '<div style="font-family:Arial,sans-serif;background:#eef2ff;padding:20px;">' +
          '<div style="max-width:760px;margin:0 auto;border-radius:14px;overflow:hidden;border:1px solid #99f6e4;background:#f8fafc;">' +
            '<div style="background:linear-gradient(90deg,#0f766e,#047857,#4338ca);color:#ffffff;padding:18px 22px;">' +
              '<div style="font-size:20px;font-weight:800;font-family:monospace;">' + escHtml(matchedOrder.orderNumber) + '</div>' +
              '<div style="font-size:13px;color:#ccfbf1;margin-top:4px;">' +
                'Shop: <strong>' + escHtml(matchedOrder.shopPrefix) + '</strong> &middot; ' +
                'Date: <strong>' + escHtml(matchedOrder.date) + '</strong> &middot; ' +
                'Total Qty: <strong>' + escHtml(matchedOrder.orderQty) + '</strong>' +
              '</div>' +
            '</div>' +
            '<div style="padding:18px;">' + cardsHtml + '</div>' +
          '</div>' +
        '</div>';

        emails.forEach(function(email) {
          try {
            MailApp.sendEmail({
              to: String(email).trim(),
              subject: 'Sara Repeat Order: ' + matchedOrder.orderNumber + ' (' + matchedOrder.shopPrefix + ') - Qty ' + matchedOrder.orderQty,
              body: plainBody,
              htmlBody: htmlBody
            });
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
        orders: orderRows.length
      }
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
`;
