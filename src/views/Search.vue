<template>
  <div class="search page">
    <header class="search-header">
      <div class="search-box">
        <svg class="search-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="11" cy="11" r="8"/>
          <line x1="21" y1="21" x2="16.65" y2="16.65"/>
        </svg>
        <input
          ref="searchInput"
          v-model="query"
          type="text"
          placeholder="Cari drama, anime, komik..."
          @keyup.enter="doSearch"
        />
        <button v-if="query" class="clear-btn" @click="query = ''; results = []">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18"/>
            <line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>
    </header>

    <!-- Category Tabs -->
    <div class="tabs">
      <button 
        v-for="tab in tabs" 
        :key="tab.id"
        class="tab-btn"
        :class="{ active: activeTab === tab.id }"
        @click="activeTab = tab.id; if (query) doSearch()"
      >
        {{ tab.label }}
      </button>
    </div>

    <!-- Source Sub-tabs (drama / komik) -->
    <div v-if="activeTab !== 'anime'" class="sub-tabs">
      <button
        v-for="s in sourceTabs"
        :key="s.id"
        class="sub-tab-btn"
        :class="{ active: activeSource === s.id }"
        @click="activeSource = s.id; if (query) doSearch()"
      >
        {{ s.label }}
      </button>
    </div>

    <!-- Results -->
    <div class="content-container">
      <div v-if="!hasSearched" class="placeholder">
        <p>Masukkan kata kunci untuk mencari</p>
      </div>
      <Loading v-else-if="loading" text="Mencari..." />
      <ErrorState v-else-if="error" :message="error" @retry="doSearch" />
      <div v-else-if="results.length > 0" class="content-grid">
        <ContentCard
          v-for="item in results"
          :key="getItemId(item)"
          :to="getItemLink(item)"
          :poster="item.cover || item.coverUrl || item.poster || item.image || item.thumbnail"
          :title="item.title || item.name || item.bookName"
          :episode="item.episode || item.episodeCount || item.episodes"
          :badge="item.type || item.status"
          :fetch-referer="getFetchReferer(item)"
        />
      </div>
      <div v-else-if="hasSearched" class="empty-state">
        <p>Tidak ada hasil untuk "{{ query }}"</p>
      </div>
      <div v-if="!loading && !error && results.length > 0 && searchHasMore" class="load-more">
        <button class="load-more-btn" @click="loadMoreSearch" :disabled="loadingMore">
          {{ loadingMore ? 'Memuat...' : 'Muat Lebih Banyak' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import { anime, oploverz, anichin, komik, dramafren } from '../api';
import ContentCard from '../components/ContentCard.vue';
import Loading from '../components/Loading.vue';
import ErrorState from '../components/ErrorState.vue';

const tabs = [
  { id: 'drama', label: 'Drama' },
  { id: 'anime', label: 'Anime' },
  { id: 'komik', label: 'Komik' },
];

// v2.4: SATU sumber drama (DramaFren). Sumber lama dihapus — terkunci.
const dramaSources = [
  { id: 'dramafren', label: 'DramaFren' },
];
const komikSources = [
  { id: 'komikku', label: 'Komikku ★' },
  { id: 'komikindo', label: 'KomikIndo' },
]; // v1.6: Komikku + KomikIndo (baru)
const activeSource = ref('dramafren');
const sourceTabs = computed(() => activeTab.value === 'drama' ? dramaSources : activeTab.value === 'komik' ? komikSources : []);

const searchInput = ref(null);
const query = ref('');
const activeTab = ref('drama');
const results = ref([]);
const loading = ref(false);
const loadingMore = ref(false);
const error = ref('');
const hasSearched = ref(false);
const searchPage = ref(1);
const searchHasMore = ref(false);

const getItemId = (item) => {
  return item.id || item.bookId || item.urlId || item.manga_id || item.animeId || item.slug || Math.random();
};

// v1.5: hasil anime Anichin butuh Referer anichin.moe untuk cover-nya
// (hotlink protection — lihat CoverImg). Sumber lain: '' (tidak berubah).
const getFetchReferer = (item) => {
  const id = item.animeId || item.slug || '';
  return String(id).startsWith('anichin:') ? 'https://anichin.moe/' : '';
};

const getItemLink = (item) => {
  switch (activeTab.value) {
    case 'drama': {
      const dramaId = item.id || item.bookId || item.playletId || item.urlId || item.slug;
      const poster = encodeURIComponent(item.cover || item.poster || item.image || '');
      return `/drama/${activeSource.value}/${encodeURIComponent(dramaId)}?poster=${poster}`;
    }
    case 'anime':
      return `/anime/${encodeURIComponent(item.animeId)}`;
    case 'komik': {
      const komikId = item.slug || item.manga_id || item.id;
      return `/komik/${encodeURIComponent(komikId)}?s=${activeSource.value}`;
    }
    default:
      return '/';
  }
};

// Reset source sub-tab when the category changes
watch(activeTab, (v) => { activeSource.value = v === 'drama' ? 'dramafren' : v === 'komik' ? 'komikku' : activeSource.value; });

const doSearch = async () => {
  if (!query.value.trim()) return;
  
  loading.value = true;
  error.value = '';
  results.value = [];
  hasSearched.value = true;

  try {
    let res;
    switch (activeTab.value) {
      case 'drama': {
        // v2.4: DramaFren — cari di sisi klien dengan memindai katalog
        // (6 halaman per panggilan, lanjut lewat "Muat Lebih Banyak").
        const r = await dramafren.search(query.value, 1);
        res = { items: r.items };
        searchPage.value = r.nextPage || 1;
        searchHasMore.value = r.hasMore;
        break;
      }
        break;
      case 'anime': {
        // v1.3: cari di 3 sumber anime sekaligus, gabung hasilnya.
        const settled = await Promise.allSettled([
          anime.search(query.value),
          oploverz.search(query.value),
          anichin.search(query.value),
        ]);
        const merged = [];
        for (const st of settled) {
          if (st.status === 'fulfilled') merged.push(...(st.value?.data?.animeList || []));
        }
        res = { data: { animeList: merged } };
        break;
      }
      case 'komik':
        res = await komik.search(activeSource.value, query.value);
        break;
    }
    // Handle different API response structures
    let data;
    if (activeTab.value === 'anime') {
      data = res?.data?.animeList || res?.data || [];
    } else if (Array.isArray(res?.items)) {
      data = res.items; // v2.4: dramafren.search -> { items, nextPage, hasMore }
    } else {
      data = res?.data?.list || res?.data || res?.list || res || [];
    }
    results.value = Array.isArray(data) ? data : [];
    // v1.5b/v1.6: paginasi hasil cari. Sumber dengan prefetch sudah
    // mengisi searchPage/searchHasMore di atas — jangan ditimpa.
    if (activeTab.value !== 'drama') {
      searchPage.value = 1;
      searchHasMore.value = false;
    }
    console.log('Search results:', results.value);
  } catch (e) {
    error.value = 'Gagal mencari. Silakan coba lagi.';
    console.error(e);
  } finally {
    loading.value = false;
  }
};

// v2.4: halaman berikut hasil cari DramaFren — lanjut memindai katalog
// dari halaman berikut (tanpa mengulang halaman yang sudah dipindai).
const loadMoreSearch = async () => {
  if (loadingMore.value || !searchHasMore.value || !query.value.trim()) return;
  loadingMore.value = true;
  try {
    if (activeTab.value === 'drama' && activeSource.value === 'dramafren' && searchPage.value) {
      const r = await dramafren.search(query.value, searchPage.value);
      const seen = new Set(results.value.map(getItemId));
      for (const it of r.items) if (!seen.has(getItemId(it))) results.value.push(it);
      searchPage.value = r.nextPage || searchPage.value;
      searchHasMore.value = r.hasMore;
      if (!r.items.length) searchHasMore.value = false;
    } else {
      searchHasMore.value = false;
      return;
    }
  } catch (e) {
    console.error(e);
  } finally {
    loadingMore.value = false;
  }
};

onMounted(() => {
  searchInput.value?.focus();
});
</script>

<style scoped>
.search-header {
  padding: var(--space-lg) var(--space-md);
  padding-top: calc(var(--space-lg) + env(safe-area-inset-top, 0));
}

.search-box {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  background: var(--bg-card);
  border-radius: var(--radius-md);
  padding: var(--space-sm) var(--space-md);
}

.search-icon {
  color: var(--text-muted);
  flex-shrink: 0;
}

.search-box input {
  flex: 1;
  background: transparent;
  border: none;
  color: var(--text-primary);
  font-size: var(--font-size-base);
  outline: none;
}

.search-box input::placeholder {
  color: var(--text-muted);
}

.clear-btn {
  color: var(--text-muted);
  display: flex;
  padding: 2px;
}

.tabs {
  display: flex;
  gap: var(--space-sm);
  padding: 0 var(--space-md);
  margin-bottom: var(--space-lg);
}

.tab-btn {
  flex: 1;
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

.sub-tabs {
  display: flex; gap: var(--space-xs); padding: 0 var(--space-md);
  margin-bottom: var(--space-md); overflow-x: auto; scrollbar-width: none;
}
.sub-tabs::-webkit-scrollbar { display: none; }
.sub-tab-btn {
  flex-shrink: 0; padding: 4px 10px; background: var(--bg-card);
  border-radius: 999px; color: var(--text-secondary);
  font-size: var(--font-size-xs); font-weight: 500; white-space: nowrap;
}
.sub-tab-btn.active { background: var(--accent); color: white; }

.content-container {
  padding: 0 var(--space-md);
}

.content-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  gap: var(--space-md);
}

.placeholder,
.empty-state {
  text-align: center;
  padding: var(--space-xl);
  color: var(--text-secondary);
}

.load-more { padding: var(--space-lg) 0; text-align: center; }
.load-more-btn {
  padding: var(--space-sm) var(--space-lg);
  background: var(--bg-card); border-radius: 999px;
  color: var(--text-primary); font-size: var(--font-size-sm); font-weight: 500;
}
.load-more-btn:disabled { opacity: 0.5; }
</style>






