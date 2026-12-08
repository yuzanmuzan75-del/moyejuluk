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

    <!-- Content -->
    <div class="content-container">
      <Loading v-if="loading" text="Memuat anime..." />
      <ErrorState v-else-if="error" :message="error" @retry="loadData" />

      <!-- Anime Grid (Ongoing/Complete) -->
      <template v-else-if="activeTab !== 'schedule'">
        <div class="content-grid">
          <ContentCard
            v-for="item in currentItems"
            :key="item.animeId"
            :to="linkFor(item)"
            :poster="item.poster"
            :title="item.title"
            :episode="getEpisodeText(item)"
            :badge="item.score ? `⭐${item.score}` : item.releaseDay"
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
              :to="`/anime/${item.slug}`"
              :poster="item.poster"
              :title="item.title"
            />
          </div>
        </div>
      </div>

      <!-- Empty State -->
      <div v-if="!loading && currentItems.length === 0 && activeTab !== 'schedule'" class="empty-state">
        <p>Tidak ada anime ditemukan</p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { anime, oploverz, anichin } from '../api';
import ContentCard from '../components/ContentCard.vue';
import Loading from '../components/Loading.vue';
import ErrorState from '../components/ErrorState.vue';

// v1.3: 3 sumber anime Jepang/donghua sub Indo — Otakudesu (API),
// Oploverz (wajik API), Anichin donghua (scrape anichin.moe).
const sources = [
  { id: 'otakudesu', label: 'Otakudesu' },
  { id: 'oploverz', label: 'Oploverz' },
  { id: 'anichin', label: 'Anichin (Donghua)' },
];
const activeSource = ref('otakudesu');

const tabs = computed(() => {
  if (activeSource.value === 'otakudesu') {
    return [
      { id: 'ongoing', label: 'On Going' },
      { id: 'complete', label: 'Tamat' },
      { id: 'schedule', label: 'Jadwal' },
    ];
  }
  return [{ id: 'latest', label: 'Terbaru' }];
});

const activeTab = ref('ongoing');
const loading = ref(true);
const loadingMore = ref(false);
const error = ref('');
const page = ref(1);
const hasMore = ref(true);

const ongoingAnime = ref([]);
const completeAnime = ref([]);
const scheduleData = ref([]);
const oploverzItems = ref([]);
const anichinItems = ref([]);

const currentItems = computed(() => {
  if (activeSource.value === 'oploverz') return oploverzItems.value;
  if (activeSource.value === 'anichin') return anichinItems.value;
  return activeTab.value === 'ongoing' ? ongoingAnime.value : completeAnime.value;
});

// Kartu "Terbaru" Oploverz/Anichin adalah episode terbaru -> langsung
// ke player; kartu serial -> ke halaman detail.
const linkFor = (item) => {
  if (item.watchId) return `/watch/anime/${encodeURIComponent(item.watchId)}`;
  return `/anime/${encodeURIComponent(item.animeId)}`;
};

const getEpisodeText = (item) => {
  if (activeSource.value !== 'otakudesu') return item.episodes || '';
  if (activeTab.value === 'ongoing') {
    return `Ep ${item.episodes}`;
  }
  return `${item.episodes} Eps`;
};

const switchSource = (srcId) => {
  activeSource.value = srcId;
  activeTab.value = srcId === 'otakudesu' ? 'ongoing' : 'latest';
  page.value = 1;
  hasMore.value = srcId === 'otakudesu';
  loadData();
};

const switchTab = (tabId) => {
  activeTab.value = tabId;
  page.value = 1;
  hasMore.value = true;
  loadData();
};

const loadData = async () => {
  loading.value = true;
  error.value = '';

  try {
    if (activeSource.value === 'oploverz') {
      if (oploverzItems.value.length === 0) {
        const res = await oploverz.home();
        oploverzItems.value = res?.data?.animeList || [];
      }
      hasMore.value = false;
    } else if (activeSource.value === 'anichin') {
      if (anichinItems.value.length === 0) {
        const res = await anichin.home();
        anichinItems.value = res?.data?.animeList || [];
      }
      hasMore.value = false;
    } else if (activeTab.value === 'schedule') {
      if (scheduleData.value.length === 0) {
        const res = await anime.schedule();
        scheduleData.value = res?.data || [];
      }
    } else if (activeTab.value === 'ongoing') {
      if (ongoingAnime.value.length === 0) {
        const res = await anime.ongoing(1);
        ongoingAnime.value = res?.data?.animeList || [];
        hasMore.value = ongoingAnime.value.length >= 10;
      }
    } else if (activeTab.value === 'complete') {
      if (completeAnime.value.length === 0) {
        const res = await anime.complete(1);
        completeAnime.value = res?.data?.animeList || [];
        hasMore.value = completeAnime.value.length >= 10;
      }
    }
  } catch (e) {
    error.value = 'Gagal memuat data. Silakan coba lagi.';
    console.error('Anime load error:', e);
  } finally {
    loading.value = false;
  }
};

const loadMore = async () => {
  if (loadingMore.value) return;
  if (activeSource.value !== 'otakudesu') return; // Oploverz/Anichin: 1 halaman
  loadingMore.value = true;
  page.value++;

  try {
    let res;
    if (activeTab.value === 'ongoing') {
      res = await anime.ongoing(page.value);
      const newItems = res?.data?.animeList || [];
      if (newItems.length === 0) {
        hasMore.value = false;
      } else {
        ongoingAnime.value = [...ongoingAnime.value, ...newItems];
      }
    } else if (activeTab.value === 'complete') {
      res = await anime.complete(page.value);
      const newItems = res?.data?.animeList || [];
      if (newItems.length === 0) {
        hasMore.value = false;
      } else {
        completeAnime.value = [...completeAnime.value, ...newItems];
      }
    }
  } catch (e) {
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
</style>

