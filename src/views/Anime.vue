<template>
  <div class="anime page">
    <header class="page-header">
      <h1>Anime</h1>
    </header>

    <!-- Source Tabs -->
    <div class="tabs source-tabs">
      <button
        v-for="src in sources"
        :key="src.id"
        class="tab-btn"
        :class="{ active: activeSource === src.id }"
        @click="switchSource(src.id)"
      >
        {{ src.label }}
      </button>
    </div>

    <!-- Tabs -->
    <div class="tabs">
      <button 
        v-for="tab in tabs" 
        :key="tab.id"
        class="tab-btn"
        :class="{ active: activeTab === tab.id }"
        @click="switchTab(tab.id)"
      >
        {{ tab.label }}
      </button>
    </div>

    <!-- Genre picker (Otakudesu + Anichin) -->
    <div v-if="activeTab === 'genre'" class="genre-row">
      <select v-model="genreSlug" @change="loadData" class="genre-select">
        <option value="">Pilih Genre...</option>
        <option v-for="g in genreOptions" :key="g.slug" :value="g.slug">{{ g.name || g.title }}</option>
      </select>
    </div>

    <!-- Content -->
    <div class="content-container">
      <Loading v-if="loading" text="Memuat anime..." />
      <div v-else-if="error" class="error-box">
        <ErrorState :message="error" @retry="loadData" />
        <p class="fallback-note">Sumber {{ sourceLabel }} sedang error. Coba sumber lain:</p>
        <div class="fallback-btns">
          <button
            v-for="src in sources.filter((s) => s.id !== activeSource)"
            :key="src.id"
            class="fallback-btn"
            @click="switchSource(src.id)"
          >
            Coba {{ src.label }}
          </button>
        </div>
      </div>

      <!-- Anime Grid -->
      <template v-else-if="activeTab !== 'schedule'">
        <p v-if="!loading && !error && items.length > 0" class="count-label">{{ items.length }} judul</p>
        <div class="content-grid">
          <ContentCard
            v-for="item in items"
            :key="item.animeId"
            :to="linkFor(item)"
            :poster="item.poster"
            :title="item.title"
            :episode="getEpisodeText(item)"
            :badge="item.score ? `⭐${item.score}` : item.releaseDay"
            :fetch-referer="activeSource === 'anichin' ? 'https://anichin.moe/' : ''"
          />
        </div>
        
        <!-- Load More -->
        <div v-if="hasMore" class="load-more">
          <button class="load-more-btn" @click="loadMore" :disabled="loadingMore">
            {{ loadingMore ? 'Memuat...' : 'Muat Lebih Banyak' }}
          </button>
        </div>
      </template>

      <!-- Schedule View -->
      <div v-else class="schedule-container">
        <div v-for="day in scheduleData" :key="day.day" class="schedule-day">
          <h3 class="day-title">{{ day.day }}</h3>
          <div class="content-grid">
            <ContentCard
              v-for="item in day.anime_list"
              :key="item.slug"
              :to="`/anime/${encodeURIComponent(item.slug)}`"
              :poster="item.poster"
              :title="item.title"
              :fetch-referer="activeSource === 'anichin' ? 'https://anichin.moe/' : ''"
            />
          </div>
        </div>
      </div>

      <!-- Empty State -->
      <div v-if="!loading && !error && items.length === 0 && activeTab !== 'schedule'" class="empty-state">
        <p>Tidak ada anime ditemukan</p>
        <p class="fallback-note">Coba sumber lain:</p>
        <div class="fallback-btns">
          <button
            v-for="src in sources.filter((s) => s.id !== activeSource)"
            :key="src.id"
            class="fallback-btn"
            @click="switchSource(src.id)"
          >
            Coba {{ src.label }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { anime, oploverz, anichin, prefetchPages } from '../api';
import ContentCard from '../components/ContentCard.vue';
import Loading from '../components/Loading.vue';
import ErrorState from '../components/ErrorState.vue';

// v1.4: 3 sumber anime Jepang/donghua sub Indo, katalog seluas situs aslinya:
// Otakudesu (API: ongoing/tamat/jadwal/genre, semua paginasi),
// Oploverz (API: terbaru + direktori A-Z 450 judul + jadwal),
// Anichin donghua (scrape: terbaru + tamat + genre, semua paginasi).
const sources = [
  { id: 'otakudesu', label: 'Otakudesu' },
  { id: 'oploverz', label: 'Oploverz' },
  { id: 'anichin', label: 'Anichin (Donghua)' },
];
const activeSource = ref('otakudesu');
const sourceLabel = computed(() => (sources.find((s) => s.id === activeSource.value) || {}).label || '');

const tabs = computed(() => {
  if (activeSource.value === 'otakudesu') {
    return [
      { id: 'ongoing', label: 'On Going' },
      { id: 'complete', label: 'Tamat' },
      { id: 'schedule', label: 'Jadwal' },
      { id: 'genre', label: 'Genre' },
    ];
  }
  if (activeSource.value === 'oploverz') {
    return [
      { id: 'latest', label: 'Terbaru' },
      { id: 'directory', label: 'Daftar A-Z' },
      { id: 'schedule', label: 'Jadwal' },
    ];
  }
  return [
    { id: 'latest', label: 'Terbaru' },
    { id: 'complete', label: 'Tamat' },
    { id: 'genre', label: 'Genre' },
  ];
});

const activeTab = ref('ongoing');
const loading = ref(true);
const loadingMore = ref(false);
const error = ref('');
const page = ref(1);
const hasMore = ref(true);
const items = ref([]);
const scheduleData = ref([]);
const genreOptions = ref([]);
const genreSlug = ref('');
// v1.5: Oploverz directory — full list (450 titles) kept here; only
// 30 are shown at a time so poster fetching stays bounded.
const directoryAll = ref([]);
const DIR_PAGE_SIZE = 30;
let dirGen = 0;
// v1.5: the wajik directory endpoint returns title/slug/href ONLY —
// no poster field — so the whole A–Z list rendered black. Fetch each
// visible item's poster via its detail page (cached in api.js), max 6
// parallel, in the background. Stale batches (tab switched) are dropped.
const ensureDirectoryPosters = async (batch) => {
  const gen = dirGen;
  const missing = batch.filter((it) => !it.poster);
  let i = 0;
  const workers = Array.from({ length: 6 }, async () => {
    while (i < missing.length) {
      if (gen !== dirGen) return;
      const it = missing[i++];
      try {
        const p = await oploverz.posterFor(it.animeId || it.slug);
        if (gen !== dirGen) return;
        it.poster = p;
      } catch { /* keep the placeholder */ }
    }
  });
  await Promise.all(workers);
};

const linkFor = (item) => {
  if (item.watchId) return `/watch/anime/${encodeURIComponent(item.watchId)}`;
  return `/anime/${encodeURIComponent(item.animeId)}`;
};

const getEpisodeText = (item) => {
  if (activeSource.value !== 'otakudesu') return item.episodes || '';
  if (activeTab.value === 'ongoing') return `Ep ${item.episodes}`;
  return `${item.episodes} Eps`;
};

const switchSource = (srcId) => {
  activeSource.value = srcId;
  // v1.6: Oploverz 'Terbaru' cuma 5 judul (isi API-nya memang segitu) —
  // default ke 'Daftar A-Z' (450 judul) supaya langsung banyak.
  activeTab.value = srcId === 'otakudesu' ? 'ongoing' : srcId === 'oploverz' ? 'directory' : 'latest';
  genreSlug.value = '';
  page.value = 1;
  loadData();
};

const switchTab = (tabId) => {
  activeTab.value = tabId;
  genreSlug.value = '';
  page.value = 1;
  loadData();
};

async function loadGenreOptions() {
  if (genreOptions.value.length) return;
  try {
    if (activeSource.value === 'otakudesu') {
      const res = await anime.genre();
      genreOptions.value = (res?.data || []).map((g) => ({ slug: g.slug, name: g.name }));
    } else if (activeSource.value === 'anichin') {
      const res = await anichin.genres();
      genreOptions.value = (res?.data || []).map((g) => ({ slug: g.slug, name: g.title }));
    }
  } catch { genreOptions.value = []; }
}

const loadData = async () => {
  loading.value = true;
  error.value = '';
  items.value = [];
  scheduleData.value = [];
  directoryAll.value = [];
  dirGen++; // batalkan batch poster directory yang masih jalan
  hasMore.value = false;

  try {
    if (activeTab.value === 'schedule') {
      const res = activeSource.value === 'oploverz' ? await oploverz.schedule() : await anime.schedule();
      scheduleData.value = res?.data || [];
      return;
    }
    if (activeTab.value === 'genre') {
      await loadGenreOptions();
      if (!genreSlug.value) { loading.value = false; return; }
      if (activeSource.value === 'anichin') {
        // v1.6: genre Anichin 10/halaman — 5 halaman paralel = ~50 judul.
        const r = await prefetchPages((p) => anichin.genreList(genreSlug.value, p), [1, 2, 3, 4, 5]);
        items.value = r.items; page.value = r.lastPage || 1; hasMore.value = r.lastPage >= 5;
      } else {
        const res = await anime.genreList(genreSlug.value, 1);
        items.value = res?.data?.animeList || [];
        // Otakudesu genre API returns one page.
        hasMore.value = false;
      }
      return;
    }
    if (activeSource.value === 'oploverz') {
      if (activeTab.value === 'directory') {
        // v1.6: directory = 450 judul tanpa poster dari API — tampilkan
        // 60 pertama (2 batch), sisanya lewat "Muat Lebih Banyak"; poster
        // tiap batch diambil di background (lihat ensureDirectoryPosters).
        const res = await oploverz.directory();
        directoryAll.value = res?.data?.animeList || [];
        items.value = directoryAll.value.slice(0, DIR_PAGE_SIZE * 2);
        hasMore.value = directoryAll.value.length > items.value.length;
        ensureDirectoryPosters(items.value);
      } else {
        const res = await oploverz.home();
        items.value = res?.data?.animeList || [];
        hasMore.value = false;
      }
      return;
    }
    if (activeSource.value === 'anichin') {
      // v1.6: 5 halaman paralel (~36/hal) = ~170 judul langsung.
      const fn = activeTab.value === 'complete' ? (p) => anichin.complete(p) : (p) => anichin.home(p);
      const r = await prefetchPages(fn, [1, 2, 3, 4, 5]);
      items.value = r.items; page.value = r.lastPage || 1; hasMore.value = r.lastPage >= 5;
      return;
    }
    // Otakudesu — v1.6: 4 halaman paralel (25/hal) = 100 judul langsung.
    {
      const fn = activeTab.value === 'complete' ? (p) => anime.complete(p) : (p) => anime.ongoing(p);
      const r = await prefetchPages(fn, [1, 2, 3, 4]);
      items.value = r.items; page.value = r.lastPage || 1; hasMore.value = r.lastPage >= 4;
    }
  } catch (e) {
    error.value = 'Gagal memuat dari ' + sourceLabel.value + '. Periksa internet, atau coba sumber lain di bawah.';
    console.error('Anime load error:', e);
  } finally {
    loading.value = false;
  }
};

const loadMore = async () => {
  if (loadingMore.value || !hasMore.value) return;
  loadingMore.value = true;
  page.value++;
  try {
    let res;
    let newItems = [];
    if (activeSource.value === 'oploverz' && activeTab.value === 'directory') {
      // v1.5: halaman berikut dari daftar A-Z (30 judul) + poster batch-nya.
      newItems = directoryAll.value.slice(items.value.length, items.value.length + DIR_PAGE_SIZE);
      hasMore.value = items.value.length + newItems.length < directoryAll.value.length;
      ensureDirectoryPosters(newItems);
    } else if (activeSource.value === 'anichin') {
      if (activeTab.value === 'complete') res = await anichin.complete(page.value);
      else if (activeTab.value === 'genre') res = await anichin.genreList(genreSlug.value, page.value);
      else res = await anichin.home(page.value);
      newItems = res?.data?.animeList || [];
      hasMore.value = !!(res?.data?.hasMore);
    } else if (activeSource.value === 'otakudesu') {
      if (activeTab.value === 'complete') res = await anime.complete(page.value);
      else if (activeTab.value === 'genre') res = await anime.genreList(genreSlug.value, page.value);
      else res = await anime.ongoing(page.value);
      newItems = res?.data?.animeList || [];
      hasMore.value = newItems.length >= 10;
    } else {
      hasMore.value = false;
    }
    const seen = new Set(items.value.map((i) => i.animeId));
    for (const it of newItems) {
      if (!seen.has(it.animeId)) { seen.add(it.animeId); items.value.push(it); }
    }
    if (newItems.length === 0) hasMore.value = false;
  } catch (e) {
    page.value--;
    console.error('Load more error:', e);
  } finally {
    loadingMore.value = false;
  }
};

onMounted(() => {
  loadData();
});
</script>

<style scoped>
.page-header {
  padding: var(--space-lg) var(--space-md);
  padding-top: calc(var(--space-lg) + env(safe-area-inset-top, 0));
}

.page-header h1 {
  font-size: var(--font-size-xl);
  font-weight: 600;
}

.tabs {
  display: flex;
  gap: var(--space-sm);
  padding: 0 var(--space-md);
  margin-bottom: var(--space-lg);
  overflow-x: auto;
  scrollbar-width: none;
}

.tabs::-webkit-scrollbar {
  display: none;
}

.tab-btn {
  flex-shrink: 0;
  padding: var(--space-sm) var(--space-md);
  background: var(--bg-card);
  border-radius: var(--radius-md);
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
  font-weight: 500;
  transition: all var(--transition-fast);
}

.tab-btn.active {
  background: var(--accent);
  color: white;
}

.genre-row {
  padding: 0 var(--space-md);
  margin-bottom: var(--space-lg);
}

.genre-select {
  width: 100%;
  padding: var(--space-sm) var(--space-md);
  background: var(--bg-card);
  color: var(--text-primary);
  border: 1px solid var(--bg-card);
  border-radius: var(--radius-md);
  font-size: var(--font-size-sm);
}

.count-label {
  padding: 0 var(--space-md); margin-bottom: var(--space-sm);
  font-size: var(--font-size-xs); color: var(--text-secondary);
}

.content-container {
  padding: 0 var(--space-md);
  padding-bottom: calc(var(--navbar-height) + var(--space-xl));
}

.content-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  gap: var(--space-md);
}

