<template>
  <!-- v1.5: swipe vertikal = ganti episode (↑ berikut, ↓ sebelum).
       Catatan: pemutar anime adalah iframe lintas origin, jadi gesture
       yang dimulai DI ATAS video ditelan iframe dan tidak sampai ke
       aplikasi — swipe bekerja dari area di luar video (header/server/
       navigasi). Tombol Sebelumnya/Selanjutnya di bawah selalu jalan. -->
  <div
    class="watch page"
    @touchstart.passive="onTouchStart"
    @touchend.passive="onTouchEnd"
  >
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
          :key="currentStreamUrl"
          :src="currentStreamUrl"
          class="video-player"
          allowfullscreen
          frameborder="0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          @load="onFrameLoad"
          @error="onFrameError"
        ></iframe>
        <div v-else class="player-placeholder">
          <p>{{ playerNote || 'Pilih server untuk menonton' }}</p>
        </div>
      </div>

      <!-- v1.4: clickable server buttons. One tap = switch server.
           Otakudesu mirrors are resolved lazily (content token -> embed URL).
           If a server fails, the app auto-tries the next one. -->
      <div class="server-section" v-if="servers.length">
        <h3>Server ({{ servers.length }}) — ketuk untuk ganti</h3>
        <p class="server-note">Video diputar dari {{ sourceLabel }} (subtitle Indonesia). Kalau hitam/macet, ketuk server lain di bawah.</p>
        <div class="server-list">
          <button
            v-for="(s, i) in servers"
            :key="s.name + i"
            class="server-btn"
            :class="{ active: i === activeServer, failed: failedServers.has(i) }"
            :disabled="resolving === i"
            @click="playServer(i)"
          >
            {{ resolving === i ? 'Memuat...' : s.name }}
          </button>
        </div>
        <p v-if="autoMsg" class="auto-msg">{{ autoMsg }}</p>
      </div>

      <!-- v1.4: all servers failed -> cross-source fallback -->
      <div v-if="allFailed" class="fallback-box">
        <p class="fallback-title">Semua server {{ sourceLabel }} gagal untuk episode ini.</p>
        <p class="fallback-note">Coba judul yang sama di sumber lain:</p>
        <div class="fallback-btns">
          <button class="fallback-btn" :disabled="altLoading" @click="findAltSources">
            {{ altLoading ? 'Mencari...' : 'Coba sumber lain' }}
          </button>
        </div>
        <div v-if="altResults.length" class="alt-list">
          <router-link
            v-for="alt in altResults"
            :key="alt.src + alt.id"
            :to="alt.watchId ? `/watch/anime/${encodeURIComponent(alt.watchId)}` : `/anime/${encodeURIComponent(alt.id)}`"
            class="alt-item"
          >
            ▶ {{ alt.srcLabel }} — {{ alt.title }}
          </router-link>
        </div>
        <p v-else-if="altSearched" class="fallback-note">Tidak ditemukan judul yang sama di sumber lain.</p>
      </div>

      <!-- Download -->
      <div class="server-section" v-if="downloadList.length">
        <h3>Download</h3>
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

      <!-- v1.5: toast + petunjuk swipe -->
      <p v-if="swipeToast" class="swipe-toast-line">{{ swipeToast }}</p>
      <p class="swipe-hint-line">Geser ↑ episode berikut • ↓ episode sebelum (dari luar area video)</p>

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
import { useRoute, useRouter } from 'vue-router';
import { anime, oploverz, anichin } from '../api';
import Loading from '../components/Loading.vue';
import ErrorState from '../components/ErrorState.vue';

const route = useRoute();
const router = useRouter();
const episodeId = ref(route.params.episodeId);

const data = ref(null);
const loading = ref(true);
const error = ref('');

const servers = ref([]);
const activeServer = ref(-1);
const failedServers = ref(new Set());
const resolving = ref(-1);
const currentStreamUrl = ref('');
const sourceLabel = ref('Otakudesu');
const playerNote = ref('');
const autoMsg = ref('');
const allFailed = ref(false);
const downloadList = ref([]);
const altResults = ref([]);
const altSearched = ref(false);
const altLoading = ref(false);

let frameTimer = null;
const clearFrameTimer = () => { if (frameTimer) { clearTimeout(frameTimer); frameTimer = null; } };

