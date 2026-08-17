<template>
  <div class="page-container login-page">
    <div class="login-header">
      <h1 class="login-title">AI技能点亮分享沙龙</h1>
      <p class="login-subtitle">评委登录</p>
    </div>

    <!-- 已登录状态 -->
    <div v-if="userStore.isLoggedIn" style="animation: fadeInUp 0.4s ease both">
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
        <div class="action-icon-wrap">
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
      <div class="link-row">
        <router-link to="/" class="link">返回首页</router-link>
      </div>
    </div>

    <!-- 未登录状态 -->
    <div v-else class="login-form-wrap" style="animation: fadeInUp 0.4s ease both">
      <div class="card login-card">
        <form @submit.prevent="handleLogin">
          <div class="form-group">
            <label class="form-label">用户名</label>
            <input
              v-model="username"
              type="text"
              class="form-input"
              placeholder="请输入用户名"
              inputmode="text"
              lang="zh-CN"
              required
            />
          </div>
          <div class="form-group">
            <label class="form-label">密码</label>
            <input
              v-model="password"
              :type="pwdType"
              @focus="pwdType = 'password'"
              class="form-input"
              placeholder="请输入密码"
              required
            />
          </div>
          <div style="margin-top: 24px">
            <button class="btn-primary" type="submit" :disabled="loading">
              {{ loading ? '登录中...' : '登录' }}
            </button>
          </div>
        </form>
      </div>
      <div class="link-row">
        <router-link to="/" class="link">返回首页</router-link>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useUserStore } from '../stores/user';
import { showToast } from 'vant';

const router = useRouter();
const route = useRoute();
const userStore = useUserStore();

const username = ref('');
const password = ref('');
const loading = ref(false);
const pwdType = ref('text');
const roleLabel = computed(() => {
  const map = { expert: '专家评委', executive: '大众股东评委', admin: '管理员' };
  return map[userStore.role] || '';
});

function handleLogout() {
  userStore.logout();
}

async function handleLogin() {
  loading.value = true;
  try {
    await userStore.login(username.value.trim(), password.value.trim());
    showToast('登录成功');
    const redirect = route.query.redirect || '/projects';
    router.push(redirect);
  } catch (err) {
    showToast(err.response?.data?.message || '登录失败');
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
.login-page {
  display: flex;
  flex-direction: column;
}
.login-header {
  text-align: center;
  padding: 48px 0 32px;
}
.login-title {
  font-size: 26px;
  font-weight: 800;
  color: var(--text-primary);
  margin-bottom: 8px;
}
.login-subtitle {
  color: var(--text-secondary);
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 3px;
}

.user-card { margin-bottom: 14px; }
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
.user-detail { flex: 1; }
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
.role-expert { color: #0097b2; background: #e6f9ff; }
.role-executive { color: #7c3aed; background: #f3edff; }
.role-admin { color: var(--accent-brand); background: var(--accent-brand-bg); }

.action-card {
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 14px;
  transition: transform 0.15s;
  margin-top: 12px;
}
.action-card:active { transform: scale(0.98); }
.action-icon-wrap {
  width: 46px;
  height: 46px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--accent-brand-bg);
  color: var(--accent-brand);
  flex-shrink: 0;
}
.action-content { flex: 1; }
.action-label { font-size: 15px; font-weight: 700; }
.action-desc { font-size: 12px; color: var(--text-secondary); margin-top: 2px; }
.action-arrow { color: var(--text-muted); flex-shrink: 0; }
.logout-card {
  padding: 14px 18px;
  text-align: center;
  justify-content: center;
}

.form-group { margin-bottom: 16px; }
.form-label {
  display: block;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-secondary);
  margin-bottom: 8px;
  padding-left: 2px;
  letter-spacing: 0.5px;
}
.form-input {
  width: 100%;
  height: 48px;
  padding: 0 16px;
  border: 1.5px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: #fafafa;
  color: var(--text-primary);
  font-size: 16px;
  outline: none;
  -webkit-user-select: auto;
  user-select: auto;
  touch-action: auto;
  transition: border-color 0.25s, background 0.25s;
}
.form-input:focus {
  border-color: var(--accent-brand);
  background: #fff;
}
.form-input::placeholder { color: var(--text-muted); }

.link-row {
  text-align: center;
  font-size: 13px;
  color: var(--text-secondary);
  margin-top: 20px;
}
.link {
  color: var(--accent-brand);
  text-decoration: none;
  font-weight: 600;
}
</style>
