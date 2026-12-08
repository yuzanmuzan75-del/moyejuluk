<template>
  <div class="downloads-page">
    <header class="dl-header">
      <h1>Unduhan</h1>
      <p class="dl-note">Video yang sudah diunduh bisa diputar offline tanpa kuota.
        Disimpan di penyimpanan eksternal aplikasi
        (Android/data/com.moyejuluk.app/files/Moyejuluk).</p>
    </header>

    <!-- Daftar judul (kartu cover per judul) -->
    <div v-if="!selectedKey">
      <div v-if="groups.length === 0" class="dl-empty">
        <p>Belum ada unduhan.</p>
        <p class="hint">Buka episode gratis di Drama (GoodShort, DramaBox,
          FlickReels, ReelShort, FreeReels), lalu ketuk "⬇ Unduh episode ini".
          NunoDrama/ShortMax tidak bisa diunduh karena videonya terproteksi.</p>
      </div>
      <div v-else class="title-grid">
        <article
          v-for="g in groups"
          :key="g.key"
          class="title-card"
          @click="selectedKey = g.key"
        >
          <div class="title-cover">
            <img v-if="g.cover" :src="g.cover" :alt="g.title" loading="lazy" />
            <div v-else class="cover-placeholder">{{ (g.title || '?').charAt(0) }}</div>
          </div>
          <div class="title-info">
            <h2>{{ g.title }}</h2>
            <p class="title-meta">{{ sourceLabel(g.source) }} • {{ g.episodes.length }} episode • {{ formatSize(g.totalSize) }}</p>
            <p class="title-eps">Episode {{ g.episodes.map((e) => e.episode).join(', ') }}</p>
          </div>
          <span class="title-chevron">›</span>
        </article>
      </div>
    </div>

    <!-- Daftar episode SATU judul saja (tidak tercampur judul lain) -->
    <div v-else-if="selectedGroup" class="episodes-view">
      <button class="back-btn" @click="selectedKey = null">← Semua judul</button>
      <div class="ep-title">
        <div class="ep-cover">
          <img v-if="selectedGroup.cover" :src="selectedGroup.cover" :alt="selectedGroup.title" />
          <div v-else class="cover-placeholder">{{ (selectedGroup.title || '?').charAt(0) }}</div>
        </div>
        <div>
          <h2>{{ selectedGroup.title }}</h2>
          <p class="title-meta">{{ sourceLabel(selectedGroup.source) }} • {{ selectedGroup.episodes.length }} episode • {{ formatSize(selectedGroup.totalSize) }}</p>
        </div>
      </div>
      <ul class="ep-list">
        <li v-for="ep in selectedGroup.episodes" :key="ep.id" class="ep-row">
          <button class="ep-play" @click="playEpisode(ep)">
            <span class="ep-num">Episode {{ ep.episode }}</span>
            <span class="ep-size">{{ formatSize(ep.size) }} • {{ ep.kind === 'hls' ? 'HLS' : 'MP4' }}</span>
          </button>
          <button class="ep-delete" @click.stop="deleteEpisode(ep)" title="Hapus episode ini">🗑</button>
        </li>
      </ul>
      <button class="delete-title-btn" @click="deleteTitle(selectedGroup)">
        Hapus semua episode judul ini
      </button>
    </div>

    <!-- Pemutar offline (layar penuh) -->
    <div v-if="playing" class="player-overlay">
      <div class="player-top">
        <button class="player-close" @click="closePlayer">✕ Tutup</button>
        <span class="player-title">{{ playing.title }} — Episode {{ playing.episode }}</span>
      </div>
      <video
        ref="offlineVideoRef"
        class="offline-video"
        controls
        autoplay
        playsinline
        @error="onOfflineError"
      ></video>
      <p v-if="playError" class="play-error">{{ playError }}</p>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue';
import {
  groupDownloads, removeDownload, removeTitleGroup,
  localPlayUrl, formatSize,
} from '../downloads';

const groups = ref([]);
const selectedKey = ref(null);
const selectedGroup = computed(() => groups.value.find((g) => g.key === selectedKey.value) || null);
const playing = ref(null);
const playError = ref('');
const offlineVideoRef = ref(null);
let hlsInstance = null;
let hlsLoadPromise = null;

const sourceLabel = (s) => ({
  dramabox: 'DramaBox', goodshort: 'GoodShort', flickreels: 'FlickReels',
  reelshort: 'ReelShort', freereels: 'FreeReels',
}[s] || s);

const reload = () => { groups.value = groupDownloads(); };

function ensureHls() {
  if (window.Hls) return Promise.resolve(window.Hls);
  if (!hlsLoadPromise) {
    hlsLoadPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/hls.min.js';
      s.onload = () => resolve(window.Hls);
      s.onerror = () => reject(new Error('Gagal memuat hls.js'));
      document.head.appendChild(s);
    });
  }
  return hlsLoadPromise;
}
function destroyHls() {
  if (hlsInstance) { try { hlsInstance.destroy(); } catch { /* abaikan */ } hlsInstance = null; }
}