const sourceOf = (id) => {
  if (String(id || '').startsWith('oploverz:')) return 'oploverz';
  if (String(id || '').startsWith('anichin:')) return 'anichin';
  return 'otakudesu';
};

const loadData = async () => {
  loading.value = true;
  error.value = '';
  servers.value = [];
  activeServer.value = -1;
  failedServers.value = new Set();
  currentStreamUrl.value = '';
  allFailed.value = false;
  altResults.value = [];
  altSearched.value = false;
  autoMsg.value = '';
  playerNote.value = '';
  clearFrameTimer();

  try {
    const src = sourceOf(episodeId.value);
    let res;
    if (src === 'oploverz') {
      res = await oploverz.episode(episodeId.value);
      sourceLabel.value = 'Oploverz';
    } else if (src === 'anichin') {
      res = await anichin.episode(episodeId.value);
      sourceLabel.value = 'Anichin (Donghua)';
    } else {
      res = await anime.episode(episodeId.value);
      sourceLabel.value = 'Otakudesu';
    }
    data.value = res?.data || res;

    // v1.4: build ONE server list for all 3 sources.
    // Otakudesu: servers[] with content tokens (url resolved lazily on tap,
    // best one pre-resolved by the API layer). Anichin: servers[] with src
    // URLs, already ranked best-first. Oploverz: single streaming URL.
    if (Array.isArray(data.value?.servers) && data.value.servers.length) {
      servers.value = data.value.servers.map((s) => ({
        name: s.name || s.provider || 'Server',
        url: s.src || s.url || '',
        content: s.content || '',
        embeddable: typeof s.embeddable === 'boolean' ? s.embeddable : null,
      }));
    } else if (data.value?.defaultStreamingUrl) {
      servers.value = [{ name: sourceLabel.value, url: data.value.defaultStreamingUrl, content: '', embeddable: null }];
    }
    const dl = data.value?.downloadUrls?.mp4 || [];
    downloadList.value = dl.map((d) => ({ resolution: d.resolution, urls: d.urls || [] }));

    // Anichin: prev/next are not in the episode payload — compute them
    // from the series detail (episode list), like the site does.
    if (src === 'anichin' && data.value?.animeId) {
      try {
        const det = await anichin.detail(data.value.animeId);
        const eps = det?.data?.episodeList || [];
        const idx = eps.findIndex((e) => String(e.episodeId).replace(/^anichin:/, '') === String(episodeId.value).replace(/^anichin:/, ''));
        if (idx >= 0) {
          if (idx + 1 < eps.length) { data.value.hasNextEpisode = true; data.value.nextEpisode = { episodeId: eps[idx + 1].episodeId }; }
          if (idx - 1 >= 0) { data.value.hasPrevEpisode = true; data.value.prevEpisode = { episodeId: eps[idx - 1].episodeId }; }
        }
      } catch { /* prev/next stays hidden, playback unaffected */ }
    }

    if (!servers.value.length) {
      error.value = 'Tidak ada server video untuk episode ini. Coba episode lain.';
      return;
    }
    // Start with the first server (already best-ranked by the API layer).
    await playServer(0, true);
  } catch (e) {
    error.value = 'Gagal memuat episode dari ' + sourceLabel.value + '. Periksa internet, lalu coba lagi.';
    console.error(e);
  } finally {
    loading.value = false;
  }
};

// v1.4: play one server. Otakudesu servers carry a content token — resolve
// it to a real embed URL on tap; skip it if the API says not embeddable.
const playServer = async (i, first = false) => {
  if (i < 0 || i >= servers.value.length) return;
  const s = servers.value[i];
  activeServer.value = i;
  autoMsg.value = '';
  clearFrameTimer();

  if (s.url) {
    currentStreamUrl.value = s.url;
    armFrameWatch(i);
    return;
  }
  if (s.content) {
    resolving.value = i;
    try {
      const r = await anime.mirror(s.content);
      if (!r?.url) throw new Error('mirror kosong');
      s.url = r.url;
      s.embeddable = !!r.embeddable;
      if (!r.embeddable) {
        failedServers.value.add(i);
        autoMsg.value = `Server ${s.name} tidak bisa diputar (embed diblokir), mencoba server berikutnya...`;
        await tryNext(i);
        return;
      }
      currentStreamUrl.value = r.url;
      armFrameWatch(i);
    } catch {
      failedServers.value.add(i);
      autoMsg.value = `Server ${s.name} gagal, mencoba server berikutnya...`;
      await tryNext(i);
    } finally {
      resolving.value = -1;
    }
    return;
  }
  // Server with neither URL nor token — skip it.
  failedServers.value.add(i);
  await tryNext(i);
};

