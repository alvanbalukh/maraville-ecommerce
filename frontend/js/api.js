// Konfigurasi URL Backend API
// Jika frontend dibuka lewat XAMPP (http://localhost/...) atau Live Server (:5500),
// otomatis mengarah ke backend Express di http://localhost:3000/api.
// Bisa diubah lewat localStorage.setItem('API_BASE', 'http://...')
const DEFAULT_API_BASE =
  window.location.port === '3000'
    ? '/api'
    : 'https://maraville-ecommerce.vercel.app/api';

export const API_BASE = localStorage.getItem('API_BASE') || DEFAULT_API_BASE;

export const $ = (sel) => document.querySelector(sel);

export const rp = (n) => 'Rp' + Number(n || 0).toLocaleString('id-ID');

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;'
  }[c]));

export async function apiFetch(path, options = {}, extraHeaders = {}) {
  const token = localStorage.getItem('tok') || '';
  const headers = {
    'Content-Type': 'application/json',
    ...extraHeaders
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Terjadi kesalahan pada server.');
  }
  return data;
}
