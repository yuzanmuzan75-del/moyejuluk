<template>
  <div class="drama page">
    <header class="page-header">
      <h1>Drama Pendek</h1>
      <p class="page-sub">Subtitle / dubbing Indonesia • gratis</p>
    </header>

    <!-- Source Tabs -->
    <div class="tabs">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        class="tab-btn"
        :class="{ active: activeTab === tab.id, dead: tab.dead, keyed: tab.key }"
        @click="setTab(tab.id)"
      >
        {{ tab.label }}
      </button>
    </div>
    <p v-if="activeSourceNote" class="source-note">{{ activeSourceNote }}</p>

    <!-- Sub-daftar v1.5b: GoodShort / DramaBox / FreeReels -->
    <div v-if="activeTab === 'goodshort'" class="sub-tabs">
      <button v-for="s in gsSubs" :key="s.id" class="sub-tab-btn" :class="{ active: gsSub === s.id }" @click="setGsSub(s.id)">{{ s.label }}</button>
    </div>
    <div v-if="activeTab === 'dramabox'" class="sub-tabs">
      <button v-for="s in dbSubs" :key="s.id" class="sub-tab-btn" :class="{ active: dbSub === s.id }" @click="setDbSub(s.id)">{{ s.label }}</button>
      <select v-if="dbSub === 'genre'" v-model="dbGenre" class="genre-select" @change="loadData">
        <option v-for="g in dbGenres" :key="g.id" :value="g.id">{{ g.name }}</option>
      </select>
    </div>
    <div v-if="activeTab === 'freereels'" class="sub-tabs">
      <button v-for="s in frSubs" :key="s.id" class="sub-tab-btn" :class="{ active: frSub === s.id }" @click="setFrSub(s.id)">{{ s.label }}</button>
    </div>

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
import { ref, computed, watch, onMounted } from 'vue';
import {
  DRAMA_SOURCES, prefetchPages,
  goodshort, dramabox, nunodrama, flickreelsWeb, shortmaxWeb, reelshortWeb, freereels,
} from '../api';
import ContentCard from '../components/ContentCard.vue';
import Loading from '../components/Loading.vue';
import ErrorState from '../components/ErrorState.vue';

const tabs = DRAMA_SOURCES;
const activeTab = ref('goodshort');
const items = ref([]);
const loading = ref(false);
const loadingMore = ref(false);
const error = ref('');
const loadMoreError = ref('');
const page = ref(1);
const hasMore = ref(false);

const activeSourceNote = computed(() => {
  const t = tabs.find((x) => x.id === activeTab.value);
  return t ? t.note : '';
});

// v1.5b: sub-daftar per sumber (terbaru / tren / kategori / cari).
const gsSubs = [
  { id: 'all', label: 'Semua' },
  { id: 'trending', label: 'Paling Tren' },
  { id: 'latest', label: 'Terbaru' },
  { id: 'romantis', label: 'Cerita Romantis' },
  { id: 'eksklusif', label: 'Eksklusif' },
  { id: 'rekomendasi', label: 'Rekomendasi' },
  { id: 'popular', label: 'Popular Now' },
];
const dbSubs = [
  { id: 'home', label: 'Semua' },
  { id: 'trending', label: 'Tren' },
  { id: 'must-sees', label: 'Pilihan' },
  { id: 'hidden-gems', label: 'Pilihan Lain' },
  { id: 'genre', label: 'Genre' },
];
const frSubs = [
  { id: 'feed', label: 'Untukmu' },
  { id: 'trending', label: 'Tren' },
];
const gsSub = ref('all');
const dbSub = ref('home');
const dbGenre = ref('');
const dbGenres = ref([]);
const frSub = ref('feed');
const frNext = ref(null);
const setTab = (id) => {
  gsSub.value = 'all'; dbSub.value = 'home'; dbGenre.value = '';
  frSub.value = 'feed'; frNext.value = null;
  if (activeTab.value === id) loadData(); else activeTab.value = id;
};
const setGsSub = (id) => { gsSub.value = id; loadData(); };
const setDbSub = (id) => { dbSub.value = id; loadData(); };
const setFrSub = (id) => { frSub.value = id; loadData(); };

