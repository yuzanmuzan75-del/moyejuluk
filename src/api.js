// Moyejuluk v2.5 API layer — NunoDrama (drama) + anime + komik.
// Drama: SEMUA sumber lama dihapus v2.4 (GoodShort, DramaBox, FlickReels,
// ShortMax, ReelShort, FreeReels, NunoDrama) — tidak ada yang full.
// Free-only: no paid APIs, no hardcoded keys, no trial keys.
import { CapacitorHttp } from '@capacitor/core';

// ---------------- HTTP (native first to bypass CORS, fetch fallback) ----------------
const UA_DESK = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const UA_ANDROID = 'Mozilla/5.0 (Linux; Android 11; SM-A505F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

async function httpText(url, { method = 'GET', headers = {}, body = null } = {}) {
    // CapacitorHttp (native OkHttp/NSURLSession) bypasses WebView CORS.
    try {
        const res = await CapacitorHttp.request({
            url, method, headers,
            data: body === null || body === undefined ? undefined : body,
            responseType: 'text', connectTimeout: 20000, readTimeout: 25000,
        });
        if (res.status >= 200 && res.status < 300) return typeof res.data === 'string' ? res.data : JSON.stringify(res.data);
        throw new Error('HTTP ' + res.status);
    } catch (e) {
        // Fallback to fetch (works for hosts that send Access-Control-Allow-Origin: *).
        const res = await fetch(url, { method, headers, body });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return await res.text();
    }
}

async function httpJson(url, opts) {
    const text = await httpText(url, opts);
    return JSON.parse(text);
}

// v1.5: fetch a cover image as a blob URL, with a custom Referer header.
// Needed because anichin.moe hotlink-protects its images: direct <img>
// requests (no Referer, or Referer = https://localhost/ from the
// Capacitor WebView) get Cloudflare HTTP 403, while the same URL with
// `Referer: https://anichin.moe/` returns HTTP 200 (verified 2026-12-08
// via curl: 403 without Referer, 200 with it). A plain <img> tag cannot
// set Referer, so we fetch the bytes natively (CapacitorHttp CAN set
// Referer) and hand the <img> a blob: URL instead. Results are cached
// per image URL for the session. Throws on failure — callers fall back
// to a direct <img> load, then to the placeholder.
const coverBlobCache = new Map();
function b64ToBlob(b64, type) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: type || 'image/jpeg' });
}
export async function fetchCoverBlob(url, referer) {
    if (!url) throw new Error('URL cover kosong');
    const key = url + '|' + (referer || '');
    if (coverBlobCache.has(key)) return coverBlobCache.get(key);
    const headers = { 'User-Agent': UA_ANDROID, 'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8' };
    if (referer) headers.Referer = referer;
    let blob = null;
    try {
        const res = await CapacitorHttp.request({
            url, method: 'GET', headers,
            responseType: 'arraybuffer', connectTimeout: 15000, readTimeout: 20000,
        });
        if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
        const d = res.data;
        const type = (res.headers && (res.headers['Content-Type'] || res.headers['content-type'])) || 'image/jpeg';
        if (typeof d === 'string') blob = b64ToBlob(d, type); // native: base64
        else if (d instanceof ArrayBuffer) blob = new Blob([d], { type });
        else if (d instanceof Blob) blob = d;
        else if (d && d.byteLength !== undefined) blob = new Blob([d], { type });
        if (!blob) throw new Error('format gambar tidak dikenal');
    } catch (e) {
        // Web fallback: plain fetch (browser sets its own Referer; may 403
        // on hotlink-protected hosts, caller then falls back to <img>).
        const r = await fetch(url);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        blob = await r.blob();
    }
    const blobUrl = URL.createObjectURL(blob);
    coverBlobCache.set(key, blobUrl);
    return blobUrl;
}

// ---------------- Small helpers ----------------
// v1.6: prefetch — muat beberapa halaman PARALEL sekaligus supaya grid
// langsung penuh (~100 judul) tanpa ketuk "Muat Lebih Banyak" berulang.
// fn(page) mengembalikan array, { items }, atau { data: { animeList } }.
// Dedup by key; halaman gagal dilewati (tidak pernah throw); kembalikan
// { items, lastPage } — lastPage = halaman terakhir yang memberi item baru,
// supaya "Muat Lebih Banyak" melanjutkan dari sana.
export async function prefetchPages(fn, pages, keyFn) {
    const keyOf = keyFn || ((x) => x?.id || x?.bookId || x?.playletId || x?.slug || x?.animeId || '');
    const settled = await Promise.allSettled(pages.map((p) => fn(p)));
    const out = []; const seen = new Set(); let lastPage = 0;
    for (let i = 0; i < settled.length; i++) {
        const r = settled[i];
        if (r.status !== 'fulfilled') continue;
        const v = r.value;
        const list = Array.isArray(v) ? v : (v?.items || v?.data?.animeList || []);
        let added = 0;
        for (const it of (Array.isArray(list) ? list : [])) {
            const k = keyOf(it);
            if (!k || seen.has(k)) continue;
            seen.add(k); out.push(it); added++;
        }
        if (added > 0) lastPage = pages[i];
    }
    return { items: out, lastPage };
}

export function slugify(text) {
    if (!text) return '';
    return String(text).toLowerCase()
        .replace(/[/&\s()（）[\]{}]+/g, '-')
        .replace(/[^\p{L}\p{N}-]+/gu, '')
        .replace(/-+/g, '-').replace(/^-+|-+$/g, '');
}
function stripTags(s) {
    return String(s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}
function decodeEnt(s) {
    return String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
        .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
        .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCharCode(parseInt(n, 16)))
        .replace(/&rsquo;/g, "'").replace(/&lsquo;/g, "'").replace(/&hellip;/g, '…').replace(/&mdash;/g, '—');
}
// Compact MD5 (RFC 1321) — needed for FreeReels signing (WebCrypto has no MD5).
export function md5Hex(input) {
    function rl(n, c) { return (n << c) | (n >>> (32 - c)); }
    function add(x, y) { const l = (x & 0xffff) + (y & 0xffff); const m = (x >> 16) + (y >> 16) + (l >> 16); return (m << 16) | (l & 0xffff); }
    function f(x, y, z) { return (x & y) | (~x & z); }
    function g(x, y, z) { return (x & z) | (y & ~z); }
    function h(x, y, z) { return x ^ y ^ z; }
    function i(x, y, z) { return y ^ (x | ~z); }
    function ff(a, b, c, d, x, s, ac) { a = add(a, add(add(f(b, c, d), x), ac)); return add(rl(a, s), b); }
    function gg(a, b, c, d, x, s, ac) { a = add(a, add(add(g(b, c, d), x), ac)); return add(rl(a, s), b); }
    function hh(a, b, c, d, x, s, ac) { a = add(a, add(add(h(b, c, d), x), ac)); return add(rl(a, s), b); }
    function ii(a, b, c, d, x, s, ac) { a = add(a, add(add(i(b, c, d), x), ac)); return add(rl(a, s), b); }
    const msg = unescape(encodeURIComponent(input));
    const len = msg.length;
    const words = [];
    for (let n = 0; n < len; n++) words[n >> 2] |= msg.charCodeAt(n) << ((n % 4) << 3);
    words[len >> 2] |= 0x80 << ((len % 4) << 3);
    words[(((len + 8) >> 6) << 4) + 14] = len * 8;
    let a = 0x67452301, b = 0xefcdab89, c = 0x98badcfe, d = 0x10325476;
    for (let n = 0; n < words.length; n += 16) {
        const oa = a, ob = b, oc = c, od = d;
        a = ff(a, b, c, d, words[n + 0], 7, 0xd76aa478); d = ff(d, a, b, c, words[n + 1], 12, 0xe8c7b756);
        c = ff(c, d, a, b, words[n + 2], 17, 0x242070db); b = ff(b, c, d, a, words[n + 3], 22, 0xc1bdceee);
        a = ff(a, b, c, d, words[n + 4], 7, 0xf57c0faf); d = ff(d, a, b, c, words[n + 5], 12, 0x4787c62a);
        c = ff(c, d, a, b, words[n + 6], 17, 0xa8304613); b = ff(b, c, d, a, words[n + 7], 22, 0xfd469501);
        a = ff(a, b, c, d, words[n + 8], 7, 0x698098d8); d = ff(d, a, b, c, words[n + 9], 12, 0x8b44f7af);
        c = ff(c, d, a, b, words[n + 10], 17, 0xffff5bb1); b = ff(b, c, d, a, words[n + 11], 22, 0x895cd7be);
        a = ff(a, b, c, d, words[n + 12], 7, 0x6b901122); d = ff(d, a, b, c, words[n + 13], 12, 0xfd987193);
        c = ff(c, d, a, b, words[n + 14], 17, 0xa679438e); b = ff(b, c, d, a, words[n + 15], 22, 0x49b40821);
        a = gg(a, b, c, d, words[n + 1], 5, 0xf61e2562); d = gg(d, a, b, c, words[n + 6], 9, 0xc040b340);
        c = gg(c, d, a, b, words[n + 11], 14, 0x265e5a51); b = gg(b, c, d, a, words[n + 0], 20, 0xe9b6c7aa);
        a = gg(a, b, c, d, words[n + 5], 5, 0xd62f105d); d = gg(d, a, b, c, words[n + 10], 9, 0x02441453);
        c = gg(c, d, a, b, words[n + 15], 14, 0xd8a1e681); b = gg(b, c, d, a, words[n + 4], 20, 0xe7d3fbc8);
        a = gg(a, b, c, d, words[n + 9], 5, 0x21e1cde6); d = gg(d, a, b, c, words[n + 14], 9, 0xc33707d6);
        c = gg(c, d, a, b, words[n + 3], 14, 0xf4d50d87); b = gg(b, c, d, a, words[n + 8], 20, 0x455a14ed);
        a = gg(a, b, c, d, words[n + 13], 5, 0xa9e3e905); d = gg(d, a, b, c, words[n + 2], 9, 0xfcefa3f8);
        c = gg(c, d, a, b, words[n + 7], 14, 0x676f02d9); b = gg(b, c, d, a, words[n + 12], 20, 0x8d2a4c8a);
        a = hh(a, b, c, d, words[n + 5], 4, 0xfffa3942); d = hh(d, a, b, c, words[n + 8], 11, 0x8771f681);
        c = hh(c, d, a, b, words[n + 11], 16, 0x6d9d6122); b = hh(b, c, d, a, words[n + 14], 23, 0xfde5380c);
        a = hh(a, b, c, d, words[n + 1], 4, 0xa4beea44); d = hh(d, a, b, c, words[n + 4], 11, 0x4bdecfa9);
        c = hh(c, d, a, b, words[n + 7], 16, 0xf6bb4b60); b = hh(b, c, d, a, words[n + 10], 23, 0xbebfbc70);
        a = hh(a, b, c, d, words[n + 13], 4, 0x289b7ec6); d = hh(d, a, b, c, words[n + 0], 11, 0xeaa127fa);
        c = hh(c, d, a, b, words[n + 3], 16, 0xd4ef3085); b = hh(b, c, d, a, words[n + 6], 23, 0x04881d05);
        a = hh(a, b, c, d, words[n + 9], 4, 0xd9d4d039); d = hh(d, a, b, c, words[n + 12], 11, 0xe6db99e5);
        c = hh(c, d, a, b, words[n + 15], 16, 0x1fa27cf8); b = hh(b, c, d, a, words[n + 2], 23, 0xc4ac5665);
        a = ii(a, b, c, d, words[n + 0], 6, 0xf4292244); d = ii(d, a, b, c, words[n + 7], 10, 0x432aff97);
        c = ii(c, d, a, b, words[n + 14], 15, 0xab9423a7); b = ii(b, c, d, a, words[n + 5], 21, 0xfc93a039);
        a = ii(a, b, c, d, words[n + 12], 6, 0x655b59c3); d = ii(d, a, b, c, words[n + 3], 10, 0x8f0ccc92);
        c = ii(c, d, a, b, words[n + 10], 15, 0xffeff47d); b = ii(b, c, d, a, words[n + 1], 21, 0x85845dd1);
        a = ii(a, b, c, d, words[n + 8], 6, 0x6fa87e4f); d = ii(d, a, b, c, words[n + 15], 10, 0xfe2ce6e0);
        c = ii(c, d, a, b, words[n + 6], 15, 0xa3014314); b = ii(b, c, d, a, words[n + 13], 21, 0x4e0811a1);
        a = ii(a, b, c, d, words[n + 4], 6, 0xf7537e82); d = ii(d, a, b, c, words[n + 11], 10, 0xbd3af235);
        c = ii(c, d, a, b, words[n + 2], 15, 0x2ad7d2bb); b = ii(b, c, d, a, words[n + 9], 21, 0xeb86d391);
        a = add(a, oa); b = add(b, ob); c = add(c, oc); d = add(d, od);
    }
    const hex = (n) => { let s = ''; for (let j = 0; j < 4; j++) s += ((n >> (j * 8)) & 0xff).toString(16).padStart(2, '0'); return s; };
    return hex(a) + hex(b) + hex(c) + hex(d);
}