.schedule-container {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
}

.schedule-day {
  margin-bottom: var(--space-md);
}

.day-title {
  font-size: var(--font-size-base);
  font-weight: 600;
  margin-bottom: var(--space-sm);
  color: var(--accent);
}

.empty-state {
  text-align: center;
  padding: var(--space-xl);
  color: var(--text-secondary);
}

.load-more {
  padding: var(--space-lg) 0;
  text-align: center;
}

.load-more-btn {
  background: var(--bg-card);
  color: var(--text-primary);
  padding: var(--space-md) var(--space-xl);
  border-radius: var(--radius-md);
  font-weight: 500;
  transition: all var(--transition-fast);
}

.load-more-btn:hover:not(:disabled) {
  background: var(--accent);
  color: white;
}

.load-more-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.error-box {
  text-align: center;
}

.fallback-note {
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
  margin: var(--space-md) 0 var(--space-sm);
}

.fallback-btns {
  display: flex;
  gap: var(--space-sm);
  justify-content: center;
  flex-wrap: wrap;
  padding-bottom: var(--space-md);
}

.fallback-btn {
  padding: var(--space-sm) var(--space-md);
  background: var(--bg-card);
  border-radius: var(--radius-md);
  color: var(--accent);
  font-size: var(--font-size-sm);
  font-weight: 600;
}
</style>


