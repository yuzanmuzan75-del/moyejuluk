// Moyejuluk v2.4 — Unduhan: simpan episode ke penyimpanan eksternal aplikasi
// supaya tetap bisa diputar offline saat kuota habis.
// ATURAN:
// - HANYA DramaFren (v2.4): videonya MP4 standar langsung, semua episode
//   gratis. Sumber drama lama DIHAPUS (GoodShort, DramaBox, FlickReels,
//   ReelShort, FreeReels, NunoDrama, ShortMax) — videonya terkunci /
//   segmennya terenkripsi, unduhannya tidak akan bisa diputar offline;
//   jangan buat tombol download palsu.
// - TIDAK ADA dekripsi, TIDAK ADA bypass proteksi, TIDAK ADA episode
//   terkunci/berbayar. Playlist HLS yang mengandung #EXT-X-KEY DITOLAK
//   mentah-mentah (throw) sebelum segmen mana pun diunduh.
// - Penyimpanan: Directory.External = folder khusus aplikasi di penyimpanan
//   eksternal (Android/data/com.moyejuluk.app/files/Moyejuluk), tanpa izin
//   tambahan di Android 11. Kartu SD lepas-pasang TIDAK BISA ditulis
//   langsung oleh aplikasi (butuh Storage Access Framework) — berkas
//   mendarat di penyimpanan eksternal utama, bukan root kartu SD.
// - HLS offline: hanya untuk unduhan LAMA (v2.2/v2.3) yang masih tersimpan;
//   manifest + semua segmen diunduh, manifest ditulis ulang dengan URI
//   segmen relatif (nama berkas lokal), lalu diputar hls.js dari berkas
//   manifest lokal (convertFileSrc).
import { CapacitorHttp, Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';

// v2.5: TIDAK ADA sumber drama yang bisa diunduh — NunoDrama
// (satu-satunya sumber drama) segmennya terenkripsi, unduhannya
// tidak akan bisa diputar (keputusan yang sama seperti v2.2).
// Unduhan lama yang sudah tersimpan tetap bisa diputar offline.
export const DOWNLOADABLE_SOURCES = [];
export const DOWNLOAD_DIR = 'Moyejuluk';
const META_KEY = 'moyejuluk_downloads_v1';
const UA = 'Mozilla/5.0 (Linux; Android 11; SM-A505F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const CHUNK = 1024 * 1024; // 1 MB per Range request (MP4)

export function safeName(s) {
    return String(s || 'Tanpa Judul').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Tanpa Judul';
}
export function formatSize(n) {
    n = Number(n) || 0;
    if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
}
function bytesToBase64(u8) {
    let out = '';
    const STEP = 0x8000;
    for (let i = 0; i < u8.length; i += STEP) {
        out += String.fromCharCode.apply(null, u8.subarray(i, i + STEP));
    }
    return btoa(out);
}
function headerOf(headers, name) {
    const h = headers || {};
    return h[name] || h[name.toLowerCase()] || h[name.toUpperCase()] || '';
}

// ---- HTTP native (CapacitorHttp, tanpa CORS) + fallback fetch ----
async function dlText(url, headers = {}) {
    try {
        const res = await CapacitorHttp.request({ url, method: 'GET', headers, responseType: 'text', connectTimeout: 20000, readTimeout: 30000 });
        if (res.status >= 200 && res.status < 300) return typeof res.data === 'string' ? res.data : JSON.stringify(res.data);
        throw new Error('HTTP ' + res.status);
    } catch (e) {
        const r = await fetch(url, { headers });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return await r.text();
    }
}
async function dlBytes(url, headers = {}) {
    try {
        const res = await CapacitorHttp.request({ url, method: 'GET', headers, responseType: 'arraybuffer', connectTimeout: 20000, readTimeout: 60000 });
        if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
        const d = res.data;
        let bytes;
        if (typeof d === 'string') {
            const bin = atob(d);
            bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            bytes = bytes.buffer;
        } else if (d instanceof ArrayBuffer) bytes = d;
        else if (d && d.byteLength !== undefined) bytes = d.buffer || d;
        else throw new Error('format bytes tidak dikenal');
        return { bytes, status: res.status, headers: res.headers || {} };
    } catch (e) {
        const r = await fetch(url, { headers });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return { bytes: await r.arrayBuffer(), status: r.status, headers: {} };
    }
}
async function fetchRange(url, start, end) {
    const r = await dlBytes(url, { 'User-Agent': UA, Range: `bytes=${start}-${end}` });
    const cr = headerOf(r.headers, 'Content-Range');
    const m = /\/(\d+)\s*$/.exec(cr || '');
    const total = m ? Number(m[1]) : (Number(headerOf(r.headers, 'Content-Length')) || 0);
    return { bytes: r.bytes, status: r.status, total };
}

// ---- MP4 langsung (DramaFren) ----
async function downloadMp4(url, onProgress, shouldCancel) {
    const parts = [];
    let total = 0;
    let done = 0;
    const first = await fetchRange(url, 0, CHUNK - 1);
    if (first.status === 200) {
        // Server mengabaikan Range: berkas utuh sudah diterima.
        parts.push(new Uint8Array(first.bytes));
        done = first.bytes.byteLength;
        total = done;
    } else if (first.status === 206) {
        total = first.total || first.bytes.byteLength;
        parts.push(new Uint8Array(first.bytes));
        done = first.bytes.byteLength;
        onProgress?.({ downloaded: done, total, percent: total ? Math.round((done / total) * 100) : 0 });
        while (done < total) {
            if (shouldCancel?.()) throw new Error('Dibatalkan');
            const end = Math.min(done + CHUNK - 1, total - 1);
            const c = await fetchRange(url, done, end);
            if (c.status !== 206) throw new Error('Server tidak mendukung lanjut unduhan (HTTP ' + c.status + ')');
            parts.push(new Uint8Array(c.bytes));
            done += c.bytes.byteLength;
            onProgress?.({ downloaded: done, total, percent: total ? Math.round((done / total) * 100) : 0 });
        }
    } else {
        throw new Error('Unduhan gagal (HTTP ' + first.status + ')');
    }
    const all = new Uint8Array(done);
    let off = 0;
    for (const p of parts) { all.set(p, off); off += p.length; }
    return { bytes: all, size: done };
}

// ---- HLS (unduhan lama v2.2/v2.3; sumber baru v2.4 hanya MP4) ----
// Fungsi murni (bisa diuji Node tanpa Filesystem): parse + tulis ulang.
export function parseHlsManifest(text) {
    if (!text.includes('#EXTM3U')) throw new Error('Format playlist tidak dikenali');
    // TOLAK video terenkripsi — jangan unduh segmen apa pun.
    if (/#EXT-X-KEY/i.test(text)) throw new Error('Video ini terenkripsi (kunci/DRM), tidak bisa diunduh.');
    const lines = text.split(/\r?\n/);
    const jobs = new Map(); // lineIndex -> { uri, file, isMap }
    let segN = 0;
    lines.forEach((line, i) => {
        const t = (line || '').trim();
        if (!t) return;
        if (t.startsWith('#')) {
            const mapM = t.match(/#EXT-X-MAP:.*URI="([^"]+)"/i);
            if (mapM) jobs.set(i, { uri: mapM[1], file: 'init.mp4', isMap: true });
            return;
        }
        jobs.set(i, { uri: t, file: `seg-${String(segN++).padStart(5, '0')}.ts`, isMap: false });
    });
    if (![...jobs.values()].some((j) => !j.isMap)) throw new Error('Playlist tidak berisi segmen video');
    return { lines, jobs };
}
export function rewriteHlsManifest(text, jobs) {
    const lines = text.split(/\r?\n/);
    return lines.map((line, i) => {
        const job = jobs.get(i);
        if (!job) return line;
        if (job.isMap) return line.replace(/URI="[^"]+"/i, `URI="${job.file}"`);
        return job.file;
    }).join('\n');
}
async function downloadHls(manifestUrl, dir, onProgress, shouldCancel) {
    let text = await dlText(manifestUrl, { 'User-Agent': UA });
    if (!text.includes('#EXTM3U')) throw new Error('Format playlist tidak dikenali');
    // Master playlist (varian) -> ikuti varian pertama sebagai media playlist.
    if (text.includes('#EXT-X-STREAM-INF')) {
        const variant = text.split(/\r?\n/).map((l) => (l || '').trim()).find((l) => l && !l.startsWith('#'));
        if (!variant) throw new Error('Playlist varian tidak ditemukan');
        manifestUrl = new URL(variant, manifestUrl).href;
        text = await dlText(manifestUrl, { 'User-Agent': UA });
        if (!text.includes('#EXTM3U')) throw new Error('Format playlist tidak dikenali');
    }
    const { lines, jobs } = parseHlsManifest(text);
    void lines;
    const totalJobs = jobs.size;
    let doneCount = 0;
    let doneBytes = 0;
    for (const [lineIndex, job] of jobs) {
        void lineIndex;
        if (shouldCancel?.()) throw new Error('Dibatalkan');
        const abs = new URL(job.uri, manifestUrl).href;
        const { bytes } = await dlBytes(abs, { 'User-Agent': UA });
        await Filesystem.writeFile({ path: `${dir}/${job.file}`, data: bytesToBase64(new Uint8Array(bytes)), directory: Directory.External, recursive: true });
        doneBytes += bytes.byteLength;
        doneCount++;
        onProgress?.({ downloaded: doneBytes, total: 0, percent: Math.round((doneCount / totalJobs) * 100), label: `Segmen ${doneCount}/${totalJobs}` });
    }
    // Tulis ulang manifest: URI segmen -> nama berkas lokal (relatif).
    const rewritten = rewriteHlsManifest(text, jobs);
    await Filesystem.writeFile({ path: `${dir}/index.m3u8`, data: rewritten, directory: Directory.External, encoding: Encoding.UTF8, recursive: true });
    return { size: doneBytes, segments: [...jobs.values()].filter((j) => !j.isMap).length };
}

// ---- API utama ----
export async function downloadEpisode(meta, onProgress, shouldCancel) {
    const { source, titleId, title, cover, episode, videoUrl } = meta;
    if (!DOWNLOADABLE_SOURCES.includes(source)) throw new Error('Sumber ini tidak bisa diunduh (video terproteksi).');
    if (!videoUrl) throw new Error('URL video tidak tersedia');
    const epPad = String(episode).padStart(2, '0');
    const dir = `${DOWNLOAD_DIR}/${safeName(title)}/Ep${epPad}`;
    const id = `${source}:${titleId}:ep${episode}`;
    if (findDownload(source, titleId, episode)) throw new Error('Episode ini sudah diunduh');
    let kind;
    let size = 0;
    let file = '';
    if (videoUrl.includes('.mp4')) {
        kind = 'mp4';
        file = `Ep${epPad}.mp4`;
        const { bytes, size: sz } = await downloadMp4(videoUrl, onProgress, shouldCancel);
        size = sz;
        await Filesystem.writeFile({ path: `${dir}/${file}`, data: bytesToBase64(bytes), directory: Directory.External, recursive: true });
    } else {
        kind = 'hls';
        file = 'index.m3u8';
        const res = await downloadHls(videoUrl, dir, onProgress, shouldCancel);
        size = res.size;
    }
    const item = { id, source, titleId: String(titleId), title, cover: cover || '', episode: Number(episode), kind, dir, file, size, savedAt: Date.now() };
    saveDownload(item);
    return item;
}

// ---- Metadata (localStorage) + pengelompokan per judul ----
function readMeta() {
    try { return JSON.parse(localStorage.getItem(META_KEY) || '[]'); } catch { return []; }
}
function writeMeta(list) { localStorage.setItem(META_KEY, JSON.stringify(list)); }
export function listDownloads() { return readMeta().sort((a, b) => b.savedAt - a.savedAt); }
export function findDownload(source, titleId, episode) {
    return readMeta().find((d) => d.source === source && String(d.titleId) === String(titleId) && Number(d.episode) === Number(episode)) || null;
}
export function saveDownload(item) {
    const l = readMeta().filter((d) => d.id !== item.id);
    l.push(item);
    writeMeta(l);
}
// Dikelompokkan PER JUDUL (sesuai permintaan user): kartu cover judul ->
// daftar episode yang diunduh dari judul itu saja. Episode judul lain
// tidak tercampur.
export function groupDownloads() {
    const map = new Map();
    for (const d of listDownloads()) {
        const key = `${d.source}:${d.titleId}`;
        if (!map.has(key)) map.set(key, { key, source: d.source, titleId: d.titleId, title: d.title, cover: d.cover || '', episodes: [], totalSize: 0, latestAt: 0 });
        const g = map.get(key);
        g.episodes.push(d);
        g.totalSize += d.size || 0;
        g.latestAt = Math.max(g.latestAt, d.savedAt);
    }
    for (const g of map.values()) g.episodes.sort((a, b) => a.episode - b.episode);
    return [...map.values()].sort((a, b) => b.latestAt - a.latestAt);
}
export async function removeDownload(item) {
    try { await Filesystem.rmdir({ path: item.dir, directory: Directory.External, recursive: true }); } catch { /* berkas mungkin sudah tidak ada */ }
    writeMeta(readMeta().filter((d) => d.id !== item.id));
}
export async function removeTitleGroup(key) {
    const g = groupDownloads().find((x) => x.key === key);
    if (!g) return;
    try { await Filesystem.rmdir({ path: `${DOWNLOAD_DIR}/${safeName(g.title)}`, directory: Directory.External, recursive: true }); } catch { /* abaikan */ }
    writeMeta(readMeta().filter((d) => `${d.source}:${d.titleId}` !== key));
}
export async function localPlayUrl(item) {
    const { uri } = await Filesystem.getUri({ path: `${item.dir}/${item.file}`, directory: Directory.External });
    return Capacitor.convertFileSrc(uri);
}

