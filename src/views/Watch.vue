<template>
  <!-- v2.0: mode feed ala TikTok — satu layar video penuh per episode.
       Header + info jadi overlay di atas video; daftar episode pindah
       ke bottom sheet (tombol "Episode" di header). Geser vertikal
       langsung memindahkan video (drag mengikuti jari + animasi slide),
       TANPA lewat menu episode. Navbar bawah disembunyikan selama
       menonton (body.feed-mode, lihat <style> global di bawah). -->
  <div class="watch-page feed-mode">
    <div
      class="feed-stage"
      :class="{ 'ui-hidden': uiHidden }"
      :style="stageStyle"
      @touchstart.passive="onFeedTouchStart"
      @touchmove.passive="onFeedTouchMove"
      @touchend.passive="onFeedTouchEnd"
    >
      <!-- Header (overlay atas video) -->
      <header class="watch-header">
        <button class="back-btn" @click="$router.back()">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="15 18 9 12 15 6"/>
          </svg>
        </button>
        <h1>{{ title || 'Sedang Memutar' }}</h1>
        <button v-if="chapters.length > 1" class="episode-open-btn" @click.stop="sheetOpen = true">
          ☰ Episode
        </button>
      </header>

      <!-- Video Player -->
      <div class="player-container">
        <Loading v-if="loading" />
        <template v-else-if="error">
          <ErrorState :message="error" @retry="loadVideo" />
        </template>

        <!-- Locked Content -->
        <div v-else-if="isLocked" class="locked-content">
          <div class="lock-icon">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
              <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
            </svg>
          </div>
          <h3>Konten Terkunci</h3>
          <p>Trial gratis kamu sudah habis. Berlangganan untuk melanjutkan menonton.</p>
          <button class="subscribe-btn" @click="showPaywall">
            Berlangganan Rp 10.000/bulan
          </button>
        </div>

        <!-- v2.5: NunoDrama — video diputar di pemutar resmi situs
             dalam aplikasi (WebView layar penuh), BUKAN <video> native:
             segmen terenkripsi, hls.js gagal fragParsingError (v2.0).
             Panel ini yang tampil; ketuk tombol untuk membuka pemutar
             (juga dibuka otomatis saat halaman dimuat). -->
        <div v-else-if="source === 'nunodrama'" class="nuno-panel">
          <div class="nuno-play-icon">▶</div>
          <h3>Pemutar NunoDrama</h3>
          <p>Video diputar di pemutar resmi NunoDrama dalam aplikasi — full episode, gratis, sub/dub Indonesia.</p>
          <button class="nuno-open-btn" @click="openNunoPlayer">▶ Putar di NunoDrama</button>
          <button class="nuno-browser-btn" @click="openNunoBrowser">Buka di Browser</button>
          <p class="hint">Geser ↑ episode berikut • ↓ episode sebelum (di pemutar)</p>
        </div>

        <video
          v-else-if="videoUrl"
          ref="videoRef"
          :src="videoUrl"
          controls
          autoplay
          playsinline
          class="video-player"
          @error="onVideoError"
          @ended="onVideoEnded"
          @playing="resolveFirstFrame"
          @canplay="resolveFirstFrame"
        >
        </video>
        <div v-else class="no-video">
          <p>Video tidak tersedia</p>
          <p class="hint">Pastikan episode sudah tersedia</p>
        </div>

        <!-- v2.0: spinner kecil HANYA kalau ganti episode lama (>0,9 dtk);
             video lama tetap tampil, tidak ada layar Loading penuh. -->
        <div v-if="switchSlowShown" class="switch-spinner"></div>
        <!-- v1.5: toast saat swipe mentok / pindah episode -->
        <div v-if="swipeToast" class="swipe-toast">{{ swipeToast }}</div>
      </div>

      <!-- Video Info (overlay bawah video) -->
      <div class="video-info" v-if="!loading">
        <div class="video-info-row">
          <div>
            <h2 class="video-title">{{ title }}</h2>
            <p class="video-meta" v-if="currentEpisode">Episode {{ currentEpisode }} / {{ totalEpisodes }}</p>
          </div>
          <button class="autoplay-toggle" :class="{ active: autoplayEnabled }" @click.stop="toggleAutoplay">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
              <path v-if="autoplayEnabled" d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 14.5v-9l6 4.5-6 4.5z"/>
              <path v-else d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 14H9V8h2v8zm4 0h-2V8h2v8z"/>
            </svg>
            {{ autoplayEnabled ? 'Auto ON' : 'Auto OFF' }}
          </button>
        </div>
        <!-- v1.5: navigasi episode tanpa kembali ke daftar -->
        <!-- v2.5: unduh episode — NunoDrama TIDAK bisa diunduh (segmen
             terenkripsi); DOWNLOADABLE_SOURCES kosong, jadi baris ini
             tidak pernah tampil untuk drama. -->
        <div class="dl-row" v-if="canDownload || dlState.active || dlDone">
          <button v-if="!dlState.active && !dlDone" class="dl-btn" @click.stop="startDownload">⬇ Unduh episode ini</button>
          <button v-if="!dlState.active && dlDone" class="dl-btn dl-done" @click.stop="$router.push('/downloads')">✓ Tersimpan di Unduhan</button>
          <div v-if="dlState.active" class="dl-progress">
            <div class="dl-bar"><div class="dl-fill" :style="{ width: dlState.percent + '%' }"></div></div>
            <span class="dl-text">{{ dlState.label }}</span>
            <button class="dl-cancel" @click.stop="cancelDownload">Batal</button>
          </div>
          <p v-if="dlState.error" class="dl-error">{{ dlState.error }}</p>
        </div>
        <div class="swipe-nav-row" v-if="chapters.length > 1">
          <button class="swipe-nav-btn" :disabled="!hasPrevChapter" @click.stop="switchEpisode(-1)">‹ Sebelumnya</button>
          <span class="swipe-hint">Geser ↑ ep berikut • ↓ ep sebelum</span>
          <button class="swipe-nav-btn" :disabled="!hasNextChapter" @click.stop="switchEpisode(1)">Berikutnya ›</button>
        </div>
      </div>

      <!-- v2.1: petunjuk singkat saat layar bersih (transien, hilang
           sendiri setelah 2,5 detik) — bukan UI permanen. -->
      <div v-if="cleanHint" class="clean-hint">Layar bersih — ketuk untuk menampilkan menu</div>
    </div>

    <!-- v2.0: daftar episode sebagai bottom sheet (di luar feed-stage
         supaya tidak ikut ter-slide dan bisa di-scroll sendiri). -->
    <div v-if="sheetOpen" class="sheet-scrim" @click="sheetOpen = false"></div>
    <section class="episode-sheet" :class="{ open: sheetOpen }" v-if="chapters.length > 1">
      <div class="sheet-handle" @click="sheetOpen = false"></div>
      <h3>Pilih Episode ({{ chapters.length }})</h3>
      <div class="episode-grid">
        <button
          v-for="(ch, idx) in chapters"
          :key="ch.chapterId || ch.id || idx"
          class="episode-btn"
          :class="{ active: currentChapterIndex === (ch.chapterIndex ?? idx) }"
          @click="selectChapter(ch, idx)"
        >
          {{ (ch.chapterIndex ?? idx) + 1 }}
        </button>
      </div>
    </section>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch, inject, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { nunodrama, nunoWatchUrl, nunoUrlTemplate, saveContinueWatching } from '../api';