// ============================================================
// DRAMA — v2.5: SATU-SATUNYA sumber = NunoDrama (nunodrama.my.id).
// Web app agregator 89+ platform drama pendek, 100% GRATIS, sub/dub
// Indonesia — struktur aplikasi meniru situsnya: satu sumber
// NunoDrama + pemilih platform (default ShortMax) + katalog lengkap.
// Semua sumber drama lama DIHAPUS v2.4 (GoodShort, DramaBox,
// FlickReels, ShortMax, ReelShort, FreeReels langsung + DramaFren
// v2 Inggris) — diganti SATU sumber ini, sesuai keputusan user
// 2026-12-09: "SATU saja, NunoDrama — di situsnya bisa pilih dari
// berbagai situs, ada semua dan gratis."
//
// Cara kerja (TANPA key/login/bayar — tanpa dekripsi/bypass):
// - Katalog/detail/cari: halaman HTML publik situs (/?p=XX,
//   /search/XX?q=, /detail/XX/{id}) — diparse regex, seperti
//   Anichin (scrape anichin.moe) untuk anime. JSON API situs
//   (/api/home|search|section) 403 dari VM (anti-bot, Turnstile) —
//   TIDAK dipakai.
// - Pemutaran: pemutar RESMI situs di WebView dalam aplikasi
//   (NunoPlayerActivity, navigasi top-level — bukan iframe, CSP
//   frame-ancestors situs memblokir framing). Situs yang memutar
//   videonya sendiri (segmen terenkripsi di sisi mereka); aplikasi
//   TIDAK menyentuh segmen / TIDAK mendekripsi. Mencoba memutar
//   langsung via hls.js SUDAH terbukti gagal (fragParsingError,
//   v2.0-v2.1) — jangan diulang.
// - Episode: SEMUA episode yang terdaftar di situs bisa diputar
//   gratis di pemutar resminya (terverifikasi live 2026-12-09:
//   ShortMax 16286 = 73 eps, 63375 = 25 eps; DramaBox 41000116901
//   = 74 eps; Melolo 7714620555600596021 = 66 eps; GoodShort
//   31000888236 = 75 eps; FlickReels 5672 = 94 eps; FreeReels
//   aaVvWwwMw7 = 45 eps; ReelShort 6aec245bbd7efc6e70044f03 = 51
//   eps; NetShort 2074744811720429569 = 63 eps; DramaVerse 1004771
//   = 61 eps; PineDrama 7686790784766481409 = 60 eps).
// - Platform: kode 2 digit di URL situs (?p=05, /detail/05/{id},
//   /watch/05/{id}?ep=N). ID judul bisa numerik panjang, hash
//   heksadesimal, atau kode alfanumerik — parser memakai
//   ([^"?&/]+), bukan (\d+).
// - YANG TIDAK DIPAKAI: platform dewasa (cats mengandung 'adult'),
//   platform VIP/terkunci (cats mengandung 'vip' — "Platform
//   Khusus", di balik gerbang kata sandi situs), dan yang sedang
//   maintenance (data-maintenance="1"). Filter di
//   isNunoPlatformUsable.
// ============================================================
const NUNO_BASE = 'https://nunodrama.my.id';
const nunoHeaders = { 'User-Agent': UA_ANDROID, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'id-ID,id;q=0.9' };

// Platform yang TERVERIFIKASI LIVE 2026-12-09 (home + detail full +
// watch #player) — tampil sebagai tab utama di menu Drama.
// Default: '05' ShortMax (seperti situsnya: "Platform aktif: ShortMax").
export const NUNO_PLATFORMS = [
    { code: '05', slug: 'shortmax', name: 'ShortMax' },
    { code: '02', slug: 'dramabox', name: 'DramaBox' },
    { code: '03', slug: 'reeltales', name: 'ReelShort' },
    { code: '04', slug: 'netshort', name: 'NetShort' },
    { code: '06', slug: 'melolo', name: 'Melolo' },
    { code: '07', slug: 'dramaverse', name: 'DramaVerse' },
    { code: '08', slug: 'pinewave', name: 'PineDrama' },
    { code: '11', slug: 'goodshort', name: 'GoodShort' },
    { code: '34', slug: 'flickreels', name: 'FlickReels' },
    { code: '35', slug: 'freereels', name: 'FreeReels' },
];
export function nunoPlatformName(code) {
    const p = NUNO_PLATFORMS.find((x) => x.code === String(code || ''));
    return p ? p.name : ('Platform ' + String(code || ''));
}

