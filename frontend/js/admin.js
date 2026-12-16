import { $, rp, esc, apiFetch } from './api.js';

let key = sessionStorage.k || '';
let cur = 'ringkasan';
let data = [];
let edit = null;

const ST = ['menunggu_bayar', 'diproses', 'siap_diambil', 'dikirim', 'selesai', 'batal'];

const M = {
  ringkasan: { t: 'Ringkasan' },
  orders: { t: 'Pesanan' },
  appointments: { t: 'Janji Temu' },
  complaints: { t: 'Keluhan' },
  expenses: {
    t: 'Biaya Operasional',
    f: [
      ['tanggal', 'Tanggal (YYYY-MM-DD)', 'date'],
      ['kategori', 'Kategori (bahan_baku, makan_karyawan, sewa_listrik, kemasan_ongkir, iklan_konten, website_admin, lainnya)'],
      ['keterangan', 'Keterangan'],
      ['nominal', 'Nominal (Rp)', 'number']
    ]
  },
  vouchers: {
    t: 'Voucher & Bundling',
    f: [
      ['kode', 'Kode Voucher (huruf besar)'],
      ['nama', 'Nama Promo'],
      ['tipe_diskon', 'Tipe (persen / nominal)'],
      ['nilai_diskon', 'Nilai Diskon', 'number'],
      ['min_belanja', 'Min. Belanja (Rp)', 'number'],
      ['kuota', 'Kuota', 'number'],
      ['berlaku_sampai', 'Berlaku Sampai (YYYY-MM-DD)', 'date'],
      ['is_active', 'Aktif (1 / 0)', 'number']
    ]
  },
  products: {
    t: 'Produk',
    f: [
      ['nama', 'Nama Produk'],
      ['category_id', 'ID Kategori', 'number'],
      ['harga', 'Harga (Rp)', 'number'],
      ['stok', 'Stok', 'number'],
      ['varian', 'Varian Ukuran/Warna (pisahkan koma, misal: S, M, L, XL)'],
      ['estimasi_hari', 'Estimasi Pengerjaan (hari)', 'number'],
      ['asal_daerah', 'Asal Daerah'],
      ['nama_penenun', 'Nama Penenun'],
      ['kode_keaslian', 'Kode Label Keaslian'],
      ['deskripsi', 'Deskripsi', 'textarea'],
      ['cerita_motif', 'Cerita Motif & Penenun', 'textarea'],
      ['gambar_url', 'Tautan Gambar Utama'],
      ['gambar_tambahan', 'Foto Tambahan (1 URL per baris)', 'textarea'],
      ['video_url', 'Tautan Video'],
      ['is_custom', 'Jasa Custom/Sewa (1 / 0)', 'number'],
      ['is_active', 'Tampil di Web (1 / 0)', 'number']
    ]
  },
  categories: {
    t: 'Kategori',
    f: [
      ['nama', 'Nama'],
      ['slug', 'Slug (huruf kecil, tanpa spasi)']
    ]
  },
  users: { t: 'Pelanggan & WA' },
  reviews: {
    t: 'Ulasan',
    f: [
      ['product_id', 'ID Produk', 'number'],
      ['nama', 'Nama Pelanggan'],
      ['rating', 'Rating (1-5)', 'number'],
      ['komentar', 'Komentar', 'textarea'],
      ['is_approved', 'Tampilkan (1 / 0)', 'number']
    ]
  },
  partners: {
    t: 'Mitra',
    f: [
      ['nama', 'Nama Mitra'],
      ['jenis', 'Jenis (pemasok_tenun, kelompok_penenun, ekspedisi, dekranasda, sanggar_sekolah_eo, konten_kreator)'],
      ['lokasi', 'Lokasi'],
      ['kontak', 'Kontak'],
      ['deskripsi', 'Deskripsi', 'textarea']
    ]
  },
  payment_methods: {
    t: 'Metode Bayar',
    f: [
      ['kode', 'Kode'],
      ['nama', 'Nama'],
      ['kelompok', 'Kelompok (qris, ewallet, bank, cod, toko)'],
      ['instruksi', 'Instruksi Bayar', 'textarea'],
      ['biaya', 'Biaya Tambahan (Rp)', 'number'],
      ['is_active', 'Aktif (1 / 0)', 'number'],
      ['urutan', 'Urutan', 'number']
    ]
  },
  settings: { t: 'Pengaturan' }
};

