import { $, rp, esc, apiFetch } from './api.js';

let cart = JSON.parse(localStorage.cart || '{}');
let activeVoucher = null;
let reg = false;
let productsCache = [];
let paymentMethodsCache = [];
let settingsCache = {};

const GL = {
  qris: 'QRIS',
  ewallet: 'E-wallet',
  bank: 'Transfer bank',
  cod: 'Bayar di tempat',
  toko: 'Di toko',
  minimarket: 'Minimarket',
  kartu: 'Kartu kredit atau debit',
  paylater: 'Bayar nanti (paylater)'
};

export function getCart() {
  return cart;
}

export function parseCartKey(key) {
  const [productId, ...rest] = String(key).split('::');
  return { productId, varian: rest.join('::') };
}

export function addToCart(productId, qty = 1, varian = '') {
  const key = varian ? `${productId}::${varian}` : String(productId);
  cart[key] = (cart[key] || 0) + qty;
  saveCart();
}

export function saveCart() {
  localStorage.cart = JSON.stringify(cart);
  renderCart();
}

function getSubtotal() {
  return Object.keys(cart)
    .filter((k) => productsCache.find((p) => p.id == parseCartKey(k).productId))
    .reduce((sum, k) => sum + productsCache.find((x) => x.id == parseCartKey(k).productId).harga * cart[k], 0);
}

export function renderCart() {
  const cc = $('#cc');
  const itemsEl = $('#items');
  if (!cc) return;
  const keys = Object.keys(cart).filter((k) => productsCache.find((p) => p.id == parseCartKey(k).productId));
  cc.textContent = keys.reduce((a, k) => a + cart[k], 0);
  if (!itemsEl) return;

  const sub = getSubtotal();
  itemsEl.innerHTML = keys.length
    ? keys
        .map((k) => {
          const { productId, varian } = parseCartKey(k);
          const p = productsCache.find((x) => x.id == productId);
          return `<div class="row">
            <span>${esc(p.nama)}${varian ? ` <span class="badge">${esc(varian)}</span>` : ''}<br><span class="muted">${rp(p.harga)} x ${cart[k]}</span></span>
            <span>
              <button type="button" data-m="${esc(k)}" aria-label="Kurangi">-</button>
              <button type="button" data-pl="${esc(k)}" aria-label="Tambah">+</button>
            </span>
          </div>`;
        })
        .join('') +
      `<p><b>Subtotal: ${rp(sub)}</b>${activeVoucher ? `<br><span class="ok">Diskon (${esc(activeVoucher.kode)}): -${rp(activeVoucher.diskon)}</span>` : ''}</p>`
    : '<p class="muted">Keranjang kosong. Pilih produk dari katalog, sewa, atau jahit custom.</p>';
}

function drawPM() {
  const pmEl = $('#pm');
  if (!pmEl) return;
  pmEl.innerHTML = Object.keys(GL)
    .filter((g) => paymentMethodsCache.some((x) => x.kelompok === g))
    .map(
      (g) =>
        `<optgroup label="${GL[g]}">${paymentMethodsCache
          .filter((x) => x.kelompok === g)
          .map((x) => `<option value="${x.kode}">${esc(x.nama)}${x.biaya ? ' (+' + rp(x.biaya) + ')' : ''}</option>`)
          .join('')}</optgroup>`
    )
    .join('');
  notePM();
}

function notePM() {
  const pmEl = $('#pm');
  const pmnEl = $('#pmn');
  if (!pmEl || !pmnEl) return;
  const m = paymentMethodsCache.find((x) => x.kode === pmEl.value);
  pmnEl.textContent = !m
    ? ''
    : m.kelompok === 'cod'
      ? 'COD hanya untuk produk jadi yang dikirim ke Kupang, tidak untuk jahit custom atau sewa.'
      : m.kelompok === 'toko'
        ? 'Bayar langsung saat datang ke toko.'
        : 'Instruksi pembayaran tampil setelah pesanan dibuat. Setelah membayar, isi ID transaksi untuk konfirmasi.';
}

