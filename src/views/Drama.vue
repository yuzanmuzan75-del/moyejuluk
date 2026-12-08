<template>
  <div class="drama page">
    <header class="page-header">
      <h1>Drama Pendek</h1>
      <p class="page-sub">DramaFren — full episode, gratis, tanpa key • subtitle Inggris</p>
    </header>

    <!-- v2.4: SATU sumber drama saja (DramaFren). Sumber lama dihapus —
         GoodShort, DramaBox, FlickReels, ShortMax, ReelShort, FreeReels,
         NunoDrama — semuanya terkunci, tidak ada yang bisa ditonton full. -->
    <p class="source-note">2.004 judul • semua episode bisa diputar • subtitle Inggris (bukan Indonesia)</p>

    <!-- Content -->
    <div class="content-container">
      <Loading v-if="loading" text="Memuat drama..." />
      <ErrorState v-else-if="error" :message="error" @retry="loadData" />
      <p v-if="!loading && !error && items.length > 0" class="count-label">{{ items.length }} judul</p>
      <!-- v1.7: grid TIDAK BOLEH v-else dari count-label di atas (bug v1.6:
           saat items.length > 0, label yang tampil dan grid TIDAK PERNAH
           dirender — counter naik 100 -> 150 tapi kartu cover tidak muncul).
           Seperti Anime.vue (yang sudah pas): label v-if, grid tanpa v-else. -->
      <div class="content-grid">
        <ContentCard
          v-for="item in items"
          :key="getItemId(item)"
          :to="getItemLink(item)"
          :poster="getImage(item)"
          :title="getTitle(item)"
          :subtitle="getSubtitle(item)"
          :episode="getEpisodeCount(item)"
        />
      </div>
      <div v-if="!loading && !error && items.length === 0" class="empty-state">
        <p>Tidak ada drama ditemukan</p>
      </div>

      <!-- Load More -->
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
import { ref, onMounted } from 'vue';
import { dramafren, prefetchPages } from '../api';
import ContentCard from '../components/ContentCard.vue';
import Loading from '../components/Loading.vue';
import ErrorState from '../components/ErrorState.vue';

const items = ref([]);
const loading = ref(false);
const loadingMore = ref(false);
const error = ref('');
const loadMoreError = ref('');
const page = ref(1);
const hasMore = ref(false);

const getItemId = (item) => item.id || Math.random();
const getItemLink = (item) => {
  const poster = encodeURIComponent(getImage(item));
  return `/drama/dramafren/${encodeURIComponent(item.id)}?poster=${poster}`;
};
const getImage = (item) => item.cover || '';
const getTitle = (item) => item.title || '';
const getSubtitle = (item) => {
  const g = (item.genres || []).join(' • ');
  return g || (item.episodes ? `${item.episodes} episode` : '');
};
const getEpisodeCount = (item) => item.episodes || '';

// v2.4: 'Semua' = katalog DramaFren (2.004 judul) — 5 halaman paralel
// = 120 judul langsung, lalu "Muat Lebih Banyak" lanjut halaman 6+.
const loadData = async () => {
  loading.value = true;
  error.value = '';
  loadMoreError.value = '';
  items.value = [];
  page.value = 1;
  hasMore.value = false;
  try {
    const r = await prefetchPages((p) => dramafren.catalog(p), [1, 2, 3, 4, 5]);
    items.value = r.items;
    page.value = r.lastPage || 1;
    hasMore.value = r.lastPage >= 5;
  } catch (e) {
    error.value = 'Gagal memuat drama: ' + (e.message || 'coba lagi.');
    console.error(e);
  } finally {
    loading.value = false;
  }
};

// v1.5b: load more — halaman BERIKUT (bukan halaman 1 lagi, yang dulu
// membuat sumber lain menumpuk duplikat).
const dedupAppend = (list) => {
  const seen = new Set(items.value.map((x) => x.id));
  for (const it of (Array.isArray(list) ? list : [])) {
    const k = it.id;
    if (!seen.has(k)) { seen.add(k); items.value.push(it); }
  }
};
const loadMore = async () => {
  if (loadingMore.value) return;
  loadingMore.value = true;
  loadMoreError.value = '';
  page.value++;
  try {
    const r = await dramafren.catalog(page.value);
    dedupAppend(r.items);
    hasMore.value = r.hasMore;
  } catch (e) {
    // v1.7: halaman berikut gagal -> kembalikan nomor halaman (supaya
    // "Coba Lagi" mengambil halaman yang sama, bukan melompat), tampilkan
    // pesan — jangan diam-diam kosong seperti sebelumnya.
    page.value--;
    loadMoreError.value = 'Gagal memuat halaman berikut: ' + (e.message || 'coba lagi.');
    console.error(e);
  } finally {
    loadingMore.value = false;
  }
};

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
  margin-bottom: var(--space-sm); overflow-x: auto; scrollbar-width: none;
}
.tabs::-webkit-scrollbar { display: none; }
.tab-btn {
  flex-shrink: 0; padding: var(--space-sm) var(--space-md);
  background: var(--bg-card); border-radius: var(--radius-md);
  color: var(--text-secondary); font-size: var(--font-size-sm); font-weight: 500;
  transition: all var(--transition-fast); white-space: nowrap;
}
.tab-btn.active { background: var(--accent); color: white; }
.tab-btn.dead { opacity: 0.55; text-decoration: line-through; }
.tab-btn.keyed { border: 1px dashed var(--text-muted); }
.sub-tabs {
  display: flex; gap: var(--space-xs); padding: 0 var(--space-md);
  margin-bottom: var(--space-md); overflow-x: auto; scrollbar-width: none;
  align-items: center;
}
.sub-tabs::-webkit-scrollbar { display: none; }
.sub-tab-btn {
  flex-shrink: 0; padding: 4px 10px; background: var(--bg-card);
  border-radius: 999px; color: var(--text-secondary);
  font-size: var(--font-size-xs); font-weight: 500; white-space: nowrap;
}
.sub-tab-btn.active { background: var(--accent); color: white; }
.genre-select {
  flex-shrink: 0; padding: 4px 8px; background: var(--bg-card);
  border: 1px solid var(--text-muted); border-radius: 999px;
  color: var(--text-primary); font-size: var(--font-size-xs);
}
.source-note {
  padding: 0 var(--space-md); margin-bottom: var(--space-md);
  font-size: var(--font-size-xs); color: var(--text-secondary);
}
.count-label {
  padding: 0 var(--space-md); margin-bottom: var(--space-sm);
  font-size: var(--font-size-xs); color: var(--text-secondary);
}
.content-container { padding: 0 var(--space-md); }
.content-grid {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: var(--space-md);
}
.empty-state { text-align: center; padding: var(--space-xl); color: var(--text-secondary); }
.load-more { padding: var(--space-lg) 0; text-align: center; }
.load-more-error { padding: 0 0 var(--space-lg); text-align: center; color: var(--text-secondary); font-size: var(--font-size-sm); }
.load-more-error p { margin-bottom: var(--space-sm); }
.load-more-btn {
  background: var(--bg-card); color: var(--text-primary);
  padding: var(--space-md) var(--space-xl); border-radius: var(--radius-md); font-weight: 500;
}
.load-more-btn:disabled { opacity: 0.5; }
</style>




