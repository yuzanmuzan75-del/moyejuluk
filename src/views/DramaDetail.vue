<template>
  <div class="detail page">
    <!-- Back Button -->
    <header class="detail-header">
      <button class="back-btn" @click="$router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="15 18 9 12 15 6"/>
        </svg>
      </button>
      <h1>Detail Drama</h1>
    </header>

    <Loading v-if="loading" />
    <ErrorState v-else-if="error" :message="error" @retry="loadData" />
    
    <template v-else-if="data">
      <!-- Hero -->
      <div class="detail-hero">
        <div class="hero-poster-wrap">
          <img 
            v-if="poster" 
            :src="poster" 
            :alt="title"
            class="hero-poster"
            @error="onPosterError"
          />
          <div v-else class="hero-poster-placeholder">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
              <circle cx="8.5" cy="8.5" r="1.5"/>
              <polyline points="21 15 16 10 5 21"/>
            </svg>
          </div>
        </div>
        <div class="hero-info">
          <h2 class="hero-title">{{ title }}</h2>
          <p v-if="episodeCount" class="hero-meta">
            {{ episodeCount }} Episode • {{ platformName }} • NunoDrama
          </p>
          <div v-if="tags.length > 0" class="hero-tags">
            <span v-for="tag in tags.slice(0, 3)" :key="tag" class="tag">{{ tag }}</span>
          </div>
        </div>
      </div>

      <!-- Synopsis -->
      <section class="detail-section" v-if="synopsis">
        <h3>Sinopsis</h3>
        <p class="synopsis">{{ synopsis }}</p>
      </section>

      <!-- Episodes -->
      <section class="detail-section" v-if="episodes.length > 0">
        <h3>Pilih Episode ({{ episodes.length }})</h3>
        <div class="episode-grid">
          <router-link
            v-for="(ep, idx) in episodes"
            :key="ep.chapterId || ep.id || idx"
            :to="getWatchUrl(ep, idx)"
            class="episode-btn"
          >
            {{ getEpNumber(ep, idx) }}
          </router-link>
        </div>
      </section>

      <!-- Play Button -->
      <div class="action-bar">
        <router-link 
          :to="getWatchUrl(episodes[0], 0)" 
          class="play-btn"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
            <polygon points="5 3 19 12 5 21 5 3"/>
          </svg>
          Tonton Sekarang
        </router-link>
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { nunodrama, nunoPlatformName } from '../api';
import Loading from '../components/Loading.vue';
import ErrorState from '../components/ErrorState.vue';

const route = useRoute();
const source = computed(() => route.params.source);
const id = computed(() => route.params.id);
// v2.5: platform NunoDrama dari query (?p=05, default ShortMax).
const platform = computed(() => route.query.p || '05');
const platformName = computed(() => nunoPlatformName(platform.value));

const data = ref(null);
const episodes = ref([]);
const loading = ref(true);
const error = ref('');

// Poster from query param (passed from list page)
const queryPoster = computed(() => route.query.poster || '');

const poster = computed(() => {
  if (!data.value) return queryPoster.value;
  return data.value.cover || queryPoster.value;
});
const title = computed(() => {
  if (!data.value) return '';
  return data.value.title || '';
});
const synopsis = computed(() => {
  if (!data.value) return '';
  return data.value.synopsis || '';
});
const episodeCount = computed(() => {
  if (!data.value) return 0;
  return data.value.totalEpisodes || data.value.episodes || episodes.value.length || 0;
});
const tags = computed(() => {
  if (!data.value) return [];
  return Array.isArray(data.value.genres) ? data.value.genres : [];
});

const posterError = ref(false);
const onPosterError = () => { posterError.value = true; };

const getEpNumber = (ep, idx) => {
  const index = ep.chapterIndex ?? ep.index ?? idx;
  return (typeof index === 'number' ? index : idx) + 1;
};
const getWatchUrl = (ep, idx) => {
  if (!ep) return `/watch/${source.value}/${id.value}/0?p=${platform.value}`;
  const chapterIndex = ep.chapterIndex ?? ep.index ?? idx;
  return `/watch/${source.value}/${id.value}/${chapterIndex}?p=${platform.value}`;
};