export async function initLayout(activePage = '') {
  const navItems = [
    { href: 'index.html', id: 'index', label: 'Beranda & Katalog' },
    { href: 'sewa.html', id: 'sewa', label: 'Sewa Tenun' },
    { href: 'custom.html', id: 'custom', label: 'Jahit Custom' },
    { href: 'janji-temu.html', id: 'janji', label: 'Janji Temu' },
    { href: 'lacak.html', id: 'lacak', label: 'Lacak & Keluhan' },
    { href: 'member.html', id: 'member', label: 'Member' },
    { href: 'mitra.html', id: 'mitra', label: 'Mitra & Ulasan' }
  ];

  const headerHTML = `
    <div class="w">
      <a href="index.html" style="text-decoration:none;margin-right:auto"><b id="brand">Maraville Modiest</b></a>
      <nav>
        ${navItems
          .map(
            (n) =>
              `<a href="${n.href}" class="${n.id === activePage ? 'active' : ''}">${n.label}</a>`
          )
          .join('')}
      </nav>
      <button type="button" id="btnAkun">Masuk</button>
      <button type="button" class="p" id="btnCart">Keranjang (<span id="cc">0</span>)</button>
    </div>`;

  const footerHTML = `
    <div class="w">
      <div id="alamat"></div>
      <div class="footer-links" id="footerLinks"></div>
    </div>`;

  const dialogsHTML = `
    <dialog id="dCart">
      <h3>Keranjang &amp; Checkout</h3>
      <div id="items"></div>
      <div class="inline-group" style="margin:10px 0">
        <input id="vCode" placeholder="Kode voucher (opsional)">
        <button type="button" id="btnVoucher">Pakai</button>
      </div>
      <div id="vInfo" class="muted" style="margin-bottom:8px"></div>
      <form id="fo">
        <label>Nama Penerima<input name="nama_penerima" required></label>
        <label>Nomor WhatsApp<input name="no_wa" inputmode="tel" required></label>
        <label>Segmen Pelanggan
          <select name="segmen">
            <option value="umum">Masyarakat Umum / Warga Lokal</option>
            <option value="komunitas">Komunitas</option>
            <option value="instansi">Sekolah / Sanggar / Instansi / EO</option>
            <option value="luar_ntt">Pembeli Luar NTT</option>
          </select>
        </label>
        <label style="display:flex;align-items:center;gap:8px;font-weight:400">
          <input type="checkbox" name="ambil" id="chkAmbil" style="width:auto;margin:0"> Ambil di toko (tanpa ongkir)
        </label>
        <label>Kota Tujuan<input name="kota" id="cartKota" placeholder="Kupang / Jakarta / Surabaya"></label>
        <div id="ongkirInfo" class="muted" style="margin:-4px 0 8px"></div>
        <label>Alamat Lengkap<textarea name="alamat" rows="2"></textarea></label>
        <label>Ukuran Badan (opsional, otomatis terisi jika dari menu Jahit Custom)<input name="ukuran" id="cartUkuran" placeholder="LD, LP, panjang, atau daftar ukuran"></label>
        <label>Catatan Model, Warna, atau Tanggal Acara<textarea name="catatan" id="cartCatatan" rows="2"></textarea></label>
        <label>Metode Pembayaran<select name="metode_bayar" id="pm" required></select></label>
        <p class="muted" id="pmn"></p>
        <p class="muted">Pesanan jahit custom dan sewa acara membayar uang muka (DP) 50%. Estimasi selesai dihitung otomatis.</p>
        <button class="p" type="submit">Buat Pesanan</button>
        <button type="button" id="btnCloseCart">Tutup</button>
        <div id="ores"></div>
      </form>
    </dialog>

    <dialog id="dAkun">
      <h3 id="aj">Masuk</h3>
      <form id="fa">
        <div id="fn" hidden>
          <label>Nama<input name="nama"></label>
          <label>Nomor WhatsApp<input name="no_wa"></label>
          <label>Kota<input name="kota" placeholder="Kupang"></label>
          <label>Segmen
            <select name="segmen">
              <option value="umum">Umum / Lokal</option>
              <option value="komunitas">Komunitas</option>
              <option value="instansi">Sekolah / Sanggar / Instansi</option>
              <option value="luar_ntt">Luar NTT</option>
            </select>
          </label>
        </div>
        <label>Email<input name="email" type="email" required></label>
        <label>Kata Sandi<input name="password" type="password" minlength="6" required></label>
        <button class="p" type="submit" id="as">Masuk</button>
        <button type="button" class="link" id="at">Belum punya akun? Daftar</button>
        <button type="button" id="btnCloseAkun">Tutup</button>
        <div id="ares" class="err"></div>
      </form>
    </dialog>`;

  const headerEl = $('header');
  if (headerEl) headerEl.innerHTML = headerHTML;
  const footerEl = $('footer');
  if (footerEl) footerEl.innerHTML = footerHTML;
  document.body.insertAdjacentHTML('beforeend', dialogsHTML);

  $('#btnCloseCart').onclick = () => $('#dCart').close();
  $('#btnCloseAkun').onclick = () => $('#dAkun').close();

  $('#btnCart').onclick = () => {
    $('#ores').innerHTML = '';
    const savedUkuran = localStorage.getItem('customUkuran') || '';
    const savedCatatan = localStorage.getItem('customCatatan') || '';
    if (savedUkuran && !$('#cartUkuran').value) $('#cartUkuran').value = savedUkuran;
    if (savedCatatan && !$('#cartCatatan').value) $('#cartCatatan').value = savedCatatan;
    $('#dCart').showModal();
  };

  $('#btnAkun').onclick = () => {
    if (localStorage.getItem('tok')) {
      window.location.href = 'member.html';
    } else {
      $('#dAkun').showModal();
    }
  };

  $('#at').onclick = () => {
    reg = !reg;
    $('#fn').hidden = !reg;
    $('#aj').textContent = $('#as').textContent = reg ? 'Daftar' : 'Masuk';
    $('#at').textContent = reg ? 'Sudah punya akun? Masuk' : 'Belum punya akun? Daftar';
  };

  $('#fa').onsubmit = async (e) => {
    e.preventDefault();
    const b = Object.fromEntries(new FormData(e.target));
    try {
      const d = await apiFetch(reg ? '/register' : '/login', { method: 'POST', body: b });
      localStorage.setItem('tok', d.token);
      $('#dAkun').close();
      window.location.reload();
    } catch (err) {
      $('#ares').textContent = err.message;
    }
  };

  $('#pm').onchange = notePM;

  const updateOngkirPreview = async () => {
    const ambil = $('#chkAmbil')?.checked;
    const kota = $('#cartKota')?.value.trim() || '';
    const infoEl = $('#ongkirInfo');
    if (!infoEl) return;
    if (ambil) {
      infoEl.textContent = 'Ongkir: Rp0 (Ambil di toko)';
      return;
    }
    try {
      const d = await apiFetch(`/ongkir?kota=${encodeURIComponent(kota)}`);
      infoEl.textContent = `Estimasi ongkir (${d.zona}): ${rp(d.ongkir)}`;
    } catch {
      infoEl.textContent = '';
    }
  };
  $('#chkAmbil')?.addEventListener('change', updateOngkirPreview);
  $('#cartKota')?.addEventListener('change', updateOngkirPreview);
  $('#cartKota')?.addEventListener('blur', updateOngkirPreview);

  $('#btnVoucher').onclick = async () => {
    const kode = $('#vCode').value.trim();
    const sub = getSubtotal();
    try {
      const d = await apiFetch('/vouchers/cek', { method: 'POST', body: { kode, subtotal: sub } });
      activeVoucher = d;
      $('#vInfo').innerHTML = `<span class="ok">Voucher <b>${esc(d.kode)}</b> aktif: ${esc(d.nama)} (-${rp(d.diskon)})</span>`;
      renderCart();
    } catch (err) {
      activeVoucher = null;
      $('#vInfo').innerHTML = `<span class="err">${esc(err.message)}</span>`;
      renderCart();
    }
  };

  $('#fo').onsubmit = async (e) => {
    e.preventDefault();
    const b = Object.fromEntries(new FormData(e.target));
    b.ambil = !!b.ambil;
    b.voucher_kode = activeVoucher ? activeVoucher.kode : '';
    b.sewa_mulai = localStorage.getItem('sewaMulai') || null;
    b.sewa_selesai = localStorage.getItem('sewaSelesai') || null;
    b.items = Object.entries(cart).map(([k, qty]) => {
      const { productId, varian } = parseCartKey(k);
      return { product_id: +productId, qty, varian };
    });

    try {
      const d = await apiFetch('/orders', { method: 'POST', body: b });
      cart = {};
      activeVoucher = null;
      localStorage.removeItem('customUkuran');
      localStorage.removeItem('customCatatan');
      localStorage.removeItem('sewaMulai');
      localStorage.removeItem('sewaSelesai');
      $('#vCode').value = '';
      $('#vInfo').textContent = '';
      saveCart();

      const wa = b.no_wa;
      const txt = encodeURIComponent(`Halo Maraville Modiest, saya sudah membuat pesanan ${d.kode} (total ${rp(d.total)}).`);
      const pay = d.bayar
        ? `<p><b>Bayar sekarang: ${rp(d.bayar)}</b><br>${esc(d.metode)}<br>${esc(d.instruksi)}</p>
           <label>ID transaksi / 4 digit rekening pengirim<input id="ref"></label>
           <label>Upload Foto Bukti Transfer (opsional)<input type="file" id="buktiFile" accept="image/*"></label>
           <button class="btn p" type="button" id="kf">Saya sudah bayar</button> <span id="kfm"></span>`
        : `<p>${esc(d.metode)}: bayar ${rp(d.total)} ${d.kelompok === 'cod' ? 'saat barang diterima' : 'saat datang ke toko'}.</p>`;

      $('#ores').innerHTML = `<div class="msg ok">
        <b>Pesanan ${d.kode} dibuat (${d.tipe}).</b><br>
        Total ${rp(d.total)}${d.diskon ? ` (diskon ${rp(d.diskon)})` : ''}${d.dp ? `, DP 50%: ${rp(d.dp)}` : ''}.<br>
        Estimasi selesai: <b>${d.estimasi_selesai}</b>.
        ${pay}
        <p>Simpan kode pesanan untuk melacak status. <a href="https://wa.me/${d.wa}?text=${txt}" target="_blank" rel="noopener">Konfirmasi lewat WhatsApp</a></p>
      </div>`;

      const kf = $('#kf');
      if (kf) {
        const readCompressedImage = (file) =>
          new Promise((resolve) => {
            if (!file) return resolve(null);
            const reader = new FileReader();
            reader.onload = () => {
              const img = new Image();
              img.onload = () => {
                const maxW = 900;
                const scale = img.width > maxW ? maxW / img.width : 1;
                const canvas = document.createElement('canvas');
                canvas.width = Math.round(img.width * scale);
                canvas.height = Math.round(img.height * scale);
                canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL('image/jpeg', 0.75));
              };
              img.onerror = () => resolve(null);
              img.src = reader.result;
            };
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(file);
          });

        kf.onclick = async () => {
          try {
            $('#kfm').textContent = 'Mengirim...';
            const file = $('#buktiFile')?.files?.[0];
            const bukti_bayar = await readCompressedImage(file);
            await apiFetch(`/orders/${d.kode}/konfirmasi`, {
              method: 'POST',
              body: { wa, no_referensi: $('#ref').value, bukti_bayar }
            });
            $('#kfm').textContent = 'Terkirim. Toko akan memverifikasi pembayaran.';
          } catch (err) {
            $('#kfm').textContent = err.message;
          }
        };
      }
    } catch (err) {
      $('#ores').innerHTML = `<div class="msg err">${esc(err.message)}</div>`;
    }
  };

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (t.dataset.pl) {
      cart[t.dataset.pl]++;
      saveCart();
    }
    if (t.dataset.m) {
      if (--cart[t.dataset.m] < 1) delete cart[t.dataset.m];
      saveCart();
    }
  });

  try {
    const [p, s, pm] = await Promise.all([
      apiFetch('/products'),
      apiFetch('/settings'),
      apiFetch('/payment-methods')
    ]);
    productsCache = p;
    settingsCache = s;
    paymentMethodsCache = pm;

    drawPM();
    renderCart();

    if ($('#brand')) $('#brand').textContent = s.nama_toko || 'Maraville Modiest';
    if ($('#alamat')) $('#alamat').textContent = `${s.alamat || ''} ${s.jam_buka ? '• ' + s.jam_buka : ''}`;

    const links = [
      s.wa ? `<a href="https://wa.me/${esc(s.wa)}" target="_blank" rel="noopener">WhatsApp</a>` : '',
      s.instagram ? `<a href="${esc(s.instagram)}" target="_blank" rel="noopener">Instagram</a>` : '',
      s.tiktok ? `<a href="${esc(s.tiktok)}" target="_blank" rel="noopener">TikTok</a>` : '',
      s.facebook ? `<a href="${esc(s.facebook)}" target="_blank" rel="noopener">Facebook</a>` : '',
      s.google_business_url ? `<a href="${esc(s.google_business_url)}" target="_blank" rel="noopener">Google Maps</a>` : '',
      s.tiktok_shop_url ? `<a href="${esc(s.tiktok_shop_url)}" target="_blank" rel="noopener">TikTok Shop</a>` : '',
      s.marketplace_url ? `<a href="${esc(s.marketplace_url)}" target="_blank" rel="noopener">Marketplace</a>` : ''
    ].filter(Boolean);
    if ($('#footerLinks')) $('#footerLinks').innerHTML = links.join('');

    if (localStorage.getItem('tok')) {
      try {
        const u = await apiFetch('/me');
        $('#btnAkun').textContent = u.nama;
        const fo = $('#fo');
        if (fo) {
          if (!fo.no_wa.value) fo.no_wa.value = u.no_wa || '';
          if (!fo.nama_penerima.value) fo.nama_penerima.value = u.nama || '';
          if (!fo.kota.value) fo.kota.value = u.kota || '';
          if (u.segmen) fo.segmen.value = u.segmen;
        }
      } catch {
        localStorage.removeItem('tok');
      }
    }
  } catch (err) {
    console.error('Layout init error:', err);
  }

  return { products: productsCache, settings: settingsCache };
}