const playEpisode = async (item) => {
  playError.value = '';
  destroyHls();
  playing.value = item;
  await nextTick();
  const videoEl = offlineVideoRef.value;
  if (!videoEl) return;
  try {
    const url = await localPlayUrl(item);
    if (item.kind === 'hls') {
      const HlsLib = await ensureHls();
      if (!HlsLib || !HlsLib.isSupported()) throw new Error('Perangkat ini tidak mendukung pemutar HLS offline.');
      hlsInstance = new HlsLib();
      hlsInstance.loadSource(url);
      hlsInstance.attachMedia(videoEl);
      hlsInstance.on(HlsLib.Events.MANIFEST_PARSED, () => { videoEl.play().catch(() => {}); });
      hlsInstance.on(HlsLib.Events.ERROR, (_e, data) => {
        if (data?.fatal) playError.value = 'Gagal memutar video offline. ' + (data?.details || '');
      });
    } else {
      videoEl.src = url;
      await videoEl.play().catch(() => {});
    }
  } catch (e) {
    playError.value = 'Gagal memutar video offline. ' + (e.message || '');
  }
};
const closePlayer = () => {
  destroyHls();
  const videoEl = offlineVideoRef.value;
  if (videoEl) { try { videoEl.pause(); } catch { /* abaikan */ } videoEl.removeAttribute('src'); }
  playing.value = null;
  playError.value = '';
};
const onOfflineError = () => {
  if (!playing.value) return;
  playError.value = 'Gagal memutar video offline. Berkas mungkin rusak — coba unduh ulang.';
};
const deleteEpisode = async (item) => {
  if (!confirm(`Hapus Episode ${item.episode} "${item.title}" dari unduhan?`)) return;
  if (playing.value?.id === item.id) closePlayer();
  await removeDownload(item);
  reload();
  if (selectedGroup.value && selectedGroup.value.episodes.length === 0) selectedKey.value = null;
};
const deleteTitle = async (group) => {
  if (!confirm(`Hapus semua ${group.episodes.length} episode "${group.title}" dari unduhan?`)) return;
  if (playing.value && group.episodes.some((e) => e.id === playing.value.id)) closePlayer();
  await removeTitleGroup(group.key);
  selectedKey.value = null;
  reload();
};

onMounted(reload);
onUnmounted(() => { destroyHls(); });
</script>

<style scoped>
.downloads-page { padding: 16px 16px 110px; max-width: 720px; margin: 0 auto; }
.dl-header h1 { font-size: 22px; margin: 4px 0; }
.dl-note { font-size: 13px; opacity: 0.7; line-height: 1.5; margin: 0 0 16px; }
.dl-empty { text-align: center; padding: 48px 16px; opacity: 0.85; }
.dl-empty .hint { font-size: 13px; opacity: 0.7; line-height: 1.6; }
.title-grid { display: flex; flex-direction: column; gap: 12px; }
.title-card {
  display: flex; align-items: center; gap: 12px;
  background: var(--bg-secondary, #1d1e20); border: 1px solid rgba(255,255,255,0.08);
  border-radius: 12px; padding: 10px; cursor: pointer;
}
.title-cover, .ep-cover { width: 64px; height: 88px; flex-shrink: 0; border-radius: 8px; overflow: hidden; background: #2d2d2d; }
.title-cover img, .ep-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.cover-placeholder {
  width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;
  font-size: 32px; font-weight: 700; color: #fff;
  background: linear-gradient(135deg, #f6610f, #8e2de2);
}
.title-info { flex: 1; min-width: 0; }
.title-info h2 { font-size: 16px; margin: 0 0 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.title-meta { font-size: 12px; opacity: 0.7; margin: 0 0 4px; }
.title-eps { font-size: 12px; opacity: 0.85; margin: 0; }
.title-chevron { font-size: 24px; opacity: 0.5; padding: 0 4px; }
.back-btn {
  background: none; border: none; color: #ff6b35; font-size: 15px; font-weight: 600;
  cursor: pointer; padding: 4px 0 12px;
}
.ep-title { display: flex; gap: 12px; align-items: center; margin-bottom: 16px; }
.ep-title h2 { font-size: 18px; margin: 0 0 4px; }
.ep-list { list-style: none; padding: 0; margin: 0 0 16px; display: flex; flex-direction: column; gap: 8px; }
.ep-row { display: flex; gap: 8px; }
.ep-play {
  flex: 1; display: flex; justify-content: space-between; align-items: center;
  background: var(--bg-secondary, #1d1e20); border: 1px solid rgba(255,255,255,0.08);
  border-radius: 10px; padding: 12px 14px; color: inherit; cursor: pointer; text-align: left;
}
.ep-num { font-size: 15px; font-weight: 600; }
.ep-size { font-size: 12px; opacity: 0.7; }
.ep-delete { background: none; border: 1px solid rgba(255,255,255,0.15); border-radius: 10px; padding: 0 12px; font-size: 16px; cursor: pointer; }
.delete-title-btn {
  width: 100%; padding: 12px; border-radius: 10px; cursor: pointer;
  border: 1px solid #c0392b; background: transparent; color: #e74c3c; font-weight: 600;
}
.player-overlay {
  position: fixed; inset: 0; z-index: 200; background: #000;
  display: flex; flex-direction: column;
}
.player-top { display: flex; align-items: center; gap: 12px; padding: 12px; }
.player-close { background: #f6610f; color: #fff; border: none; border-radius: 8px; padding: 8px 14px; font-weight: 600; cursor: pointer; }
.player-title { font-size: 14px; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.offline-video { flex: 1; width: 100%; background: #000; }
.play-error { color: #ff8a80; text-align: center; padding: 8px 16px; font-size: 13px; }
</style>
