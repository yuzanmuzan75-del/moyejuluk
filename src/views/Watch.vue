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
      <ErrorState v-else-if="error" :message="error" @retry="loadVideo" />
      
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
        :src="videoUrl"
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

    <!-- Resolution Selector (for anime) -->
    <section class="reso-section" v-if="source === 'anime'">
      <h3>Kualitas</h3>
      <div class="reso-tabs">
        <button
          v-for="r in resolutions"
          :key="r"
          class="reso-btn"
          :class="{ active: resolution === r }"
          @click="resolution = r; loadVideo()"
        >
          {{ r }}
        </button>
      </div>
    </section>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch, inject } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  dramabox, shortmax, melolo, flickreels, netshort, radreel, meloshort, anime,
  goodshort, flickreelsWeb, shortmaxWeb, reelshortWeb, freereels,
  apishort, dramabosLive, dramaapi,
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
const resolution = ref('480p');
const resolutions = ['360p', '480p', '720p', '1080p'];
const autoplayEnabled = ref(true); // Default ON
const subtitleBlobUrl = ref('');
const subtitleRawUrl = ref('');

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
  error.value = 'Gagal memuat video. Format tidak didukung.';
};

const loadVideo = async () => {
  loading.value = true;
  error.value = '';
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
        
      case 'melolo':
        // Melolo: need to get video ID from detail first
        res = await melolo.detail(id.value);
        const meloloData = res?.data || res;
        title.value = meloloData?.name || '';
        const meloloVideos = meloloData?.videos || [];
        // Generate chapters for episode selector  
        chapters.value = meloloVideos.map(v => ({
          id: v.vid,
          chapterIndex: v.episode - 1,
          episode: v.episode
        }));
        totalEpisodes.value = meloloVideos.length;
        // Find video by episode number (1-based)
        const targetVideo = meloloVideos.find(v => v.episode === epNumber);
        if (targetVideo) {
          res = await melolo.video(targetVideo.vid);
          videoData = res?.data || res;
          videoUrl.value = videoData?.url || videoData?.playUrl || videoData?.videoUrl || '';
        }
        break;
        
      case 'radreel':
        // Get episodes list first
        try {
          const epRes = await radreel.episodes(id.value);
          const radreelEps = epRes?.data || [];
          chapters.value = radreelEps.map((ep, idx) => ({
            chapterIndex: ep.seq ?? idx,
            title: ep.title
          }));
          totalEpisodes.value = radreelEps.length;
        } catch (e) {}
        // Play video - seq is 0-indexed
        res = await radreel.play(id.value, epIndex);
        videoData = res?.data || res;
        videoUrl.value = videoData?.videoUrl || videoData?.playUrl || videoData?.url || '';
        title.value = videoData?.title || '';
        break;
        
      case 'meloshort':
        // Get detail for chapters - data IS the chapters array
        try {
          const detailRes = await meloshort.detail(id.value);
          // MeloShort detail returns data as array of chapters directly
          const meloshortChapters = Array.isArray(detailRes?.data) ? detailRes.data : [];
          chapters.value = meloshortChapters.map((ch, idx) => ({
            id: ch.chapter_id,
            chapterIndex: ch.chapter_index - 1 // Convert to 0-based
          }));
          totalEpisodes.value = meloshortChapters.length;
          // Get title from first chapter or play response
        } catch (e) {
          console.log('MeloShort detail error:', e);
        }
        // Play - epNumber is 1-based (matches chapter_index)
        res = await meloshort.play(id.value, epNumber);
        videoData = res?.data || res;
        title.value = videoData?.drama_title || '';
        // Use full_play_url which is the complete URL
        videoUrl.value = videoData?.full_play_url || videoData?.play_url_720p || 
                         videoData?.play_url || '';
        break;
        
      case 'netshort':
        res = await netshort.watch(id.value, epNumber);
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

      case 'shortmax': {
        const det = await shortmaxWeb.detail(id.value);
        title.value = det?.shortPlayName || '';
        const eps = det?.episodeList || [];
        chapters.value = eps.map((e) => ({ chapterIndex: e.episodeNum - 1, title: `Episode ${e.episodeNum}`, locked: !e.encryptedVideoUrl }));
        totalEpisodes.value = eps.length;
        const ep = eps[epIndex];
        if (!ep) { error.value = 'Episode tidak ditemukan'; break; }
        videoUrl.value = shortmaxWeb.videoUrlFromEpisode(ep);
        if (!videoUrl.value) { error.value = `Episode ${epNumber} terkunci di server ShortMax (berbayar). Gratis episode 1–${det.lockBegin || '?'}.`; break; }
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

      case 'apishort': {
        const det = await apishort.detail(id.value);
        title.value = det?.title || '';
        const eps = await apishort.episodes(id.value);
        chapters.value = eps.map((e, i) => ({ chapterIndex: i, title: `Episode ${e.episode}` }));
        totalEpisodes.value = eps.length;
        const ep = eps[epIndex];
        if (!ep?.videoUrl) { error.value = 'Video episode ini tidak tersedia.'; break; }
        videoUrl.value = ep.videoUrl;
        break;
      }

      case 'dramabos': {
        const det = await dramabosLive.detail(id.value);
        title.value = det?.title || '';
        const eps = await dramabosLive.episodes(id.value);
        chapters.value = eps.map((e, i) => ({ chapterIndex: i, title: `Episode ${e.episode}` }));
        totalEpisodes.value = eps.length;
        let url = eps[epIndex]?.videoUrl || '';
        if (!url) url = await dramabosLive.play(id.value);
        if (!url) { error.value = 'Video episode ini tidak tersedia.'; break; }
        videoUrl.value = url;
        break;
      }

      case 'dramaapi': {
        const det = await dramaapi.detail(id.value);
        title.value = det?.title || '';
        const eps = await dramaapi.episodes(id.value);
        chapters.value = eps.map((e, i) => ({ chapterIndex: i, title: `Episode ${e.episode}` }));
        totalEpisodes.value = eps.length;
        const p = await dramaapi.play(id.value, epNumber);
        if (!p.streamUrl) { error.value = 'Video episode ini tidak tersedia.'; break; }
        videoUrl.value = p.streamUrl;
        if (p.subtitleUrl) await loadSubtitle(p.subtitleUrl);
        break;
      }

      case 'anime':
        // Sansekai getvideo API - episodeParam is the chapter.url
        res = await anime.getVideo(episodeParam.value, resolution.value);
        // Response is array, get first item
        const animeData = Array.isArray(res?.data) ? res.data[0] : (res?.data || res);
        videoUrl.value = animeData?.stream || animeData?.url || animeData?.videoUrl || '';
        // Try different resolutions if stream is empty
        if (!videoUrl.value && resolution.value !== '720p') {
          const res720 = await anime.getVideo(episodeParam.value, '720p');
          const data720 = Array.isArray(res720?.data) ? res720.data[0] : res720?.data;
          videoUrl.value = data720?.stream || data720?.url || '';
        }
        break;
        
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
  }
};

onMounted(loadVideo);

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