import Loading from '../components/Loading.vue';
import ErrorState from '../components/ErrorState.vue';
import { useSubscription } from '../composables/useSubscription';
import { DOWNLOADABLE_SOURCES, downloadEpisode, findDownload, formatSize } from '../downloads';
import { Browser } from '@capacitor/browser';
import { registerPlugin } from '@capacitor/core';
// v2.5: plugin lokal pemutar WebView dalam aplikasi (NunoDrama, v2.3).
const InAppWebView = registerPlugin('InAppWebView');

const route = useRoute();
const router = useRouter();

// Subscription check
const { canWatchDrama, incrementDramaTrial, isSubscribed } = useSubscription();
const showPaywallFn = inject('showPaywall', () => {});
const isLocked = ref(false);
const trialCounted = ref(false);

const showPaywall = () => {
  showPaywallFn();
};

const source = computed(() => route.params.source);
const id = computed(() => route.params.id);
// v2.5: platform NunoDrama dari query (?p=05, default ShortMax).
const platform = computed(() => route.query.p || '05');
const episodeParam = ref(route.params.episode || '0'); // 0-based
const nunoReady = ref(false); // v2.5: pemutar Nuno sudah dibuka/siap

const videoRef = ref(null);
const videoUrl = ref('');
const title = ref('');
const cover = ref(''); // v2.2: cover judul untuk kartu Unduhan
const currentEpisode = ref('');
const currentChapterIndex = ref(0);
const chapters = ref([]);
const totalEpisodes = ref(0);
const loading = ref(true);
const error = ref('');
const autoplayEnabled = ref(true); // Default ON

// v2.0: bottom sheet daftar episode.
const sheetOpen = ref(false);

// ------------------------------------------------------------------
// v2.1 — mode layar bersih ala TikTok.
// Ketuk layar = sembunyikan/tampilkan semua overlay UI APLIKASI
// (header atas + info bawah: judul, nomor episode, tombol
// Sebelumnya/Berikutnya, petunjuk geser, tombol Auto, tombol
// Episode). Overlay juga hilang otomatis setelah 4 detik tanpa
// sentuhan. Yang disembunyikan HANYA UI aplikasi:
//  - subtitle yang terbakar di dalam video TETAP tampil;
//  - kontrol bawaan <video> tetap bisa dipakai (itu kontrol pemutar,
//    bukan UI aplikasi, jadi ketuk di atas video juga tetap
//    memutar/menjeda seperti biasa);
//  - toast/spinner (transien) dan pesan error tetap tampil.
// Ketuk TIDAK bentrok dengan geser: ketuk = gerak kecil + cepat;
// geser = gerak besar -> pindah episode (logika lama, tidak diubah).
// Ketuk di atas tombol/link tidak menyembunyikan UI (tombol tetap
// bekerja seperti biasa).
// ------------------------------------------------------------------
const uiHidden = ref(false);
const cleanHint = ref(false);
let uiHideTimer = null;
let cleanHintTimer = null;
const UI_AUTO_HIDE_MS = 4000; // overlay hilang sendiri setelah 4 dtk
const TAP_MAX_MOVE = 12; // px, gerak maksimal yang masih dihitung ketuk
const TAP_MAX_MS = 400; // ms, durasi maksimal yang masih dihitung ketuk
const tapStartTime = ref(0);
const tapOnInteractive = ref(false);

