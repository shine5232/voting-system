<template>
  <div class="page-container home-page">
    <div class="hero">
      <div class="hero-brand">
        <span class="brand-dot"></span>
        LIVE EVENT
      </div>
      <h1 class="hero-title">AI技能点亮分享沙龙</h1>
      <p class="hero-subtitle">投票系统</p>
    </div>

    <div v-if="userStore.isLoggedIn" class="logged-in" style="animation: fadeInUp 0.4s ease both">
      <div class="card user-card">
        <div class="user-info">
          <div class="user-avatar">{{ userStore.username.charAt(0) }}</div>
          <div class="user-detail">
            <div class="user-name">{{ userStore.username }}</div>
            <span class="role-tag" :class="'role-' + userStore.role">{{ roleLabel }}</span>
          </div>
        </div>
      </div>
      <div class="card action-card" @click="$router.push('/projects')">
        <div class="action-icon-wrap action-icon-primary">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
        </div>
        <div class="action-content">
          <div class="action-label">进入投票</div>
          <div class="action-desc">为参赛队伍分配票数</div>
        </div>
        <svg class="action-arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
      </div>
      <div class="card action-card logout-card" @click="handleLogout">
        <span class="action-label" style="color: var(--text-secondary)">退出登录</span>
      </div>
    </div>

    <div v-else style="animation: fadeInUp 0.4s ease both">
      <div class="card action-card" @click="$router.push('/login')">
        <div class="action-icon-wrap action-icon-secondary">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
        </div>
        <div class="action-content">
          <div class="action-label">评委登录</div>
          <div class="action-desc">输入账号密码进入投票</div>
        </div>
        <svg class="action-arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { useUserStore } from '../stores/user';

const router = useRouter();
const userStore = useUserStore();

const roleLabel = computed(() => {
  const map = { expert: '专家评委', executive: '大众股东评委', admin: '管理员' };
  return map[userStore.role] || '';
});

function handleLogout() {
  userStore.logout();
}
</script>

<style scoped>
.home-page {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}
.hero {
  text-align: center;
  padding: 60px 0 36px;
}
.hero-brand {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: var(--font-display);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 3px;
  color: var(--accent-brand);
  background: var(--accent-brand-bg);
  border-radius: 20px;
  padding: 5px 16px;
  margin-bottom: 24px;
}
.brand-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent-brand);
  animation: live-pulse 1.5s ease-in-out infinite;
}
.hero-title {
  font-size: 28px;
  font-weight: 800;
  color: var(--text-primary);
  margin-bottom: 6px;
  letter-spacing: -0.5px;
}
.hero-subtitle {
  color: var(--text-secondary);
  font-size: 14px;
  font-weight: 500;
}

.user-card {
  margin-bottom: 14px;
}
.user-info {
  display: flex;
  align-items: center;
  gap: 14px;
}
.user-avatar {
  width: 50px;
  height: 50px;
  border-radius: 16px;
  background: var(--gradient-main);
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 800;
  color: #fff;
  flex-shrink: 0;
}
.user-detail {
  flex: 1;
}
.user-name {
  font-size: 17px;
  font-weight: 700;
  margin-bottom: 4px;
}
.role-tag {
  display: inline-block;
  font-size: 11px;
  font-weight: 600;
  padding: 2px 10px;
  border-radius: 6px;
}
.role-expert {
  color: #0097b2;
  background: #e6f9ff;
}
.role-executive {
  color: #7c3aed;
  background: #f3edff;
}
.role-admin {
  color: var(--accent-brand);
  background: var(--accent-brand-bg);
}

.action-card {
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 14px;
  transition: transform 0.15s, box-shadow 0.25s;
}
.action-card:active {
  transform: scale(0.98);
}
.action-icon-wrap {
  width: 46px;
  height: 46px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.action-icon-primary {
  background: var(--accent-brand-bg);
  color: var(--accent-brand);
}
.action-icon-secondary {
  background: #f3edff;
  color: #7c3aed;
}
.action-content {
  flex: 1;
}
.action-label {
  font-size: 15px;
  font-weight: 700;
}
.action-desc {
  font-size: 12px;
  color: var(--text-secondary);
  margin-top: 2px;
}
.action-arrow {
  color: var(--text-muted);
  flex-shrink: 0;
}
.logout-card {
  margin-top: 10px;
  padding: 14px 18px;
  text-align: center;
  justify-content: center;
}

@keyframes live-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.3; }
}
</style>