const api = (u, m = 'GET', b = undefined) =>
  apiFetch('/admin/' + u, { method: m, body: b }, { 'x-admin-key': key });

const tbl = (cols, rows, act) =>
  `<div class="tw"><table><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}${act ? '<th>Aksi</th>' : ''}</tr>${rows.map((x) => `<tr>${x}</tr>`).join('') || `<tr><td colspan="12">Belum ada data.</td></tr>`}</table></div>`;

function nav() {
  $('#nav').innerHTML =
    Object.entries(M)
      .map(([k, v]) => `<button class="${k === cur ? 'on' : ''}" data-k="${k}">${v.t}</button>`)
      .join('') + '<button data-k="out">Keluar</button>';
}

async function show(k) {
  cur = k;
  nav();
  $('#msg').textContent = '';
  const v = $('#view');
  const m = M[k];

  try {
    if (k === 'ringkasan') {
      const s = await api('summary');
      v.innerHTML = `<h2>Ringkasan Bisnis</h2>
        <div class="cards">
          <div>Total Pesanan<b>${s.pesanan}</b></div>
          <div>Menunggu Bayar<b>${s.menunggu_bayar}</b></div>
          <div>Sedang Diproses<b>${s.diproses}</b></div>
          <div>Omzet (Selesai)<b>${rp(s.omzet)}</b></div>
          <div>Biaya Operasional<b>${rp(s.biaya_operasional)}</b></div>
          <div>Laba Bersih<b>${rp(s.laba_bersih)}</b></div>
          <div>Produk Aktif<b>${s.produk}</b></div>
          <div>Member/Pelanggan<b>${s.pelanggan}</b></div>
          <div>Janji Temu Baru<b>${s.janji_temu_menunggu}</b></div>
          <div>Keluhan Baru<b>${s.keluhan_baru}</b></div>
        </div>`;
    } else if (k === 'orders') {
      data = await api('orders');
      v.innerHTML =
        `<h2>Pesanan</h2>` +
        tbl(
          ['Kode', 'Penerima', 'WA', 'Segmen', 'Tipe', 'Item', 'Metode', 'Ref', 'Bayar', 'Total', 'DP', 'Status', 'Ekspedisi & Resi'],
          data.map(
            (o) => `
            <td><b>${o.kode}</b></td>
            <td>${esc(o.nama_penerima)}</td>
            <td>${esc(o.no_wa)}</td>
            <td>${esc(o.segmen)}</td>
            <td>${o.tipe}</td>
            <td><button class="btn" data-items="${o.kode}">Detail Item</button></td>
            <td>${o.metode_bayar}</td>
            <td>${esc(o.no_referensi)}${o.bukti_bayar ? ` <a href="${esc(o.bukti_bayar)}" target="_blank" rel="noopener">Lihat Bukti</a>` : ''}</td>
            <td><select data-b="${o.kode}">${['belum', 'menunggu_verifikasi', 'lunas'].map((s) => `<option ${s === o.status_bayar ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
            <td>${rp(o.total)}</td>
            <td>${rp(o.dp)}</td>
            <td><select data-o="${o.kode}">${ST.map((s) => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
            <td><button class="btn" data-resi="${o.kode}">${o.no_resi ? esc(o.ekspedisi) + ': ' + esc(o.no_resi) : 'Input Resi'}</button></td>`
          )
        ) +
        '<p>Poin member masuk otomatis saat status pesanan diubah menjadi <b>selesai</b>.</p>';
    } else if (k === 'appointments') {
      data = await api('appointments');
      v.innerHTML =
        `<h2>Janji Temu Konsultasi &amp; Ukur Badan</h2>` +
        tbl(
          ['ID', 'Nama', 'WhatsApp', 'Tanggal', 'Jam', 'Keperluan', 'Catatan', 'Status'],
          data.map(
            (a) => `
            <td>${a.id}</td>
            <td>${esc(a.nama)}</td>
            <td>${esc(a.no_wa)}</td>
            <td>${String(a.tanggal).slice(0, 10)}</td>
            <td>${esc(a.jam)}</td>
            <td>${esc(a.keperluan)}</td>
            <td>${esc(a.catatan)}</td>
            <td><select data-apt="${a.id}">${['menunggu', 'dikonfirmasi', 'selesai', 'batal'].map((s) => `<option ${s === a.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>`
          )
        );
    } else if (k === 'complaints') {
      data = await api('complaints');
      v.innerHTML =
        `<h2>Penanganan Keluhan Pelanggan</h2>` +
        tbl(
          ['ID', 'Kode Pesanan', 'Nama', 'WA', 'Kategori', 'Keluhan', 'Tanggapan', 'Status', 'Aksi'],
          data.map(
            (c) => `
            <td>${c.id}</td>
            <td>${esc(c.order_kode || '-')}</td>
            <td>${esc(c.nama)}</td>
            <td>${esc(c.no_wa)}</td>
            <td>${esc(c.kategori)}</td>
            <td>${esc(c.isi_keluhan)}</td>
            <td>${esc(c.tanggapan_admin || '-')}</td>
            <td>${esc(c.status)}</td>
            <td><button class="btn" data-cmp="${c.id}">Tanggapi</button></td>`
          )
        );
    } else if (k === 'settings') {
      const s = await api('settings');
      v.innerHTML = `<h2>Pengaturan Toko &amp; Channels</h2>
        <form id="sf" style="max-width:540px">
          ${Object.entries(s)
            .map(([a, b]) => `<label>${esc(a)}<input name="${esc(a)}" value="${esc(b)}"></label>`)
            .join('')}
          <button class="btn p">Simpan Pengaturan</button>
        </form>`;
      $('#sf').onsubmit = async (e) => {
        e.preventDefault();
        await api('settings', 'PUT', Object.fromEntries(new FormData(e.target)));
        $('#msg').textContent = 'Pengaturan tersimpan.';
      };
    } else if (k === 'users') {
      data = await api('users');
      const waList = data.map((u) => u.no_wa).filter(Boolean).join(', ');
      v.innerHTML =
        `<h2>Database Pelanggan &amp; Broadcast WhatsApp</h2>
         <div class="box" style="margin-bottom:14px">
           <b>Daftar Nomor WhatsApp Member (untuk Broadcast):</b>
           <textarea rows="2" readonly>${esc(waList || 'Belum ada nomor WA.')}</textarea>
         </div>` +
        tbl(
          ['ID', 'Nama', 'Email', 'WhatsApp', 'Kota', 'Segmen', 'Poin', 'Daftar'],
          data.map(
            (u) => `
            <td>${u.id}</td>
            <td>${esc(u.nama)}</td>
            <td>${esc(u.email)}</td>
            <td>${esc(u.no_wa)}</td>
            <td>${esc(u.kota)}</td>
            <td>${esc(u.segmen)}</td>
            <td>${u.poin}</td>
            <td>${String(u.created_at).slice(0, 10)}</td>`
          )
        );
    } else {
      data = await api(k);
      const f = m.f;
      v.innerHTML =
        `<h2>${m.t}</h2><p><button class="btn p" data-add>Tambah ${m.t}</button></p>` +
        tbl(
          ['ID', ...f.slice(0, 6).map((x) => x[1])],
          data.map(
            (d) =>
              `<td>${d.id}</td>` +
              f.slice(0, 6).map((x) => `<td>${esc(x[2] === 'date' && d[x[0]] ? String(d[x[0]]).slice(0, 10) : d[x[0]])}</td>`).join('') +
              `<td><button class="btn" data-e="${d.id}">Ubah</button> <button class="btn d" data-x="${d.id}">Hapus</button></td>`
          ),
          true
        );
    }
  } catch (e) {
    $('#msg').textContent = e.message;
    if (/kunci/i.test(e.message)) login();
  }
}

function openForm(row) {
  $('#df button[type="submit"]').hidden = false;
  const f = M[cur].f;
  $('#dt').textContent = (row ? 'Ubah ' : 'Tambah ') + M[cur].t;
  edit = row;
  $('#ff').innerHTML = f
    .map(([n, l, t]) => {
      let val = row ? row[n] : n === 'is_active' || n === 'is_approved' ? 1 : '';
      if (t === 'date' && val) val = String(val).slice(0, 10);
      return t === 'textarea'
        ? `<label>${l}<textarea name="${n}" rows="3">${esc(val)}</textarea></label>`
        : `<label>${l}<input name="${n}" ${t ? `type="${t}"` : ''} value="${esc(val)}"></label>`;
    })
    .join('');
  $('#dg').showModal();
}

document.addEventListener('click', async (e) => {
  const d = e.target.dataset;
  if (d.k) {
    if (d.k === 'out') {
      sessionStorage.removeItem('k');
      key = '';
      login();
    } else {
      show(d.k);
    }
  }
  if ('add' in d) openForm(null);
  if (d.e) openForm(data.find((x) => x.id == d.e));
  if (d.x && confirm('Hapus data ini?')) {
    try {
      await api(`${cur}/${d.x}`, 'DELETE');
      show(cur);
    } catch (err) {
      $('#msg').textContent = err.message;
    }
  }
  if (d.items) {
    try {
      const res = await api(`orders/${d.items}/items`);
      const list = res.items
        .map((it) => `<li><b>${esc(it.nama)}</b>${it.varian ? ` (${esc(it.varian)})` : ''} — ${it.qty} x ${rp(it.harga_satuan)}</li>`)
        .join('');
      $('#dt').textContent = `Detail Pesanan ${res.kode}`;
      $('#ff').innerHTML = `
        <ul style="padding-left:18px;margin:0 0 12px">${list || '<li>Tidak ada item.</li>'}</ul>
        ${res.ukuran ? `<p><b>Ukuran:</b> ${esc(res.ukuran)}</p>` : ''}
        ${res.catatan ? `<p><b>Catatan:</b> ${esc(res.catatan)}</p>` : ''}
        ${res.sewa_mulai ? `<p><b>Jadwal Sewa:</b> ${String(res.sewa_mulai).slice(0, 10)} s/d ${String(res.sewa_selesai).slice(0, 10)}</p>` : ''}`;
      $('#df button[type="submit"]').hidden = true;
      $('#dg').showModal();
    } catch (err) {
      $('#msg').textContent = err.message;
    }
  }
  if (d.resi) {
    const o = data.find((x) => x.kode === d.resi);
    const ekspedisi = prompt('Nama Ekspedisi (misal JNE / J&T):', o?.ekspedisi || '');
    if (ekspedisi === null) return;
    const no_resi = prompt('Nomor Resi Pengiriman:', o?.no_resi || '');
    if (no_resi === null) return;
    await api(`orders/${d.resi}/resi`, 'PUT', { ekspedisi, no_resi });
    show('orders');
  }
  if (d.cmp) {
    const c = data.find((x) => x.id == d.cmp);
    const status = prompt('Status (baru / diproses / selesai):', c?.status || 'diproses');
    if (!status) return;
    const tanggapan_admin = prompt('Tanggapan / Solusi untuk Pelanggan:', c?.tanggapan_admin || '');
    await api(`complaints/${d.cmp}`, 'PUT', { status, tanggapan_admin: tanggapan_admin || '' });
    show('complaints');
  }
});

document.addEventListener('change', async (e) => {
  const d = e.target.dataset;
  if (d.b) {
    await api(`orders/${d.b}/bayar`, 'PUT', { status_bayar: e.target.value });
    $('#msg').textContent = 'Status pembayaran diperbarui.';
  }
  if (d.o) {
    await api(`orders/${d.o}/status`, 'PUT', { status: e.target.value });
    $('#msg').textContent = 'Status pesanan diperbarui.';
  }
  if (d.apt) {
    await api(`appointments/${d.apt}`, 'PUT', { status: e.target.value });
    $('#msg').textContent = 'Status janji temu diperbarui.';
  }
});

$('#df').onsubmit = async (e) => {
  e.preventDefault();
  const b = Object.fromEntries(new FormData(e.target));
  try {
    edit ? await api(`${cur}/${edit.id}`, 'PUT', b) : await api(cur, 'POST', b);
    $('#dg').close();
    show(cur);
  } catch (err) {
    $('#msg').textContent = err.message;
    $('#dg').close();
  }
};

function login() {
  const k = prompt('Masukkan kunci admin');
  if (k) {
    key = sessionStorage.k = k;
    show(cur);
  }
}

key ? show('ringkasan') : login();
nav();
