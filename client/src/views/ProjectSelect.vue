<template>
  <div class="page-container project-select-page">
    <div class="header">
      <div>
        <h1 class="title">选择比赛项目</h1>
        <p class="subtitle">当前账号：{{ userStore.username }}</p>
      </div>
      <div class="header-actions">
        <button class="ghost-btn" @click="reload" :disabled="loading">刷新</button>
        <button class="ghost-btn" @click="handleLogout">退出</button>
      </div>
    </div>

    <div v-if="loading" class="state">加载中...</div>
    <div v-else-if="!projects.length" class="state">暂无可参与项目</div>

    <div v-else class="project-grid">
      <div
        v-for="project in projects"
        :key="project.id"
        class="card project-card"
        :class="'status-' + project.status"
      >
        <div class="project-top">
          <div>
            <div class="project-name">{{ project.project_name }}</div>
            <div class="project-theme">{{ project.theme_name }}</div>
          </div>
          <span class="badge" :class="'mode-' + project.vote_mode">{{ modeLabel(project.vote_mode) }}</span>
        </div>

        <div class="project-meta">
          <span class="meta-item">{{ statusLabel(project.status) }}</span>
          <span class="meta-item">角色：{{ project.role_name || roleLabel(project.project_role) }}</span>
          <span class="meta-item">配额：{{ project.used_quota }}/{{ project.quota }}</span>
        </div>

        <div class="project-desc">
          {{ project.description || '暂无项目说明' }}
        </div>

        <div class="project-bottom">
          <div class="pool-line">
            <span>项目票池</span>
            <strong>{{ project.total_pool || 0 }}</strong>
          </div>
          <button class="enter-btn" @click="enterProject(project.id)">
            {{ project.status === 'voting' ? '进入投票' : '查看项目' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useUserStore } from '../stores/user';
import { voteApi } from '../api/vote';

const router = useRouter();
const userStore = useUserStore();

const projects = ref([]);
const loading = ref(true);

function modeLabel(mode) {
  if (mode === 'score') return '评分赛';
  if (mode === 'weighted_group') return '加权分组投票';
  return '投票赛';
}

function statusLabel(status) {
  const map = {
    draft: '草稿',
    ready: '待开始',
    voting: '投票中',
    ended: '已结束',
    locked: '已锁定',
    published: '已发布'
  };
  return map[status] || status;
}

function roleLabel(role) {
  const map = {
    expert: '专家评委',
    shareholder: '大众股东评委',
    executive: '大众股东评委',
    normal: '普通评委',
    judge: '普通评委',
    guest: '高管评委',
    special: '特别评委'
  };
  return map[role] || role || '评委';
}

async function reload() {
  loading.value = true;
  try {
    const res = await voteApi.getMyProjects();
    projects.value = res.data.data || [];
  } catch (err) {
    console.error(err);
    projects.value = [];
  } finally {
    loading.value = false;
  }
}

function enterProject(projectId) {
  router.push(`/voting/${projectId}`);
}

function handleLogout() {
  userStore.logout();
  router.push('/login');
}

onMounted(reload);
</script>

<style scoped>
.project-select-page {
  min-height: 100vh;
  padding: 20px 16px 32px;
}
.header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 18px;
}
.title {
  font-size: 24px;
  font-weight: 800;
  color: var(--text-primary);
}
.subtitle {
  margin-top: 4px;
  font-size: 13px;
  color: var(--text-secondary);
}
.header-actions {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}
.ghost-btn {
  height: 34px;
  padding: 0 14px;
  border: 1px solid var(--border-color);
  background: #fff;
  color: var(--text-primary);
  border-radius: var(--radius-sm);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.state {
  padding: 32px 0;
  text-align: center;
  color: var(--text-secondary);
}
.project-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 14px;
}
.project-card {
  padding: 16px;
}
.project-top {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.project-name {
  font-size: 16px;
  font-weight: 800;
  color: var(--text-primary);
}
.project-theme {
  margin-top: 4px;
  font-size: 13px;
  color: var(--text-secondary);
  line-height: 1.4;
}
.badge {
  flex-shrink: 0;
  height: 24px;
  padding: 0 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  line-height: 24px;
}
.mode-vote {
  color: #0f766e;
  background: #e6fffb;
}
.mode-score {
  color: #7c3aed;
  background: #f3edff;
}
.mode-weighted_group {
  color: #1d4ed8;
  background: #dbeafe;
}
.project-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 12px;
  color: var(--text-secondary);
  margin-bottom: 10px;
}
.meta-item {
  background: #f6f7fb;
  border-radius: 6px;
  padding: 4px 8px;
}
.project-desc {
  min-height: 40px;
  color: var(--text-secondary);
  font-size: 13px;
  line-height: 1.5;
  margin-bottom: 14px;
}
.project-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.pool-line {
  font-size: 13px;
  color: var(--text-secondary);
}
.pool-line strong {
  margin-left: 6px;
  color: var(--text-primary);
}
.enter-btn {
  height: 34px;
  padding: 0 14px;
  border: none;
  border-radius: var(--radius-sm);
  background: var(--gradient-main);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
</style>
