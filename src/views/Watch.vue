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
        <!-- v1.8: kalau NunoDrama gagal, tawarkan coba judul yang sama
             langsung di ShortMax (BookID = shortPlayId, sumber yang sama). -->
        <template v-else-if="error">
          <ErrorState :message="error" @retry="loadVideo" />
          <button v-if="source === 'nunodrama'" class="fallback-btn" @click="tryShortMaxDirect">Coba di ShortMax</button>
          <button v-if="(source === 'nunodrama' || source === 'shortmax') && !epLocked" class="fallback-btn nuno-btn" @click="openNunoPlayer">▶ Putar di NunoDrama</button>
          <button v-if="source !== 'anime'" class="fallback-btn nuno-btn" @click="openDramafrenFull">▶ Tonton Full di DramaFren</button>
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

        <video
          v-else-if="videoUrl"
          ref="videoRef"
          :src="useHls ? undefined : videoUrl"
          controls
          autoplay
          playsinline
          class="video-player"
          @error="onVideoError"
          @ended="onVideoEnded"
          @playing="resolveFirstFrame"
          @canplay="resolveFirstFrame"
        >
          <track v-if="subtitleBlobUrl" kind="subtitles" label="Indonesia" srclang="id" :src="subtitleBlobUrl" default />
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
        <!-- v2.2: unduh episode — hanya sumber standar + episode gratis.
             NunoDrama/ShortMax tidak bisa diunduh (segmen terenkripsi). -->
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
import {
  dramabox,
  goodshort, flickreelsWeb, shortmaxWeb, reelshortWeb, freereels,
  CapacitorHlsLoader,
  nunoWatchUrl,
  dramafrenSearchUrl,
} from '../api';
import Loading from '../components/Loading.vue';
import ErrorState from '../components/ErrorState.vue';
import { useSubscription } from '../composables/useSubscription';
import { Browser } from '@capacitor/browser';
import { registerPlugin } from '@capacitor/core';
// v2.3: plugin lokal pemutar WebView dalam aplikasi (NunoDrama).
const InAppWebView = registerPlugin('InAppWebView');
import { DOWNLOADABLE_SOURCES, downloadEpisode, findDownload, formatSize } from '../downloads';

const route = useRoute();
const router = useRouter();

// Subscription check
const { canWatchDrama, incrementDramaTrial, isSubscribed } = useSubscription();
const showPaywallFn = inject('showPaywall', () => {});
const isLocked = ref(false);
const epLocked = ref(false); // v2.2: episode terkunci server (tombol NunoDrama disembunyikan)
const trialCounted = ref(false);

const showPaywall = () => {
  showPaywallFn();
};

const source = computed(() => route.params.source);
const id = computed(() => route.params.id);
const episodeParam = ref(route.params.episode || '0'); // 0-based for DramaBox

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
const subtitleBlobUrl = ref('');

// v2.0: bottom sheet daftar episode.
const sheetOpen = ref(false);

// ------------------------------------------------------------------
// v2.1 — mode layar bersih ala TikTok.
// Ketuk layar = sembunyikan/tampilkan semua overlay UI APLIKASI
// (header atas + info bawah: judul, nomor episode, tombol
// Sebelumnya/Berikutnya, petunjuk geser, tombol Auto, tombol
// Episode). Overlay juga hilang otomatis setelah 4 detik tanpa
// sentuhan. Yang disembunyikan HANYA UI aplikasi:
//  - subtitle di dalam video (track <track>) TETAP tampil;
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
  if (sheetOpen.value || loading.value || error.value || isLocked.value || !videoUrl.value) return;
  uiHideTimer = setTimeout(() => { hideUi(); }, UI_AUTO_HIDE_MS);
};
const toggleUi = () => { if (uiHidden.value) showUi(); else hideUi(); };
// Sentuhan apa pun = pengguna aktif: mulai ulang timer auto-hide,
// TAPI hanya kalau UI sedang tampil (saat UI tersembunyi, hanya
// ketuk yang memunculkannya kembali — seperti TikTok).
const noteUiActivity = () => { if (!uiHidden.value) armUiAutoHide(); };

