<template>
  <div class="komik page">
    <header class="page-header">
      <h1>Komik</h1>
      <p class="page-sub">Bahasa Indonesia • manga + manhwa + manhua</p>
    </header>

    <p class="source-note">{{ activeSourceNote }}</p>

    <!-- Source Tabs (v1.6: Komikku + KomikIndo) -->
    <div class="tabs">
      <button
        v-for="s in sourceTabs"
        :key="s.id"
        class="tab-btn"
        :class="{ active: activeSource === s.id }"
        @click="activeSource = s.id"
      >{{ s.name }}</button>
    </div>

    <!-- Sort Tabs -->
    <div class="sub-tabs">
      <button
        v-for="tab in sortTabs"
        :key="tab.id"
        class="sub-tab-btn"
        :class="{ active: activeSort === tab.id }"
        @click="activeSort = tab.id"
      >
        {{ tab.label }}
      </button>
    </div>

    <!-- Type Tabs (only for Populer / Daftar) -->
    <div v-if="activeSort !== 'latest'" class="sub-tabs">
      <button
        v-for="tab in typeTabs"
        :key="tab.id"
        class="sub-tab-btn"
        :class="{ active: activeType === tab.id }"
        @click="activeType = tab.id"
      >
        {{ tab.label }}
      </button>
    </div>

    <!-- Content -->
    <div class="content-container">
      <Loading v-if="loading" text="Memuat komik..." />
      <ErrorState v-else-if="error" :message="error" @retry="loadData" />
      <p v-if="!loading && !error && items.length > 0" class="count-label">{{ items.length }} judul</p>
      <!-- v1.7: grid TIDAK BOLEH v-else dari count-label (bug v1.6 yang sama
           seperti Drama.vue — counter naik tapi kartu tidak pernah dirender).
           Seperti Anime.vue: label v-if, grid tanpa v-else. -->
      <div class="content-grid">
        <ContentCard
          v-for="item in items"
          :key="getItemKey(item)"
          :to="getItemLink(item)"
          :poster="item.image || item.cover"
          :title="item.title"
          :badge="item.type || ''"
          :subtitle="getSubtitle(item)"
        />
      </div>
      <div v-if="!loading && !error && items.length === 0" class="empty-state">
        <p>Tidak ada komik ditemukan</p>
      </div>
      <!-- v1.5b: Muat Lebih Banyak (Daftar A-Z, paginasi) -->
      <div v-if="!loading && !error && items.length > 0 && hasMore" class="load-more">
        <button class="load-more-btn" @click="loadMore" :disabled="loadingMore">
          {{ loadingMore ? 'Memuat...' : 'Muat Lebih Banyak' }}
        </button>
      </div>
      <!-- v1.7: halaman berikut gagal -> pesan + coba lagi (jangan diam-diam kosong). -->
      <div v-if="loadMoreError" class="load-more-error">
        <p>{{ loadMoreError }}</p>
        <button class="load-more-btn" @click="loadMore" :disabled="loadingMore">Coba Lagi</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import { komik, KOMIK_SOURCES, prefetchPages } from '../api';
import ContentCard from '../components/ContentCard.vue';
import Loading from '../components/Loading.vue';
import ErrorState from '../components/ErrorState.vue';

const sourceTabs = KOMIK_SOURCES; // v2: hanya Komikku (keputusan user 08 Des 2026)
const sortTabs = [
  { id: 'latest', label: 'Terbaru' },
  { id: 'popular', label: 'Populer' },
  { id: 'list', label: 'Daftar A–Z' },
];
const typeTabs = [
  { id: '', label: 'Semua' },
  { id: 'manga', label: 'Manga' },
  { id: 'manhwa', label: 'Manhwa' },
  { id: 'manhua', label: 'Manhua' },
];

const activeSource = ref('komikku');
const activeSort = ref('latest');
const activeType = ref('');
const items = ref([]);
const loading = ref(false);
const loadingMore = ref(false);
const error = ref('');
const loadMoreError = ref('');
const page = ref(1);
const hasMore = ref(false);

