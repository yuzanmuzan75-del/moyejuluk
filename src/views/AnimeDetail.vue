<template>
  <div class="detail page">
    <header class="detail-header">
      <button class="back-btn" @click="$router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="15 18 9 12 15 6"/>
        </svg>
      </button>
      <h1>Detail Anime</h1>
    </header>

    <Loading v-if="loading" />
    <ErrorState v-else-if="error" :message="error" @retry="loadData" />
    
    <template v-else-if="data">
      <!-- Hero -->
      <div class="detail-hero">
        <div class="hero-poster-wrap">
          <!-- v1.5: CoverImg — cover Anichin diambil via blob fetch dengan
               Referer anichin.moe (hotlink protection), bukan <img> biasa. -->
          <CoverImg
            :src="data.poster"
            :alt="data.title"
            :fetch-referer="String(id || '').startsWith('anichin:') ? 'https://anichin.moe/' : ''"
          />
        </div>
        <div class="hero-info">
          <h2 class="hero-title">{{ data.title }}</h2>
          <p v-if="data.episodes" class="hero-meta">{{ data.episodes }} Episode</p>
          <div v-if="data.genreList?.length" class="hero-tags">
            <span v-for="genre in data.genreList.slice(0, 3)" :key="genre.genreId" class="tag">
              {{ genre.title }}
            </span>
          </div>
          <p v-if="data.score" class="hero-score">⭐ {{ data.score }}</p>
        </div>
      </div>

      <!-- Synopsis -->
      <section class="detail-section" v-if="data.synopsis?.paragraphs?.length">
        <h3>Sinopsis</h3>
        <p class="synopsis">{{ data.synopsis.paragraphs.join(' ') }}</p>
      </section>

      <!-- Episodes Grid -->
      <section class="detail-section episode-section" v-if="data.episodeList?.length">
        <h3>Pilih Episode ({{ data.episodeList.length }})</h3>
        <div class="episode-grid">
          <router-link
            v-for="ep in sortedEpisodes"
            :key="ep.episodeId"
            :to="`/watch/anime/${encodeURIComponent(ep.episodeId)}`"
            class="episode-btn"
          >
            {{ ep.eps }}
          </router-link>
        </div>
      </section>

      <!-- Spacer for action bar -->
      <div class="action-spacer"></div>

      <!-- Play Button -->
      <div class="action-bar" v-if="data.episodeList?.length">
        <router-link 
          :to="`/watch/anime/${encodeURIComponent(sortedEpisodes[0]?.episodeId)}`" 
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
import { anime, oploverz, anichin } from '../api';
import CoverImg from '../components/CoverImg.vue';
import Loading from '../components/Loading.vue';
import ErrorState from '../components/ErrorState.vue';

const props = defineProps({ id: String });
const route = useRoute();
const id = props.id || route.params.id;

const data = ref(null);
const loading = ref(true);
const error = ref('');

// Sort episodes by episode number (ascending)
const sortedEpisodes = computed(() => {
  if (!data.value?.episodeList) return [];
  return [...data.value.episodeList].sort((a, b) => a.eps - b.eps);
});

const loadData = async () => {
  loading.value = true;
  error.value = '';

  try {
    // ID ber-prefix sumber ("oploverz:" / "anichin:") -> client sumber itu.
    let res;
    if (id.startsWith('oploverz:')) res = await oploverz.detail(id);
    else if (id.startsWith('anichin:')) res = await anichin.detail(id);
    else res = await anime.detail(id);
    data.value = res?.data || res;
  } catch (e) {
    error.value = 'Gagal memuat detail anime.';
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
  aspect-ratio: 2/3;
  flex-shrink: 0;
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--bg-card);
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

.hero-score {
  font-size: var(--font-size-sm);
  color: #fbbf24;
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

.episode-section {
  padding-bottom: var(--space-md);
}

.action-spacer {
  height: 80px;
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


