<template>
  <div class="app">
    <!-- Loading screen while checking auth -->
    <div v-if="authLoading" class="app-loading">
      <div class="loader"></div>
    </div>

    <template v-else>
      <router-view v-slot="{ Component }">
        <transition name="fade" mode="out-in">
          <component :is="Component" />
        </transition>
      </router-view>
      
      <!-- Show navbar only when authenticated and not on auth pages -->
      <Navbar v-if="!isAuthPage" />

      <!-- Subscription Popup -->
      <SubscriptionPopup 
        v-if="showSubscriptionPopup" 
        :show="showSubscriptionPopup"
        @close="showSubscriptionPopup = false"
        @subscribed="onSubscribed"
      />

      <!-- Exit confirmation (tombol Back di halaman utama) -->
      <div v-if="showExitConfirm" class="exit-overlay" @click.self="showExitConfirm = false">
        <div class="exit-dialog">
          <h3>Keluar aplikasi?</h3>
          <p>Apakah kamu yakin ingin keluar dari Moyejuluk?</p>
          <div class="exit-actions">
            <button class="exit-btn no" @click="showExitConfirm = false">Tidak</button>
            <button class="exit-btn yes" @click="exitApp">Ya</button>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, provide } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import Navbar from './components/Navbar.vue';
import SubscriptionPopup from './components/SubscriptionPopup.vue';
import { useAuth } from './composables/useAuth';
import { useSubscription } from './composables/useSubscription';

const route = useRoute();
const router = useRouter();

// Konfirmasi keluar: Back di halaman utama -> dialog Ya/Tidak;
// Back di halaman dalam -> kembali seperti biasa.
const showExitConfirm = ref(false);
const MAIN_ROUTES = ['/', '/drama', '/anime', '/komik', '/search', '/account'];
const exitApp = async () => {
  showExitConfirm.value = false;
  try {
    await CapApp.exitApp();
  } catch {
    // Bukan native (mis. web preview): tidak bisa keluar paksa.
  }
};
const { init, isAuthenticated, loading: authLoading } = useAuth();
const { isSubscribed, canWatchDrama, canReadKomik } = useSubscription();

const showSubscriptionPopup = ref(false);

// Check if on auth pages
const isAuthPage = computed(() => {
  return route.path === '/login' || route.path === '/register';
});

// Provide subscription methods to child components
const showPaywall = () => {
  showSubscriptionPopup.value = true;
};

provide('showPaywall', showPaywall);
provide('isSubscribed', isSubscribed);
provide('canWatchDrama', canWatchDrama);
provide('canReadKomik', canReadKomik);

const onSubscribed = () => {
  showSubscriptionPopup.value = false;
};

onMounted(async () => {
  await init();
  if (Capacitor.isNativePlatform()) {
    CapApp.addListener('backButton', () => {
      if (showExitConfirm.value) {
        showExitConfirm.value = false;
        return;
      }
      if (MAIN_ROUTES.includes(route.path)) {
        showExitConfirm.value = true;
      } else {
        router.back();
      }
    });
  }
});
</script>

<style>
.app {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.app-loading {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-primary);
  z-index: 9999;
}

.loader {
  width: 40px;
  height: 40px;
  border: 3px solid rgba(255, 255, 255, 0.1);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.exit-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10000;
  padding: var(--space-md);
}

.exit-dialog {
  background: var(--bg-card);
  border-radius: var(--radius-md);
  padding: var(--space-lg);
  width: 100%;
  max-width: 320px;
  text-align: center;
}

.exit-dialog h3 {
  font-size: var(--font-size-lg);
  font-weight: 600;
  margin-bottom: var(--space-sm);
}

.exit-dialog p {
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
  margin-bottom: var(--space-lg);
}

.exit-actions {
  display: flex;
  gap: var(--space-sm);
}

.exit-btn {
  flex: 1;
  padding: var(--space-md);
  border-radius: var(--radius-md);
  font-weight: 600;
}

.exit-btn.no {
  background: var(--bg-primary);
  color: var(--text-primary);
}

.exit-btn.yes {
  background: var(--accent);
  color: white;
}
</style>