const tryNext = async (fromIdx) => {
  for (let j = fromIdx + 1; j < servers.value.length; j++) {
    if (failedServers.value.has(j)) continue;
    const s = servers.value[j];
    if (s.content && !s.url) {
      // Resolve lazily; playServer handles skip-on-failure.
      await playServer(j);
      if (currentStreamUrl.value) return;
      continue;
    }
    if (s.url) {
      activeServer.value = j;
      currentStreamUrl.value = s.url;
      armFrameWatch(j);
      return;
    }
  }
  // Nothing left to try.
  currentStreamUrl.value = '';
  playerNote.value = 'Semua server gagal. Coba sumber lain di bawah.';
  allFailed.value = true;
};

// If the iframe never fires load within 15s, treat the server as dead
// and auto-try the next one (embeds that are blocked often never load).
const armFrameWatch = (i) => {
  clearFrameTimer();
  frameTimer = setTimeout(() => {
    if (activeServer.value !== i) return;
    failedServers.value.add(i);
    autoMsg.value = `Server ${servers.value[i]?.name || ''} tidak merespons, mencoba server berikutnya...`;
    tryNext(i);
  }, 15000);
};

const onFrameLoad = () => { clearFrameTimer(); autoMsg.value = ''; };
const onFrameError = () => {
  clearFrameTimer();
  if (activeServer.value >= 0) {
    failedServers.value.add(activeServer.value);
    tryNext(activeServer.value);
  }
};

// v1.5: ganti episode dengan swipe vertikal (↑ berikut, ↓ sebelum).
// Sama seperti Watch drama, ambang 60px + dominan vertikal. Batas:
// gesture yang dimulai di atas iframe video tidak sampai ke aplikasi
// (iframe lintas origin menelan sentuhan), jadi swipe anime hanya
// bekerja dari area di luar video; tombol Sebelumnya/Selanjutnya tetap
// jalan penuh.
const touchStartX = ref(0);
const touchStartY = ref(0);
const swipeToast = ref('');
let swipeToastTimer = null;
const showSwipeToast = (msg) => {
  swipeToast.value = msg;
  if (swipeToastTimer) clearTimeout(swipeToastTimer);
  swipeToastTimer = setTimeout(() => { swipeToast.value = ''; }, 1800);
};
const goEpisode = (dir) => {
  const target = dir > 0 ? data.value?.nextEpisode : data.value?.prevEpisode;
  const has = dir > 0 ? data.value?.hasNextEpisode : data.value?.hasPrevEpisode;
  if (!has || !target?.episodeId) {
    showSwipeToast(dir > 0 ? 'Sudah episode terakhir' : 'Sudah episode pertama');
    return;
  }
  router.push(`/watch/anime/${encodeURIComponent(target.episodeId)}`);
};
const onTouchStart = (e) => {
  const t = e.changedTouches?.[0];
  if (!t) return;
  touchStartX.value = t.clientX;
  touchStartY.value = t.clientY;
};
const onTouchEnd = (e) => {
  const t = e.changedTouches?.[0];
  if (!t) return;
  const dx = t.clientX - touchStartX.value;
  const dy = t.clientY - touchStartY.value;
  if (Math.abs(dy) < 60 || Math.abs(dy) < Math.abs(dx) * 1.5) return;
  if (dy < 0) goEpisode(1); // geser ke atas = episode berikutnya
  else goEpisode(-1); // geser ke bawah = episode sebelumnya
};

// v1.4: cross-source fallback — same title on the other two sources.
const cleanTitle = (t) => String(t || '')
  .replace(/\s+episode\s+\d+.*$/i, '')
  .replace(/\s+subtitle\s+indonesia.*$/i, '')
  .replace(/\s+sub\s+indo.*$/i, '')
  .trim();

