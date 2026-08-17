<template>
  <div class="detail-page">
    <header class="detail-header">
      <h1 class="page-title">投票明细</h1>
      <div class="header-actions">
        <span class="stat-text">评委 {{ judges.length }} 人 · 项目 {{ teams.length }} 个</span>
      </div>
    </header>

    <div v-if="loading" style="text-align: center; padding: 40px; color: var(--text-secondary)">
      加载中...
    </div>

    <div v-else class="table-wrapper">
      <table class="detail-table">
        <thead>
          <tr>
            <th class="col-judge sticky-left">评委</th>
            <th class="col-role">角色</th>
            <th v-for="team in teams" :key="team.id" class="col-team" :title="team.projectName">
              {{ team.entryOrder ? '(' + team.entryOrder + ')' : '' }}{{ team.projectName }}
            </th>
            <th class="col-used">已投</th>
            <th class="col-quota">配额</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="judge in judges" :key="judge.userId">
            <td class="sticky-left">{{ judge.username }}</td>
            <td :class="judge.role === 'expert' ? 'tag-expert' : 'tag-exec'">
              {{ judge.role === 'expert' ? '专家' : '股东' }}
            </td>
            <td v-for="team in teams" :key="team.id" :class="{ 'cell-voted': judge.votes[team.id] > 0 }">
              {{ judge.votes[team.id] || '' }}
            </td>
            <td class="col-used">{{ judge.used }}</td>
            <td class="col-quota">{{ judge.quota }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="detail-footer">
      <router-link to="/" class="link">返回首页</router-link>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { voteApi } from '../api/vote';

const judges = ref([]);
const teams = ref([]);
const loading = ref(true);

onMounted(async () => {
  try {
    const res = await voteApi.getVoteDetail();
    if (res.data.success) {
      judges.value = res.data.data.judges;
      teams.value = res.data.data.teams;
    }
  } catch (err) {
    console.error('加载投票明细失败:', err);
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped>
.detail-page {
  display: flex;
  flex-direction: column;
  height: 100vh;
  overflow: hidden;
  padding: 16px;
  color: var(--text-primary);
  background: var(--bg-primary);
}
.detail-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  margin-bottom: 12px;
}
.stat-text {
  font-size: 12px;
  color: var(--text-secondary);
  font-weight: 600;
}
.table-wrapper {
  flex: 1;
  overflow: auto;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: #fff;
  box-shadow: var(--shadow-card);
}
.detail-table {
  border-collapse: collapse;
  font-size: 12px;
  white-space: nowrap;
}
.detail-table th,
.detail-table td {
  padding: 8px 10px;
  border-bottom: 1px solid var(--border-color);
  border-right: 1px solid #f4f4f7;
  text-align: center;
}
.detail-table thead th {
  background: #fafafa;
  color: var(--text-secondary);
  font-weight: 700;
  font-size: 11px;
  letter-spacing: 0.3px;
  position: sticky;
  top: 0;
  z-index: 2;
}
.detail-table tbody tr:hover {
  background: #fef7f5;
}
.col-judge {
  min-width: 70px;
  text-align: left;
  font-weight: 700;
}
.col-role {
  min-width: 48px;
}
.col-team {
  min-width: 60px;
  max-width: 100px;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 11px;
}
.col-used {
  min-width: 48px;
  font-family: var(--font-display);
  font-weight: 800;
  font-size: 14px;
  color: var(--accent-brand);
}
.col-quota {
  min-width: 48px;
  font-family: var(--font-display);
  font-size: 13px;
  color: var(--text-secondary);
}
.sticky-left {
  position: sticky;
  left: 0;
  z-index: 1;
  background: #fff;
}
thead .sticky-left {
  background: #fafafa;
}
.tag-expert {
  color: #0097b2;
  font-size: 11px;
  font-weight: 700;
}
.tag-exec {
  color: #7c3aed;
  font-size: 11px;
  font-weight: 700;
}
.cell-voted {
  color: var(--accent-brand);
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 14px;
}
.detail-footer {
  text-align: center;
  padding: 12px;
  flex-shrink: 0;
}
.link {
  color: var(--accent-brand);
  text-decoration: none;
  font-size: 13px;
  font-weight: 700;
}
</style>
