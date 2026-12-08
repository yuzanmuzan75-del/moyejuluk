<template>
  <div class="watch-page">
    <!-- Header -->
    <header class="watch-header">
      <button class="back-btn" @click="$router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="15 18 9 12 15 6"/>
        </svg>
      </button>
      <h1>{{ title || 'Sedang Memutar' }}</h1>
    </header>

    <!-- Video Player -->
    <!-- v1.5: geser vertikal di area video = ganti episode (↑ berikutnya,
         ↓ sebelumnya, seperti aplikasi drama pendek). Hanya aktif di area
         video; touch-action pan-x supaya swipe vertikal tidak di-scroll
         halaman. Tombol Sebelumnya/Berikutnya di bawah sebagai cadangan. -->
    <div
      class="player-container"
      @touchstart.passive="onTouchStart"
      @touchend.passive="onTouchEnd"
    >
      <Loading v-if="loading" />
      <!-- v1.8: kalau NunoDrama gagal, tawarkan coba judul yang sama
           langsung di ShortMax (BookID = shortPlayId, sumber yang sama). -->
      <template v-else-if="error">
        <ErrorState :message="error" @retry="loadVideo" />
        <button v-if="source === 'nunodrama'" class="fallback-btn" @click="tryShortMaxDirect">Coba di ShortMax</button>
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
      >
        <track v-if="subtitleBlobUrl" kind="subtitles" label="Indonesia" srclang="id" :src="subtitleBlobUrl" default />
      </video>
      <div v-else class="no-video">
        <p>Video tidak tersedia</p>
        <p class="hint">Pastikan episode sudah tersedia</p>
      </div>

      <!-- v1.5: toast saat swipe mentok / pindah episode -->
      <div v-if="swipeToast" class="swipe-toast">{{ swipeToast }}</div>
    </div>

    <!-- Video Info -->
    <div class="video-info" v-if="!loading">
      <div class="video-info-row">
        <div>
          <h2 class="video-title">{{ title }}</h2>
          <p class="video-meta" v-if="currentEpisode">Episode {{ currentEpisode }} / {{ totalEpisodes }}</p>
        </div>
        <button class="autoplay-toggle" :class="{ active: autoplayEnabled }" @click="toggleAutoplay">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
            <path v-if="autoplayEnabled" d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 14.5v-9l6 4.5-6 4.5z"/>
            <path v-else d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 14H9V8h2v8zm4 0h-2V8h2v8z"/>
          </svg>
          {{ autoplayEnabled ? 'Auto ON' : 'Auto OFF' }}
        </button>
      </div>
      <!-- v1.5: navigasi episode tanpa kembali ke daftar -->
      <div class="swipe-nav-row" v-if="chapters.length > 1">
        <button class="swipe-nav-btn" :disabled="!hasPrevChapter" @click="goEpisode(-1)">‹ Sebelumnya</button>
        <span class="swipe-hint">Geser ↑ ep berikut • ↓ ep sebelum</span>
        <button class="swipe-nav-btn" :disabled="!hasNextChapter" @click="goEpisode(1)">Berikutnya ›</button>
      </div>
    </div>

    <!-- Episode Selector -->
    <section class="episode-section" v-if="chapters.length > 1">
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
} from '../api';
import Loading from '../components/Loading.vue';
import ErrorState from '../components/ErrorState.vue';
import { useSubscription } from '../composables/useSubscription';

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
const episodeParam = ref(route.params.episode || '0'); // 0-based for DramaBox

const videoRef = ref(null);
const videoUrl = ref('');
const title = ref('');
const currentEpisode = ref('');
const currentChapterIndex = ref(0);
const chapters = ref([]);
const totalEpisodes = ref(0);
const loading = ref(true);
const error = ref('');
const autoplayEnabled = ref(true); // Default ON
const subtitleBlobUrl = ref('');
const subtitleRawUrl = ref('');