// Keputusan ketuk murni (bisa dites verbatim): ketuk = gerak kecil +
// cepat + tidak dimulai di atas tombol/link/input.
const isUiToggleTap = (dx, dy, dtMs, onInteractive) => {
  if (onInteractive) return false;
  if (dtMs > TAP_MAX_MS) return false;
  return Math.abs(dx) <= TAP_MAX_MOVE && Math.abs(dy) <= TAP_MAX_MOVE;
};
const clearUiHideTimer = () => {
  if (uiHideTimer) { clearTimeout(uiHideTimer); uiHideTimer = null; }
};
const showUi = () => {
  uiHidden.value = false;
  cleanHint.value = false;
  if (cleanHintTimer) { clearTimeout(cleanHintTimer); cleanHintTimer = null; }
  armUiAutoHide();
};
const hideUi = () => {
  uiHidden.value = true;
  cleanHint.value = true;
  if (cleanHintTimer) clearTimeout(cleanHintTimer);
  cleanHintTimer = setTimeout(() => { cleanHint.value = false; }, 2500);
  clearUiHideTimer();
};
const armUiAutoHide = () => {
  clearUiHideTimer();
  // Jangan sembunyikan otomatis saat: sheet episode terbuka, masih
  // memuat, ada error/terkunci, atau belum ada video.
  if (sheetOpen.value || loading.value || error.value || isLocked.value || !(videoUrl.value || nunoReady.value)) return;
  uiHideTimer = setTimeout(() => { hideUi(); }, UI_AUTO_HIDE_MS);
};
const toggleUi = () => { if (uiHidden.value) showUi(); else hideUi(); };
// Sentuhan apa pun = pengguna aktif: mulai ulang timer auto-hide,
// TAPI hanya kalau UI sedang tampil (saat UI tersembunyi, hanya
// ketuk yang memunculkannya kembali — seperti TikTok).
const noteUiActivity = () => { if (!uiHidden.value) armUiAutoHide(); };

const toggleAutoplay = () => {
  autoplayEnabled.value = !autoplayEnabled.value;
};

// ------------------------------------------------------------------
// v2.0 — feed ala TikTok: geser vertikal langsung pindah video.
// ------------------------------------------------------------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stageHeight = () => (typeof window !== 'undefined' ? window.innerHeight : 800);
const feedOffset = ref(0); // px, translateY feed-stage
const feedTransition = ref('none');
const stageStyle = computed(() => ({
  transform: `translateY(${feedOffset.value}px)`,
  transition: feedTransition.value,
}));
const switching = ref(false); // true selama animasi ganti episode
const switchSlowShown = ref(false); // spinner kecil kalau ganti episode lama
const dragStartX = ref(0);
const dragStartY = ref(0);
const dragging = ref(false);

// Penunggu frame pertama episode baru (MANIFEST_PARSED / playing /
// canplay) — slide-in menunggu ini atau timeout, supaya video yang
// masuk sudah benar-benar jalan, bukan layar hitam.
let firstFrameResolve = null;
let firstFrameTimer = null;
const waitFirstFrame = (timeoutMs = 2000) => new Promise((resolve) => {
  firstFrameResolve = resolve;
  firstFrameTimer = setTimeout(() => { firstFrameResolve = null; resolve(); }, timeoutMs);
});
const resolveFirstFrame = () => {
  if (firstFrameTimer) { clearTimeout(firstFrameTimer); firstFrameTimer = null; }
  if (firstFrameResolve) { const r = firstFrameResolve; firstFrameResolve = null; r(); }
};

const swipeToast = ref('');
let swipeToastTimer = null;
const showSwipeToast = (msg) => {
  swipeToast.value = msg;
  if (swipeToastTimer) clearTimeout(swipeToastTimer);
  swipeToastTimer = setTimeout(() => { swipeToast.value = ''; }, 1800);
};
// Posisi episode saat ini di dalam array chapters (chapterIndex tidak
// selalu sama dengan indeks array di semua sumber).
const chapterPos = () => {
  const pos = chapters.value.findIndex((ch, i) => (ch.chapterIndex ?? i) === currentChapterIndex.value);
  return pos >= 0 ? pos : currentChapterIndex.value;
};
const hasPrevChapter = computed(() => chapterPos() > 0);
const hasNextChapter = computed(() => chapterPos() >= 0 && chapterPos() < chapters.value.length - 1);