// v1.9: NunoDrama/ShortMax HLS diputar lewat hls.js (MSE), BUKAN <video>
// native. Bukti v1.8 gagal di HP (screenshot user 2026-12-08 23:36 WIB):
// blob URL playlist m3u8 ke <video> native -> "Gagal memuat video.
// Format tidak didukung." — WebView Android tidak bisa menebak HLS dari
// blob URL (tanpa ekstensi .m3u8 / MIME salah). hls.js mem-parsing
// manifest sendiri dan memutar lewat Media Source Extensions.
// v2.0: manifest + segmen dimuat lewat CapacitorHlsLoader (lihat api.js)
// — loader default hls.js (XHR WebView) diblokir CORS karena playlist +
// segmen Akamai TIDAK mengirim Access-Control-Allow-Origin (terverifikasi
// live 2026-12-08: segmen 200 dari semua Referer, tapi tanpa ACAO).
// Akibatnya manifest ter-parse + durasi tampil, tapi buffer tidak pernah
// terisi -> video muter di 0:00 (laporan user 23:51 WIB). Loader native
// (CapacitorHttp) tidak kena CORS dan bisa set Referer shorttv.live.
const useHls = ref(false);
let hlsInstance = null;
let hlsLibPromise = null;
const loadHlsLib = () => {
  if (window.Hls) return Promise.resolve(window.Hls);
  if (hlsLibPromise) return hlsLibPromise;
  hlsLibPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = '/hls.min.js';
    s.onload = () => (window.Hls ? resolve(window.Hls) : reject(new Error('Hls tidak tersedia')));
    s.onerror = () => reject(new Error('gagal memuat hls.js'));
    document.head.appendChild(s);
    setTimeout(() => reject(new Error('timeout memuat hls.js')), 15000);
  });
  hlsLibPromise.catch(() => { hlsLibPromise = null; });
  return hlsLibPromise;
};
const destroyHls = () => {
  if (hlsInstance) {
    try { hlsInstance.destroy(); } catch { /* abaikan */ }
    hlsInstance = null;
  }
};
const initHls = async () => {
  if (!useHls.value || !videoUrl.value) return;
  const myUrl = videoUrl.value;
  const videoEl = videoRef.value;
  if (!videoEl) return;
  let HlsLib;
  try {
    HlsLib = await loadHlsLib();
  } catch (e) {
    console.log('hls.js gagal dimuat, fallback ke video native:', e.message);
    useHls.value = false; // template pasang :src native (perilaku lama)
    return;
  }
  // Pengguna mungkin sudah pindah episode saat script dimuat.
  if (videoUrl.value !== myUrl || !useHls.value) return;
  if (!HlsLib.isSupported()) {
    console.log('MSE tidak didukung, fallback ke video native');
    useHls.value = false;
    return;
  }
  destroyHls();
  // v2.0: loader CapacitorHttp (lihat api.js CapacitorHlsLoader).
  const hls = new HlsLib({
    loader: CapacitorHlsLoader,
    fragLoadingMaxRetry: 3,
    fragLoadingRetryDelay: 1000,
    manifestLoadingMaxRetry: 3,
    levelLoadingMaxRetry: 3,
  });
  hlsInstance = hls;
  let retried = false;
  hls.on(HlsLib.Events.MANIFEST_PARSED, () => {
    resolveFirstFrame();
    videoEl.play().catch(() => {});
  });
  hls.on(HlsLib.Events.ERROR, (_event, data) => {
    if (!data || !data.fatal) return;
    if (!retried && data.type === HlsLib.ErrorTypes.NETWORK_ERROR) {
      retried = true;
      try { hls.startLoad(); return; } catch { /* lanjut ke error */ }
    }
    if (!retried && data.type === HlsLib.ErrorTypes.MEDIA_ERROR) {
      retried = true;
      try { hls.recoverMediaError(); return; } catch { /* lanjut ke error */ }
    }
    destroyHls();
    resolveFirstFrame();
    error.value = 'Gagal memuat video. ' + (data.details || 'Format tidak didukung.');
  });
  hls.loadSource(myUrl);
  hls.attachMedia(videoEl);
};