function parseNunoCards(html, code = '05') {
    const out = []; const seen = new Set();
    const re = new RegExp(`<a[^>]+href="/detail/${code}/([^"?&/]+)[^"]*"[^>]*>([\\s\\S]*?)</a>`, 'gi');
    let m;
    while ((m = re.exec(html || '')) !== null) {
        const id = m[1]; const inner = m[2];
        if (seen.has(id)) continue; seen.add(id);
        const img = (inner.match(/<img[^>]+src="([^"]+)"/i) || [])[1] || '';
        const title = decodeEnt(stripTags((inner.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i) || [])[1] || (inner.match(/alt="([^"]+)"/i) || [])[1] || ''));
        const epM = inner.match(/(\d+)\s*EP\b/i);
        if (title) out.push({
            id, bookId: id, title,
            cover: img.replace(/&amp;/g, '&'),
            synopsis: '', episodes: epM ? Number(epM[1]) : 0,
            _source: 'nunodrama',
        });
    }
    return out;
}
function parseNunoDetail(html, code, bookId) {
    const h = html || '';
    const title = decodeEnt(stripTags((h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || ''));
    const cover = (h.match(/<meta property="og:image" content="([^"]+)"/i) || [])[1] || '';
    let syn = '';
    const si = h.indexOf('Sinopsis');
    if (si >= 0) {
        syn = decodeEnt(stripTags(h.slice(si, si + 1500)).replace(/^Sinopsis\s*/i, '').trim());
        const cutAt = syn.search(/\s+(Daftar Episode|Episode\s*\d|Pilih Episode)\s*$/i);
        syn = (cutAt > 60 ? syn.slice(0, cutAt) : syn.slice(0, 500)).trim();
    }
    const eps = []; const seen = new Set();
    const epRe = new RegExp(`href="/watch/${code}/[^"?]+\\?ep=(\\d+)`, 'gi');
    let m;
    while ((m = epRe.exec(h)) !== null) {
        const n = Number(m[1]);
        if (!seen.has(n)) { seen.add(n); eps.push({ episode: n, chapterIndex: n - 1, chapterId: String(n), title: `Episode ${n}` }); }
    }
    eps.sort((a, b) => a.episode - b.episode);
    return { id: String(bookId), bookId: String(bookId), title, cover, synopsis: syn, episodes: eps, chapterCount: eps.length };
}
// Daftar SEMUA platform situs (89+) — dari tombol data-platform-link
// di halaman utama situs. Dipakai pemilih "Semua (89+)".
function parseNunoPlatforms(html) {
    const out = []; const seen = new Set();
    const re = /<button[^>]*data-platform-link[^>]*>/gi;
    let m;
    while ((m = re.exec(html || '')) !== null) {
        const tag = m[0];
        const slug = (tag.match(/data-slug="([^"]+)"/) || [])[1] || '';
        const code = (tag.match(/data-code="(\d+)"/) || [])[1] || '';
        const name = (tag.match(/data-name="([^"]+)"/) || [])[1] || '';
        const maint = (tag.match(/data-maintenance="(\d+)"/) || [])[1] || '';
        const cats = (tag.match(/data-cats="([^"]*)"/) || [])[1] || '';
        if (!code || !name || seen.has(code)) continue; seen.add(code);
        out.push({ code, slug, name, maintenance: maint === '1', cats });
    }
    return out;
}
// Platform yang BOLEH dipakai: bukan dewasa, bukan VIP/terkunci,
// bukan sedang maintenance.
function isNunoPlatformUsable(p) {
    if (!p || !p.code || !p.name) return false;
    if (p.maintenance) return false;
    const cats = String(p.cats || '').toLowerCase();
    if (cats.includes('adult')) return false;
    if (cats.includes('vip')) return false;
    return true;
}

export const nunodrama = {
    // For You — 20 kartu (halaman HTML hanya 1 halaman; paginasi
    // daftar lewat browse/search di bawah).
    async home(platform = '05') {
        const html = await httpText(`${NUNO_BASE}/?p=${platform}`, { headers: nunoHeaders });
        return parseNunoCards(html, platform);
    },
    // Katalog lengkap via cari 'a' — 20/halaman, paginasi nyata
    // (?page=N, p1/p2 overlap 0, terverifikasi 2026-12-08/09).
    async browse(page = 1, platform = '05') { return this.search('a', page, platform); },
    // Cari — 20/halaman, paginasi nyata (?page=N).
    async search(q, page = 1, platform = '05') {
        const p = Math.max(1, Number(page) || 1);
        const html = await httpText(`${NUNO_BASE}/search/${platform}?q=${encodeURIComponent(q)}${p > 1 ? `&page=${p}` : ''}`, { headers: nunoHeaders });
        return parseNunoCards(html, platform);
    },
    async detail(platform, bookId) {
        const html = await httpText(`${NUNO_BASE}/detail/${platform}/${encodeURIComponent(bookId)}`, { headers: nunoHeaders });
        const d = parseNunoDetail(html, platform, bookId);
        if (!d.title && !d.episodes.length) throw new Error('Detail NunoDrama tidak ditemukan');
        return d;
    },
    // Semua platform situs yang bisa dipakai (89+ di situs, setelah
    // filter dewasa/VIP/maintenance) — untuk pemilih "Semua (89+)".
    async platforms() {
        const html = await httpText(`${NUNO_BASE}/?p=05`, { headers: nunoHeaders });
        return parseNunoPlatforms(html).filter(isNunoPlatformUsable);
    },
};

// URL halaman pemutar resmi NunoDrama — dibuka di WebView dalam
// aplikasi (NunoPlayerActivity via plugin lokal InAppWebView) supaya
// pemutar resmi situs yang memutar videonya sendiri. BUKAN iframe:
// halaman itu mengirim CSP frame-ancestors 'self', jadi iframe dari
// aplikasi (origin https://localhost) diblokir. Hanya dipakai untuk
// episode yang terdaftar di situs (semuanya gratis di pemutar resmi).
export function nunoWatchUrl(platform, bookId, ep) {
    return `https://nunodrama.my.id/watch/${platform}/${encodeURIComponent(String(bookId || ''))}?ep=${Math.max(1, Number(ep) || 1)}`;
}
// Pola URL episode untuk slide di NunoPlayerActivity:
// {platform} = kode platform, {id} = id judul, {ep} = nomor episode.
export function nunoUrlTemplate(platform) {
    return `https://nunodrama.my.id/watch/${platform}/{id}?ep={ep}`;
}

// v2.5: "Lanjutkan Menonton" (seperti situsnya) — riwayat tonton
// lokal di HP (localStorage), maks 10 judul terakhir.
const CONTINUE_KEY = 'moyejuluk_continue_v1';
export function getContinueWatching() {
    try { return JSON.parse(localStorage.getItem(CONTINUE_KEY) || '[]'); } catch { return []; }
}
export function saveContinueWatching(entry) {
    try {
        const list = getContinueWatching().filter((x) => !(x.platform === entry.platform && String(x.id) === String(entry.id)));
        list.unshift({ ...entry, ts: Date.now() });
        localStorage.setItem(CONTINUE_KEY, JSON.stringify(list.slice(0, 10)));
    } catch { /* abaikan — riwayat bukan fitur kritis */ }
}

export const DRAMA_SOURCES = [
    { id: 'nunodrama', label: 'NunoDrama', live: true, note: 'ShortMax + 89+ platform • gratis, tanpa key • sub/dub Indo' },
];
// ============================================================
// ANIME — Otakudesu via otakudesu-be (rizkyhaksono/otakudesu-be, MIT)
// Hosted JSON API, no key, no login, subtitle Indonesia.
// Base: https://api.otakudesu.natee.my.id/api/v1/anime
// Verified LIVE 2026-12-08 18:30-18:45 WIB (curl, Android UA):
//  home/ongoing/1/search/naruto/detail/episode/schedule/genres
//  all HTTP 200 with real data (ongoing "Psyren" Ep 7, search
//  "naruto" -> Boruto, detail One Piece episode_lists, episode
//  stream_url desustream embed + mirrors + mp4 downloads).
//  Stream: episode stream_url is a desustream embed page shown in
//  an iframe (AnimeWatch); mirrors are listed as info + mp4
//  download links (their content tokens are not resolvable to a
//  direct URL from the app — do not fake-resolve them).
// Samehadaku: NO public hosted API exists — all GitHub repos are
//  localhost-only (LoliKillers/api-samehadaku Heroku dead,
//  rizalord/samehadaku-api + samehadaku-care no homepage);
//  samehadaku.mba is JS-gated, v1/v2.samehadaku.how Cloudflare
//  403 (tested 2026-12-08). NOT usable from the app.
// Wajik-anime-api (Vercel, wajik45/wajik-anime-api): the OTAKUDESU
//  prefix only has /search working (home/ongoing/detail/episode
//  all 403 — otakudesu.blog blocks its IP) — used ONLY as search
//  fallback. The OPLOVERZ prefix works fully (see `oploverz`
//  below). SAMEHADAKU via wajik: routes ONLY "/" — no usable
//  endpoints. KURAMANIME via wajik: /home 403. Both NOT usable.
//  Samehadaku direct (samehadaku.mba) is JS-gated, v1/v2
//  .samehadaku.how Cloudflare 403 (tested 2026-12-08).
// Sankavollerei (old): HTML bot-check, dead — removed in v1.3.
// Melolo web (melolo.com): NOT included — episode MP4 has English
//  burned-in subtitles (frame checked 2026-12-08) and no subtitle
//  track; Indonesian content lives only in the Play Store app's
//  backend, not reachable from the web. See progress.md.
// ============================================================
const OTB_ANIME = 'https://api.otakudesu.natee.my.id/api/v1/anime';
const WAJIK_SEARCH = 'https://wajik-anime-api.vercel.app/otakudesu/search?q=';
// v1.4: mirror resolution cache + preference rank. Verified 2026-12-08
// (Psyren Ep 1, 9 mirrors): vidhide + mega resolve embeddable:true;
// odcdn/odstream/ondesuhd (desustream.net) resolve embeddable:false.
const mirrorCache = new Map();
function capFirst(s) { const t = String(s || ''); return t ? t[0].toUpperCase() + t.slice(1) : t; }
function otbMirrorRank(m) {
    const q = parseInt(String(m?.quality || '0'), 10) || 0;
    const p = String(m?.provider || '').toLowerCase();
    const pr = p === 'vidhide' ? 0 : p === 'mega' ? 1 : 2;
    return pr * 10000 - q;
}
function normAnimeItem(x) {
    if (!x) return null;
    const epNum = x.episode_count || (String(x.current_episode || '').match(/\d+/) || [''])[0];
    return {
        animeId: x.slug, slug: x.slug, title: x.title, poster: x.poster || '',
        score: String(x.rating || '').replace(/^Rating\s*:\s*/i, ''),
        episodes: epNum ? String(epNum) : '', releaseDay: x.release_day || '',
        status: String(x.status || '').replace(/^Status\s*:\s*/i, ''),
    };
}
function normAnimeList(arr) {
    return (Array.isArray(arr) ? arr : []).map(normAnimeItem).filter(Boolean);
}
export const anime = {
    async home() {
        const d = (await httpJson(`${OTB_ANIME}/home`)).data || {};
        return { data: { animeList: normAnimeList(d.ongoing_anime), ongoingAnime: normAnimeList(d.ongoing_anime), completeAnime: normAnimeList(d.complete_anime) } };
    },
    async ongoing(page = 1) {
        const d = (await httpJson(`${OTB_ANIME}/ongoing/${page}`)).data || {};
        return { data: { animeList: normAnimeList(d.ongoingAnimeData), pagination: d.paginationData || null } };
    },
    async complete(page = 1) {
        const d = (await httpJson(`${OTB_ANIME}/complete/${page}`)).data || {};
        return { data: { animeList: normAnimeList(d.completeAnimeData), pagination: d.paginationData || null } };
    },
    async schedule() {
        const d = (await httpJson(`${OTB_ANIME}/schedule`)).data || [];
        const days = (Array.isArray(d) ? d : []).map((day) => ({
            day: day.day,
            anime_list: (day.anime_list || []).map((a) => ({ title: a.anime_name || a.title || a.slug, slug: a.slug, poster: '' })),
        }));
        return { data: days };
    },
    async detail(slug) {
        const d = (await httpJson(`${OTB_ANIME}/detail/${encodeURIComponent(slug)}`)).data || {};
        return {
            data: {
                title: d.title, slug: d.slug, poster: d.poster || '',
                score: d.rating || '', episodes: String((d.episode_lists || []).length || d.episode_count || ''),
                type: d.type || '', status: d.status || '',
                genreList: (d.genres || []).map((g) => ({ title: g.name, genreId: g.slug })),
                synopsis: { paragraphs: d.synopsis ? [d.synopsis] : [] },
                episodeList: (d.episode_lists || []).map((e) => ({ episodeId: e.slug, eps: e.episode_number, title: e.episode })),
                batch: d.batch || null, recommendations: d.recommendations || [],
            },
        };
    },
    // v1.4: resolve one mirror token into a playable iframe URL.
    // GET /anime/mirror?content=<token> -> { data: { url, embeddable } }.
    // Verified 2026-12-08 (Psyren Ep 1): vidhide/mega -> embeddable:true;
    // ALL desustream mirrors -> embeddable:false. Old default stream_url
    // IS a desustream URL — why Otakudesu never played on the phone.
    async mirror(content) {
        const key = String(content || '');
        if (mirrorCache.has(key)) return mirrorCache.get(key);
        const d = (await httpJson(`${OTB_ANIME}/mirror?content=${encodeURIComponent(key)}`)).data || {};
        const out = { url: d.url || '', embeddable: !!d.embeddable };
        mirrorCache.set(key, out);
        return out;
    },
    async episode(slug) {
        const d = (await httpJson(`${OTB_ANIME}/episode/${encodeURIComponent(slug)}`)).data || {};
        const mirrors = Array.isArray(d.mirrors) ? d.mirrors : [];
        // v1.4: do NOT play stream_url blindly (desustream, embeddable:false).
        // Resolve mirror tokens in preference order (720p first, vidhide/mega
        // first — both verified embeddable:true) in parallel; play the first
        // one the API flags embeddable. Unresolved mirrors stay listed with
        // their content token so AnimeWatch can resolve them on tap.
        const ranked = [...mirrors]
            .map((m, i) => ({ ...m, _i: i, _rank: otbMirrorRank(m) }))
            .sort((a, b) => a._rank - b._rank || a._i - b._i);
        const servers = ranked.map((m) => ({
            name: `${capFirst(m.provider || 'Server')} ${m.quality || ''}`.trim(),
            provider: m.provider || '', quality: m.quality || '', content: m.content || '',
            url: '', embeddable: null,
        }));
        let bestUrl = '';
        try {
            const cands = ranked.slice(0, 6);
            const settled = await Promise.allSettled(cands.map((m) => anime.mirror(m.content)));
            for (let k = 0; k < cands.length; k++) {
                const r = settled[k];
                if (r.status !== 'fulfilled' || !r.value?.url) continue;
                const srv = servers.find((s) => s.content === cands[k].content);
                if (srv) { srv.url = r.value.url; srv.embeddable = r.value.embeddable; }
                if (r.value.embeddable && !bestUrl) bestUrl = r.value.url;
            }
        } catch { /* fall through to stream_url fallback */ }
        return {
            data: {
                title: d.episode || slug, animeId: d.anime?.slug || '',
                defaultStreamingUrl: bestUrl || d.stream_url || '',
                servers,
                mirrors: d.mirrors || [], downloadUrls: d.download_urls || {},
                hasNextEpisode: !!d.has_next_episode,
                nextEpisode: d.next_episode ? { episodeId: d.next_episode.slug } : null,
                hasPrevEpisode: !!d.has_previous_episode,
                prevEpisode: d.previous_episode ? { episodeId: d.previous_episode.slug } : null,
            },
        };
    },
    async search(keyword) {
        try {
            const d = (await httpJson(`${OTB_ANIME}/search/${encodeURIComponent(keyword)}`)).data;
            return { data: { animeList: normAnimeList(d) } };
        } catch (e) {
            // Fallback: wajik search (the only wajik endpoint that works).
            const w = await httpJson(`${WAJIK_SEARCH}${encodeURIComponent(keyword)}`);
            const list = (w?.data?.animeList || []).map((x) => ({
                animeId: x.animeId, slug: x.animeId, title: x.title, poster: x.poster || '',
                score: String(x.score || '').replace(/^Rating\s*:\s*/i, ''),
                status: String(x.status || '').replace(/^Status\s*:\s*/i, ''),
                episodes: '',
            }));
            return { data: { animeList: list } };
        }
    },
    async genre() {
        const d = (await httpJson(`${OTB_ANIME}/genres`)).data;
        return { data: Array.isArray(d) ? d : [] };
    },
    async genreList(slug, page = 1) {
        const d = (await httpJson(`${OTB_ANIME}/genres/${encodeURIComponent(slug)}`)).data || {};
        return { data: { animeList: normAnimeList(d.anime || []) } };
    },
    async batch(slug) {
        const d = (await httpJson(`${OTB_ANIME}/batch/${encodeURIComponent(slug)}`)).data;
        return { data: d };
    },
};

// ============================================================
// ANIME — Oploverz via wajik-anime-api (wajik45/wajik-anime-api)
// Hosted JSON API, no key, no login, subtitle Indonesia.
// Base: https://wajik-anime-api.vercel.app/oploverz
// Verified LIVE 2026-12-08 ~19:00 WIB (curl): home 200 (One Piece
//  Ep 1180, Black Clover S2 Ep 10), search?q=naruto 200 (Naruto
//  movies), detail + episode 200 (streamingUrl upbolt.to embed,
//  synopsis Indonesia, prev/next, download links).
// IDs are prefixed "oploverz:" so AnimeDetail/AnimeWatch can route
// them (router has a single :id param, no source param).
// ============================================================
const WAJIK_OP = 'https://wajik-anime-api.vercel.app/oploverz';
function opSlugFromHref(href) {
    const m = String(href || '').match(/https?:\/\/[^/]+\/(.+?)\/?$/);
    return m ? m[1] : '';
}
function opNormHomeItem(x) {
    if (!x || !x.href) return null;
    const epSlug = opSlugFromHref(x.href);
    return {
        animeId: 'oploverz:' + epSlug, slug: 'oploverz:' + epSlug, title: x.title || '',
        poster: x.poster || '', score: '', episodes: x.episode || '',
        releaseDay: '', status: x.status || '', type: x.type || '',
        watchId: 'oploverz:' + epSlug,
    };
}
function opNormSearchItem(x) {
    if (!x || !x.slug) return null;
    return {
        animeId: 'oploverz:' + x.slug, slug: 'oploverz:' + x.slug, title: x.title || '',
        poster: x.poster || '', score: '', episodes: '', releaseDay: '',
        status: x.status || '', type: x.type || '',
    };
}
export const oploverz = {
    async home() {
        const d = (await httpJson(`${WAJIK_OP}/home`)).data || {};
        const list = (d.popularToday?.animeList || []).map(opNormHomeItem).filter(Boolean);
        return { data: { animeList: list } };
    },
    // v1.4: full A–Z directory — one response, 450 titles (verified 2026-12-08).
    // v1.3 only showed the short "popular today" home list.
    async directory() {
        const d = (await httpJson(`${WAJIK_OP}/anime`)).data || {};
        const list = (d.sectionList || []).flatMap((sec) => (sec.animeList || []).map((x) => ({
            animeId: 'oploverz:' + (x.slug || ''), slug: 'oploverz:' + (x.slug || ''), title: x.title || '',
            poster: x.poster || '', score: '', episodes: '', releaseDay: '',
            status: '', type: '', letter: sec.letter || '',
        }))).filter((x) => x.title && x.slug !== 'oploverz:');
        return { data: { animeList: list } };
    },
    // v1.4: weekly release schedule (7 days, verified 2026-12-08).
    async schedule() {
        const d = (await httpJson(`${WAJIK_OP}/schedule`)).data || {};
        const days = (d.scheduleList || []).map((day) => ({
            day: day.day,
            anime_list: (day.animeList || []).map((a) => ({ title: a.title || a.slug, slug: 'oploverz:' + (a.slug || ''), poster: a.poster || '' })),
        }));
        return { data: days };
    },
    async search(q) {
        const d = (await httpJson(`${WAJIK_OP}/search?q=${encodeURIComponent(q)}`)).data || {};
        const list = (d.animeList || []).map(opNormSearchItem).filter(Boolean);
        return { data: { animeList: list } };
    },
    async detail(slug) {
        const clean = String(slug || '').replace(/^oploverz:/, '');
        const det = (await httpJson(`${WAJIK_OP}/anime/${encodeURIComponent(clean)}`)).data?.details || {};
        return {
            data: {
                title: det.title, slug: 'oploverz:' + clean, poster: det.poster || '',
                score: det.rating || '', episodes: String((det.episodeList || []).length || ''),
                type: det.type || '', status: det.status || '',
                genreList: (det.genres || []).map((g) => ({ title: g, genreId: slugify(g) })),
                synopsis: { paragraphs: det.synopsis?.paragraphList || [] },
                episodeList: (det.episodeList || []).map((e) => ({
                    episodeId: 'oploverz:' + opSlugFromHref(e.href),
                    eps: Number(String(e.episode || '').replace(/\D/g, '')) || 0,
                    title: e.title || '',
                })),
                batch: null, recommendations: [],
            },
        };
    },
    async episode(slug) {
        const clean = String(slug || '').replace(/^oploverz:/, '');
        const det = (await httpJson(`${WAJIK_OP}/episode/${encodeURIComponent(clean)}`)).data?.details || {};
        const epId = (href) => (href ? 'oploverz:' + opSlugFromHref(href) : null);
        const dl = (det.download || []).flatMap((g) => (g.qualityList || []).map((q) => ({
            resolution: q.title, urls: (q.urlList || []).map((u) => ({ provider: u.title, url: u.url })),
        })));
        return {
            data: {
                title: det.title || clean, animeId: det.seriesSlug ? 'oploverz:' + det.seriesSlug : '',
                defaultStreamingUrl: det.streamingUrl || '',
                mirrors: [], downloadUrls: { mp4: dl },
                hasNextEpisode: !!det.hasNextEpisode,
                nextEpisode: det.nextEpisode?.href ? { episodeId: epId(det.nextEpisode.href) } : null,
                hasPrevEpisode: !!det.hasPrevEpisode,
                prevEpisode: det.prevEpisode?.href ? { episodeId: epId(det.prevEpisode.href) } : null,
            },
        };
    },
    // v1.5: poster for one series, via its detail page. The wajik
    // directory endpoint (/anime, A–Z, 450 titles) returns ONLY
    // title/slug/href — no poster field at all (verified 2026-12-08),
    // so the whole A–Z list rendered black covers. Posters are fetched
    // lazily per visible batch by the Anime view (max ~6 parallel) and
    // cached here per slug for the session, so scrolling back costs
    // nothing. Throws if the detail has no poster — caller keeps the
    // placeholder.
    async posterFor(slug) {
        const clean = String(slug || '').replace(/^oploverz:/, '');
        if (!clean) throw new Error('slug kosong');
        if (!this._posterCache) this._posterCache = new Map();
        if (this._posterCache.has(clean)) return this._posterCache.get(clean);
        const det = await this.detail(clean);
        const poster = det?.data?.poster || '';
        if (!poster) throw new Error('poster kosong');
        this._posterCache.set(clean, poster);
        return poster;
    },
};

// ============================================================
// ANIME — Anichin donghua, direct scrape of anichin.moe
// (WordPress site, subtitle Indonesia, free, no key, no login).
// Verified LIVE 2026-12-08 ~19:00 WIB (curl, Android UA):
//  home 200 (37 article.bs latest episodes), search ?s=martial
//  200 (10 series), detail /shrouding-the-heavens/ 200 (195 eps),
//  episode page 200 (mirror <select> 11 options, base64 iframe:
//  OK.ru embed first). Parsing is regex-based (no DOM in app),
//  same style as the Komikku HTML fallback.
//  anichin.bio / .club / .one are landing/SEO pages or mirrors
//  without usable listings; anichin.cafe dead (HTTP 000 from VM);
//  hosted demo APIs anichin-api-nine.vercel.app + api.farellvpn
//  .engineer dead (HTTP 000); samehadaku-care/anichin-rest-api is
//  a TRIAL-key API (TRIAL-ANICHIN-2026) — NOT used as main source.
// ============================================================
const ANI_BASE = 'https://anichin.moe';
const aniHeaders = { 'User-Agent': UA_ANDROID, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8' };
function aniAbs(u) {
    if (!u) return '';
    if (u.startsWith('//')) return 'https:' + u;
    if (u.startsWith('/')) return ANI_BASE + u;
    return u;
}
function aniSlugFromHref(href) {
    return String(href || '').replace(/^https?:\/\/[^/]+/, '').replace(/^\/+|\/+$/g, '');
}
function aniImgFromTag(tag) {
    const t = tag || '';
    const m = t.match(/data-lazy-src="([^"]+)"/i) || t.match(/data-src="([^"]+)"/i) || t.match(/src="([^"]+)"/i);
    return m ? m[1] : '';
}
function parseAnichinCards(html) {
    const out = [];
    const re = /<article[^>]*class="[^"]*bs[^"]*"[^>]*>([\s\S]*?)<\/article>/gi;
    let m;
    while ((m = re.exec(html || '')) !== null) {
        const b = m[1];
        const href = (b.match(/<a[^>]+href="([^"]+)"/i) || [])[1] || '';
        const rawTitle = (b.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i) || [])[1] || '';
        const title = decodeEnt(stripTags(rawTitle));
        const imgTag = (b.match(/<img[^>]*>/i) || [])[0] || '';
        const img = aniAbs(aniImgFromTag(imgTag));
        const ep = decodeEnt(stripTags((b.match(/class="epx"[^>]*>([^<]*)</i) || [])[1] || ''));
        const type = decodeEnt(stripTags((b.match(/class="typez"[^>]*>([^<]*)</i) || [])[1] || ''));
        if (title && href) out.push({ title, href, img, ep, type });
    }
    return out;
}
function parseAnichinDetail(html) {
    const h = html || '';
    const title = decodeEnt(stripTags((h.match(/<h1[^>]*class="entry-title"[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || ''));
    const thumbTag = (h.match(/class="thumbook"[^>]*>[\s\S]*?<img[^>]*>/i) || h.match(/class="thumb"[^>]*>[\s\S]*?<img[^>]*>/i) || [])[0] || '';
    const thumb = aniAbs(aniImgFromTag(thumbTag));
    const syn = decodeEnt(stripTags((h.match(/class="[^"]*\bsynp\b[^"]*"[^>]*>[\s\S]*?class="entry-content"[^>]*>([\s\S]*?)<\/div>/i) || [])[1] || ''));
    const genres = [];
    const gBlock = (h.match(/class="genxed"[^>]*>([\s\S]*?)<\/div>/i) || [])[1] || '';
    const gRe = /<a[^>]*>([^<]+)<\/a>/gi;
    let gm;
    while ((gm = gRe.exec(gBlock)) !== null) { const t = decodeEnt(gm[1].trim()); if (t) genres.push(t); }
    const episodes = [];
    // Scope to the .eplister <ul> first: a document-wide <li> regex would
    // swallow nav <li> items before the episode list.
    const eplBlock = (h.match(/class="eplister"[^>]*>([\s\S]*?)<\/ul>/i) || [])[1] || '';
    const liRe = /<li[^>]*>([\s\S]*?)<\/li>/gi;
    let lm;
    while ((lm = liRe.exec(eplBlock)) !== null) {
        const b = lm[1];
        const href = (b.match(/<a[^>]+href="([^"]+)"/i) || [])[1] || '';
        const num = (b.match(/class="epl-num">([^<]*)</i) || [])[1] || '';
        const title = decodeEnt((b.match(/class="epl-title">([^<]*)</i) || [])[1] || '');
        const date = (b.match(/class="epl-date">([^<]*)</i) || [])[1] || '';
        if (href && num) episodes.push({ href, num: num.trim(), title: title.trim(), date: date.trim() });
    }
    return { title, thumb, synopsis: syn, genres, episodes };
}
function aniDecodeEmbed(value) {
    if (!value) return '';
    let s = String(value).trim();
    if (!s || s === '#') return '';
    const ifm = s.match(/<iframe[^>]+src=["']([^"']+)["']/i);
    if (ifm) return ifm[1];
    if (/^[A-Za-z0-9+/=]+$/.test(s) && s.length > 20) {
        try {
            const dec = (typeof atob === 'function' ? atob(s) : Buffer.from(s, 'base64').toString('utf8'));
            const dIfm = dec.match(/<iframe[^>]+src=["']([^"']+)["']/i);
            if (dIfm) return dIfm[1];
            if (/^https?:\/\//.test(dec.trim())) return dec.trim();
        } catch { /* keep original */ }
    }
    return /^https?:\/\//.test(s) ? s : '';
}
function parseAnichinEpisode(html) {
    const h = html || '';
    const title = decodeEnt(stripTags((h.match(/<h1[^>]*class="entry-title"[^>]*>([\s\S]*?)<\/h1>/i) || h.match(/<h2[^>]*itemprop="partOfSeries"[^>]*>([\s\S]*?)<\/h2>/i) || [])[1] || ''));
    const embeds = [];
    const sel = (h.match(/<select[^>]*class="mirror"[^>]*>([\s\S]*?)<\/select>/i) || [])[1] || '';
    const oRe = /<option[^>]*value="([^"]*)"[^>]*>([^<]*)<\/option>/gi;
    let om;
    while ((om = oRe.exec(sel)) !== null) {
        const src = aniDecodeEmbed(om[1]);
        if (src && !embeds.some((e) => e.src === src)) embeds.push({ name: decodeEnt(om[2].trim()) || 'Server', src });
    }
    if (!embeds.length) {
        const fRe = /<iframe[^>]+src="([^"]+)"/gi;
        let fm;
        while ((fm = fRe.exec(h)) !== null) {
            if (!embeds.some((e) => e.src === fm[1])) embeds.push({ name: 'Server', src: fm[1] });
        }
    }
    return { title, embeds };
}
function aniCardsToList(cards) {
    const seen = new Set();
    return cards.map((c) => {
        const epSlug = aniSlugFromHref(c.href);
        const id = 'anichin:' + epSlug;
        if (seen.has(id)) return null;
        seen.add(id);
        return {
            animeId: id, slug: id, title: c.title,
            poster: c.img, score: '', episodes: c.ep || '', releaseDay: '', status: '',
            type: c.type || '', watchId: 'anichin:' + epSlug,
        };
    }).filter(Boolean);
}
function aniHasNextPage(html, page) {
    return String(html || '').includes(`/page/${page + 1}/`);
}
function aniServerRank(name, src) {
    // v1.4: prefer embeds that play cleanly in a WebView; the two hosts
    // that answer 403 + SAMEORIGIN always rank last, the old default
    // (first mirror) ranks below the clean file hosts.
    const s = `${name || ""} ${src || ""}`.toLowerCase();
    if (s.includes('rumble')) return 0;
    if (s.includes('d.tube')) return 1;
    if (s.includes('abyssplayer')) return 2;
    if (s.includes('odysee')) return 3;
    if (s.includes('vidhide')) return 4;
    if (s.includes('morenicius')) return 4;
    if (s.includes('mega')) return 5;
    if (s.includes('nunadrama') || s.includes('dailymotion')) return 6;
    if (s.includes('/videoembed/')) return 7;
    if (s.includes('my3cloud') || s.includes('doods')) return 8;
    if (s.includes('nuvorel') || s.includes('streamruby')) return 9;
    return 5;
}
function parseAnichinGenres(html) {
    const out = [];
    const seen = new Set();
    const re = /<a[^>]+href="\/genres\/([a-z0-9\-]+)\/"[^>]*>([^<]*)<\/a>/gi;
    let m;
    while ((m = re.exec(html || '')) !== null) {
        const slug = m[1];
        const title = decodeEnt(stripTags(m[2])) || slug;
        if (slug && !seen.has(slug)) { seen.add(slug); out.push({ slug, title }); }
    }
    return out.sort((a, b) => a.title.localeCompare(b.title));
}
export const anichin = {
    // v1.4: home is PAGINATED — page 1 = 37 latest episodes, page 2+ more.
    // v1.3 only ever fetched page 1, so the catalog stopped at 37 titles.
    async home(page = 1) {
        const p = Math.max(1, Number(page) || 1);
        const url = p === 1 ? `${ANI_BASE}/` : `${ANI_BASE}/page/${p}/`;
        const html = await httpText(url, { headers: aniHeaders });
        return { data: { animeList: aniCardsToList(parseAnichinCards(html)), hasMore: aniHasNextPage(html, p) } };
    },
    // v1.4: completed series, paginated (15+ pages x 30, verified 2026-12-08).
    async complete(page = 1) {
        const p = Math.max(1, Number(page) || 1);
        const url = p === 1 ? `${ANI_BASE}/completed/` : `${ANI_BASE}/completed/page/${p}/`;
        const html = await httpText(url, { headers: aniHeaders });
        return { data: { animeList: aniCardsToList(parseAnichinCards(html)), hasMore: aniHasNextPage(html, p) } };
    },
    // v1.4: genre list (16 genres found on home) + per-genre pages (10/page).
    async genres() {
        const html = await httpText(`${ANI_BASE}/`, { headers: aniHeaders });
        return { data: parseAnichinGenres(html) };
    },
    async genreList(slug, page = 1) {
        const p = Math.max(1, Number(page) || 1);
        const clean = String(slug || '').replace(/^anichin:genre:/, '');
        const url = p === 1 ? `${ANI_BASE}/genres/${encodeURIComponent(clean)}/` : `${ANI_BASE}/genres/${encodeURIComponent(clean)}/page/${p}/`;
        const html = await httpText(url, { headers: aniHeaders });
        return { data: { animeList: aniCardsToList(parseAnichinCards(html)), hasMore: aniHasNextPage(html, p) } };
    },
    // v1.4: search is PAGINATED — /page/N/?s=<q> (verified 2026-12-08).
    async search(q, page = 1) {
        const p = Math.max(1, Number(page) || 1);
        const url = p === 1
            ? `${ANI_BASE}/?s=${encodeURIComponent(q)}`
            : `${ANI_BASE}/page/${p}/?s=${encodeURIComponent(q)}`;
        const html = await httpText(url, { headers: aniHeaders });
        return { data: { animeList: aniCardsToList(parseAnichinCards(html)), hasMore: aniHasNextPage(html, p) } };
    },
    async detail(slug) {
        const clean = String(slug || '').replace(/^anichin:/, '');
        const html = await httpText(`${ANI_BASE}/${encodeURIComponent(clean)}/`, { headers: aniHeaders });
        const d = parseAnichinDetail(html);
        if (!d.title && !d.episodes.length) throw new Error('Detail Anichin tidak ditemukan');
        return {
            data: {
                title: d.title, slug: 'anichin:' + clean, poster: d.thumb,
                score: '', episodes: String(d.episodes.length),
                type: 'Donghua', status: '',
                genreList: d.genres.map((g) => ({ title: g, genreId: slugify(g) })),
                synopsis: { paragraphs: d.synopsis ? [d.synopsis] : [] },
                episodeList: d.episodes.map((e) => ({
                    episodeId: 'anichin:' + aniSlugFromHref(e.href),
                    eps: Number(String(e.num || '').replace(/\D/g, '')) || 0,
                    title: e.title || '',
                })),
                batch: null, recommendations: [],
            },
        };
    },
    async episode(slug) {
        const clean = String(slug || '').replace(/^anichin:/, '');
        const html = await httpText(`${ANI_BASE}/${encodeURIComponent(clean)}/`, { headers: aniHeaders });
        const ep = parseAnichinEpisode(html);
        if (!ep.embeds.length) throw new Error('Video Anichin tidak ditemukan');
        const seriesSlug = clean.replace(/-episode-\d+-subtitle-indonesia\/?$/, '');
        // v1.4: ALL 11 mirrors are now exposed as switchable servers, ordered
        // by aniServerRank — the old code only ever played embeds[0] (first
        // mirror) with no way to switch when it failed on the phone.
        const servers = ep.embeds
            .map((e) => ({ name: e.name || 'Server', src: e.src, provider: e.name || '', quality: '', content: '' }))
            .sort((a, b) => aniServerRank(a.name, a.src) - aniServerRank(b.name, b.src));
        return {
            data: {
                title: ep.title || clean, animeId: 'anichin:' + seriesSlug,
                defaultStreamingUrl: servers[0]?.src || '',
                servers,
                mirrors: servers.map((s) => ({ provider: s.name, quality: '' })),
                downloadUrls: {},
                hasNextEpisode: false, nextEpisode: null,
                hasPrevEpisode: false, prevEpisode: null,
            },
        };
    },
};

// ============================================================
// KOMIK — 1 source only (user decision 2026-12-08 18:14 WIB):
//  Komikku (komiku.org) — manga + manhwa + manhua campur, daftar
//  terbaru/populer/cari/detail/chapter.
//  ZeroneWatch (komiku.com) DIBATALKAN atas keputusan user — jangan dipakai.
//  SankaApi juga BUKAN sumber komik (itu provider Anime, terpisah, tetap mati).
//  Komikku verified LIVE via runtime fetcher 2026-12-08 17:58-18:02 WIB:
//  daftar 8.191 komik, homepage 8.214 judul / 440.756 chapter,
//  detail One Piece ch.1201 (04/12/2026), chapter 18 gambar.
//  NOTE: Cloudflare blocks ALL requests from this VM (403), so the
//  HTML selectors below could NOT be re-verified from the VM — the
//  phone test is the deciding check.
// ============================================================
const KM_BASE = 'https://komiku.org';
const kmHeaders = { 'User-Agent': UA_ANDROID, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7' };
const TIME_RE = /(\d+\s*(menit|jam|hari|minggu|bulan)\s*lalu|baru saja)/i;

// v1.3 KOMIK BUGFIX (user report 2026-12-08 18:28 WIB):
//  (a) Cover hitam: parser lama mengambil <img> PERTAMA di dalam <a>
//      — di komiku.org itu sering placeholder lazy-load (data:image/gif)
//      atau URL relatif — lalu ContentCard menyembunyikan <img> yang
//      gagal load sehingga kotaknya hitam polos. Sekarang: hanya URL
//      gambar asli (thumbnail/mangaku/upload), dijadikan absolut,
//      placeholder/data: URI dibuang.
//  (b) Judul hilang di Terbaru: <a> chapter hanya berisi teks
//      "Chapter 230" — judul komiknya ada di <a> /manga/.../ terpisah.
//      Sekarang: dua pass — petakan slug manga -> judul dulu, lalu
//      tiap item chapter mengambil judul dari peta itu (cocokkan
//      dengan menghapus akhiran "-chapter-N" dari slug chapter).
function absImg(url, base = KM_BASE) {
    if (!url) return '';
    url = String(url).trim();
    if (!url || url.startsWith('data:') || url.startsWith('blob:')) return '';
    if (url.startsWith('//')) return 'https:' + url;
    if (/^https?:\/\//i.test(url)) return url;
    return base.replace(/\/+$/, '') + '/' + url.replace(/^\/+/, '');
}
function pickKomikImg(inner) {
    const imgs = [...inner.matchAll(/<img\b[^>]*(?:data-src|src)="([^"]+)"/gi)].map((m) => m[1]);
    const good = imgs.map((u) => absImg(u)).filter((u) => u && !/asset\/img|promo|logo|placeholder|lazy|loading\.gif|komikuplus|spinner/i.test(u));
    return good.find((u) => /thumbnail|mangaku|\/upload|manga_img|manga_thumbnail/i.test(u)) || good[0] || '';
}
function titleFromSlug(slug) {
    return String(slug || '').replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).trim();
}
function parseKomikList(html) {
    const anchors = [];
    const re = /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html)) !== null) anchors.push({ href: m[1], inner: m[2] || '' });
    // Pass 1: manga slug -> title (from /manga/<slug>/ anchors).
    const titleBySlug = {};
    for (const a of anchors) {
        const mangaM = a.href.match(/\/manga\/([^/?#]+)\/?$/);
        if (!mangaM) continue;
        const text = decodeEnt(stripTags(a.inner));
        const title = text.replace(/\b(Manga|Manhwa|Manhua)\b/gi, '').replace(/Status:.*$/i, '').trim();
        if (title && !titleBySlug[mangaM[1]]) titleBySlug[mangaM[1]] = title;
    }
    // Pass 2: build items.
    const items = [], seen = new Set();
    for (const a of anchors) {
        const text = decodeEnt(stripTags(a.inner));
        if (!text) continue;
        const img = pickKomikImg(a.inner);
        const typeM = text.match(/\b(Manga|Manhwa|Manhua)\b/i);
        const timeM = a.inner.match(TIME_RE) || text.match(TIME_RE);
        const mangaM = a.href.match(/\/manga\/([^/?#]+)\/?$/);
        if (mangaM) {
            const slug = mangaM[1];
            if (seen.has('m:' + slug)) continue; seen.add('m:' + slug);
            const title = titleBySlug[slug] || titleFromSlug(slug);
            items.push({ kind: 'comic', slug, title, image: img, type: typeM ? typeM[1] : '', updated: timeM ? timeM[0] : '' });
            continue;
        }
        const chM = a.href.match(/\/([^/?#]*-chapter-[0-9][^/?#]*)\/?$/i);
        if (chM) {
            const chSlug = chM[1];
            if (seen.has('c:' + chSlug)) continue; seen.add('c:' + chSlug);
            const numM = chSlug.match(/chapter-([0-9]+(?:\.[0-9]+)?)/i);
            // Comic slug = chapter slug minus the "-chapter-N" tail.
            const comicSlug = chSlug.replace(/-chapter-[0-9]+(?:\.[0-9]+)?$/i, '');
            const title = titleBySlug[comicSlug] || titleFromSlug(comicSlug);
            items.push({ kind: 'chapter', slug: chSlug, comicSlug, title, image: img, chapter: numM ? numM[1] : '', updated: timeM ? timeM[0] : '' });
        }
    }
    return items;
}
function cutSection(html, startMarker, endMarker) {
    const s = html.indexOf(startMarker);
    if (s === -1) return html;
    const e = endMarker ? html.indexOf(endMarker, s) : -1;
    return e === -1 ? html.slice(s) : html.slice(s, e);
}
function parseKomikDetail(html, slug) {
    const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    let title = h1 ? decodeEnt(stripTags(h1[1])) : (titleTag ? decodeEnt(stripTags(titleTag[1])).replace(/\s*-\s*Komiku.*$/i, '') : slug);
    // v1.3: cover = thumbnail komiknya, bukan <img> pertama di halaman
    // (itu biasanya logo/header situs). Pilih kandidat thumbnail lalu
    // jadikan absolut; abaikan logo/asset/promo.
    const imgCandidates = [...html.matchAll(/<img\b[^>]*(?:data-src|src)="([^"]+)"[^>]*>/gi)].map((x) => absImg(x[1])).filter((u) => u && !/asset\/img|promo|logo|komikuplus/i.test(u));
    const coverImg = imgCandidates.find((u) => /manga_thumbnail|thumbnail|mangaku|\/upload/i.test(u)) || imgCandidates[0] || '';
    const imgM = coverImg ? [coverImg, coverImg] : null;
    const synM = html.match(/Sinopsis<\/h[23]>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i) || html.match(/<div[^>]*class="[^"]*desc[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const info = {};
    const trRe = /<tr[^>]*>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<\/tr>/gi;
    let tm;
    while ((tm = trRe.exec(html)) !== null) {
        const k = decodeEnt(stripTags(tm[1])).replace(/:$/, '').trim();
        const v = decodeEnt(stripTags(tm[2])).trim();
        if (k) info[k] = v;
    }
    const genres = [];
    const gRe = /<a\b[^>]*href="[^"]*\/genre\/[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
    let gm; while ((gm = gRe.exec(html)) !== null) { const g = decodeEnt(stripTags(gm[1])); if (g) genres.push(g); }
    // Chapters: rows with a chapter link + date cell
    const chapters = [];
    const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let rm;
    while ((rm = rowRe.exec(html)) !== null) {
        const row = rm[1];
        const aM = row.match(/<a\b[^>]*href="([^"]*chapter[^"]*)"[^>]*>([\s\S]*?)<\/a>/i);
        if (!aM) continue;
        const href = aM[1];
        const chSlug = href.replace(/^https?:\/\/[^/]+/i, '').replace(/^\/+|\/+$/g, '');
        const chTitle = decodeEnt(stripTags(aM[2])).trim();
        const tds = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((x) => decodeEnt(stripTags(x[1])).trim());
        const date = tds.length > 1 ? tds[tds.length - 1] : '';
        if (chSlug && chTitle) chapters.push({ title: chTitle, slug: chSlug, date });
    }
    return {
        slug, title, image: imgM ? imgM[1] : '',
        description: synM ? decodeEnt(stripTags(synM[1])) : '',
        type: info['Tipe'] || '', status: info['Status'] || '', author: info['Author'] || '',
        genres, chapters,
    };
}
function parseKomikChapterImages(html) {
    const out = [], seen = new Set();
    const re = /<img\b[^>]*(?:data-src|src)="([^"]+)"[^>]*>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
        const src = absImg(m[1]);
        if (!src) continue;
        if (!/\.(webp|jpe?g|png)(\?|#|$)/i.test(src)) continue;
        if (/asset\/img|promo|logo|komikuplus/i.test(src)) continue;
        if (!/mangaku|komiku|\/upload/i.test(src)) continue;
        if (seen.has(src)) continue; seen.add(src);
        out.push(src);
    }
    return out;
}
export const komikku = {
    base: KM_BASE,
    async latest() {
        const html = await httpText(`${KM_BASE}/`, { headers: kmHeaders });
        const section = cutSection(html, 'Baca Komik Terbaru', 'Cek Update Lainnya');
        const items = parseKomikList(section).filter((x) => x.kind === 'chapter');
        if (items.length === 0) return parseKomikList(html).filter((x) => x.kind === 'chapter');
        return items;
    },
    async popular() {
        const html = await httpText(`${KM_BASE}/`, { headers: kmHeaders });
        const section = cutSection(html, 'Peringkat Komiku', 'Perpustakaan Komik');
        const items = parseKomikList(section).filter((x) => x.kind === 'comic');
        if (items.length === 0) return parseKomikList(html).filter((x) => x.kind === 'comic');
        return items;
    },
    async list(type = '', page = 1) {
        const url = page > 1 ? `${KM_BASE}/daftar-komik/page/${page}/` : `${KM_BASE}/daftar-komik/`;
        const html = await httpText(url, { headers: kmHeaders });
        let items = parseKomikList(html).filter((x) => x.kind === 'comic');
        if (type) items = items.filter((x) => !x.type || x.type.toLowerCase() === type.toLowerCase());
        return items;
    },
    async search(q) {
        for (const url of [`${KM_BASE}/cari/?post_type=manga&s=${encodeURIComponent(q)}`, `${KM_BASE}/?s=${encodeURIComponent(q)}`]) {
            try {
                const html = await httpText(url, { headers: kmHeaders });
                const items = parseKomikList(html).filter((x) => x.kind === 'comic');
                if (items.length) return items;
            } catch { /* try next pattern */ }
        }
        return [];
    },
    async detail(slug) {
        const html = await httpText(`${KM_BASE}/manga/${encodeURIComponent(slug)}/`, { headers: kmHeaders });
        return parseKomikDetail(html, slug);
    },
    async chapterImages(chapterSlug) {
        const html = await httpText(`${KM_BASE}/${encodeURIComponent(chapterSlug)}/`, { headers: kmHeaders });
        const imgs = parseKomikChapterImages(html);
        if (!imgs.length) throw new Error('Gambar chapter tidak ditemukan (mungkin diblokir Cloudflare).');
        return imgs;
    },
};
// ---------- Komikku via JSON API (otakudesu-be comic endpoints) ----------
// v1.3: sumber komik TETAP hanya Komikku (keputusan user) — API ini
// datanya juga dari Komikku (README otakudesu-be: Comic source =
// Komiku, COMIC_BASE_URL default https://komiku.org), tapi dalam
// bentuk JSON terstruktur: poster absolut (thumbnail.komiku.org),
// judul komik + latest_chapter{title, slug, chapter_number} yang
// terpisah — inilah yang memperbaiki kedua bug v1.2 secara tuntas:
// cover tidak lagi hitam (URL absolut, bukan placeholder/relatif)
// dan item Terbaru membawa JUDUL komiknya, bukan cuma "Chapter 230".
// Verified LIVE 2026-12-08 18:40 WIB: /comic/home,
// /comic/browse, /comic/black-clover-indonesia dan
// /comic/black-clover-indonesia/chapter/393 semua HTTP 200.
// Kalau API JSON ini gagal, fallback ke parser HTML langsung
// (komikku) di bawah — sumbernya tetap Komikku, bukan sumber lain.
const OTB_COMIC = 'https://api.otakudesu.natee.my.id/api/v1/comic';
async function kmJson(path) {
    const d = await httpJson(`${OTB_COMIC}${path}`);
    if (d && d.error) throw new Error(d.error);
    return d.data;
}
function kmComicItem(x) {
    return { kind: 'comic', slug: x.slug, title: x.title, image: x.poster || '', type: x.type || '', updated: '' };
}
function kmChapterItem(x) {
    const lc = x.latest_chapter || {};
    return { kind: 'chapter', slug: lc.slug || '', comicSlug: x.slug, title: x.title, image: x.poster || '', type: x.type || '', chapter: lc.chapter_number != null ? String(lc.chapter_number) : '', updated: lc.released_at || '' };
}
const komikkuApi = {
    async latest() {
        const d = await kmJson('/home');
        return (d.latest_manga || []).map(kmChapterItem).filter((x) => x.slug);
    },
    async popular() {
        const d = await kmJson('/home');
        const seen = new Set(); const out = [];
        for (const x of [...(d.popular_manga || []), ...(d.trending_manga || [])]) {
            if (!x.slug || seen.has(x.slug)) continue; seen.add(x.slug);
            out.push(kmComicItem(x));
        }
        return out;
    },
    async list(type = '', page = 1) {
        const q = new URLSearchParams({ sort: 'latest', page: String(page) });
        if (type) q.set('type', type);
        const d = await kmJson(`/browse?${q.toString()}`);
        return (d.comics || []).map(kmComicItem);
    },
    async search(q) {
        const d = await kmJson(`/browse?q=${encodeURIComponent(q)}`);
        return (d.comics || []).map(kmComicItem);
    },
    async detail(slug) {
        const d = await kmJson(`/${encodeURIComponent(slug)}`);
        return {
            slug: d.slug, title: d.title, image: d.poster || '',
            description: d.synopsis || '', type: d.type || '', status: d.status || '',
            author: d.author || '', genres: (d.genres || []).map((g) => g.name || g),
            chapters: (d.chapters || []).map((c) => ({ title: c.title, slug: c.slug, date: c.released_at || '' })),
        };
    },
    async chapterImages(chapterSlug) {
        const m = String(chapterSlug).match(/^(.*)-chapter-([0-9]+(?:\.[0-9]+)?)$/i);
        if (!m) throw new Error('Format chapter tidak dikenal: ' + chapterSlug);
        const d = await kmJson(`/${encodeURIComponent(m[1])}/chapter/${m[2]}`);
        const imgs = (d.images || []).filter(Boolean);
        if (!imgs.length) throw new Error('Gambar chapter tidak ditemukan.');
        return imgs;
    },
};
// Try the JSON client first; fall back to direct komiku.org HTML parsing.
async function kmTry(apiFn, htmlFn) {
    try { return await apiFn(); } catch (e) { return await htmlFn(); }
}
// ============================================================
// KOMIK — KomikIndo (komikindo.ch), sumber KEDUA (di samping Komikku)
// "Baca Komik Manga Bahasa Indonesia", FULL GRATIS, tanpa login/key.
// WordPress + WP REST API publik. Terverifikasi LIVE 2026-12-08:
//  REST /wp-json/wp/v2/manga: 9.617 judul, 97 halaman (100/hal),
//  cari ?search=eleceed -> 1 hasil tepat, A-Z orderby=title;
//  detail HTML /komik/{slug}/: cover, sinopsis, Status/Pengarang,
//  daftar chapter LENGKAP (#chapter_list, Overgeared 352);
//  gambar chapter di HTML: <img src=".../media/{id}/chapter-{n}/...webp|jpg"
//  (CDN masterimage, domain berputar; ch1 20 gambar, ch351 21 gambar).
//  IKLAN: situs memuat script iklan/popunder (windowylarvule,
//  ileacringes, gtag) — aplikasi TIDAK PERNAH memuat script/iframe
//  situs: hanya teks HTML yang di-parse regex, jadi iklan TIDAK PERNAH
//  tampil di aplikasi. Tampilan bersih seperti Komikku.
//  Hanya chapter gratis (situs ini memang gratis semua).
// ============================================================
const KI_BASE = 'https://komikindo.ch';
const KI_API = `${KI_BASE}/wp-json/wp/v2/manga`;
const kiHeaders = { 'User-Agent': UA_ANDROID, 'Accept': 'application/json, text/html, */*', 'Accept-Language': 'id-ID,id;q=0.9' };
function kiNorm(x) {
    if (!x || !x.slug) return null;
    const og = x?.yoast_head_json?.og_image?.[0]?.url || '';
    const genres = (x?.class_list || [])
        .filter((c) => String(c).startsWith('genres-'))
        .map((c) => String(c).slice(7).replace(/-/g, ' '));
    return {
        kind: 'comic', slug: x.slug,
        title: decodeEnt(stripTags(x?.title?.rendered || '')),
        image: og, type: '', updated: '', genres,
        link: x.link || '', _source: 'komikindo',
    };
}
async function kiRest(path) {
    const d = await httpJson(KI_API + path, { headers: kiHeaders });
    return Array.isArray(d) ? d : [];
}
function parseKiDetail(html, slug) {
    const h = html || '';
    let title = decodeEnt(stripTags((h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || ''));
    title = title.replace(/^Komik\s+/i, '').trim();
    if (!title) title = decodeEnt(stripTags((h.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '')).replace(/^Komik\s+/i, '').replace(/\s*-\s*KomikIndo.*$/i, '').trim();
    const cover = (h.match(/<img[^>]*itemprop="image"[^>]*src="([^"]+)"/i) || h.match(/<img[^>]*src="([^"]+)"[^>]*itemprop="image"/i) || [])[1] || '';
    let syn = '';
    const si = h.indexOf('Sinopsis');
    if (si >= 0) syn = decodeEnt(stripTags(h.slice(si, si + 1800)).replace(/^Sinopsis\s*/i, '').trim()).slice(0, 600);
    const info = {};
    const infoRe = /<span[^>]*>\s*<b>([^<]+):<\/b>([\s\S]*?)<\/span>/gi;
    let im;
    while ((im = infoRe.exec(h)) !== null) {
        const k = decodeEnt(stripTags(im[1])).trim();
        const v = decodeEnt(stripTags(im[2])).trim();
        if (k && v) info[k] = v;
    }
    const genres = [];
    const gRe = /<a[^>]*>([^<]+)<\/a>/gi;
    const typeFlag = (h.match(/class="typeflag ([A-Za-z]+)"/i) || [])[1] || '';
    const chapters = [];
    const listBlock = (h.match(/id="chapter_list"[^>]*>([\s\S]*?)<\/ul>/i) || [])[1] || '';
    const chRe = /<span class="lchx">\s*<a[^>]+href="[^"]*\/([^"/]*-chapter-[\d.]+)\/?"[^>]*>([\s\S]*?)<\/a>/gi;
    let cm;
    while ((cm = chRe.exec(listBlock)) !== null) {
        const chSlug = cm[1];
        const num = (chSlug.match(/chapter-([\d.]+)/i) || [])[1] || '';
        const t = decodeEnt(stripTags(cm[2])).replace(/^Chapter\s*/i, '').trim();
        if (chSlug && num) chapters.push({ id: chSlug, title: `Chapter ${num}`, slug: chSlug, date: '', num, number: num, chapter_number: num });
    }
    // tanggal dari <span class="dt"> setelah tiap link chapter
    const dtRe = /<span class="dt"[^>]*>[\s\S]*?>([^<]+)</gi;
    const dates = [];
    let dm;
    while ((dm = dtRe.exec(listBlock)) !== null) dates.push(dm[1].trim());
    chapters.forEach((c, i) => { if (dates[i]) c.date = dates[i]; });
    return {
        slug, title, image: cover, description: syn,
        type: typeFlag || '', status: info['Status'] || '', author: info['Pengarang'] || '',
        genres, chapters,
    };
}
function parseKiChapterImages(html) {
    const out = []; const seen = new Set();
    const re = /<img[^>]+src="([^"]+)"[^>]*>/gi;
    let m;
    while ((m = re.exec(html || '')) !== null) {
        let src = m[1].replace(/&amp;/g, '&').replace(/&#038;/g, '&');
        if (!/\/media\/\d+\/chapter-[\d.]+\//.test(src)) continue;
        if (!/\.(webp|jpe?g|png)(\?|#|$)/i.test(src)) continue;
        // dedup antar domain fallback (URL sama, host berbeda) + query
        const key = src.replace(/^https?:\/\/[^/]+/i, '').split('?')[0];
        if (seen.has(key)) continue; seen.add(key);
        out.push(src);
    }
    return out;
}
function parseKiPopular(html) {
    const out = []; const seen = new Set();
    // Seksi "Baca Komik Terpopuler Hari Ini" + widget "Komik Terpopuler":
    // kartu .animepost berisi link /komik/, cover itemprop=image,
    // typeflag (Manga/Manhwa/Manhua), dan chapter terbaru + tanggal.
    const re = /<a[^>]+href="(?:https:\/\/komikindo\.ch)?\/komik\/([^"/]+)\/"[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html || '')) !== null) {
        const slug = m[1]; const inner = m[2];
        if (seen.has(slug)) continue;
        const img = (inner.match(/<img[^>]+src="([^"]+)"/i) || [])[1] || '';
        const type = (inner.match(/class="typeflag ([A-Za-z]+)"/i) || [])[1] || '';
        const title = decodeEnt(stripTags((inner.match(/title="Komik ([^"]+)"/i) || [])[1] || ''));
        if (!title || !img) continue;
        seen.add(slug);
        out.push({ kind: 'comic', slug, title, image: img, type, updated: '', genres: [], link: `${KI_BASE}/komik/${slug}/`, _source: 'komikindo' });
    }
    return out;
}
export const komikindo = {
    base: KI_BASE,
    // Terbaru — REST, 100/halaman, urut tanggal terbaru dulu.
    async latest(page = 1) {
        const d = await kiRest(`?per_page=100&page=${Math.max(1, Number(page) || 1)}&orderby=date&order=desc`);
        return d.map(kiNorm).filter(Boolean);
    },
    // Daftar A-Z — REST, 100/halaman, urut judul.
    async list(page = 1) {
        const d = await kiRest(`?per_page=100&page=${Math.max(1, Number(page) || 1)}&orderby=title&order=asc`);
        return d.map(kiNorm).filter(Boolean);
    },
    // Populer — seksi "Terpopuler Hari Ini" + widget "Komik Terpopuler"
    // di beranda (HTML). Dibuat DENGAN batas seksi (cutSection): tanpa itu
    // regex /komik/ akan menyapu SEMUA tautan beranda (72 judul).
    async popular() {
        const html = await httpText(`${KI_BASE}/`, { headers: kiHeaders });
        const out = []; const seen = new Set();
        for (const seg of [
            cutSection(html, 'Baca Komik Terpopuler Hari Ini', 'Pusat Informasi'),
            cutSection(html, '>Komik Terpopuler</h2>', 'Koleksi Terbaru'),
        ]) {
            for (const it of parseKiPopular(seg)) {
                if (!seen.has(it.slug)) { seen.add(it.slug); out.push(it); }
            }
        }
        if (!out.length) throw new Error('Daftar populer KomikIndo kosong');
        return out;
    },
    async search(q, page = 1) {
        const d = await kiRest(`?search=${encodeURIComponent(q)}&per_page=100&page=${Math.max(1, Number(page) || 1)}`);
        return d.map(kiNorm).filter(Boolean);
    },
    async detail(slug) {
        const html = await httpText(`${KI_BASE}/komik/${encodeURIComponent(slug)}/`, { headers: kiHeaders });
        const d = parseKiDetail(html, slug);
        if (!d.title && !d.chapters.length) throw new Error('Detail KomikIndo tidak ditemukan');
        return d;
    },
    async chapterImages(chapterSlug) {
        const html = await httpText(`${KI_BASE}/${encodeURIComponent(chapterSlug)}/`, { headers: kiHeaders });
        const imgs = parseKiChapterImages(html);
        if (!imgs.length) throw new Error('Gambar chapter tidak ditemukan.');
        return imgs;
    },
};

export const KOMIK_SOURCES = [
    { id: 'komikku', label: 'Komikku', base: KM_BASE, note: 'Update harian • manga + manhwa + manhua' },
    { id: 'komikindo', label: 'KomikIndo', base: KI_BASE, note: 'Full gratis • 9.617 judul • tanpa iklan di app' },
];
// Unified komik client used by the views (source passed explicitly).
// v1.3: JSON (otakudesu-be = data Komikku) first, HTML fallback.
export const komik = {
    client(source = 'komikku') { return source === 'komikindo' ? komikindo : komikku; },
    latest: (source = 'komikku', page = 1) => source === 'komikindo' ? komikindo.latest(page) : kmTry(() => komikkuApi.latest(), () => komikku.latest()),
    popular: (source = 'komikku') => source === 'komikindo' ? komikindo.popular() : kmTry(() => komikkuApi.popular(), () => komikku.popular()),
    list: (source = 'komikku', type = '', page = 1) => source === 'komikindo' ? komikindo.list(page) : kmTry(() => komikkuApi.list(type, page), () => komikku.list(type, page)),
    search: (source = 'komikku', q, page = 1) => source === 'komikindo' ? komikindo.search(q, page) : kmTry(() => komikkuApi.search(q), () => komikku.search(q)),
    detail: (source = 'komikku', slug) => source === 'komikindo' ? komikindo.detail(slug) : kmTry(() => komikkuApi.detail(slug), () => komikku.detail(slug)),
    chapters: async (source = 'komikku', slug) => (await komik.detail(source, slug)).chapters || [],
    getImages: (source = 'komikku', chapterSlug) => source === 'komikindo' ? komikindo.chapterImages(chapterSlug) : kmTry(() => komikkuApi.chapterImages(chapterSlug), () => komikku.chapterImages(chapterSlug)),
};


// Test-only export of the komik HTML parsers (used by the Node test harness).
export const _test = { parseKomikList, parseKomikDetail, parseKomikChapterImages, cutSection, absImg, pickKomikImg, kmChapterItem, kmComicItem, normAnimeItem, normAnimeList, parseAnichinCards, parseAnichinDetail, parseAnichinEpisode, aniDecodeEmbed, aniSlugFromHref, opSlugFromHref, aniCardsToList, aniHasNextPage, aniServerRank, parseAnichinGenres, otbMirrorRank, parseKiDetail, parseKiChapterImages, parseKiPopular, kiNorm, parseNunoCards, parseNunoDetail, parseNunoPlatforms, isNunoPlatformUsable };

export default {
    nunodrama, NUNO_PLATFORMS, nunoPlatformName, nunoWatchUrl, nunoUrlTemplate,
    getContinueWatching, saveContinueWatching,
    prefetchPages, DRAMA_SOURCES,
    anime, oploverz, anichin, komik, komikku, komikindo, KOMIK_SOURCES,
};