const activeSourceNote = computed(() => {
  const t = sourceTabs.find((x) => x.id === activeSource.value);
  return t ? `${t.label} (${t.base}) — ${t.note}` : '';
});
// activeSource is fixed to 'komikku' in v2 (single source); kept as ref so
// loadData/getItemLink stay unchanged.

const getItemKey = (item) => `${item.kind || 'comic'}:${item.slug}`;
const getItemLink = (item) => {
  // Latest-chapter items open the chapter reader directly (fastest-update check).
  // v1.3: :id = comicSlug (judul komiknya) supaya Read.vue bisa memuat
  // daftar chapter untuk navigasi Prev/Next; sebelumnya :id diisi slug
  // chapter sehingga daftar chapter gagal dimuat.
  if (item.kind === 'chapter') {
    const comic = item.comicSlug || item.slug;
    return `/read/${encodeURIComponent(comic)}/${encodeURIComponent(item.slug)}?s=${activeSource.value}`;
  }
  return `/komik/${encodeURIComponent(item.slug)}?s=${activeSource.value}`;
};
const getSubtitle = (item) => {
  // v1.3: judul kartu = nama komik (dari API JSON); subtitle = nomor
  // chapter + waktu update — sebelumnya judul kartu hanya "Chapter 230".
  if (item.kind === 'chapter') {
    const ch = item.chapter ? `Ch. ${item.chapter}` : '';
    const upd = item.updated ? ` • ${item.updated}` : '';
    return (ch + upd).trim() || 'Baru update';
  }
  return item.updated || '';
};