// Subtitle .vtt -> blob URL so <track> works without CORS on the subtitle host.
// Falls back to the raw URL if the fetch fails.
const loadSubtitle = async (url) => {
  if (subtitleBlobUrl.value) URL.revokeObjectURL(subtitleBlobUrl.value);
  subtitleBlobUrl.value = '';
  if (!url) return;
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const text = await r.text();
    if (!text.includes('-->')) throw new Error('bukan VTT');
    subtitleBlobUrl.value = URL.createObjectURL(new Blob([text], { type: 'text/vtt' }));
  } catch (e) {
    console.log('Subtitle blob gagal, pakai URL langsung:', e.message);
    subtitleBlobUrl.value = url;
  }
};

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
    router.replace(`/watch/${source.value}/${id.value}/${targetChapterIndex}`);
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
  if (useHls.value) return; // mode HLS: error ditangani handler hls.js
  resolveFirstFrame();
  error.value = 'Gagal memuat video. Format tidak didukung.';
};

// v1.8: NunoDrama gagal -> coba judul yang sama langsung di ShortMax
// (BookID = shortPlayId; rute ulang memuat ulang video lewat jalur
// ShortMax yang sama — blob playlist v1.8 + hls.js v1.9/v2.0 — jadi kalau
// NunoDrama gagal, tombol ini memutar lewat jalur yang sudah diperbaiki,
// bukan mengulang cara yang sama persis).
const tryShortMaxDirect = async () => {
  await router.replace(`/watch/shortmax/${id.value}/${episodeParam.value}`);
  loadVideo();
};

// v2.3: putar di pemutar resmi NunoDrama DI DALAM aplikasi — WebView layar
// penuh (NunoPlayerActivity via plugin lokal InAppWebView), bukan Chrome
// Custom Tab, bukan iframe (CSP frame-ancestors situs memblokir framing
// dari origin aplikasi). Slide tetap ada di activity itu (geser atas/bawah
// pindah episode). Kalau plugin gagal, fallback ke Browser.open (v2.2),
// lalu window.open. Hanya episode gratis: tombol disembunyikan bila
// epLocked (v2.2 — kunci GoodShort/Nuno tetap dihormati).
const openNunoPlayer = async () => {
  if (epLocked.value) return;
  const epNumber = Number(episodeParam.value || 0) + 1; // 1-based
  const url = nunoWatchUrl(id.value, epNumber);
  try {
    await InAppWebView.open({
      url,
      id: String(id.value || ''),
      episode: epNumber,
      total: Number(totalEpisodes.value || 0),
      title: title.value || '',
      urlTemplate: 'https://nunodrama.my.id/watch/05/{id}?ep={ep}',
    });
    return;
  } catch (e) { /* lanjut ke fallback v2.2 */ }
  try { await Browser.open({ url }); }
  catch { window.open(url, '_blank'); }
};

// v2.3: episode terkunci di API resmi (GoodShort dkk. — gratis hanya ~9-11
// episode awal) -> tonton full di DramaFren: situs gratis yang menyajikan
// judul yang sama (edisi Bahasa Indonesia) full episode tanpa koin.
// Dibuka di WebView dalam aplikasi (tanpa pola episode: pilih serial di
// halaman cari situs, lalu tekan putar — pemutar resmi situs yang memutar).
// Aplikasi TIDAK membuka kunci / TIDAK mendekripsi apa pun. Kalau plugin
// gagal, fallback ke Browser.open (v2.2), lalu window.open.
const openDramafrenFull = async () => {
  const url = dramafrenSearchUrl(title.value || '');
  try {
    await InAppWebView.open({ url, id: '', episode: 1, total: 0, title: title.value || '', urlTemplate: '' });
    return;
  } catch (e) { /* lanjut ke fallback */ }
  try { await Browser.open({ url }); }
  catch { window.open(url, '_blank'); }
};