const findAltSources = async () => {
  altLoading.value = true;
  altSearched.value = false;
  altResults.value = [];
  const title = cleanTitle(data.value?.title);
  if (!title) { altLoading.value = false; altSearched.value = true; return; }
  const cur = sourceOf(episodeId.value);
  const jobs = [];
  if (cur !== 'otakudesu') jobs.push(anime.search(title).then((r) => ({ src: 'otakudesu', srcLabel: 'Otakudesu', list: r?.data?.animeList || [] })).catch(() => null));
  if (cur !== 'oploverz') jobs.push(oploverz.search(title).then((r) => ({ src: 'oploverz', srcLabel: 'Oploverz', list: r?.data?.animeList || [] })).catch(() => null));
  if (cur !== 'anichin') jobs.push(anichin.search(title).then((r) => ({ src: 'anichin', srcLabel: 'Anichin', list: r?.data?.animeList || [] })).catch(() => null));
  const settled = await Promise.allSettled(jobs);
  const out = [];
  for (const s of settled) {
    if (s.status !== 'fulfilled' || !s.value) continue;
    const best = s.value.list[0];
    if (!best) continue;
    out.push({ src: s.value.src, srcLabel: s.value.srcLabel, id: best.animeId || best.slug, watchId: best.watchId || '', title: best.title });
  }
  altResults.value = out;
  altSearched.value = true;
  altLoading.value = false;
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
  padding: var(--space-md);
  text-align: center;
}

.server-section {
  padding: var(--space-md);
}

.server-section h3 {
  font-size: var(--font-size-sm);
  font-weight: 600;
  margin-bottom: var(--space-sm);
}

.server-note {
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
  margin-bottom: var(--space-sm);
}

.server-list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-sm);
}

.server-btn {
  padding: var(--space-sm) var(--space-md);
  background: var(--bg-card);
  border-radius: var(--radius-md);
  color: var(--text-primary);
  font-size: var(--font-size-sm);
  font-weight: 500;
}

.server-btn.active {
  background: var(--accent);
  color: white;
}

.server-btn.failed {
  opacity: 0.45;
  text-decoration: line-through;
}

.server-btn:disabled {
  opacity: 0.6;
}

.auto-msg {
  font-size: var(--font-size-xs);
  color: var(--accent);
  margin-top: var(--space-sm);
}

.fallback-box {
  margin: var(--space-md);
  padding: var(--space-md);
  background: var(--bg-card);
  border-radius: var(--radius-md);
  text-align: center;
}

.fallback-title {
  font-weight: 600;
  margin-bottom: var(--space-sm);
}

.fallback-note {
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
  margin: var(--space-sm) 0;
}

.fallback-btns {
  display: flex;
  gap: var(--space-sm);
  justify-content: center;
  flex-wrap: wrap;
}

.fallback-btn {
  padding: var(--space-sm) var(--space-md);
  background: var(--accent);
  border-radius: var(--radius-md);
  color: white;
  font-size: var(--font-size-sm);
  font-weight: 600;
}

.fallback-btn:disabled {
  opacity: 0.6;
}

.alt-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  margin-top: var(--space-md);
  text-align: left;
}

.alt-item {
  display: block;
  padding: var(--space-sm) var(--space-md);
  background: var(--bg-primary);
  border-radius: var(--radius-md);
  color: var(--text-primary);
  font-size: var(--font-size-sm);
}

.dl-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-sm);
  align-items: center;
  padding: var(--space-xs) 0;
}

.dl-res {
  font-size: var(--font-size-sm);
  font-weight: 600;
  min-width: 56px;
}

.dl-link {
  font-size: var(--font-size-sm);
  color: var(--accent);
  padding: var(--space-xs) var(--space-sm);
  background: var(--bg-primary);
  border-radius: var(--radius-sm);
}

.episode-nav {
  display: flex;
  justify-content: space-between;
  gap: var(--space-md);
  padding: var(--space-md);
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
  font-weight: 500;
}

.nav-placeholder {
  flex: 1;
}

/* v1.5: toast + petunjuk swipe ganti episode */
.swipe-toast-line {
  text-align: center;
  color: var(--accent);
  font-size: var(--font-size-sm);
  font-weight: 600;
  padding: 0 var(--space-md);
}

.swipe-hint-line {
  text-align: center;
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
  padding: 0 var(--space-md) var(--space-sm);
}

.back-to-anime {
  padding: 0 var(--space-md) calc(var(--navbar-height) + var(--space-xl));
  text-align: center;
}

.back-link {
  color: var(--accent);
  font-size: var(--font-size-sm);
}
</style>

