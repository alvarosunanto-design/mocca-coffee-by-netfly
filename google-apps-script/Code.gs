/**
 * Mocca Coffe POS — Google Apps Script Webhook
 *
 * Cara pasang (2 menit):
 * 1. Buka Google Sheets (https://sheets.new) menggunakan Akun Google Anda.
 * 2. Beri nama spreadsheet, misalnya: "Laporan Penjualan Mocca Coffe".
 * 3. Klik menu Extensions (Ekstensi) > Apps Script.
 * 4. Hapus kode bawaan, lalu tempel seluruh kode di bawah ini.
 * 5. Klik Deploy > New deployment > pilih type: Web app.
 * 6. Set "Execute as": Me, dan "Who has access": Anyone.
 * 7. Klik Deploy, izinkan akses Google, lalu salin URL Web App.
 * 8. Tempel URL Web App ke menu Pengaturan > Akun Google di web Kasir Mocca Coffe.
 */

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Transaksi') || ss.insertSheet('Transaksi');

    if (sheet.getLastRow() === 0) {
      sheet.appendRow([
        'Waktu Transaksi',
        'ID Struk',
        'Status',
        'Nama Pembeli',
        'Email Akun Google',
        'Daftar Item / Jasa',
        'Subtotal (Rp)',
        'Pajak Otomatis (Rp)',
        'Total Bayar (Rp)',
        'Metode Pembayaran',
        'Perangkat / Sumber'
      ]);
      sheet.getRange(1, 1, 1, 11).setFontWeight('bold').setBackground('#4A2C2A').setFontColor('#FFFFFF');
      sheet.setFrozenRows(1);
    }

    if (data.action === 'test') {
      return ContentService.createTextOutput(
        JSON.stringify({ ok: true, message: 'Koneksi Google Sheets Mocca Coffe berhasil!' })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    var tx = data.transaction;
    if (!tx) {
      return ContentService.createTextOutput(
        JSON.stringify({ ok: false, error: 'Payload transaction kosong' })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    var itemsSummary = (tx.items || [])
      .map(function (it) {
        return it.qty + 'x ' + it.name + ' (' + (it.type === 'jasa' ? 'Jasa' : 'Item') + ')';
      })
      .join(', ');

    var buyerName = (tx.customer && tx.customer.name) || 'Pelanggan Umum';
    var buyerEmail = (tx.customer && tx.customer.email) || '-';
    var paidTime = tx.paidAt || tx.createdAt || new Date().toISOString();

    sheet.appendRow([
      paidTime,
      tx.receiptNo || tx.id,
      tx.status === 'paid' ? 'LUNAS' : 'MENUNGGU BAYAR',
      buyerName,
      buyerEmail,
      itemsSummary,
      tx.subtotal || 0,
      tx.taxAmount || 0,
      tx.total || 0,
      tx.paymentMethod || '-',
      tx.paidVia || 'Kasir Utama'
    ]);

    return ContentService.createTextOutput(
      JSON.stringify({ ok: true, receiptNo: tx.receiptNo || tx.id })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet() {
  return ContentService.createTextOutput(
    JSON.stringify({ ok: true, service: 'Mocca Coffe Google Sheets Sync' })
  ).setMimeType(ContentService.MimeType.JSON);
}
