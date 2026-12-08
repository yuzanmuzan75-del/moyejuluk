<template>
  <div class="reader-page">
    <!-- Header -->
    <header class="reader-header" :class="{ hidden: !showUI }">
      <button class="back-btn" @click="$router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="15 18 9 12 15 6"/>
        </svg>
      </button>
      <div class="header-info">
        <h1>{{ chapterTitle || 'Membaca' }}</h1>
        <p v-if="currentPage">{{ currentPage }} / {{ images.length }}</p>
      </div>
    </header>

    <!-- Loading -->
    <Loading v-if="loading" />
    <ErrorState v-else-if="error" :message="error" @retry="loadChapter" />

    <!-- Locked Content -->
    <div v-else-if="isLocked" class="locked-content">
      <div class="lock-icon">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
          <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
        </svg>
      </div>
      <h3>Konten Terkunci</h3>
      <p>Trial gratis kamu sudah habis. Berlangganan untuk melanjutkan membaca.</p>
      <button class="subscribe-btn" @click="showPaywall">
        Berlangganan Rp 10.000/bulan
      </button>
    </div>

    <!-- Reader -->
    <!-- v1.5c: geser untuk pindah chapter — HANYA di ujung scroll, supaya
         geser biasa tetap scroll halaman seperti biasa (lihat onTouchEnd).
         Atas di ujung bawah = chapter berikut; bawah di ujung atas = kembali. -->
    <div
      v-else
      class="reader-content"
      @click="toggleUI"
      @touchstart="onTouchStart"
      @touchend="onTouchEnd"
    >
      <p class="swipe-hint swipe-hint-top">Geser ke bawah di awal chapter untuk kembali ke chapter sebelumnya</p>
      <div class="images-container">
        <img
          v-for="(img, index) in images"
          :key="index"
          :src="img.url || img.image || img"
          :alt="`Page ${index + 1}`"
          class="comic-page"
          loading="lazy"
          referrerpolicy="no-referrer"
          @load="onImageLoad(index)"
        />
      </div>
      <p class="swipe-hint swipe-hint-bottom">Geser ke atas di akhir chapter untuk lanjut ke chapter berikutnya</p>
    </div>

    <!-- Toast pindah chapter / mentok -->
    <div v-if="swipeToast" class="swipe-toast">{{ swipeToast }}</div>

    <!-- Footer Navigation -->
    <footer class="reader-footer" :class="{ hidden: !showUI }">
      <button 
        class="nav-btn" 
        :disabled="!prevChapter"
        @click="goToChapter(prevChapter)"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="15 18 9 12 15 6"/>
        </svg>
        Prev
      </button>
      <span class="chapter-indicator">{{ chapterTitle }}</span>
      <button 
        class="nav-btn" 
        :disabled="!nextChapter"
        @click="goToChapter(nextChapter)"
      >
        Next
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="9 18 15 12 9 6"/>
        </svg>
      </button>
    </footer>
  </div>
</template>

<script setup>
import { ref, onMounted, computed, inject } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { komik } from '../api';
import Loading from '../components/Loading.vue';
import ErrorState from '../components/ErrorState.vue';
import { useSubscription } from '../composables/useSubscription';

const props = defineProps({
  id: String,
  chapter: String,
});

const route = useRoute();
const router = useRouter();

// Subscription check
const { canReadKomik, incrementKomikTrial, isSubscribed } = useSubscription();
const showPaywallFn = inject('showPaywall', () => {});
const isLocked = ref(false);
const trialCounted = ref(false);

const showPaywall = () => {
  showPaywallFn();
};

const mangaId = props.id || route.params.id;
const chapterId = ref(props.chapter || route.params.chapter);
const komikSource = route.query.s || 'komikku';

const images = ref([]);
const chapterTitle = ref('');
const chapters = ref([]);
const loading = ref(true);
const error = ref('');
const showUI = ref(true);
const currentPage = ref(1);

// v1.5c: navigasi geser antar chapter (konsisten dengan drama/anime:
// geser ATAS = maju, geser BAWAH = mundur). Pembaca komik adalah scroll
// vertikal kontinyu — jadi geser biasa HARUS tetap scroll. Pindah chapter
// hanya terpicu saat halaman sudah mentok di ujung scroll: geser ke atas
// saat sudah di ujung bawah -> chapter berikut; geser ke bawah saat sudah
// di ujung atas -> chapter sebelumnya. Di luar ujung, geser = scroll biasa.
const touchStartX = ref(0);
const touchStartY = ref(0);
const swipeToast = ref('');
let swipeToastTimer = null;
const showSwipeToast = (msg) => {
  swipeToast.value = msg;
  if (swipeToastTimer) clearTimeout(swipeToastTimer);
  swipeToastTimer = setTimeout(() => { swipeToast.value = ''; }, 1800);
};
const onTouchStart = (e) => {
  const t = e.changedTouches?.[0] || e.touches?.[0];
  if (!t) return;
  touchStartX.value = t.clientX;
  touchStartY.value = t.clientY;
};
const isAtTop = () => window.scrollY <= 8;
const isAtBottom = () => {
  const doc = document.documentElement;
  const full = Math.max(doc.scrollHeight, document.body?.scrollHeight || 0);
  return window.innerHeight + window.scrollY >= full - 24;
};
const onTouchEnd = (e) => {
  const t = e.changedTouches?.[0];
  if (!t) return;
  const dx = t.clientX - touchStartX.value;
  const dy = t.clientY - touchStartY.value;
  // Ambang sama seperti pemutar drama/anime (60px, vertikal dominan).
  if (Math.abs(dy) < 60 || Math.abs(dy) < Math.abs(dx) * 1.5) return;
  if (dy < 0) {
    // Geser ke ATAS = chapter berikut — hanya bila sudah di ujung bawah.
    if (!isAtBottom()) return;
    if (chapters.value.length === 0) { showSwipeToast('Daftar chapter belum dimuat'); return; }
    if (nextChapter.value) goToChapter(nextChapter.value);
    else showSwipeToast('Sudah chapter terakhir');
  } else {
    // Geser ke BAWAH = chapter sebelumnya — hanya bila sudah di ujung atas.
    if (!isAtTop()) return;
    if (chapters.value.length === 0) { showSwipeToast('Daftar chapter belum dimuat'); return; }
    if (prevChapter.value) goToChapter(prevChapter.value);
    else showSwipeToast('Sudah chapter pertama');
  }
};