// v2.0: ganti episode dengan animasi slide ala TikTok.
// 1) stage meluncur keluar (video lama ikut keluar), 2) episode diganti
// (silent: video lama tetap tampil sampai URL baru siap), 3) stage
// masuk dari sisi berlawanan setelah frame pertama siap (atau timeout).
const switchToChapterIndex = async (targetChapterIndex, dir) => {
  if (switching.value || loading.value) return;
  if (targetChapterIndex === currentChapterIndex.value) return;
  if (targetChapterIndex < 0 || targetChapterIndex >= chapters.value.length) {
    showSwipeToast(dir > 0 ? 'Sudah episode terakhir' : 'Sudah episode pertama');
    return;
  }
  switching.value = true;
  switchSlowShown.value = false;
  const slowTimer = setTimeout(() => { switchSlowShown.value = true; }, 900);
  try {
    feedTransition.value = 'transform .22s ease-in';
    feedOffset.value = dir > 0 ? -stageHeight() : stageHeight();
    await sleep(230);
    const waiter = waitFirstFrame(2000);
    episodeParam.value = String(targetChapterIndex);
    currentChapterIndex.value = targetChapterIndex;
    currentEpisode.value = String(targetChapterIndex + 1);
    trialCounted.value = false;
    router.replace(source.value === 'nunodrama'
      ? `/watch/${source.value}/${id.value}/${targetChapterIndex}?p=${platform.value}`
      : `/watch/${source.value}/${id.value}/${targetChapterIndex}`);
    showSwipeToast(`Episode ${targetChapterIndex + 1}`);
    await loadVideo({ silent: true });
    feedTransition.value = 'none';
    feedOffset.value = dir > 0 ? stageHeight() : -stageHeight();
    await nextTick();
    await waiter;
    feedTransition.value = 'transform .26s cubic-bezier(.2,.7,.3,1)';
    feedOffset.value = 0;
    await sleep(280);
  } finally {
    clearTimeout(slowTimer);
    feedTransition.value = 'none';
    feedOffset.value = 0;
    switchSlowShown.value = false;
    switching.value = false;
  }
};
const switchEpisode = (dir) => {
  const target = chapters.value[chapterPos() + dir];
  if (!target) {
    showSwipeToast(dir > 0 ? 'Sudah episode terakhir' : 'Sudah episode pertama');
    return;
  }
  switchToChapterIndex(target.chapterIndex ?? chapters.value.indexOf(target), dir);
};
// Geser mengikuti jari (drag-follow): stage menempel di jari, lepas di
// atas ambang -> pindah episode; lepas di bawah ambang -> kembali.
const onFeedTouchStart = (e) => {
  if (switching.value || loading.value) return;
  const t = e.changedTouches?.[0];
  if (!t) return;
  dragStartX.value = t.clientX;
  dragStartY.value = t.clientY;
  // v2.1: rekam data ketuk (waktu + apakah dimulai di atas tombol).
  tapStartTime.value = Date.now();
  tapOnInteractive.value = !!(e.target && e.target.closest && e.target.closest('button, a, input, select, textarea'));
  dragging.value = true;
  noteUiActivity();
};
const onFeedTouchMove = (e) => {
  if (!dragging.value || switching.value || loading.value) return;
  const t = e.changedTouches?.[0];
  if (!t) return;
  const dy = t.clientY - dragStartY.value;
  const dx = t.clientX - dragStartX.value;
  if (Math.abs(dx) > Math.abs(dy) * 1.5) return; // geser horizontal — abaikan
  const h = stageHeight();
  feedTransition.value = 'none';
  feedOffset.value = Math.max(-h, Math.min(h, dy));
};
const onFeedTouchEnd = (e) => {
  if (!dragging.value) return;
  dragging.value = false;
  if (switching.value || loading.value) { feedOffset.value = 0; return; }
  const t = e.changedTouches?.[0];
  const dy = t ? t.clientY - dragStartY.value : feedOffset.value;
  const dx = t ? t.clientX - dragStartX.value : 0;
  // v2.1: ketuk (gerak kecil + cepat + bukan di atas tombol) =
  // sembunyikan/tampilkan UI. Geser tetap ke logika di bawah.
  if (isUiToggleTap(dx, dy, Date.now() - tapStartTime.value, tapOnInteractive.value)) {
    feedTransition.value = 'transform .2s ease-out';
    feedOffset.value = 0;
    toggleUi();
    return;
  }
  noteUiActivity();
  const h = stageHeight();
  if (dy < -80 || dy < -h * 0.22) switchEpisode(1); // geser ke atas = berikut
  else if (dy > 80 || dy > h * 0.22) switchEpisode(-1); // geser ke bawah = sebelum
  else {
    feedTransition.value = 'transform .2s ease-out';
    feedOffset.value = 0;
    setTimeout(() => { feedTransition.value = 'none'; }, 210);
  }
};

const onVideoEnded = () => {
  if (!autoplayEnabled.value) return;
  switchEpisode(1);
};

const selectChapter = (ch, idx) => {
  const chapterIndex = ch.chapterIndex ?? idx;
  sheetOpen.value = false;
  const dir = chapterIndex >= currentChapterIndex.value ? 1 : -1;
  switchToChapterIndex(chapterIndex, dir);
};

const onVideoError = () => {
  resolveFirstFrame();
  error.value = 'Gagal memuat video. Format tidak didukung.';
};