// v1.9: NunoDrama/ShortMax HLS diputar lewat hls.js (MSE), BUKAN <video>
// native. Bukti v1.8 gagal di HP (screenshot user 2026-12-08 23:36 WIB):
// blob URL playlist m3u8 ke <video> native -> "Gagal memuat video.
// Format tidak didukung." — WebView Android tidak bisa menebak HLS dari
// blob URL (tanpa ekstensi .m3u8 / MIME salah). hls.js mem-parsing
// manifest sendiri dan memutar lewat Media Source Extensions; manifest
// blob (segmen sudah absolut, 200 tanpa Referer — terverifikasi v1.8)
// dimuat lewat XHR hls.js. hls.js di-vendor ke public/hls.min.js (UMD,
// window.Hls, v1.7.4) supaya tidak bergantung CDN dan tidak mengubah
// package-lock (workflow memakai npm ci).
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
  const hls = new HlsLib();
  hlsInstance = hls;
  let retried = false;
  hls.on(HlsLib.Events.MANIFEST_PARSED, () => {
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

// v1.5: ganti episode dengan swipe vertikal di area video.
// Konvensi aplikasi drama pendek: geser ke ATAS = episode berikutnya,
// geser ke BAWAH = episode sebelumnya. Ambang 60px dan harus dominan
// vertikal (|dy| > 1.5 * |dx|) supaya tidak bentrok dengan geser
// horizontal (mis. seek bar) atau scroll halaman.
const touchStartX = ref(0);
const touchStartY = ref(0);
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
const goEpisode = (dir) => {
  if (!chapters.value.length) return;
  const target = chapters.value[chapterPos() + dir];
  if (!target) {
    showSwipeToast(dir > 0 ? 'Sudah episode terakhir' : 'Sudah episode pertama');
    return;
  }
  const targetIdx = chapters.value.indexOf(target);
  showSwipeToast(dir > 0 ? `Episode ${(target.chapterIndex ?? targetIdx) + 1}` : `Episode ${(target.chapterIndex ?? targetIdx) + 1}`);
  selectChapter(target, targetIdx);
};
const onTouchStart = (e) => {
  if (!videoUrl.value) return;
  const t = e.changedTouches?.[0];
  if (!t) return;
  touchStartX.value = t.clientX;
  touchStartY.value = t.clientY;
};
const onTouchEnd = (e) => {
  if (!videoUrl.value) return;
  const t = e.changedTouches?.[0];
  if (!t) return;
  const dx = t.clientX - touchStartX.value;
  const dy = t.clientY - touchStartY.value;
  if (Math.abs(dy) < 60 || Math.abs(dy) < Math.abs(dx) * 1.5) return;
  if (dy < 0) goEpisode(1); // geser ke atas = episode berikutnya
  else goEpisode(-1); // geser ke bawah = episode sebelumnya
};

const onVideoEnded = () => {
  if (!autoplayEnabled.value) return;
  
  const currentIdx = currentChapterIndex.value;
  const nextIdx = currentIdx + 1;
  
  if (nextIdx < chapters.value.length) {
    const nextChapter = chapters.value[nextIdx];
    selectChapter(nextChapter, nextIdx);
  }
};

const selectChapter = (ch, idx) => {
  const chapterIndex = ch.chapterIndex ?? idx;
  currentChapterIndex.value = chapterIndex;
  currentEpisode.value = String(chapterIndex + 1);
  trialCounted.value = false; // Reset so new episode counts as new trial
  router.replace(`/watch/${source.value}/${id.value}/${chapterIndex}`);
  loadVideo();
};

const selectEpisode = (ep) => {
  currentEpisode.value = String(ep);
  trialCounted.value = false; // Reset so new episode counts as new trial
  router.replace(`/watch/${source.value}/${id.value}/${ep}`);
  loadVideo();
};

const onVideoError = () => {
  if (useHls.value) return; // mode HLS: error ditangani handler hls.js
  error.value = 'Gagal memuat video. Format tidak didukung.';
};

// v1.8: NunoDrama gagal -> coba judul yang sama langsung di ShortMax
// (BookID = shortPlayId; rute ulang memuat ulang video lewat jalur
// ShortMax yang sama — blob playlist v1.8 + hls.js v1.9 — jadi kalau
// NunoDrama gagal, tombol ini memutar lewat jalur yang sudah diperbaiki,
// bukan mengulang cara yang sama persis).
const tryShortMaxDirect = () => {
  router.replace(`/watch/shortmax/${id.value}/${episodeParam.value}`);
  loadVideo();
};

const loadVideo = async () => {
  loading.value = true;
  error.value = '';
  // v1.9: hancurkan instance hls.js sebelumnya sebelum ganti video.
  destroyHls();
  useHls.value = false;
  // v1.8: bebaskan blob URL playlist sebelumnya (ShortMax/NunoDrama).
  if (videoUrl.value && videoUrl.value.startsWith('blob:')) URL.revokeObjectURL(videoUrl.value);
  videoUrl.value = '';
  subtitleBlobUrl.value = '';
  isLocked.value = false;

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
    let res, videoData, chapterRes;
    
    switch (source.value) {
      case 'dramabox':
        // Get drama info first
        res = await dramabox.detail(id.value);
        const dramaData = res?.data || res;
        title.value = dramaData?.bookName || dramaData?.name || '';
        totalEpisodes.value = dramaData?.chapterCount || 0;
        
        // Get chapters list
        try {
          chapterRes = await dramabox.chapters(id.value);
          chapters.value = chapterRes?.data?.chapterList || chapterRes?.data?.chapters || [];
        } catch (e) {
          // Generate chapters if API fails
          chapters.value = Array.from({ length: totalEpisodes.value }, (_, i) => ({ chapterIndex: i }));
        }
        
        // Get video URL using 0-based index
        res = await dramabox.watch(id.value, epIndex);
        videoData = res?.data || res;
        videoUrl.value = videoData?.playUrl || videoData?.videoUrl || videoData?.url || '';
        break;
        
      case 'goodshort': {
        const det = await goodshort.detail(id.value);
        title.value = det?.bookName || det?.name || '';
        const recs = await goodshort.chaptersAll(id.value);
        totalEpisodes.value = recs.length;
        chapters.value = recs.map((r, i) => ({ chapterIndex: i, title: r.chapterName || `Episode ${i + 1}`, locked: !r.m3u8Path }));
        const rec = recs[epIndex];
        if (!rec) { error.value = 'Episode tidak ditemukan'; break; }
        if (!rec.m3u8Path) { error.value = `Episode ${epNumber} terkunci di server GoodShort (berbayar). Gratis hanya episode awal.`; break; }
        videoUrl.value = rec.m3u8Path;
        break;
      }

      case 'flickreels': {
        const det = await flickreelsWeb.detail(id.value);
        title.value = det?.title || '';
        const eps = det?.episodes || [];
        chapters.value = eps.map((e, i) => ({ chapterIndex: i, title: e.title, locked: e.locked }));
        totalEpisodes.value = eps.length;
        if (eps[epIndex]?.locked) { error.value = `Episode ${epNumber} terkunci di server FlickReels (berbayar).`; break; }
        videoUrl.value = await flickreelsWeb.stream(id.value, epNumber);
        break;
      }

      // v1.6: NunoDrama = ShortMax (BookID = shortPlayId) — logika sama.
      // v1.8: playlist ShortMax digate Referer Akamai (403 tanpa Referer
      // shorttv.live) — <video> native tidak bisa mengirimnya, jadi
      // ambil playlist via CapacitorHttp + blob URL (videoBlobUrl).
      // Segmen .ts tidak digate, pemutar native bisa mengambilnya.
      // v1.9: blob playlist ke <video> native TETAP gagal di HP
      // ("Format tidak didukung" — screenshot user 23:36 WIB), jadi
      // video HLS ini diputar lewat hls.js (useHls, lihat initHls).
      case 'nunodrama':
      case 'shortmax': {
        const det = await shortmaxWeb.detail(id.value);
        title.value = det?.shortPlayName || '';
        const eps = det?.episodeList || [];
        chapters.value = eps.map((e) => ({ chapterIndex: e.episodeNum - 1, title: `Episode ${e.episodeNum}`, locked: !e.encryptedVideoUrl }));
        totalEpisodes.value = eps.length;
        const ep = eps[epIndex];
        if (!ep) { error.value = 'Episode tidak ditemukan'; break; }
        const rawUrl = shortmaxWeb.videoUrlFromEpisode(ep);
        if (!rawUrl) { error.value = `Episode ${epNumber} terkunci di server ShortMax (berbayar). Gratis episode 1–${det.lockBegin || '?'}.`; break; }
        videoUrl.value = await shortmaxWeb.videoBlobUrl(rawUrl);
        useHls.value = true;
        break;
      }

      case 'reelshort': {
        const found = await reelshortWeb.search(id.value);
        const hit = found.find((x) => x.slug === id.value) || found[0];
        if (!hit) { error.value = 'Drama ReelShort tidak ditemukan'; break; }
        title.value = hit.title || '';
        const { bookId: bid, episodes: eps } = await reelshortWeb.episodes(hit.slug, hit.bookId);
        chapters.value = eps.map((e, i) => ({ chapterIndex: i, chapterId: e.chapterId, episode: e.episode }));
        totalEpisodes.value = eps.length;
        const ep = eps[epIndex];
        if (!ep) { error.value = 'Episode tidak ditemukan'; break; }
        videoUrl.value = await reelshortWeb.video(hit.slug, bid, ep.episode, ep.chapterId);
        break;
      }

      case 'freereels': {
        const det = await freereels.detail(id.value);
        title.value = det?.title || '';
        const eps = det?.episodes || [];
        chapters.value = eps.map((e, i) => ({ chapterIndex: i, title: e.title }));
        totalEpisodes.value = eps.length;
        const ep = eps[epIndex];
        if (!ep?.videoUrl) { error.value = 'Video episode ini tidak tersedia (mungkin terkunci).'; break; }
        videoUrl.value = ep.videoUrl;
        if (det.subtitleUrl) await loadSubtitle(det.subtitleUrl);
        break;
      }

      default:
        error.value = 'Sumber tidak didukung';
    }
    
    if (!videoUrl.value) {
      error.value = 'Video URL tidak ditemukan';
    } else if (source.value !== 'anime' && !isSubscribed.value && !trialCounted.value) {
      // Increment trial count on successful video load
      await incrementDramaTrial();
      trialCounted.value = true;
    }
    
  } catch (e) {
    error.value = 'Gagal memuat video. ' + (e.message || '');
    console.error(e);
  } finally {
    loading.value = false;
    // v1.9: HLS (NunoDrama/ShortMax) diputar lewat hls.js setelah
    // <video> ter-render; sumber lain tetap <video> native.
    if (useHls.value && videoUrl.value && !error.value) {
      await nextTick();
      initHls();
    }
  }
};

onMounted(loadVideo);

onUnmounted(() => {
  destroyHls();
  if (videoUrl.value && videoUrl.value.startsWith('blob:')) URL.revokeObjectURL(videoUrl.value);
});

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

.watch-header {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  padding: var(--space-md);
  padding-top: calc(var(--space-md) + env(safe-area-inset-top, 0));
  background: var(--bg-primary);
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

/* v1.5: toast kecil di atas video saat pindah/mentok episode */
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

.video-info {
  padding: var(--space-md);
  background: var(--bg-primary);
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

.episode-section,
.reso-section {
  padding: var(--space-md);
  background: var(--bg-primary);
}

.episode-section h3,
.reso-section h3 {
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

.reso-tabs {
  display: flex;
  gap: var(--space-sm);
}

.reso-btn {
  padding: var(--space-sm) var(--space-md);
  background: var(--bg-card);
  border-radius: var(--radius-sm);
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
}

.reso-btn.active {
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