const currentChapterIndex = computed(() => {
  return chapters.value.findIndex(ch =>
    String(ch.slug || ch.chapter_id) === String(chapterId.value)
  );
});

const prevChapter = computed(() => {
  const idx = currentChapterIndex.value;
  return idx < chapters.value.length - 1 ? chapters.value[idx + 1] : null;
});

const nextChapter = computed(() => {
  const idx = currentChapterIndex.value;
  return idx > 0 ? chapters.value[idx - 1] : null;
});

const toggleUI = () => {
  showUI.value = !showUI.value;
};

const onImageLoad = (index) => {
  // Update current page based on scroll position (simplified)
  currentPage.value = index + 1;
};

const goToChapter = (ch) => {
  if (!ch) return;
  const id = ch.slug || ch.chapter_id;
  chapterId.value = id;
  currentPage.value = 1;
  // Chapter baru selalu mulai dari atas halaman.
  try { window.scrollTo(0, 0); } catch { /* abaikan */ }
  router.replace({ path: `/read/${mangaId}/${encodeURIComponent(id)}`, query: { s: komikSource } });
  loadChapter();
};

const loadChapter = async () => {
  loading.value = true;
  error.value = '';
  images.value = [];
  isLocked.value = false;

  // Check subscription before loading
  if (!canReadKomik.value) {
    isLocked.value = true;
    loading.value = false;
    return;
  }

  try {
    // Get chapter images (Komikku)
    const imgs = await komik.getImages(komikSource, chapterId.value);
    images.value = Array.isArray(imgs) ? imgs.map((u) => ({ url: u })) : [];

    // Chapter title from the slug
    chapterTitle.value = decodeURIComponent(chapterId.value).replace(/-/g, ' ');

    // Get chapter list for navigation (may fail when opened directly from
    // "Terbaru" — then prev/next is simply hidden)
    if (chapters.value.length === 0) {
      try {
        chapters.value = await komik.chapters(komikSource, mangaId);
      } catch (e) {
        chapters.value = [];
      }
    }

    // Increment trial count on successful load
    if (!isSubscribed.value && !trialCounted.value && images.value.length > 0) {
      await incrementKomikTrial();
      trialCounted.value = true;
    }
    
  } catch (e) {
    error.value = 'Gagal memuat chapter.';
    console.error(e);
  } finally {
    loading.value = false;
  }
};

onMounted(loadChapter);
</script>

<style scoped>
.reader-page {
  min-height: 100vh;
  background: #000;
}

.reader-header {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  gap: var(--space-md);
  padding: var(--space-md);
  padding-top: calc(var(--space-md) + env(safe-area-inset-top, 0));
  background: rgba(0, 0, 0, 0.9);
  z-index: 100;
  transition: transform 0.3s ease;
}

.reader-header.hidden {
  transform: translateY(-100%);
}

.back-btn {
  color: white;
  padding: var(--space-xs);
}

.header-info {
  flex: 1;
}

.header-info h1 {
  font-size: var(--font-size-base);
  font-weight: 500;
  color: white;
}

.header-info p {
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
}

.reader-content {
  min-height: 100vh;
  padding-top: 60px;
  padding-bottom: 60px;
}

.images-container {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.swipe-hint {
  text-align: center;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  padding: var(--space-md);
}

.swipe-toast {
  position: fixed;
  left: 50%;
  bottom: 90px;
  transform: translateX(-50%);
  background: rgba(0, 0, 0, 0.85);
  color: #fff;
  padding: var(--space-sm) var(--space-md);
  border-radius: 999px;
  font-size: var(--font-size-sm);
  white-space: nowrap;
  z-index: 200;
}

.comic-page {
  width: 100%;
  max-width: 800px;
  height: auto;
  display: block;
}

.reader-footer {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-md);
  padding-bottom: calc(var(--space-md) + env(safe-area-inset-bottom, 0));
  background: rgba(0, 0, 0, 0.9);
  z-index: 100;
  transition: transform 0.3s ease;
}

.reader-footer.hidden {
  transform: translateY(100%);
}

.nav-btn {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  color: white;
  font-size: var(--font-size-sm);
  padding: var(--space-sm) var(--space-md);
  background: var(--bg-card);
  border-radius: var(--radius-sm);
}

.nav-btn:disabled {
  opacity: 0.3;
  pointer-events: none;
}

.chapter-indicator {
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
  max-width: 150px;
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Locked Content */
.locked-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: var(--space-xl);
  min-height: 60vh;
  color: var(--text-primary);
  background: var(--bg-primary);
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