// v2.5: putar di pemutar resmi NunoDrama DI DALAM aplikasi — WebView
// layar penuh (NunoPlayerActivity via plugin lokal InAppWebView), bukan
// Chrome Custom Tab, bukan iframe (CSP frame-ancestors situs memblokir
// framing dari origin aplikasi). Slide tetap ada di activity itu
// (geser atas/bawah pindah episode). Kalau plugin gagal, fallback ke
// Browser.open (v2.2), lalu window.open. Semua episode yang terdaftar
// di situs gratis di pemutar resminya — tidak ada epLocked di sini
// (kunci ShortMax API tidak berlaku untuk pemutar resmi situs).
const openNunoPlayer = async () => {
  const epNumber = Number(episodeParam.value || 0) + 1; // 1-based
  const url = nunoWatchUrl(platform.value, id.value, epNumber);
  // v2.5: simpan ke "Lanjutkan Menonton".
  saveContinueWatching({ platform: platform.value, id: String(id.value || ''), title: title.value || '', cover: cover.value || '', episode: epNumber, total: Number(totalEpisodes.value || 0) });
  try {
    await InAppWebView.open({
      url,
      id: String(id.value || ''),
      episode: epNumber,
      total: Number(totalEpisodes.value || 0),
      title: title.value || '',
      urlTemplate: nunoUrlTemplate(platform.value),
      platform: platform.value,
    });
    nunoReady.value = true;
    return;
  } catch (e) { /* lanjut ke fallback */ }
  try { await Browser.open({ url }); }
  catch { window.open(url, '_blank'); }
};
const openNunoBrowser = async () => {
  const epNumber = Number(episodeParam.value || 0) + 1;
  const url = nunoWatchUrl(platform.value, id.value, epNumber);
  try { await Browser.open({ url }); }
  catch { window.open(url, '_blank'); }
};

// v2.4: unduh episode — DramaFren MP4 standar, semua episode gratis.
// videoUrl.value adalah URL yang baru saja berhasil di-resolve untuk
// pemutaran (tanda tangan masih segar).
const dlState = ref({ active: false, percent: 0, label: '', error: '' });
const dlDone = ref(false);
let dlCancelFlag = false;
const canDownload = computed(() =>
  DOWNLOADABLE_SOURCES.includes(source.value)
  && !!videoUrl.value && !error.value && !isLocked.value
  && !dlState.value.active,
);
const startDownload = async () => {
  if (!canDownload.value) return;
  dlCancelFlag = false;
  dlState.value = { active: true, percent: 0, label: 'Memulai unduhan…', error: '' };
  try {
    await downloadEpisode(
      { source: source.value, titleId: id.value, title: title.value, cover: cover.value, episode: Number(currentEpisode.value) || 1, videoUrl: videoUrl.value },
      (p) => { dlState.value = { active: true, percent: p.percent || 0, label: p.label || `${formatSize(p.downloaded)} / ${p.total ? formatSize(p.total) : '…'}`, error: '' }; },
      () => dlCancelFlag,
    );
    dlState.value = { active: false, percent: 100, label: '', error: '' };
    dlDone.value = true;
  } catch (e) {
    dlState.value = { active: false, percent: 0, label: '', error: e.message === 'Dibatalkan' ? 'Unduhan dibatalkan.' : 'Gagal mengunduh: ' + (e.message || '') };
  }
};
const cancelDownload = () => { dlCancelFlag = true; };

// ------------------------------------------------------------------
// v2.0: cache detail per judul + preload episode berikut.
// Dulu loadVideo fetch ulang detail SETIAP ganti episode (lambat) dan
// selectChapter memanggil loadVideo 2x (sekali langsung dengan
// episodeParam lama, sekali lagi lewat watcher rute) — itulah kenapa
// ganti episode terasa berat. Sekarang: detail di-cache per judul,
// episodeParam di-set SEBELUM router.replace (watcher tidak dobel),
// URL episode berikut di-resolve di latar belakang setelah episode
// sekarang jalan, jadi swipe berikutnya langsung punya URL.
// ------------------------------------------------------------------
let cachedTitle = null; // { key, title, chapters, total, extra }
const urlCache = new Map(); // epIndex -> { url }

const loadTitleData = async () => {
  // v2.5: cache key MEMAKAI platform — id yang sama di platform berbeda
  // adalah judul yang berbeda (mis. id 11 ada di ShortMax & FreeReels).
  const key = source.value + ':' + (source.value === 'nunodrama' ? platform.value + ':' : '') + id.value;
  if (cachedTitle && cachedTitle.key === key) return cachedTitle;
  const td = { key, title: '', cover: '', chapters: [], total: 0, extra: {} };
  // v2.5: SATU-SATUNYA sumber drama = NunoDrama. Detail dari situs
  // (sub/dub Indonesia); semua episode yang terdaftar gratis di
  // pemutar resmi situs.
  if (source.value !== 'nunodrama') throw new Error('Sumber tidak didukung');
  const det = await nunodrama.detail(platform.value, id.value);
  td.title = det.title || '';
  td.cover = det.cover || '';
  td.total = det.chapterCount || (det.episodes || []).length;
  td.chapters = (det.episodes || []).map((e, i) => ({ chapterIndex: e.chapterIndex ?? i, chapterId: e.chapterId || e.id, title: e.title || `Episode ${i + 1}` }));
  cachedTitle = td;
  return td;
};

