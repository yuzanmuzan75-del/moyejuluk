import { createRouter, createWebHashHistory } from 'vue-router';
import { supabase } from './supabase';

const routes = [
    // Auth routes (no auth required)
    {
        path: '/login',
        name: 'Login',
        component: () => import('./views/Login.vue'),
        meta: { guest: true },
    },
    {
        path: '/register',
        name: 'Register',
        component: () => import('./views/Register.vue'),
        meta: { guest: true },
    },
    // Protected routes
    {
        path: '/',
        name: 'Home',
        component: () => import('./views/Home.vue'),
        meta: {},
    },
    {
        path: '/drama',
        name: 'Drama',
        component: () => import('./views/Drama.vue'),
        meta: {},
    },
    {
        path: '/anime',
        name: 'Anime',
        component: () => import('./views/Anime.vue'),
        meta: {},
    },
    {
        path: '/komik',
        name: 'Komik',
        component: () => import('./views/Komik.vue'),
        meta: {},
    },
    {
        path: '/search',
        name: 'Search',
        component: () => import('./views/Search.vue'),
        meta: {},
    },
    {
        path: '/account',
        name: 'Account',
        component: () => import('./views/Account.vue'),
        meta: {},
    },
    {
        path: '/drama/:source/:id',
        name: 'DramaDetail',
        component: () => import('./views/DramaDetail.vue'),
        props: true,
        meta: {},
    },
    {
        path: '/anime/:id',
        name: 'AnimeDetail',
        component: () => import('./views/AnimeDetail.vue'),
        props: true,
        meta: {},
    },
    {
        path: '/komik/:id',
        name: 'KomikDetail',
        component: () => import('./views/KomikDetail.vue'),
        props: true,
        meta: {},
    },
    {
        path: '/watch/:source/:id/:episode?',
        name: 'Watch',
        component: () => import('./views/Watch.vue'),
        props: true,
        meta: {},
    },
    {
        path: '/downloads',
        name: 'Downloads',
        component: () => import('./views/Downloads.vue'),
        meta: {},
    },
    {
        path: '/watch/anime/:episodeId',
        name: 'AnimeWatch',
        component: () => import('./views/AnimeWatch.vue'),
        props: true,
        meta: {},
    },
    {
        path: '/read/:id/:chapter',
        name: 'Read',
        component: () => import('./views/Read.vue'),
        props: true,
        meta: {},
    },
];

const router = createRouter({
    history: createWebHashHistory(),
    routes,
    scrollBehavior(to, from, savedPosition) {
        if (savedPosition) return savedPosition;
        return { top: 0 };
    },
});

// No-login mode: all routes open, no Supabase login required
router.beforeEach((to, from, next) => {
    next();
});
export default router;