const loadData = async () => {
  loading.value = true;
  error.value = '';
  loadMoreError.value = '';
  items.value = [];
  page.value = 1;
  hasMore.value = false;
  try {
    let res = [];
    switch (activeSort.value) {
      case 'latest': {
        if (activeSource.value === 'komikindo') {
          // v1.6: REST 100 judul/halaman — halaman 1 saja sudah 100.
          res = await komik.latest('komikindo');
          hasMore.value = (res || []).length >= 100;
        } else {
          res = await komik.latest('komikku');
        }
        break;
      }
      case 'popular': res = await komik.popular(activeSource.value); break;
      case 'list': {
        if (activeSource.value === 'komikindo') {
          // v1.6: REST 100 judul/halaman — halaman 1 saja sudah 100.
          res = await komik.list('komikindo', activeType.value, 1);
          hasMore.value = (res || []).length >= 100;
        } else {
          // v1.6: Komikku 10 judul/halaman — 10 halaman paralel = 100.
          const r = await prefetchPages((p) => komik.list('komikku', activeType.value, p), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
          res = r.items; page.value = r.lastPage || 1; hasMore.value = r.lastPage >= 10;
        }
        break;
      }
    }
    items.value = Array.isArray(res) ? res : [];
    if (activeSort.value !== 'latest' && activeType.value) {
      items.value = items.value.filter((x) => !x.type || x.type.toLowerCase() === activeType.value.toLowerCase());
    }
  } catch (e) {
    error.value = 'Gagal memuat komik (' + activeSource.value + '): ' + (e.message || 'coba lagi.');
    console.error(e);
  } finally {
    loading.value = false;
  }
};

// v1.5b: halaman berikut Daftar A-Z (dedup by slug).
// v1.7: gagal -> kembalikan nomor halaman + tampilkan pesan + tombol
// "Coba Lagi" (sebelumnya gagal diam-diam, hanya console.error);
// hasMore kini mengikuti ukuran halaman (KomikIndo 100/hal, Komikku
// 10/hal) — halaman terakhir yang tidak penuh = habis, tombol hilang.
const loadMore = async () => {
  if (loadingMore.value || !hasMore.value) return;
  if (activeSort.value !== 'list' && !(activeSort.value === 'latest' && activeSource.value === 'komikindo')) return;
  loadingMore.value = true;
  loadMoreError.value = '';
  page.value++;
  try {
    // v1.6: Terbaru KomikIndo paginasi REST (100/halaman, dedup karena
    // paginasi REST-nya agak kabur); Daftar A-Z lanjut dari halaman
    // terakhir prefetch (10 untuk Komikku, 1 untuk KomikIndo).
    const res = activeSort.value === 'latest'
      ? await komik.latest('komikindo', page.value)
      : await komik.list(activeSource.value, activeType.value, page.value);
    const list = Array.isArray(res) ? res : [];
    const seen = new Set(items.value.map((x) => x.slug));
    for (const it of list) if (!seen.has(it.slug)) items.value.push(it);
    if (!list.length) hasMore.value = false;
    else hasMore.value = list.length >= (activeSource.value === 'komikindo' ? 100 : 10);
  } catch (e) {
    page.value--;
    loadMoreError.value = 'Gagal memuat halaman berikut: ' + (e.message || 'coba lagi.');
    console.error(e);
  } finally {
    loadingMore.value = false;
  }
};

watch([activeSource, activeSort, activeType], loadData);
onMounted(loadData);
</script>

<style scoped>
.page-header {
  padding: var(--space-lg) var(--space-md) var(--space-sm);
  padding-top: calc(var(--space-lg) + env(safe-area-inset-top, 0));
}
.page-header h1 { font-size: var(--font-size-xl); font-weight: 600; }
.page-sub { font-size: var(--font-size-sm); color: var(--text-secondary); margin-top: 2px; }
.tabs {
  display: flex; gap: var(--space-sm); padding: 0 var(--space-md);
  margin-bottom: var(--space-xs);
}
.tab-btn {
  flex: 1; padding: var(--space-sm) var(--space-md);
  background: var(--bg-card); border-radius: var(--radius-md);
  color: var(--text-secondary); font-size: var(--font-size-sm); font-weight: 500;
  transition: all var(--transition-fast);
}
.tab-btn.active { background: var(--accent); color: white; }
.source-note {
  padding: 0 var(--space-md); margin-bottom: var(--space-md);
  font-size: var(--font-size-xs); color: var(--text-secondary); line-height: 1.5;
}

.count-label {
  padding: 0 var(--space-md); margin-bottom: var(--space-sm);
  font-size: var(--font-size-xs); color: var(--text-secondary);
}
.sub-tabs {
  display: flex; gap: var(--space-md); padding: var(--space-sm) var(--space-md);
  margin-bottom: var(--space-md); overflow-x: auto; scrollbar-width: none;
}
.sub-tabs::-webkit-scrollbar { display: none; }
.sub-tab-btn {
  color: var(--text-muted); font-size: var(--font-size-sm); font-weight: 500;
  transition: color var(--transition-fast); position: relative; white-space: nowrap;
}
.sub-tab-btn.active { color: var(--text-primary); }
.sub-tab-btn.active::after {
  content: ''; position: absolute; bottom: -4px; left: 0; right: 0;
  height: 2px; background: var(--accent); border-radius: 1px;
}
.content-container { padding: 0 var(--space-md); }
.load-more { padding: var(--space-lg) 0; text-align: center; }
.load-more-error { padding: 0 0 var(--space-lg); text-align: center; color: var(--text-secondary); font-size: var(--font-size-sm); }
.load-more-error p { margin-bottom: var(--space-sm); }
.load-more-btn {
  padding: var(--space-sm) var(--space-lg);
  background: var(--bg-card); border-radius: 999px;
  color: var(--text-primary); font-size: var(--font-size-sm); font-weight: 500;
}
.load-more-btn:disabled { opacity: 0.5; }
.content-grid {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: var(--space-md);
}
.empty-state { text-align: center; padding: var(--space-xl); color: var(--text-secondary); }
</style>