// URL video satu episode (dipakai episode sekarang + preload berikut).
// v2.5: NunoDrama TIDAK punya URL video langsung — pemutaran lewat
// pemutar resmi situs (openNunoPlayer). resolveVideoUrl mengembalikan
// penanda nuno supaya loadVideo tahu jalur yang dipakai.
const resolveVideoUrl = async (epIndex, td) => {
  if (source.value === 'nunodrama') return { url: '', useHls: false, nuno: true };
  return { url: '', useHls: false, error: 'Sumber tidak didukung' };
};

// Resolve URL episode di latar belakang (tidak throw) supaya swipe
// berikutnya langsung punya URL. DramaFren: sinkron dari playlist yang
// sudah di-cache (tanpa network sama sekali).
const preloadEpisode = (epIndex) => {
  if (!cachedTitle || urlCache.has(epIndex)) return;
  if (epIndex < 0 || epIndex >= (cachedTitle.total || 0)) return;
  // v2.5: NunoDrama tidak punya URL untuk di-preload (pemutar resmi).
  if (cachedTitle.key.startsWith('nunodrama:')) return;
  resolveVideoUrl(epIndex, cachedTitle)
    .then((r) => { if (r && r.url && !r.error) urlCache.set(epIndex, r); })
    .catch(() => { /* preload gagal diam-diam; ganti episode tetap fetch ulang */ });
};

const loadVideo = async ({ silent = false } = {}) => {
  if (!silent) {
    loading.value = true;
    videoUrl.value = '';
  }
  error.value = '';
  isLocked.value = false;
  dlState.value = { active: false, percent: 0, label: '', error: '' };
  dlDone.value = false;

  // Check subscription for drama (not anime)
  if (source.value !== 'anime' && !canWatchDrama.value) {
    isLocked.value = true;
    loading.value = false;
    return;
  }

  const epIndex = parseInt(episodeParam.value) || 0; // 0-based (for DramaBox, RadReel)
  const epNumber = epIndex + 1; // 1-based
  currentChapterIndex.value = epIndex;
  currentEpisode.value = String(epNumber); // Display as 1-based

  try {
    const td = await loadTitleData();
    title.value = td.title;
    cover.value = td.cover || '';
    chapters.value = td.chapters;
    totalEpisodes.value = td.total;

    // v2.5: NunoDrama — langsung buka pemutar resmi situs di WebView
    // dalam aplikasi (openNunoPlayer). Tidak ada <video> native di sini:
    // segmen terenkripsi, hls.js sudah terbukti gagal (fragParsingError).
    if (source.value === 'nunodrama') {
      nunoReady.value = true;
      await openNunoPlayer();
      resolveFirstFrame();
      if (source.value !== 'anime' && !isSubscribed.value && !trialCounted.value) {
        await incrementDramaTrial();
        trialCounted.value = true;
      }
      return;
    }
    let resolved = urlCache.get(epIndex);
    if (!resolved) resolved = await resolveVideoUrl(epIndex, td);
    if (resolved.error) {
      error.value = resolved.error;
      resolveFirstFrame();
      return;
    }
    if (!resolved.url) {
      error.value = 'Video URL tidak ditemukan';
      resolveFirstFrame();
      return;
    }
    // v2.0 (silent switch): URL baru dipasang SETELAH siap — video lama
    // tetap tampil sampai detik terakhir.
    videoUrl.value = resolved.url;
    dlDone.value = !!findDownload(source.value, id.value, epNumber);
    if (source.value !== 'anime' && !isSubscribed.value && !trialCounted.value) {
      // Increment trial count on successful video load
      await incrementDramaTrial();
      trialCounted.value = true;
    }
    // v2.0: preload episode berikut supaya swipe langsung jalan.
    preloadEpisode(epIndex + 1);
  } catch (e) {
    error.value = 'Gagal memuat video. ' + (e.message || '');
    resolveFirstFrame();
    console.error(e);
  } finally {
    loading.value = false;
    // v2.1: video sudah siap -> mulai hitung auto-hide overlay.
    armUiAutoHide();
  }
};

onMounted(() => {
  // v2.0: feed mode = layar penuh tanpa navbar bawah.
  document.body.classList.add('feed-mode');
  loadVideo();
});

onUnmounted(() => {
  document.body.classList.remove('feed-mode');
  clearUiHideTimer();
  if (cleanHintTimer) { clearTimeout(cleanHintTimer); cleanHintTimer = null; }
});

// v2.1: error muncul -> UI harus terlihat (tombol "Coba Lagi" jangan
// sampai tersembunyi). Sheet episode
// dibuka -> UI terlihat; ditutup -> hitung auto-hide lagi.
watch(error, (e) => {
  if (e) { clearUiHideTimer(); uiHidden.value = false; }
  else armUiAutoHide();
});
watch(sheetOpen, (open) => {
  if (open) { clearUiHideTimer(); uiHidden.value = false; }
  else armUiAutoHide();
});

