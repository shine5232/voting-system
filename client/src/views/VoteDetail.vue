<template>
  <div class="detail-page">
    <header class="detail-header">
      <h1 class="page-title">{{ projectTitle }}</h1>
      <div class="header-actions">
        <span class="stat-text">显示 {{ filteredJudges.length }} / {{ judges.length }} 位评委 · 作品 {{ entries.length }} 个</span>
        <button class="export-button" type="button" :disabled="loading || !filteredJudges.length" @click="exportExcel">
          导出Excel
        </button>
      </div>
    </header>

    <form class="search-bar" @submit.prevent>
      <label for="judge-search">评委搜索</label>
      <input
        id="judge-search"
        v-model.trim="judgeSearch"
        type="search"
        placeholder="输入评委姓名或账号"
        autocomplete="off"
      />
      <button v-if="judgeSearch" type="button" class="clear-search" @click="judgeSearch = ''">清空</button>
    </form>

    <div v-if="loading" style="text-align: center; padding: 40px; color: var(--text-secondary)">
      加载中...
    </div>

    <div v-else class="table-wrapper">
      <table class="detail-table">
        <thead>
          <tr>
            <th class="col-judge sticky-left">评委</th>
            <th class="col-role">角色</th>
            <th v-for="entry in entries" :key="entry.id" class="col-team" :title="entry.entry_name || entry.projectName">
              {{ entry.sort_order || entry.entryOrder ? '(' + (entry.sort_order || entry.entryOrder) + ')' : '' }}{{ entry.entry_name || entry.projectName }}
            </th>
            <th class="col-used">正票</th>
            <th class="col-used negative">负票</th>
            <th class="col-used">净票</th>
            <th class="col-quota">正票额</th>
            <th class="col-quota negative">负票额</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="judge in filteredJudges" :key="judge.projectJudgeId || judge.userId">
            <td class="sticky-left">{{ judge.real_name || judge.username }}</td>
            <td class="tag-role">
              {{ judge.role_name || roleText(judge.project_role || judge.role) }}
            </td>
            <td
              v-for="entry in entries"
              :key="entry.id"
              :class="{ 'cell-voted': voteValue(judge, entry.id) > 0, 'cell-negative': voteValue(judge, entry.id) < 0 }"
            >
              {{ voteDisplay(judge, entry.id) }}
            </td>
            <td class="col-used">{{ judge.positiveUsed ?? judge.used ?? 0 }}</td>
            <td class="col-used negative">{{ judge.negativeUsed ? '-' + judge.negativeUsed : 0 }}</td>
            <td class="col-used">{{ judge.netUsed ?? judge.used ?? 0 }}</td>
            <td class="col-quota">{{ judge.quota ?? 0 }}</td>
            <td class="col-quota negative">{{ judge.negative_vote_quota ?? 0 }}</td>
          </tr>
          <tr v-if="entryTotals.length" class="total-row">
            <td class="sticky-left">作品合计</td>
            <td>净票</td>
            <td v-for="entry in entries" :key="entry.id">
              <div>{{ totalFor(entry.id)?.netTotal ?? 0 }}</div>
              <small>正 {{ totalFor(entry.id)?.positiveTotal ?? 0 }} / 负 {{ totalFor(entry.id)?.negativeTotal ?? 0 }}</small>
            </td>
            <td>{{ totalPositive }}</td>
            <td class="negative">{{ totalNegative }}</td>
            <td>{{ totalNet }}</td>
            <td></td>
            <td></td>
          </tr>
          <tr v-if="entryTotals.length" class="total-row">
            <td class="sticky-left">作品得分</td>
            <td>评委投票分</td>
            <td v-for="entry in entries" :key="entry.id">{{ totalFor(entry.id)?.voteScore ?? 0 }}</td>
            <td colspan="5"></td>
          </tr>
          <tr v-if="showVoteRank && entryTotals.length" class="total-row">
            <td class="sticky-left">评委计分</td>
            <td>排名</td>
            <td v-for="entry in entries" :key="entry.id">{{ totalFor(entry.id)?.voteRank ?? '—' }}</td>
            <td colspan="5"></td>
          </tr>
          <tr v-if="showVoteRank && entryTotals.length" class="total-row">
            <td class="sticky-left">评委计分</td>
            <td>排名积分</td>
            <td v-for="entry in entries" :key="entry.id">{{ totalFor(entry.id)?.votePoints ?? 0 }}</td>
            <td colspan="5"></td>
          </tr>
          <tr v-if="cardsEnabled && entryTotals.length" class="total-row">
            <td class="sticky-left">卡牌</td>
            <td>数量</td>
            <td v-for="entry in entries" :key="entry.id">{{ totalFor(entry.id)?.cardCount ?? 0 }}</td>
            <td colspan="5"></td>
          </tr>
          <tr v-if="showCardRank && entryTotals.length" class="total-row">
            <td class="sticky-left">卡牌</td>
            <td>排名</td>
            <td v-for="entry in entries" :key="entry.id">{{ totalFor(entry.id)?.cardRank ?? '—' }}</td>
            <td colspan="5"></td>
          </tr>
          <tr v-if="cardsEnabled && entryTotals.length" class="total-row">
            <td class="sticky-left">卡牌</td>
            <td>卡牌分</td>
            <td v-for="entry in entries" :key="entry.id">{{ totalFor(entry.id)?.cardScore ?? 0 }}</td>
            <td colspan="5"></td>
          </tr>
          <tr v-if="entryTotals.length" class="total-row">
            <td class="sticky-left">最终得分</td>
            <td>总分</td>
            <td v-for="entry in entries" :key="entry.id">{{ totalFor(entry.id)?.finalScore ?? totalFor(entry.id)?.voteScore ?? 0 }}</td>
            <td colspan="5"></td>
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
import { computed, ref, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { voteApi } from '../api/vote';

const judges = ref([]);
const entries = ref([]);
const project = ref(null);
const rule = ref(null);
const entryTotals = ref([]);
const loading = ref(true);
const judgeSearch = ref('');
const route = useRoute();
const projectId = computed(() => Number(route.params.projectId || route.query.projectId || 0));
const projectTitle = computed(() => project.value?.project_name ? `${project.value.project_name}投票明细` : '投票明细');
const cardsEnabled = computed(() => Number(rule.value?.cards_enabled || 0) === 1);
const showCardRank = computed(() => cardsEnabled.value && rule.value?.card_score_type === 'rank');
const showVoteRank = computed(() => rule.value?.vote_score_type === 'rank');
const filteredJudges = computed(() => {
  const keyword = judgeSearch.value.toLocaleLowerCase();
  if (!keyword) return judges.value;
  return judges.value.filter((judge) => (
    String(judge.real_name || '').toLocaleLowerCase().includes(keyword)
    || String(judge.username || '').toLocaleLowerCase().includes(keyword)
  ));
});

const totalPositive = computed(() => judges.value.reduce((sum, judge) => sum + Number(judge.positiveUsed ?? judge.used ?? 0), 0));
const totalNegative = computed(() => judges.value.reduce((sum, judge) => sum - Number(judge.negativeUsed || 0), 0));
const totalNet = computed(() => totalPositive.value + totalNegative.value);

function roleText(role) {
  return { expert: '专家', guest: '高管', shareholder: '股东', normal: '普通评委', special: '特别评委', executive: '股东' }[role] || role || '-';
}

function voteValue(judge, entryId) {
  const value = judge.votes?.[entryId];
  if (value && typeof value === 'object') {
    return Number(value.raw ?? value.effective ?? 0);
  }
  return Number(value || 0);
}

function voteDisplay(judge, entryId) {
  const value = voteValue(judge, entryId);
  return value === 0 ? '' : value;
}

function totalFor(entryId) {
  return entryTotals.value.find((item) => Number(item.entryId) === Number(entryId));
}

function entryTitle(entry) {
  const order = entry.sort_order || entry.entryOrder;
  const name = entry.entry_name || entry.projectName || '';
  return `${order ? `(${order})` : ''}${name}`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeFileName(value) {
  return String(value || '投票明细').replace(/[\\/:*?"<>|]/g, '_');
}

function downloadBlob(blob, fileName) {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}

function exportExcel() {
  const headers = ['评委', '角色', ...entries.value.map(entryTitle), '正票', '负票', '净票', '正票额', '负票额'];
  const rows = filteredJudges.value.map((judge) => [
    judge.real_name || judge.username || '',
    judge.role_name || roleText(judge.project_role || judge.role),
    ...entries.value.map((entry) => voteDisplay(judge, entry.id)),
    judge.positiveUsed ?? judge.used ?? 0,
    judge.negativeUsed ? `-${judge.negativeUsed}` : 0,
    judge.netUsed ?? judge.used ?? 0,
    judge.quota ?? 0,
    judge.negative_vote_quota ?? 0
  ]);

  if (entryTotals.value.length) {
    rows.push([
      '作品合计',
      '净票',
      ...entries.value.map((entry) => {
        const total = totalFor(entry.id) || {};
        return `净 ${total.netTotal ?? 0} / 正 ${total.positiveTotal ?? 0} / 负 ${total.negativeTotal ?? 0}`;
      }),
      totalPositive.value,
      totalNegative.value,
      totalNet.value,
      '',
      ''
    ]);
    rows.push([
      '作品得分',
      '评委投票分',
      ...entries.value.map((entry) => totalFor(entry.id)?.voteScore ?? 0),
      '', '', '', '', ''
    ]);
    if (showVoteRank.value) {
      rows.push(
        ['评委计分', '排名', ...entries.value.map((entry) => totalFor(entry.id)?.voteRank ?? ''), '', '', '', '', ''],
        ['评委计分', '排名积分', ...entries.value.map((entry) => totalFor(entry.id)?.votePoints ?? 0), '', '', '', '', '']
      );
    }
    if (cardsEnabled.value) {
      rows.push([
        '卡牌',
        '数量',
        ...entries.value.map((entry) => totalFor(entry.id)?.cardCount ?? 0),
        '', '', '', '', ''
      ]);
      if (showCardRank.value) {
        rows.push([
          '卡牌', '排名',
          ...entries.value.map((entry) => totalFor(entry.id)?.cardRank ?? ''),
          '', '', '', '', ''
        ]);
      }
      rows.push([
        '卡牌',
        '卡牌分',
        ...entries.value.map((entry) => totalFor(entry.id)?.cardScore ?? 0),
        '', '', '', '', ''
      ]);
    }
    rows.push([
      '最终得分',
      '总分',
      ...entries.value.map((entry) => totalFor(entry.id)?.finalScore ?? totalFor(entry.id)?.voteScore ?? 0),
      '', '', '', '', ''
    ]);
  }

  const tableHtml = `
    <table border="1">
      <thead><tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join('')}</tr></thead>
      <tbody>
        ${rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}
      </tbody>
    </table>
  `;
  const workbook = `<!doctype html><html><head><meta charset="UTF-8"></head><body>${tableHtml}</body></html>`;
  const blob = new Blob([workbook], { type: 'application/vnd.ms-excel;charset=utf-8' });
  const fileName = `${safeFileName(project.value?.project_name || '投票明细')}-投票明细.xls`;
  downloadBlob(blob, fileName);
}

onMounted(async () => {
  try {
    const res = await voteApi.getVoteDetail(projectId.value);
    if (res.data.success) {
      const data = res.data.data || {};
      project.value = data.project || null;
      rule.value = data.rule || null;
      judges.value = data.judges || [];
      entries.value = data.entries || data.teams || [];
      entryTotals.value = data.entryTotals || [];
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
  width: 100vw;
  overflow: hidden;
  padding: 16px;
  color: var(--text-primary);
  background: var(--bg-primary);
}
.detail-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-shrink: 0;
  margin-bottom: 12px;
}
.header-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}
.stat-text {
  font-size: 12px;
  color: var(--text-secondary);
  font-weight: 600;
}
.search-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  margin: 0 0 10px;
}
.search-bar label {
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 700;
}
.search-bar input {
  width: min(280px, 55vw);
  height: 34px;
  padding: 0 10px;
  border: 1px solid var(--border-color);
  border-radius: 6px;
  color: var(--text-primary);
  background: #fff;
}
.search-bar input:focus {
  outline: 2px solid color-mix(in srgb, var(--accent-brand) 22%, transparent);
  border-color: var(--accent-brand);
}
.clear-search {
  height: 30px;
  padding: 0 9px;
  border: 1px solid var(--border-color);
  border-radius: 6px;
  color: var(--text-secondary);
  background: #fff;
  cursor: pointer;
}
.export-button {
  height: 32px;
  padding: 0 12px;
  border: 1px solid var(--accent-brand);
  border-radius: 6px;
  background: var(--accent-brand);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.export-button:hover:not(:disabled) {
  background: var(--accent-brand-light);
  border-color: var(--accent-brand-light);
}
.export-button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.table-wrapper {
  flex: 1;
  width: 100%;
  min-width: 0;
  overflow: auto;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: #fff;
  box-shadow: var(--shadow-card);
}
.detail-table {
  width: max-content;
  min-width: 100%;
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
.tag-role {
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
.cell-negative,
.negative {
  color: var(--accent-red);
  font-family: var(--font-display);
  font-weight: 800;
}
.total-row td {
  background: #fff7ed;
  font-weight: 800;
}
.total-row small {
  display: block;
  color: var(--text-secondary);
  font-size: 10px;
  font-weight: 600;
  margin-top: 2px;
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