const loadData = async () => {
  loading.value = true;
  error.value = '';
  data.value = null;
  episodes.value = [];

  try {
    // v2.5: SATU-SATUNYA sumber drama = NunoDrama. Detail dari situs
    // (sub/dub Indonesia); SEMUA episode yang terdaftar bisa diputar
    // gratis di pemutar resmi situs — tidak ada episode terkunci di sini.
    if (source.value !== 'nunodrama') throw new Error('Sumber tidak dikenali');
    const det = await nunodrama.detail(platform.value, id.value);
    data.value = {
      title: det.title,
      cover: det.cover,
      synopsis: det.synopsis,
      genres: det.genres || [],
      totalEpisodes: det.chapterCount || (det.episodes || []).length,
    };
    episodes.value = (det.episodes || []).map((e, idx) => ({
      chapterId: e.chapterId || e.id, chapterIndex: e.chapterIndex ?? idx,
      title: e.title || `Episode ${idx + 1}`,
    }));
  } catch (e) {
    error.value = 'Gagal memuat detail: ' + (e.message || 'coba lagi.');
    console.error(e);
  } finally {
    loading.value = false;
  }
};

onMounted(loadData);
</script>

<style scoped>
.detail-header {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  padding: var(--space-md);
  padding-top: calc(var(--space-md) + env(safe-area-inset-top, 0));
  position: sticky;
  top: 0;
  background: var(--bg-primary);
  z-index: 10;
}

.back-btn {
  color: var(--text-primary);
  padding: var(--space-xs);
}

.detail-header h1 {
  font-size: var(--font-size-lg);
  font-weight: 600;
}

.detail-hero {
  display: flex;
  gap: var(--space-md);
  padding: var(--space-md);
}

.hero-poster-wrap {
  width: 130px;
  flex-shrink: 0;
}

.hero-poster {
  width: 130px;
  aspect-ratio: 2/3;
  object-fit: cover;
  border-radius: var(--radius-md);
  background: var(--bg-card);
}

.hero-poster-placeholder {
  width: 130px;
  aspect-ratio: 2/3;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-card);
  border-radius: var(--radius-md);
  color: var(--text-secondary);
}

.hero-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.hero-title {
  font-size: var(--font-size-lg);
  font-weight: 600;
  line-height: 1.3;
}

.hero-meta {
  font-size: var(--font-size-sm);
  color: var(--accent);
  font-weight: 500;
}

.hero-tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.tag {
  font-size: 11px;
  padding: 4px 8px;
  background: var(--bg-card);
  border-radius: var(--radius-sm);
  color: var(--text-secondary);
}

.detail-section {
  padding: var(--space-md);
}

.detail-section h3 {
  font-size: var(--font-size-base);
  font-weight: 600;
  margin-bottom: var(--space-sm);
}

.lock-note {
  margin: 0 var(--space-md);
  padding: var(--space-sm) var(--space-md);
  background: rgba(255, 193, 7, 0.12);
  border: 1px solid rgba(255, 193, 7, 0.4);
  border-radius: var(--radius-sm);
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
  line-height: 1.5;
}

.synopsis {
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
  line-height: 1.6;
}

.episode-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(50px, 1fr));
  gap: var(--space-sm);
}

.episode-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-sm);
  background: var(--bg-card);
  border-radius: var(--radius-sm);
  color: var(--text-primary);
  font-size: var(--font-size-sm);
  font-weight: 500;
  text-decoration: none;
  transition: all var(--transition-fast);
}

.episode-btn:hover {
  background: var(--accent);
  color: white;
}

.action-bar {
  position: fixed;
  bottom: calc(var(--navbar-height) + var(--space-md));
  left: var(--space-md);
  right: var(--space-md);
}

.play-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-sm);
  width: 100%;
  padding: var(--space-md);
  background: var(--accent);
  color: white;
  border-radius: var(--radius-md);
  font-weight: 600;
  text-decoration: none;
}
</style>




