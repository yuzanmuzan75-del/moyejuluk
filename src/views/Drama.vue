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
        @click="activeTab = tab.id"
      >
        {{ tab.label }}
      </button>
    </div>
    <p v-if="activeSourceNote" class="source-note">{{ activeSourceNote }}</p>

    <!-- API Key Settings -->
    <details class="key-settings">
      <summary>Pengaturan Key Gratis (APIShort / DramaBos / DramaAPI)</summary>
      <p class="key-hint">Key gratis milik kamu sendiri — daftar di apishort.com/dashboard, dramabos.live/register, dramaapi.live/register. Key hanya tersimpan di HP ini, tidak dikirim ke mana-mana. Kosong = sumber itu nonaktif.</p>
      <div v-for="k in keyFields" :key="k.id" class="key-row">
        <label>{{ k.label }}</label>
        <div class="key-input-row">
          <input :type="showKey[k.id] ? 'text' : 'password'" v-model="keyValues[k.id]" :placeholder="k.placeholder" />
          <button class="mini-btn" @click="showKey[k.id] = !showKey[k.id]">{{ showKey[k.id] ? 'Sembunyi' : 'Lihat' }}</button>
          <button class="mini-btn primary" @click="saveKey(k.id)">Simpan</button>
        </div>
        <p class="key-status">{{ k.status }}</p>
      </div>
    </details>

    <!-- Content -->
    <div class="content-container">
      <Loading v-if="loading" text="Memuat drama..." />
      <ErrorState v-else-if="error" :message="error" @retry="loadData" />
      <div v-else class="content-grid">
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
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import {
  DRAMA_SOURCES, settings,
  goodshort, flickreelsWeb, shortmaxWeb, reelshortWeb, freereels,
  apishort, dramabosLive, dramaapi,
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
const page = ref(1);
const hasMore = ref(false);

const activeSourceNote = computed(() => {
  const t = tabs.find((x) => x.id === activeTab.value);
  return t ? t.note : '';
});

const keyFields = [
  { id: 'apishort', label: 'APIShort — gratis permanen 100 req/hari', placeholder: 'Key APIShort (apishort.com/dashboard)', status: 'ShortMax dubbing Indonesia. Daftar gratis, tanpa kartu.' },
  { id: 'dramabos', label: 'DramaBos — gratis permanen 1.000 req/bulan', placeholder: 'Key DramaBos (dramabos.live/register)', status: '42 platform drama pendek.' },
  { id: 'dramaapi', label: 'DramaAPI — TRIAL 7 hari saja', placeholder: 'Key DramaAPI (dramaapi.live/register)', status: 'Bukan gratis permanen — setelah 7 hari trial habis, berbayar $15/bulan. Jangan jadikan andalan.' },
];
const keyValues = ref({ apishort: settings.getApiKey('apishort'), dramabos: settings.getApiKey('dramabos'), dramaapi: settings.getApiKey('dramaapi') });
const showKey = ref({});
const saveKey = (id) => {
  settings.setApiKey(id, keyValues.value[id]);
  if (activeTab.value === id) loadData();
};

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
      case 'goodshort': res = await goodshort.trending(); break;
      case 'flickreels': { const h = await flickreelsWeb.home(); res = h.all; break; }
      case 'shortmax': res = await shortmaxWeb.home(); hasMore.value = true; break;
      case 'reelshort': res = await reelshortWeb.home(); break;
      case 'freereels': res = await freereels.feed(); break;
      case 'apishort': res = await apishort.popular(); hasMore.value = true; break;
      case 'dramabos': res = await dramabosLive.home(); hasMore.value = true; break;
      case 'dramaapi': res = await dramaapi.home(); hasMore.value = true; break;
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

const loadMore = async () => {
  if (loadingMore.value) return;
  loadingMore.value = true;
  page.value++;
  try {
    let res = [];
    switch (activeTab.value) {
      case 'shortmax': { const d = await shortmaxWeb.home(); res = d; break; }
      case 'apishort': res = await apishort.popular(); break;
      case 'dramabos': res = await dramabosLive.home(); break;
      case 'dramaapi': res = await dramaapi.home(); break;
      default: hasMore.value = false; return;
    }
    const list = Array.isArray(res) ? res : [];
    if (list.length === 0) hasMore.value = false;
    else items.value = [...items.value, ...list];
  } catch (e) {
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
.source-note {
  padding: 0 var(--space-md); margin-bottom: var(--space-md);
  font-size: var(--font-size-xs); color: var(--text-secondary);
}
.key-settings {
  margin: 0 var(--space-md) var(--space-md); padding: var(--space-sm) var(--space-md);
  background: var(--bg-card); border-radius: var(--radius-md);
  font-size: var(--font-size-sm); color: var(--text-secondary);
}
.key-settings summary { cursor: pointer; font-weight: 600; color: var(--text-primary); }
.key-hint { margin: var(--space-sm) 0; font-size: var(--font-size-xs); line-height: 1.5; }
.key-row { margin-top: var(--space-sm); }
.key-row label { font-weight: 600; color: var(--text-primary); font-size: var(--font-size-xs); }
.key-input-row { display: flex; gap: var(--space-xs); margin-top: 4px; }
.key-input-row input {
  flex: 1; min-width: 0; background: var(--bg-primary); border: 1px solid var(--hatch-widget-border, #444);
  border-radius: var(--radius-sm); padding: var(--space-xs) var(--space-sm);
  color: var(--text-primary); font-size: var(--font-size-sm);
}
.mini-btn {
  padding: var(--space-xs) var(--space-sm); background: var(--bg-primary);
  border-radius: var(--radius-sm); color: var(--text-secondary); font-size: var(--font-size-xs);
  white-space: nowrap;
}
.mini-btn.primary { background: var(--accent); color: white; }
.key-status { font-size: var(--font-size-xs); color: var(--text-muted); margin-top: 2px; }
.content-container { padding: 0 var(--space-md); }
.content-grid {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: var(--space-md);
}
.empty-state { text-align: center; padding: var(--space-xl); color: var(--text-secondary); }
.load-more { padding: var(--space-lg) 0; text-align: center; }
.load-more-btn {
  background: var(--bg-card); color: var(--text-primary);
  padding: var(--space-md) var(--space-xl); border-radius: var(--radius-md); font-weight: 500;
}
.load-more-btn:disabled { opacity: 0.5; }
</style>
