import { createRouter, createWebHistory } from 'vue-router';

const routes = [
  { path: '/', name: 'Home', component: () => import('../views/Home.vue') },
  { path: '/login', name: 'Login', component: () => import('../views/Login.vue') },
  { path: '/projects', name: 'ProjectSelect', component: () => import('../views/ProjectSelect.vue'), meta: { requiresAuth: true } },
  { path: '/voting', redirect: '/projects' },
  { path: '/voting/:projectId', name: 'Voting', component: () => import('../views/Voting.vue'), meta: { requiresAuth: true } },
  { path: '/bigscreen', name: 'BigScreen', component: () => import('../views/BigScreen.vue') },
  { path: '/bigscreen/:projectId', name: 'ProjectBigScreen', component: () => import('../views/BigScreen.vue') },
  { path: '/votedetail', name: 'VoteDetail', component: () => import('../views/VoteDetail.vue') },
  { path: '/votedetail/:projectId', name: 'ProjectVoteDetail', component: () => import('../views/VoteDetail.vue') },
  { path: '/admin/login', name: 'AdminLogin', component: () => import('../views/admin/AdminLogin.vue') },
  { path: '/admin', name: 'AdminConsole', component: () => import('../views/admin/AdminConsole.vue'), meta: { requiresAdminAuth: true } }
];

const router = createRouter({
  history: createWebHistory(),
  routes
});

router.beforeEach((to, from, next) => {
  const token = localStorage.getItem('token');
  const adminToken = localStorage.getItem('adminToken');
  if (to.meta.requiresAdminAuth && !adminToken) {
    next({ name: 'AdminLogin', query: { redirect: to.fullPath } });
  } else if (to.meta.requiresAuth && !token) {
    next({ name: 'Login', query: { redirect: to.fullPath } });
  } else {
    next();
  }
});

export default router;
