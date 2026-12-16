import { $, rp, esc, apiFetch } from './api.js';
import { initLayout, addToCart } from './layout.js';

let P = [];
let activeKategori = '';
let wishlist = JSON.parse(localStorage.wishlist || '[]');

function toggleWishlist(id) {
  const numId = Number(id);
  if (wishlist.includes(numId)) wishlist = wishlist.filter((x) => x !== numId);
  else wishlist.push(numId);
  localStorage.wishlist = JSON.stringify(wishlist);
}

function parseVariants(p) {
  if (p.varian && String(p.varian).trim()) {
    return String(p.varian).split(',').map((s) => s.trim()).filter(Boolean);
  }
  const slug = String(p.slug || '').toLowerCase();
  const nama = String(p.nama || '').toLowerCase();
  const excluded = /kain|sewa|aksesoris|custom|seragam/.test(slug) || /kain|sewa|aksesoris|custom|seragam/.test(nama);
  return excluded ? [] : ['S', 'M', 'L', 'XL'];
}

function getProductImages(p) {
  if (Array.isArray(p.images) && p.images.length) return p.images;
  return p.gambar_url ? [p.gambar_url] : [];
}

function setCardImage(card, p, idx) {
  const imgs = getProductImages(p);
  if (!imgs.length) return;
  const safeIdx = ((idx % imgs.length) + imgs.length) % imgs.length;
  card.dataset.idx = safeIdx;
  const imgEl = card.querySelector('.img');
  if (imgEl) imgEl.style.backgroundImage = `url('${esc(imgs[safeIdx])}')`;
  const countEl = card.querySelector('.img-count');
  if (countEl) countEl.textContent = `${safeIdx + 1}/${imgs.length}`;
  card.querySelectorAll('.thumb').forEach((th, i) => th.classList.toggle('on', i === safeIdx));
}

function openProductModal(productId, startIdx = 0) {
  const p = P.find((x) => x.id == productId);
  if (!p) return;
  const imgs = getProductImages(p);
  let idx = imgs.length ? ((startIdx % imgs.length) + imgs.length) % imgs.length : 0;

  const renderGallery = () => {
    const main = $('#prodDetail .gallery-main');
    if (main) {
      main.style.backgroundImage = imgs.length ? `url('${esc(imgs[idx])}')` : '';
    }
    const cnt = $('#prodDetail .img-count');
    if (cnt) cnt.textContent = `${idx + 1}/${imgs.length}`;
    $('#prodDetail').querySelectorAll('.thumb').forEach((th, i) => th.classList.toggle('on', i === idx));
  };

  $('#prodDetail').innerHTML = `
    <div class="img-wrap">
      <div class="gallery-main" style="${imgs.length ? `background-image:url('${esc(imgs[idx])}')` : ''}"></div>
      ${
        imgs.length > 1
          ? `<button type="button" class="img-nav prev" id="mPrev" aria-label="Foto sebelumnya">&lsaquo;</button>
             <button type="button" class="img-nav next" id="mNext" aria-label="Foto berikutnya">&rsaquo;</button>
             <span class="img-count">${idx + 1}/${imgs.length}</span>`
          : ''
      }
    </div>
    ${
      imgs.length > 1
        ? `<div class="thumbs" style="padding:10px 0 0">${imgs
            .map(
              (url, i) =>
                `<button type="button" class="thumb ${i === idx ? 'on' : ''}" data-mi="${i}" style="background-image:url('${esc(url)}')" aria-label="Foto ${i + 1}"></button>`
            )
            .join('')}</div>`
        : ''
    }
    <h3 style="margin-top:14px">${esc(p.nama)}</h3>
    <p class="muted" style="margin:4px 0">${esc(p.kategori)}${p.asal_daerah ? ' &bull; ' + esc(p.asal_daerah) : ''}</p>
    <p class="price" style="margin:6px 0">${rp(p.harga)}</p>
    <span class="badge">Estimasi &plusmn;${p.estimasi_hari || 3} hari${p.kode_keaslian ? ' &bull; ' + esc(p.kode_keaslian) : ''}</span>
    <p>${esc(p.deskripsi)}</p>
    ${
      p.cerita_motif
        ? `<p class="muted"><b>Cerita motif:</b> ${esc(p.cerita_motif)}${p.nama_penenun ? `<br><b>Penenun:</b> ${esc(p.nama_penenun)}` : ''}</p>`
        : ''
    }
    ${p.video_url ? `<p><a href="${esc(p.video_url)}" target="_blank" rel="noopener">Lihat video produk</a></p>` : ''}
    ${
      (() => {
        const vars = parseVariants(p);
        return vars.length
          ? `<label style="margin-top:10px">Pilih Varian / Ukuran<select id="mVar">${vars.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('')}</select></label>`
          : '';
      })()
    }
    <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
      ${
        !p.is_custom && p.stok < 1
          ? '<span class="err">Stok habis</span>'
          : `<button type="button" class="p add" data-id="${p.id}" data-from-modal="1">Tambah ke keranjang</button>`
      }
      <button type="button" id="mClose">Tutup</button>
    </div>`;

  if (imgs.length > 1) {
    $('#mPrev').onclick = () => {
      idx = (idx - 1 + imgs.length) % imgs.length;
      renderGallery();
    };
    $('#mNext').onclick = () => {
      idx = (idx + 1) % imgs.length;
      renderGallery();
    };
    $('#prodDetail').querySelectorAll('.thumb').forEach((th) => {
      th.onclick = () => {
        idx = Number(th.dataset.mi);
        renderGallery();
      };
    });
  }
  $('#mClose').onclick = () => $('#dProd').close();
  $('#dProd').showModal();
}

