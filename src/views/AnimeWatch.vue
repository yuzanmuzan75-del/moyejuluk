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

      <!-- Quality & Server Selection -->
      <div class="server-section" v-if="data.server?.qualities?.length">
        <h3>Pilih Kualitas</h3>
        <div class="quality-tabs">
          <button 
            v-for="quality in data.server.qualities" 
            :key="quality.title"
            class="quality-btn"
            :class="{ active: selectedQuality === quality.title }"
            @click="selectQuality(quality)"
          >
            {{ quality.title }}
          </button>
        </div>

        <div class="server-list" v-if="currentServers.length">
          <button 
            v-for="server in currentServers" 
            :key="server.serverId"
            class="server-btn"
            :class="{ active: selectedServer === server.serverId }"
            @click="selectServer(server)"
          >
            {{ server.title }}
          </button>
        </div>
      </div>

      <!-- Episode Navigation -->
      <div class="episode-nav">
        <router-link 
          v-if="data.hasPrevEpisode && data.prevEpisode"
          :to="`/watch/anime/${data.prevEpisode.episodeId}`"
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
          :to="`/watch/anime/${data.nextEpisode.episodeId}`"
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
        <router-link :to="`/anime/${data.animeId}`" class="back-link">
          ← Kembali ke Detail Anime
        </router-link>
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, onMounted, watch } from 'vue';
import { useRoute } from 'vue-router';
import { anime } from '../api';
import Loading from '../components/Loading.vue';
import ErrorState from '../components/ErrorState.vue';

const route = useRoute();
const episodeId = ref(route.params.episodeId);

const data = ref(null);
const loading = ref(true);
const error = ref('');

const selectedQuality = ref('');
const selectedServer = ref('');
const currentServers = ref([]);
const currentStreamUrl = ref('');

const selectQuality = (quality) => {
  selectedQuality.value = quality.title;
  currentServers.value = quality.serverList || [];
  // Auto-select first server
  if (currentServers.value.length > 0) {
    selectServer(currentServers.value[0]);
  }
};

const selectServer = async (server) => {
  selectedServer.value = server.serverId;
  try {
    const res = await anime.server(server.serverId);
    currentStreamUrl.value = res?.data?.url || '';
  } catch (e) {
    console.error('Error loading server:', e);
    // Fallback to default stream
    currentStreamUrl.value = data.value?.defaultStreamingUrl || '';
  }
};

const loadData = async () => {
  loading.value = true;
  error.value = '';

  try {
    const res = await anime.episode(episodeId.value);
    data.value = res?.data || res;
    
    // Set default stream
    currentStreamUrl.value = data.value?.defaultStreamingUrl || '';
    
    // Auto-select first quality if available
    if (data.value?.server?.qualities?.length) {
      selectQuality(data.value.server.qualities[0]);
    }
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
</style>