// v2.0: episodeParam di-set SEBELUM router.replace di switchToChapterIndex,
// jadi watcher ini tidak memicu loadVideo kedua (dulu: selectChapter
// memanggil loadVideo langsung dengan episodeParam LAMA, lalu watcher
// memanggilnya lagi — 2x network per ganti episode).
watch(() => route.params.episode, (newEp) => {
  if (newEp && newEp !== episodeParam.value) {
    episodeParam.value = newEp;
    loadVideo();
  }
});
</script>

<style scoped>
.watch-page {
  min-height: 100vh;
  background: #000;
  padding-bottom: calc(var(--navbar-height) + var(--space-xl) + 20px);
}

/* v2.0: feed mode ala TikTok — layar penuh, tanpa scroll halaman. */
.watch-page.feed-mode {
  height: 100vh;
  height: 100dvh;
  min-height: 0;
  overflow: hidden;
  padding-bottom: 0;
}

.feed-stage {
  position: relative;
  width: 100%;
  height: 100vh;
  height: 100dvh;
  will-change: transform;
}

.watch-header {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  padding: var(--space-md);
  padding-top: calc(var(--space-md) + env(safe-area-inset-top, 0));
  background: var(--bg-primary);
}

.feed-mode .watch-header {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 6;
  background: linear-gradient(to bottom, rgba(0, 0, 0, 0.6), rgba(0, 0, 0, 0));
  padding-bottom: var(--space-xl);
  transition: opacity .25s ease, visibility .25s ease;
}

/* v2.1: mode layar bersih — semua overlay UI aplikasi menghilang
   (opacity + visibility + pointer-events, supaya tombol yang
   tersembunyi tidak bisa terketuk). Hanya UI aplikasi yang hilang:
   subtitle video dan pesan error/toast/spinner tidak terpengaruh. */
.feed-stage.ui-hidden .watch-header,
.feed-stage.ui-hidden .video-info {
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
}

/* v2.1: petunjuk singkat saat layar bersih (transien). */
.clean-hint {
  position: absolute;
  left: 50%;
  bottom: calc(var(--space-xl) + env(safe-area-inset-bottom, 0));
  transform: translateX(-50%);
  background: rgba(0, 0, 0, 0.65);
  color: #fff;
  font-size: var(--font-size-xs);
  font-weight: 500;
  padding: var(--space-xs) var(--space-sm);
  border-radius: var(--radius-md);
  pointer-events: none;
  white-space: nowrap;
  z-index: 7;
}

.back-btn {
  color: white;
  padding: var(--space-xs);
}

.watch-header h1 {
  font-size: var(--font-size-base);
  font-weight: 500;
  color: white;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
}

.episode-open-btn {
  color: white;
  font-size: var(--font-size-sm);
  font-weight: 600;
  padding: var(--space-xs) var(--space-sm);
  background: rgba(255, 255, 255, 0.18);
  border-radius: var(--radius-md);
  white-space: nowrap;
}

.player-container {
  width: 100%;
  aspect-ratio: 16/9;
  background: #000;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  /* v1.5: swipe vertikal di area video ditangani JS (ganti episode);
     browser hanya menangani geser horizontal. */
  touch-action: pan-x;
}

.feed-mode .player-container {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  aspect-ratio: auto;
  /* v2.0: seluruh gesture vertikal ditangani feed-stage (drag-follow);
     browser tidak boleh ikut scroll. */
  touch-action: none;
}

/* v2.0: toast kecil di atas video saat pindah/mentok episode */
.swipe-toast {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  background: rgba(0, 0, 0, 0.75);
  color: white;
  font-size: var(--font-size-sm);
  font-weight: 600;
  padding: var(--space-sm) var(--space-md);
  border-radius: var(--radius-md);
  pointer-events: none;
  white-space: nowrap;
  z-index: 5;
}

/* v2.0: spinner kecil saat ganti episode lama — bukan layar Loading. */
.switch-spinner {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: 36px;
  height: 36px;
  border: 3px solid rgba(255, 255, 255, 0.25);
  border-top-color: #fff;
  border-radius: 50%;
  animation: switch-spin 0.8s linear infinite;
  pointer-events: none;
  z-index: 5;
}
@keyframes switch-spin {
  to { transform: translate(-50%, -50%) rotate(360deg); }
}

.swipe-nav-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
  margin-top: var(--space-md);
}

.swipe-nav-btn {
  padding: var(--space-sm) var(--space-md);
  background: var(--bg-card);
  border-radius: var(--radius-md);
  color: var(--text-primary);
  font-size: var(--font-size-sm);
  font-weight: 600;
  white-space: nowrap;
}

.swipe-nav-btn:disabled {
  opacity: 0.4;
}

.swipe-hint {
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
  text-align: center;
}

.video-player {
  width: 100%;
  height: 100%;
  background: #000;
  object-fit: contain;
}

.no-video {
  color: var(--text-secondary);
  text-align: center;
  padding: var(--space-xl);
}

.no-video .hint {
  font-size: var(--font-size-sm);
  margin-top: var(--space-sm);
  opacity: 0.7;
}