function drawProd(list) {
  $('#prod').innerHTML = list.length
    ? list
        .map((p) => {
          const imgs = getProductImages(p);
          return `
      <div class="card" data-pid="${p.id}" data-idx="0">
        <div class="img-wrap">
          <div class="img" data-open="${p.id}" style="${imgs.length ? `background-image:url('${esc(imgs[0])}')` : ''}" title="Klik untuk melihat detail &amp; galeri foto"></div>
          <button type="button" class="fav-btn ${wishlist.includes(p.id) ? 'on' : ''}" data-fav="${p.id}" aria-label="Simpan ke favorit">${wishlist.includes(p.id) ? '♥' : '♡'}</button>
          ${
            imgs.length > 1
              ? `<button type="button" class="img-nav prev" data-slide="-1" aria-label="Foto sebelumnya">&lsaquo;</button>
                 <button type="button" class="img-nav next" data-slide="1" aria-label="Foto berikutnya">&rsaquo;</button>
                 <span class="img-count">1/${imgs.length}</span>`
              : ''
          }
        </div>
        ${
          imgs.length > 1
            ? `<div class="thumbs">${imgs
                .map(
                  (url, i) =>
                    `<button type="button" class="thumb ${i === 0 ? 'on' : ''}" data-ti="${i}" style="background-image:url('${esc(url)}')" aria-label="Pilih foto ${i + 1}"></button>`
                )
                .join('')}</div>`
            : ''
        }
        <div class="b">
          <h3>${esc(p.nama)}</h3>
          <span class="muted">${esc(p.kategori)}${p.asal_daerah ? ' &bull; ' + esc(p.asal_daerah) : ''}</span>
          <span class="price">${rp(p.harga)}</span>
          <span class="badge">Estimasi &plusmn;${p.estimasi_hari || 3} hari${p.kode_keaslian ? ' &bull; ' + esc(p.kode_keaslian) : ''}</span>
          <span class="muted">${esc(p.deskripsi)}</span>
          ${
            p.cerita_motif
              ? `<details><summary>Cerita motif &amp; penenun</summary><p class="muted">${esc(p.cerita_motif)}${p.nama_penenun ? '<br><b>Penenun:</b> ' + esc(p.nama_penenun) : ''}</p></details>`
              : ''
          }
          ${p.video_url ? `<a class="muted" href="${esc(p.video_url)}" target="_blank" rel="noopener">Lihat video produk</a>` : ''}
          ${
            (() => {
              const vars = parseVariants(p);
              return vars.length
                ? `<select class="var-sel" aria-label="Pilih varian">${vars.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('')}</select>`
                : '';
            })()
          }
          ${
            !p.is_custom && p.stok < 1
              ? '<span class="err">Stok habis</span>'
              : `<button data-id="${p.id}" class="add">Tambah ke keranjang</button>`
          }
        </div>
      </div>`;
        })
        .join('')
    : '<p class="muted">Belum ada produk di kategori ini.</p>';
}

