<template>
  <div class="drama page">
    <header class="page-header">
      <h1>Drama Pendek</h1>
      <p class="page-sub">NunoDrama — ShortMax + 89+ platform • gratis • sub/dub Indonesia</p>
    </header>

    <!-- v2.5: SATU-SATUNYA sumber drama = NunoDrama (situs agregator
         89+ platform, 100% gratis, sub/dub Indonesia) — struktur meniru
         situsnya: pemilih platform (default ShortMax) + katalog lengkap.
         DramaFren v2 (subtitle Inggris) dihapus sebagai sumber utama. -->
    <p class="source-note">Platform aktif: {{ platformName }} • semua episode gratis • sub/dub Indonesia</p>

    <!-- v2.5: pemilih platform (seperti situsnya: "Platform aktif:
         ShortMax" + tombol "Semua (89+)"). Tab utama = 10 platform
         yang terverifikasi live; "Semua (89+)" membuka daftar lengkap
         dari situs (tanpa dewasa/VIP/maintenance). -->
    <div class="platform-tabs">
      <button
        v-for="p in NUNO_PLATFORMS"
        :key="p.code"
        class="platform-btn"
        :class="{ active: platform === p.code }"
        @click="selectPlatform(p.code)"
      >{{ p.name }}</button>
      <button class="platform-btn all-btn" @click="openPlatformSheet">Semua (89+) ▾</button>
    </div>

    <!-- v2.5: "Lanjutkan Menonton" (seperti situsnya) — riwayat tonton
         lokal di HP, maks 10 judul terakhir. -->
    <section v-if="continueList.length > 0" class="continue-section">
      <h3 class="continue-title">Lanjutkan Menonton</h3>
      <div class="continue-row">
        <ContentCard
          v-for="item in continueList"
          :key="item.platform + ':' + item.id"
          :to="`/drama/nunodrama/${encodeURIComponent(item.id)}?p=${item.platform}`"
          :poster="item.cover || ''"
          :title="item.title || ''"
          :subtitle="nunoPlatformName(item.platform)"
          :episode="`Ep ${item.episode || 1}`"
        />
      </div>
    </section>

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

    <!-- v2.5: sheet pemilih platform — daftar lengkap dari situs. -->
    <div v-if="platSheetOpen" class="sheet-scrim" @click="platSheetOpen = false"></div>
    <section class="platform-sheet" :class="{ open: platSheetOpen }" v-if="platSheetOpen">
      <div class="sheet-handle" @click="platSheetOpen = false"></div>
      <h3>Semua Platform ({{ allPlatforms.length || '…' }})</h3>
      <p v-if="platLoading" class="plat-loading">Memuat daftar platform…</p>
      <p v-if="platError" class="plat-error">{{ platError }}</p>
      <div class="platform-grid">
        <button
          v-for="p in allPlatforms"
          :key="p.code"
          class="platform-item"
          :class="{ active: platform === p.code }"
          @click="selectPlatform(p.code)"
        >{{ p.name }}</button>
      </div>
    </section>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { nunodrama, NUNO_PLATFORMS, nunoPlatformName, getContinueWatching, prefetchPages } from '../api';
import ContentCard from '../components/ContentCard.vue';
import Loading from '../components/Loading.vue';
import ErrorState from '../components/ErrorState.vue';

const items = ref([]);
const platform = ref('05'); // v2.5: default ShortMax (seperti situsnya)
const platformName = computed(() => nunoPlatformName(platform.value));
const continueList = ref([]);
// v2.5: sheet "Semua (89+)" — daftar platform dari situs (sekali per sesi).
const platSheetOpen = ref(false);
const platLoading = ref(false);
const platError = ref('');
const allPlatforms = ref([]);
let platLoaded = false;
const loading = ref(false);
const loadingMore = ref(false);
const error = ref('');
const loadMoreError = ref('');
const page = ref(1);
const hasMore = ref(false);

const getItemId = (item) => item.id || Math.random();
const getItemLink = (item) => {
  const poster = encodeURIComponent(getImage(item));
  return `/drama/nunodrama/${encodeURIComponent(item.id)}?p=${platform.value}&poster=${poster}`;
};
const getImage = (item) => item.cover || '';
const getTitle = (item) => item.title || '';
const getSubtitle = (item) => {
  const g = (item.genres || []).join(' • ');
  return g || (item.episodes ? `${item.episodes} episode` : '');
};
const getEpisodeCount = (item) => item.episodes || '';

// v2.5: katalog NunoDrama platform aktif — browse (cari 'a') 5 halaman
// paralel = 100 judul langsung, lalu "Muat Lebih Banyak" lanjut hal. 6+.
const loadData = async () => {
  loading.value = true;
  error.value = '';
  loadMoreError.value = '';
  items.value = [];
  page.value = 1;
  hasMore.value = false;
  try {
    const r = await prefetchPages((p) => nunodrama.browse(p, platform.value), [1, 2, 3, 4, 5]);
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

// v2.5: ganti platform -> muat ulang katalog platform itu.
const selectPlatform = (code) => {
  if (!code || code === platform.value) { platSheetOpen.value = false; return; }
  platform.value = String(code);
  platSheetOpen.value = false;
  loadData();
  window.scrollTo({ top: 0 });
};

// v2.5: buka sheet "Semua (89+)" — daftar platform dari situs.
const openPlatformSheet = async () => {
  platSheetOpen.value = true;
  if (platLoaded) return;
  platLoading.value = true;
  platError.value = '';
  try {
    const list = await nunodrama.platforms();
    allPlatforms.value = list;
    platLoaded = true;
  } catch (e) {
    platError.value = 'Gagal memuat daftar platform: ' + (e.message || 'coba lagi.');
    console.error(e);
  } finally {
    platLoading.value = false;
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
    const r = await nunodrama.browse(page.value, platform.value);
    dedupAppend(r);
    hasMore.value = Array.isArray(r) && r.length >= 20;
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

onMounted(() => {
  continueList.value = getContinueWatching();
  loadData();
});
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
.platform-tabs {
  display: flex; gap: var(--space-xs); padding: 0 var(--space-md);
  margin-bottom: var(--space-md); overflow-x: auto; scrollbar-width: none;
}
.platform-tabs::-webkit-scrollbar { display: none; }
.platform-btn {
  flex-shrink: 0; padding: 6px 12px; background: var(--bg-card);
  border-radius: 999px; color: var(--text-secondary);
  font-size: var(--font-size-xs); font-weight: 500; white-space: nowrap;
}
.platform-btn.active { background: var(--accent); color: white; }
.platform-btn.all-btn { border: 1px dashed var(--text-muted); }
.continue-section { padding: 0 var(--space-md); margin-bottom: var(--space-md); }
.continue-title { font-size: var(--font-size-sm); font-weight: 600; margin-bottom: var(--space-sm); }
.continue-row {
  display: flex; gap: var(--space-md); overflow-x: auto; scrollbar-width: none;
  padding-bottom: var(--space-xs);
}
.continue-row::-webkit-scrollbar { display: none; }
.continue-row > * { flex-shrink: 0; width: 110px; }
.sheet-scrim {
  position: fixed; inset: 0; background: rgba(0, 0, 0, 0.5); z-index: 40;
}
.platform-sheet {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 41;
  max-height: 70vh; overflow-y: auto; background: var(--bg-primary);
  border-radius: var(--radius-lg) var(--radius-lg) 0 0; padding: var(--space-md);
  padding-bottom: calc(var(--space-lg) + env(safe-area-inset-bottom, 0));
}
.platform-sheet h3 { font-size: var(--font-size-base); font-weight: 600; margin-bottom: var(--space-sm); }
.sheet-handle {
  width: 40px; height: 4px; border-radius: 2px; background: var(--text-muted);
  margin: 0 auto var(--space-md);
}
.plat-loading, .plat-error { font-size: var(--font-size-sm); color: var(--text-secondary); margin-bottom: var(--space-sm); }
.platform-grid {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: var(--space-sm);
}
.platform-item {
  padding: var(--space-sm); background: var(--bg-card); border-radius: var(--radius-sm);
  color: var(--text-primary); font-size: var(--font-size-sm); font-weight: 500;
}
.platform-item.active { background: var(--accent); color: white; }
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