const getItemId = (item) => item.id || item.bookId || item.playletId || item.slug || Math.random();
const getItemLink = (item) => {
  const id = item.id || item.bookId || item.playletId || item.slug;
  const poster = encodeURIComponent(getImage(item));
  return `/drama/${activeTab.value}/${encodeURIComponent(id)}?poster=${poster}`;
};
const getImage = (item) => item.cover || item.coverWap || item.coverImgUrl || item.poster || item.image || item.thumbnail || '';
const getTitle = (item) => item.title || item.bookName || item.name || '';
const getSubtitle = (item) => {
  const intro = item.synopsis || item.introduction || item.desc || item.description || '';
  return intro.length > 50 ? intro.slice(0, 50) + '...' : intro;
};
const getEpisodeCount = (item) => item.episodes || item.chapterCount || item.episodeCount || item.totalEpisodes || '';

const loadData = async () => {
  loading.value = true;
  error.value = '';
  loadMoreError.value = '';
  items.value = [];
  page.value = 1;
  hasMore.value = false;
  const tab = tabs.find((x) => x.id === activeTab.value);
  if (tab?.dead) {
    error.value = tab.note + ' Gunakan tab GoodShort, FlickReels, ShortMax, ReelShort atau FreeReels.';
    loading.value = false;
    return;
  }
  try {
    let res = [];
    switch (activeTab.value) {
      // v1.6: 'Semua' = browse katalog (500) — 5 halaman paralel = 100 judul
      // langsung, tanpa ketuk "Muat Lebih Banyak" berulang. Kolom lain =
      // 6 judul dari home (isi asli situs, tetap).
      case 'goodshort': {
        if (gsSub.value === 'all') {
          const r = await prefetchPages((p) => goodshort.browse(p), [1, 2, 3, 4, 5]);
          res = r.items; page.value = r.lastPage || 1; hasMore.value = r.lastPage >= 5;
        } else {
          const h = await goodshort.home();
          const col = {
            trending: h.trending, latest: h.latest,
            romantis: (h.sections || []).find((x) => /romantis/i.test(x.title || ''))?.items || [],
            eksklusif: (h.sections || []).find((x) => /eksklusif/i.test(x.title || ''))?.items || [],
            rekomendasi: (h.sections || []).find((x) => /rekomendasi/i.test(x.title || ''))?.items || [],
            popular: (h.sections || []).find((x) => /popular now/i.test(x.title || ''))?.items || [],
          }[gsSub.value] || [];
          res = col; hasMore.value = false;
        }
        break;
      }
      // v1.6: 'Semua' = browse katalog DramaBox (500) — 5 halaman = 100 judul.
      // Tren/Pilihan = 2 halaman channel (36). Genre = 3 halaman.
      case 'dramabox': {
        if (dbSub.value === 'home') {
          const r = await prefetchPages((p) => dramabox.browse(p), [1, 2, 3, 4, 5]);
          res = r.items; page.value = r.lastPage || 1; hasMore.value = r.lastPage >= 5;
        } else if (dbSub.value === 'genre') {
          if (!dbGenres.value.length) dbGenres.value = await dramabox.genres();
          if (!dbGenre.value) {
            const g = dbGenres.value.find((x) => x.name && x.name.toLowerCase() !== 'all');
            dbGenre.value = g ? g.id : dbGenres.value[0]?.id;
          }
          const r = await prefetchPages((p) => dramabox.genre(dbGenre.value, p), [1, 2, 3]);
          res = r.items; page.value = r.lastPage || 1; hasMore.value = r.lastPage >= 3;
        } else {
          const r = await prefetchPages((p) => dramabox.channel(dbSub.value, p), [1, 2]);
          res = r.items; page.value = r.lastPage || 1; hasMore.value = r.lastPage >= 2;
        }
        break;
      }
      case 'flickreels': { const h = await flickreelsWeb.home(); res = h.all; break; }
      // v1.6: ShortMax home() kini browse via search('a') yang paginasi
      // nyata — 5 halaman paralel = 100 judul (v1.5 mentok 20 karena
      // queryPage mengembalikan 20 judul YANG SAMA tiap halaman).
      case 'shortmax': {
        const r = await prefetchPages((p) => shortmaxWeb.home(p), [1, 2, 3, 4, 5]);
        res = r.items; page.value = r.lastPage || 1; hasMore.value = r.lastPage >= 5;
        break;
      }
      // v1.5b: ReelShort kini SEMUA rak (100 judul) — tanpa load more.
      case 'reelshort': res = await reelshortWeb.home(); break;
      case 'freereels': {
        if (frSub.value === 'trending') {
          // v1.6: ikuti kursor 3x supaya Tren langsung banyak.
          let next = null; const all = [];
          for (let i = 0; i < 3; i++) {
            const r = await freereels.trending(next);
            all.push(...r.items); next = r.next;
            if (!next || !r.items.length) break;
          }
          const seen = new Set();
          res = all.filter((x) => { const k = x.id; if (!k || seen.has(k)) return false; seen.add(k); return true; });
          frNext.value = next; hasMore.value = !!next;
        } else { res = await freereels.feed(); }
        break;
      }
      // v1.7: NunoDrama — 'Semua' = browse katalog (search 'a', 20/hal,
      // paginasi nyata) — 5 halaman paralel = 100 judul langsung, lalu
      // "Muat Lebih Banyak" lanjut halaman 6+. Sebelumnya hanya home()
      // 1 halaman tanpa tombol load more (user: mentok 88, tanpa tombol).
      case 'nunodrama': {
        const r = await prefetchPages((p) => nunodrama.browse(p), [1, 2, 3, 4, 5]);
        res = r.items; page.value = r.lastPage || 1; hasMore.value = r.lastPage >= 5;
        break;
      }
      default: res = [];
    }
    items.value = Array.isArray(res) ? res : [];
  } catch (e) {
    error.value = 'Gagal memuat drama: ' + (e.message || 'coba lagi.');
    console.error(e);
  } finally {
    loading.value = false;
  }
};