function applyFilters() {
  const q = ($('#qSearch')?.value || '').trim().toLowerCase();
  const daerah = $('#fDaerah')?.value || '';
  const hargaRange = $('#fHarga')?.value || '';
  const [minH, maxH] = hargaRange ? hargaRange.split('-').map(Number) : [0, Infinity];

  const filtered = P.filter((p) => {
    if (activeKategori === '__fav__' && !wishlist.includes(p.id)) return false;
    else if (activeKategori && activeKategori !== '__fav__' && p.slug !== activeKategori) return false;
    if (daerah && p.asal_daerah !== daerah) return false;
    if (p.harga < minH || p.harga > maxH) return false;
    if (q) {
      const hay = `${p.nama} ${p.deskripsi || ''} ${p.cerita_motif || ''} ${p.asal_daerah || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  drawProd(filtered);
}

async function init() {
  try {
    const { products, settings } = await initLayout('index');
    P = products;
    if (settings.tagline) $('#tagline').textContent = settings.tagline;

    const daerahList = [...new Set(P.map((p) => p.asal_daerah).filter(Boolean))].sort();
    if ($('#fDaerah')) {
      $('#fDaerah').innerHTML =
        '<option value="">Semua Daerah</option>' +
        daerahList.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
    }

    const [c, promos] = await Promise.all([apiFetch('/categories'), apiFetch('/promos').catch(() => [])]);
    if (promos.length && $('#promoBanner')) {
      const pr = promos[0];
      const discText = pr.tipe_diskon === 'persen' ? `${pr.nilai_diskon}%` : rp(pr.nilai_diskon);
      $('#promoBanner').hidden = false;
      $('#promoBanner').innerHTML = `
        <div>
          <span class="badge">PROMO &amp; BUNDLING</span>
          <h3 style="margin:6px 0 4px">${esc(pr.nama)} (Diskon ${discText})</h3>
          <span style="font-size:14px;color:#D6DBEA">Gunakan kode <b>${esc(pr.kode)}</b> saat checkout (min. belanja ${rp(pr.min_belanja)}).</span>
        </div>
        <div id="promoTimer" style="font-weight:700;font-size:15px"></div>`;
      if (pr.berlaku_sampai) {
        const end = new Date(String(pr.berlaku_sampai).slice(0, 10) + 'T23:59:59').getTime();
        const tick = () => {
          const diff = end - Date.now();
          if (diff <= 0) {
            $('#promoTimer').textContent = 'Promo berakhir';
            return;
          }
          const d = Math.floor(diff / 86400000);
          const h = Math.floor((diff % 86400000) / 3600000);
          const m = Math.floor((diff % 3600000) / 60000);
          $('#promoTimer').textContent = `Berakhir dalam ${d}h ${h}j ${m}m`;
        };
        tick();
        setInterval(tick, 60000);
      }
    }

    $('#tabs').innerHTML =
      `<button class="on" data-k="">Semua</button>` +
      c.map((x) => `<button data-k="${x.slug}">${esc(x.nama)}</button>`).join('') +
      `<button data-k="__fav__">♥ Favorit (${wishlist.length})</button>`;
    applyFilters();

    $('#qSearch')?.addEventListener('input', applyFilters);
    $('#fDaerah')?.addEventListener('change', applyFilters);
    $('#fHarga')?.addEventListener('change', applyFilters);
  } catch (err) {
    $('#prod').innerHTML = `<div class="msg err">Gagal terhubung ke backend API (${esc(err.message)}). Pastikan backend Node.js dan MySQL XAMPP sudah berjalan.</div>`;
  }
}

document.addEventListener('click', (e) => {
  const t = e.target;
  if (t.dataset.k !== undefined && t.closest('#tabs')) {
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b === t));
    activeKategori = t.dataset.k;
    applyFilters();
  }
  if (t.dataset.slide) {
    const card = t.closest('.card');
    const p = P.find((x) => x.id == card?.dataset.pid);
    if (p) setCardImage(card, p, Number(card.dataset.idx || 0) + Number(t.dataset.slide));
  }
  if (t.dataset.ti !== undefined) {
    const card = t.closest('.card');
    const p = P.find((x) => x.id == card?.dataset.pid);
    if (p) setCardImage(card, p, Number(t.dataset.ti));
  }
  if (t.dataset.open) {
    const card = t.closest('.card');
    openProductModal(t.dataset.open, Number(card?.dataset.idx || 0));
  }
  if (t.dataset.fav) {
    toggleWishlist(t.dataset.fav);
    const favBtn = $('#tabs button[data-k="__fav__"]');
    if (favBtn) favBtn.textContent = `♥ Favorit (${wishlist.length})`;
    applyFilters();
  }
  if (t.classList.contains('add')) {
    let varian = '';
    if (t.dataset.fromModal) {
      varian = $('#mVar')?.value || '';
    } else {
      varian = t.closest('.card')?.querySelector('.var-sel')?.value || '';
    }
    addToCart(t.dataset.id, 1, varian);
    t.textContent = 'Ditambahkan ✓';
  }
});

$('#btnCekAsli').onclick = async () => {
  try {
    const d = await apiFetch(`/keaslian/${encodeURIComponent($('#kodeAsli').value.trim())}`);
    const p = d.produk;
    $('#asliRes').innerHTML = `<div class="msg ok">
      <b>Terverifikasi Asli (${esc(p.kode_keaslian)})</b><br>
      Produk: ${esc(p.nama)} (${esc(p.kategori)})<br>
      Asal Daerah: ${esc(p.asal_daerah || '-')}<br>
      Penenun: ${esc(p.nama_penenun || '-')}<br>
      Cerita Motif: ${esc(p.cerita_motif || '-')}
    </div>`;
  } catch (err) {
    $('#asliRes').innerHTML = `<div class="msg err">${esc(err.message)}</div>`;
  }
};

init();
