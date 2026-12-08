<template>
  <div class="watch page">
    <header class="watch-header">
      <button class="back-btn" @click="$router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="15 18 9 12 15 6"/>
        </svg>
      </button>
      <h1 class="watch-title">{{ data?.title || 'Memuat...' }}</h1>
    </header>

    <Loading v-if="loading" />
    <ErrorState v-else-if="error" :message="error" @retry="loadData" />

    <template v-else-if="data">
      <!-- Video Player -->
      <div class="player-container">
        <iframe 
          v-if="currentStreamUrl"
          :src="currentStreamUrl"
          class="video-player"
          allowfullscreen
          frameborder="0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        ></iframe>
        <div v-else class="player-placeholder">
          <p>Pilih server untuk menonton</p>
        </div>
      </div>

      <!-- Mirrors (info) & Download -->
      <div class="server-section" v-if="mirrors.length || downloadList.length">
        <h3>Server &amp; Download</h3>
        <p class="server-note">Video utama diputar dari server {{ sourceLabel }} (subtitle Indonesia). Kalau macet, coba download di bawah.</p>
        <div v-if="mirrors.length" class="mirror-list">
          <span v-for="m in mirrors" :key="m.provider + m.quality" class="mirror-chip">{{ m.provider }} {{ m.quality }}</span>
        </div>
        <div v-for="dl in downloadList" :key="dl.resolution" class="dl-row">
          <span class="dl-res">{{ dl.resolution }}</span>
          <a v-for="u in dl.urls" :key="u.provider + u.url" :href="u.url" target="_blank" rel="noopener" class="dl-link">{{ u.provider }}</a>
        </div>
      </div>

      <!-- Episode Navigation -->
      <div class="episode-nav">
        <router-link 
          v-if="data.hasPrevEpisode && data.prevEpisode"
          :to="`/watch/anime/${encodeURIComponent(data.prevEpisode.episodeId)}`"
          class="nav-btn prev"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="15 18 9 12 15 6"/>
          </svg>
          Sebelumnya
        </router-link>
        <div v-else class="nav-placeholder"></div>

        <router-link 
          v-if="data.hasNextEpisode && data.nextEpisode"
          :to="`/watch/anime/${encodeURIComponent(data.nextEpisode.episodeId)}`"
          class="nav-btn next"
        >
          Selanjutnya
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="9 18 15 12 9 6"/>
          </svg>
        </router-link>
        <div v-else class="nav-placeholder"></div>
      </div>

      <!-- Back to Anime -->
      <div class="back-to-anime" v-if="data.animeId">
        <router-link :to="`/anime/${encodeURIComponent(data.animeId)}`" class="back-link">
          ← Kembali ke Detail Anime
        </router-link>
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, onMounted, watch } from 'vue';
import { useRoute } from 'vue-router';
import { anime, oploverz, anichin } from '../api';
import Loading from '../components/Loading.vue';
import ErrorState from '../components/ErrorState.vue';

const route = useRoute();
const episodeId = ref(route.params.episodeId);

const data = ref(null);
const loading = ref(true);
const error = ref('');

const mirrors = ref([]);
const downloadList = ref([]);
// v1.3 fix: ref ini sempat hilang (dipakai template tapi tak dideklarasi)
// sehingga semua episode anime error — sekarang dideklarasi.
const currentStreamUrl = ref('');
const sourceLabel = ref('Otakudesu');

const loadData = async () => {
  loading.value = true;
  error.value = '';

  try {
    // Episode ID ber-prefix sumber ("oploverz:" / "anichin:") -> client itu.
    let res;
    if (episodeId.value.startsWith('oploverz:')) {
      res = await oploverz.episode(episodeId.value);
      sourceLabel.value = 'Oploverz';
    } else if (episodeId.value.startsWith('anichin:')) {
      res = await anichin.episode(episodeId.value);
      sourceLabel.value = 'Anichin (Donghua)';
    } else {
      res = await anime.episode(episodeId.value);
      sourceLabel.value = 'Otakudesu';
    }
    data.value = res?.data || res;

    // v1.3 (otakudesu-be): stream_url = embed desustream, putar di iframe.
    currentStreamUrl.value = data.value?.defaultStreamingUrl || '';
    mirrors.value = data.value?.mirrors || [];
    const dl = data.value?.downloadUrls?.mp4 || [];
    downloadList.value = dl.map((d) => ({ resolution: d.resolution, urls: d.urls || [] }));
  } catch (e) {
    error.value = 'Gagal memuat episode.';
    console.error(e);
  } finally {
    loading.value = false;
  }
};

// Watch for route changes
watch(() => route.params.episodeId, (newId) => {
  if (newId) {
    episodeId.value = newId;
    loadData();
  }
});

onMounted(loadData);
</script>

<style scoped>
.watch-header {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  padding: var(--space-md);
  padding-top: calc(var(--space-md) + env(safe-area-inset-top, 0));
  background: var(--bg-primary);
}

.back-btn {
  color: var(--text-primary);
  padding: var(--space-xs);
}

.watch-title {
  font-size: var(--font-size-sm);
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
}

.player-container {
  width: 100%;
  aspect-ratio: 16/9;
  background: #000;
}

.video-player {
  width: 100%;
  height: 100%;
}

.player-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
}

.server-section {
  padding: var(--space-md);
}

.server-section h3 {
  font-size: var(--font-size-sm);
  font-weight: 600;
  margin-bottom: var(--space-sm);
}

.quality-tabs {
  display: flex;
  gap: var(--space-sm);
  margin-bottom: var(--space-md);
  overflow-x: auto;
  scrollbar-width: none;
}

.quality-tabs::-webkit-scrollbar {
  display: none;
}

.quality-btn {
  flex-shrink: 0;
  padding: var(--space-sm) var(--space-md);
  background: var(--bg-card);
  border-radius: var(--radius-md);
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
  font-weight: 500;
  transition: all var(--transition-fast);
}

.quality-btn.active {
  background: var(--accent);
  color: white;
}

.server-list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-sm);
}

.server-btn {
  padding: var(--space-xs) var(--space-md);
  background: var(--bg-card);
  border-radius: var(--radius-sm);
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
  transition: all var(--transition-fast);
}

.server-btn.active {
  background: rgba(255, 107, 53, 0.2);
  color: var(--accent);
}

.episode-nav {
  display: flex;
  justify-content: space-between;
  padding: var(--space-md);
  gap: var(--space-md);
}

.nav-btn {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  padding: var(--space-sm) var(--space-md);
  background: var(--bg-card);
  border-radius: var(--radius-md);
  color: var(--text-primary);
  font-size: var(--font-size-sm);
  text-decoration: none;
}

.nav-placeholder {
  flex: 1;
}

.back-to-anime {
  padding: var(--space-md);
  text-align: center;
}

.back-link {
  color: var(--accent);
  font-size: var(--font-size-sm);
  text-decoration: none;
}
.server-note {
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
  margin-bottom: var(--space-sm);
  line-height: 1.5;
}

.mirror-list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
  margin-bottom: var(--space-sm);
}

.mirror-chip {
  padding: 4px 8px;
  background: var(--bg-card);
  border-radius: var(--radius-sm);
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
}

.dl-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-sm);
  padding: var(--space-sm) 0;
  border-top: 1px solid var(--bg-card);
}

.dl-res {
  font-size: var(--font-size-sm);
  font-weight: 600;
  min-width: 48px;
}

.dl-link {
  padding: 4px 10px;
  background: var(--bg-card);
  border-radius: var(--radius-sm);
  color: var(--accent);
  font-size: var(--font-size-xs);
  text-decoration: none;
}

</style>