/* v2.2: unduh episode */
.dl-row { margin-top: 10px; }
.dl-btn {
  padding: 8px 14px; border-radius: 8px; cursor: pointer;
  border: 1px solid #f6610f; background: transparent; color: #ff6b35; font-weight: 600;
}
.dl-btn.dl-done { border-color: #27ae60; color: #2ecc71; }
.dl-progress { display: flex; align-items: center; gap: 8px; margin-top: 4px; }
.dl-bar { flex: 1; height: 6px; background: rgba(255,255,255,0.15); border-radius: 3px; overflow: hidden; }
.dl-fill { height: 100%; background: #f6610f; }
.dl-text { font-size: 12px; opacity: 0.8; }
.dl-cancel { background: none; border: 1px solid rgba(255,255,255,0.3); color: inherit; border-radius: 6px; padding: 4px 8px; cursor: pointer; }
.dl-error { color: #ff8a80; font-size: 12px; margin: 4px 0 0; }

.video-info {
  padding: var(--space-md);
  background: var(--bg-primary);
}

.feed-mode .video-info {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 6;
  background: linear-gradient(to top, rgba(0, 0, 0, 0.65), rgba(0, 0, 0, 0));
  padding-bottom: calc(var(--space-md) + env(safe-area-inset-bottom, 0));
  transition: opacity .25s ease, visibility .25s ease;
}

.video-info-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-md);
}

.video-title {
  font-size: var(--font-size-lg);
  font-weight: 600;
  color: var(--text-primary);
}

.video-meta {
  font-size: var(--font-size-sm);
  color: var(--accent);
  margin-top: var(--space-xs);
}

.autoplay-toggle {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  padding: var(--space-sm) var(--space-md);
  background: var(--bg-card);
  border-radius: var(--radius-md);
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
  font-weight: 500;
  white-space: nowrap;
  flex-shrink: 0;
}

.autoplay-toggle.active {
  background: var(--accent);
  color: white;
}

/* v2.0: daftar episode sebagai bottom sheet. */
.sheet-scrim {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  z-index: 49;
}

.episode-sheet {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 50;
  max-height: 62vh;
  max-height: 62dvh;
  overflow-y: auto;
  background: var(--bg-primary);
  border-radius: var(--radius-lg) var(--radius-lg) 0 0;
  padding: var(--space-sm) var(--space-md) calc(var(--space-md) + env(safe-area-inset-bottom, 0));
  transform: translateY(105%);
  transition: transform 0.28s ease;
}

.episode-sheet.open {
  transform: translateY(0);
}

.sheet-handle {
  width: 40px;
  height: 4px;
  border-radius: 2px;
  background: var(--text-secondary);
  margin: var(--space-xs) auto var(--space-md);
  opacity: 0.6;
}

.episode-sheet h3 {
  font-size: var(--font-size-base);
  font-weight: 600;
  margin-bottom: var(--space-sm);
  color: var(--text-primary);
}

.episode-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(50px, 1fr));
  gap: var(--space-sm);
}

.episode-btn {
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-card);
  border-radius: var(--radius-sm);
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
  font-weight: 500;
}

.episode-btn.active {
  background: var(--accent);
  color: white;
}

/* Locked Content */
.locked-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: var(--space-xl);
  color: var(--text-primary);
}

.locked-content .lock-icon {
  width: 80px;
  height: 80px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 107, 53, 0.1);
  border-radius: 50%;
  margin-bottom: var(--space-md);
  color: var(--accent);
}

.locked-content h3 {
  font-size: var(--font-size-lg);
  font-weight: 600;
  margin-bottom: var(--space-sm);
}

.locked-content p {
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
  max-width: 280px;
  margin-bottom: var(--space-lg);
}

.locked-content .subscribe-btn {
  padding: var(--space-md) var(--space-xl);
  background: linear-gradient(135deg, var(--accent), #ff9966);
  color: white;
  font-weight: 600;
  border: none;
  border-radius: var(--radius-md);
  cursor: pointer;
}

/* v2.5: panel pemutar NunoDrama (pengganti <video> untuk sumber ini). */
.nuno-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: var(--space-xl);
  color: var(--text-primary);
  gap: var(--space-sm);
}
.nuno-play-icon {
  width: 80px;
  height: 80px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 107, 53, 0.12);
  border-radius: 50%;
  color: var(--accent);
  font-size: 32px;
  margin-bottom: var(--space-sm);
}
.nuno-panel h3 {
  font-size: var(--font-size-lg);
  font-weight: 600;
}
.nuno-panel p {
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
  max-width: 300px;
  line-height: 1.5;
}
.nuno-panel .hint { font-size: var(--font-size-xs); }
.nuno-open-btn {
  padding: var(--space-md) var(--space-xl);
  background: var(--accent);
  color: white;
  font-weight: 600;
  border: none;
  border-radius: var(--radius-md);
  cursor: pointer;
  margin-top: var(--space-sm);
}
.nuno-browser-btn {
  padding: var(--space-sm) var(--space-md);
  background: var(--bg-card);
  color: var(--text-primary);
  font-weight: 500;
  border: none;
  border-radius: var(--radius-md);
  cursor: pointer;
}
</style>

<!-- v2.0: feed mode menyembunyikan navbar bawah (TikTok: layar penuh
     tanpa tab bar). Class body dipasang/dilepas di onMounted/onUnmounted.
     Blok ini TIDAK scoped supaya mencapai komponen Navbar di App.vue. -->
<style>
body.feed-mode .navbar {
  display: none !important;
}
</style>