// v1.5b: load more per sumber — halaman BERIKUT (bukan halaman 1 lagi,
// yang dulu membuat ShortMax/APIShort/DramaBos/DramaAPI menumpuk duplikat).
const dedupAppend = (list) => {
  const seen = new Set(items.value.map((x) => x.id || x.bookId || x.playletId || x.slug));
  for (const it of (Array.isArray(list) ? list : [])) {
    const k = it.id || it.bookId || it.playletId || it.slug;
    if (!seen.has(k)) { seen.add(k); items.value.push(it); }
  }
};
const loadMore = async () => {
  if (loadingMore.value) return;
  loadingMore.value = true;
  loadMoreError.value = '';
  page.value++;
  try {
    switch (activeTab.value) {
      case 'goodshort': {
        if (gsSub.value !== 'all') { hasMore.value = false; return; }
        const r = await goodshort.browse(page.value);
        dedupAppend(r.items); hasMore.value = r.hasMore;
        break;
      }
      case 'dramabox': {
        if (dbSub.value === 'home') {
          const r = await dramabox.browse(page.value);
          dedupAppend(r.items); hasMore.value = r.hasMore;
        } else if (dbSub.value === 'genre') {
          const r = await dramabox.genre(dbGenre.value, page.value);
          dedupAppend(r.items); hasMore.value = r.hasMore;
        } else {
          const r = await dramabox.channel(dbSub.value, page.value);
          dedupAppend(r.items); hasMore.value = r.hasMore;
        }
        break;
      }
      case 'shortmax': { const d = await shortmaxWeb.home(page.value); dedupAppend(d); hasMore.value = d.length >= 20; break; }
      case 'freereels': {
        if (frSub.value !== 'trending') { hasMore.value = false; return; }
        const r = await freereels.trending(frNext.value);
        dedupAppend(r.items); frNext.value = r.next; hasMore.value = !!r.next;
        break;
      }
      // v1.7: NunoDrama kini punya load more (browse halaman berikut).
      case 'nunodrama': { const d = await nunodrama.browse(page.value); dedupAppend(d); hasMore.value = d.length >= 20; break; }
      default: hasMore.value = false; return;
    }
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

watch(activeTab, loadData);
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



