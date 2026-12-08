<template>
  <img
    v-if="displaySrc && !failed"
    :key="displaySrc"
    :src="displaySrc"
    :alt="alt"
    loading="lazy"
    :referrerpolicy="fetchReferer ? undefined : 'no-referrer'"
    @error="onImgError"
  />
  <div v-else class="cover-placeholder">
    <span>{{ alt?.charAt(0) || '?' }}</span>
  </div>
</template>

<script setup>
import { ref, watch, onMounted, onUnmounted } from 'vue';
import { fetchCoverBlob } from '../api';

// v1.5: cover image that survives hotlink protection.
// Some hosts (anichin.moe) reject direct <img> loads: the Capacitor
// WebView sends no Referer (or Referer https://localhost/) and the
// server answers Cloudflare HTTP 403 -> black cover. The same URL with
// `Referer: https://anichin.moe/` returns 200 (verified 2026-12-08).
// A plain <img> cannot set Referer, so when `fetchReferer` is given we
// fetch the bytes natively with that Referer (CapacitorHttp) and show a
// blob: URL instead. Fallback chain: blob -> direct <img> -> placeholder
// (first letter, never a black box).
const props = defineProps({
  src: { type: String, default: '' },
  alt: { type: String, default: '' },
  // e.g. 'https://anichin.moe/' — empty = plain <img> like before.
  fetchReferer: { type: String, default: '' },
});

const displaySrc = ref('');
const failed = ref(false);
let token = 0;

const load = async () => {
  const myToken = ++token;
  failed.value = false;
  displaySrc.value = '';
  if (!props.src) { failed.value = true; return; }
  if (props.fetchReferer) {
    try {
      const blobUrl = await fetchCoverBlob(props.src, props.fetchReferer);
      if (myToken !== token) return;
      displaySrc.value = blobUrl;
      return;
    } catch { /* fall through to direct <img> */ }
  }
  if (myToken !== token) return;
  displaySrc.value = props.src;
};

const onImgError = () => {
  // Direct <img> failed (e.g. hotlink 403) and there is no other
  // fallback left — show the placeholder instead of a black box.
  failed.value = true;
};

watch(() => [props.src, props.fetchReferer], load);
onMounted(load);
onUnmounted(() => { token++; });
</script>

<style scoped>
img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.cover-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, var(--accent, #ff6b35), #7b2ff7);
  color: white;
  font-size: var(--font-size-xl);
  font-weight: 700;
  text-transform: uppercase;
}
</style>