// v2.2: unduh episode — HANYA sumber standar + episode gratis.
// videoUrl.value adalah URL yang baru saja berhasil di-resolve untuk
// pemutaran (tanda tangan masih segar). NunoDrama/ShortMax tidak masuk
// DOWNLOADABLE_SOURCES (segmen terenkripsi) sehingga tombol tidak muncul.
const dlState = ref({ active: false, percent: 0, label: '', error: '' });
const dlDone = ref(false);
let dlCancelFlag = false;
const canDownload = computed(() =>
  DOWNLOADABLE_SOURCES.includes(source.value)
  && !!videoUrl.value && !error.value && !isLocked.value && !epLocked.value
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
const urlCache = new Map(); // epIndex -> { url, useHls, subtitleUrl }

const loadTitleData = async () => {
  const key = source.value + ':' + id.value;
  if (cachedTitle && cachedTitle.key === key) return cachedTitle;
  const td = { key, title: '', cover: '', chapters: [], total: 0, extra: {} };
  switch (source.value) {
    case 'dramabox': {
      const res = await dramabox.detail(id.value);
      const d = res?.data || res;
      td.title = d?.bookName || d?.name || '';
      td.cover = d?.cover || '';
      td.total = d?.chapterCount || 0;
      try {
        const cr = await dramabox.chapters(id.value);
        td.chapters = cr?.data?.chapterList || cr?.data?.chapters || [];
      } catch {
        td.chapters = Array.from({ length: td.total }, (_, i) => ({ chapterIndex: i }));
      }
      break;
    }
    case 'goodshort': {
      const det = await goodshort.detail(id.value);
      td.title = det?.bookName || det?.name || '';
      td.cover = det?.cover || det?.book?.cover || '';
      const recs = await goodshort.chaptersAll(id.value);
      td.total = recs.length;
      td.chapters = recs.map((r, i) => ({ chapterIndex: i, title: r.chapterName || `Episode ${i + 1}`, locked: !r.m3u8Path }));
      td.extra.recs = recs;
      break;
    }
    case 'flickreels': {
      const det = await flickreelsWeb.detail(id.value);
      td.title = det?.title || '';
      td.cover = det?.cover || '';
      const eps = det?.episodes || [];
      td.chapters = eps.map((e, i) => ({ chapterIndex: i, title: e.title, locked: e.locked }));
      td.total = eps.length;
      td.extra.eps = eps;
      break;
    }
    case 'nunodrama':
    case 'shortmax': {
      const det = await shortmaxWeb.detail(id.value);
      td.title = det?.shortPlayName || '';
      const eps = det?.episodeList || [];
      td.chapters = eps.map((e) => ({ chapterIndex: e.episodeNum - 1, title: `Episode ${e.episodeNum}`, locked: !e.encryptedVideoUrl }));
      td.total = eps.length;
      td.extra.eps = eps;
      td.extra.lockBegin = det.lockBegin;
      break;
    }
    case 'reelshort': {
      const found = await reelshortWeb.search(id.value);
      const hit = found.find((x) => x.slug === id.value) || found[0];
      if (!hit) throw new Error('Drama ReelShort tidak ditemukan');
      td.title = hit.title || '';
      td.cover = hit?.cover || '';
      const { bookId: bid, episodes: eps } = await reelshortWeb.episodes(hit.slug, hit.bookId);
      td.chapters = eps.map((e, i) => ({ chapterIndex: i, chapterId: e.chapterId, episode: e.episode }));
      td.total = eps.length;
      td.extra = { hit, bid, eps };
      break;
    }
    case 'freereels': {
      const det = await freereels.detail(id.value);
      td.title = det?.title || '';
      td.cover = det?.cover || '';
      const eps = det?.episodes || [];
      td.chapters = eps.map((e, i) => ({ chapterIndex: i, title: e.title }));
      td.total = eps.length;
      td.extra.det = det;
      td.extra.eps = eps;
      break;
    }
    default:
      throw new Error('Sumber tidak didukung');
  }
  cachedTitle = td;
  return td;
};

// URL video satu episode (dipakai episode sekarang + preload berikut).
// v2.0: NunoDrama/ShortMax mengembalikan URL MENTAH m3u8 — hls.js +
// CapacitorHlsLoader yang mengambilnya (Referer + tanpa CORS). Blob
// playlist v1.8/v1.9 tidak dipakai lagi (native tidak bisa, dan loader
// baru tidak butuh blob).
const resolveVideoUrl = async (epIndex, td) => {
  const epNumber = epIndex + 1;
  switch (source.value) {
    case 'dramabox': {
      const res = await dramabox.watch(id.value, epIndex);
      const vd = res?.data || res;
      return { url: vd?.playUrl || vd?.videoUrl || vd?.url || '', useHls: false };
    }
    case 'goodshort': {
      const rec = td.extra.recs?.[epIndex];
      if (!rec) return { url: '', useHls: false, error: 'Episode tidak ditemukan' };
      if (!rec.m3u8Path) return { url: '', useHls: false, error: `Episode ${epNumber} terkunci di server GoodShort (berbayar). Gratis hanya episode awal.` };
      return { url: rec.m3u8Path, useHls: false };
    }
    case 'flickreels': {
      const eps = td.extra.eps || [];
      if (eps[epIndex]?.locked) return { url: '', useHls: false, error: `Episode ${epNumber} terkunci di server FlickReels (berbayar).` };
      const url = await flickreelsWeb.stream(id.value, epNumber);
      return { url, useHls: false };
    }
    case 'nunodrama':
    case 'shortmax': {
      const eps = td.extra.eps || [];
      const ep = eps[epIndex];
      if (!ep) return { url: '', useHls: false, error: 'Episode tidak ditemukan' };
      const rawUrl = shortmaxWeb.videoUrlFromEpisode(ep);
      if (!rawUrl) return { url: '', useHls: false, error: `Episode ${epNumber} terkunci di server ShortMax (berbayar). Gratis episode 1–${td.extra.lockBegin || '?'}.` };
      return { url: rawUrl, useHls: true };
    }
    case 'reelshort': {
      const { hit, bid, eps } = td.extra;
      const ep = eps[epIndex];
      if (!ep) return { url: '', useHls: false, error: 'Episode tidak ditemukan' };
      const url = await reelshortWeb.video(hit.slug, bid, ep.episode, ep.chapterId);
      return { url, useHls: false };
    }
    case 'freereels': {
      const eps = td.extra.eps || [];
      const ep = eps[epIndex];
      if (!ep?.videoUrl) return { url: '', useHls: false, error: 'Video episode ini tidak tersedia (mungkin terkunci).' };
      return { url: ep.videoUrl, useHls: false, subtitleUrl: td.extra.det?.subtitleUrl || '' };
    }
    default:
      return { url: '', useHls: false, error: 'Sumber tidak didukung' };
  }
};

// Resolve URL episode di latar belakang (tidak throw) supaya swipe
// berikutnya langsung punya URL. Untuk ShortMax/NunoDrama ini sinkron
// dari detail yang sudah di-cache (tanpa network sama sekali).
const preloadEpisode = (epIndex) => {
  if (!cachedTitle || urlCache.has(epIndex)) return;
  if (epIndex < 0 || epIndex >= (cachedTitle.total || 0)) return;
  resolveVideoUrl(epIndex, cachedTitle)
    .then((r) => { if (r && r.url && !r.error) urlCache.set(epIndex, r); })
    .catch(() => { /* preload gagal diam-diam; ganti episode tetap fetch ulang */ });
};

const loadVideo = async ({ silent = false } = {}) => {
  if (!silent) {
    loading.value = true;
    destroyHls();
    useHls.value = false;
    videoUrl.value = '';
    subtitleBlobUrl.value = '';
  }
  error.value = '';
  isLocked.value = false;
  epLocked.value = false;
  dlState.value = { active: false, percent: 0, label: '', error: '' };
  dlDone.value = false;

  // Check subscription for drama (not anime)
  if (source.value !== 'anime' && !canWatchDrama.value) {
    isLocked.value = true;
    loading.value = false;
    return;
  }

  const epIndex = parseInt(episodeParam.value) || 0; // 0-based (for DramaBox, RadReel)
  const epNumber = epIndex + 1; // 1-based (for ShortMax, MeloShort, NetShort)
  currentChapterIndex.value = epIndex;
  currentEpisode.value = String(epNumber); // Display as 1-based

  try {
    const td = await loadTitleData();
    title.value = td.title;
    cover.value = td.cover || '';
    chapters.value = td.chapters;
    totalEpisodes.value = td.total;

    let resolved = urlCache.get(epIndex);
    if (!resolved) resolved = await resolveVideoUrl(epIndex, td);
    if (resolved.error) {
      error.value = resolved.error;
      epLocked.value = resolved.error.includes('terkunci');
      resolveFirstFrame();
      return;
    }
    if (!resolved.url) {
      error.value = 'Video URL tidak ditemukan';
      resolveFirstFrame();
      return;
    }
    // v2.0 (silent switch): pemutar lama baru dihancurkan SETELAH URL
    // baru siap — video lama tetap tampil sampai detik terakhir.
    if (silent) {
      destroyHls();
      useHls.value = false;
    }
    if (resolved.subtitleUrl) await loadSubtitle(resolved.subtitleUrl);
    videoUrl.value = resolved.url;
    dlDone.value = !!findDownload(source.value, id.value, epNumber);
    useHls.value = !!resolved.useHls;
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
    // v2.0: HLS (NunoDrama/ShortMax) diputar lewat hls.js setelah
    // <video> ter-render; sumber lain tetap <video> native.
    if (useHls.value && videoUrl.value && !error.value) {
      await nextTick();
      initHls();
    }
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
  destroyHls();
  if (videoUrl.value && videoUrl.value.startsWith('blob:')) URL.revokeObjectURL(videoUrl.value);
});

// v2.1: error muncul -> UI harus terlihat (tombol "Coba Lagi" /
// "Coba di ShortMax" jangan sampai tersembunyi). Sheet episode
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

/* v1.8: tombol fallback NunoDrama -> ShortMax langsung (di bawah pesan error). */
.fallback-btn {
  margin-top: var(--space-md);
  padding: var(--space-sm) var(--space-lg);
  border-radius: var(--radius-md);
  border: 1px solid var(--text-secondary);
  background: transparent;
  color: var(--text-primary);
  font-size: var(--font-size-base);
  font-weight: 600;
  cursor: pointer;
}

/* v2.2: tombol pemutar resmi NunoDrama — aksen oranye seperti tombol utama. */
.fallback-btn.nuno-btn {
  border-color: #f6610f;
  background: #f6610f;
  color: #fff;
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
</style>

<!-- v2.0: feed mode menyembunyikan navbar bawah (TikTok: layar penuh
     tanpa tab bar). Class body dipasang/dilepas di onMounted/onUnmounted.
     Blok ini TIDAK scoped supaya mencapai komponen Navbar di App.vue. -->
<style>
body.feed-mode .navbar {
  display: none !important;
}
</style>




