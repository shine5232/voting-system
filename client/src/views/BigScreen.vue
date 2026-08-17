<template>
  <div class="bigscreen-page">
    <div class="bs-bg"></div>

    <header class="bs-header">
      <h1 class="bs-title">
        <span class="title-text">{{ pageTitle }}</span>
        <span class="title-divider"></span>
        <span class="title-sub">{{ pageSubTitle }}</span>
      </h1>
      <div class="bs-meta">
        <div class="meta-item">
          <span class="meta-label">已投总票</span>
          <span class="meta-value">{{ totalVotesText }}</span>
        </div>
        <div class="meta-sep"></div>
        <div class="meta-item">
          <span class="meta-label">总票池</span>
          <span class="meta-value">{{ summary.totalQuota }}</span>
        </div>
        <div class="meta-sep"></div>
        <div class="meta-live">
          <span class="live-dot"></span>
          <span>LIVE</span>
        </div>
        <div class="meta-time">{{ currentTime }}</div>
      </div>
    </header>

    <div class="bs-ranking" :class="{ 'one-column': !hasRightColumn }">
      <div class="chart-col chart-left">
        <v-chart :option="leftChartOption" autoresize />
      </div>
      <div v-if="hasRightColumn" class="chart-divider"></div>
      <div v-if="hasRightColumn" class="chart-col chart-right">
        <v-chart :option="rightChartOption" autoresize />
      </div>
    </div>

    <div class="bs-footer">
      <span class="footer-line"></span>
      <span class="legend-item"><span class="legend-dot" style="background:#3b82f6"></span>{{ primaryLegend }}</span>
      <span v-if="secondaryLegend" class="legend-item"><span class="legend-dot" style="background:#8b5cf6"></span>{{ secondaryLegend }}</span>
      <span v-for="item in extraLegends" :key="item.name" class="legend-item"><span class="legend-dot" :style="{ background: item.color }"></span>{{ item.name }}</span>
      <span class="footer-line"></span>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';
import { use } from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { BarChart } from 'echarts/charts';
import {
  TitleComponent,
  TooltipComponent,
  LegendComponent,
  GridComponent
} from 'echarts/components';
import VChart from 'vue-echarts';
import { voteApi } from '../api/vote';

use([
  CanvasRenderer,
  BarChart,
  TitleComponent,
  TooltipComponent,
  LegendComponent,
  GridComponent
]);

const summary = ref({
  totalVotes: 0,
  totalQuota: 0,
  project: null,
  expertTotal: 0,
  executiveTotal: 0,
  entries: [],
  teams: [],
  roleGroups: [],
  weightedGroups: [],
  updatedAt: ''
});
const route = useRoute();
const projectId = computed(() => route.params.projectId ? Number(route.params.projectId) : 0);
const isProjectMode = computed(() => !!projectId.value);
const isWeightedGroupMode = computed(() => summary.value.project?.voteMode === 'weighted_group');

let ws = null;
let reconnectTimer = null;
let pendingData = null;
let pendingTimer = null;
let lastUpdateTime = 0;
const UPDATE_INTERVAL = 1000;

function applySummary(data) {
  const now = Date.now();
  if (now - lastUpdateTime >= UPDATE_INTERVAL) {
    summary.value = data;
    lastUpdateTime = now;
  } else {
    pendingData = data;
    if (!pendingTimer) {
      pendingTimer = setTimeout(() => {
        summary.value = pendingData;
        lastUpdateTime = Date.now();
        pendingData = null;
        pendingTimer = null;
      }, UPDATE_INTERVAL - (now - lastUpdateTime));
    }
  }
}

const currentTime = ref('');
let clockTimer = null;

function updateClock() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  currentTime.value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

const sortedTeams = computed(() => {
  const legacyTeams = (summary.value.teams || []).map(t => ({
    id: t.teamId,
    entryOrder: t.entryOrder,
    title: t.projectName || t.name || '',
    subtitle: t.name || t.teamName || '',
    totalScore: t.totalScore || 0,
    expertScore: t.expertScore || 0,
    executiveScore: t.executiveScore || 0
  }));
  const projectEntries = (summary.value.entries || []).map(t => ({
    id: t.entryId,
    entryOrder: t.sortOrder,
    title: t.entryName || '',
    subtitle: [t.departmentName, t.leaderName].filter(Boolean).join('  '),
    totalScore: t.finalScore ?? t.adjustedTotalScore ?? t.totalScore ?? 0,
    expertScore: isWeightedGroupMode.value ? (t.groupScores?.expert?.weightedScore || 0) : (t.totalScore || 0),
    executiveScore: isWeightedGroupMode.value ? (t.groupScores?.guest?.weightedScore || 0) : Math.max((t.adjustedTotalScore ?? t.totalScore ?? 0) - (t.totalScore || 0), 0),
    shareholderScore: isWeightedGroupMode.value ? (t.groupScores?.shareholder?.weightedScore || 0) : 0,
    groupScores: t.groupScores || {},
    roleScores: t.roleScores || {}
  }));
  return [...(projectEntries.length ? projectEntries : legacyTeams)].sort((a, b) => b.totalScore - a.totalScore);
});

const pageTitle = computed(() => {
  return summary.value.project?.projectName || 'AI技能点亮分享沙龙';
});

const pageSubTitle = computed(() => {
  if (summary.value.project?.themeName) return summary.value.project.themeName;
  return isProjectMode.value ? '实时排行' : '实时投票排行';
});

const totalVotesText = computed(() => String(Math.round(Number(summary.value.totalVotes || 0))));

const colorPairs = [
  ['#2563eb', '#3b82f6'],
  ['#7c3aed', '#8b5cf6'],
  ['#059669', '#10b981'],
  ['#dc2626', '#ef4444'],
  ['#d97706', '#f59e0b'],
  ['#0891b2', '#06b6d4']
];
const projectRoleGroups = computed(() => {
  const groups = isWeightedGroupMode.value ? (summary.value.weightedGroups || []) : (summary.value.roleGroups || []);
  return groups.filter((group) => Number(group.judgeCount ?? 1) > 0);
});
const projectRoleSeriesDefs = computed(() => projectRoleGroups.value
  .map((group, index) => ({
    name: `${group.roleName || group.roleCode}贡献`,
    roleCode: group.roleCode,
    from: colorPairs[index % colorPairs.length][0],
    to: colorPairs[index % colorPairs.length][1]
  })));
const primaryLegend = computed(() => (isProjectMode.value && projectRoleSeriesDefs.value.length)
  ? (projectRoleSeriesDefs.value[0]?.name || '角色贡献')
  : (isProjectMode.value ? '原始' : '专家'));
const secondaryLegend = computed(() => (isProjectMode.value && projectRoleSeriesDefs.value.length)
  ? (projectRoleSeriesDefs.value[1]?.name || '')
  : (isProjectMode.value ? '修正' : '股东'));
const extraLegends = computed(() => (isProjectMode.value && projectRoleSeriesDefs.value.length)
  ? projectRoleSeriesDefs.value.slice(2).map((item) => ({ name: item.name, color: item.to }))
  : []);

function getSeriesValue(team, item) {
  if (!item.roleCode) return Number(team[item.field] || 0);
  if (isWeightedGroupMode.value) {
    return Number(team.groupScores?.[item.roleCode]?.weightedScore || 0);
  }
  return Number(team.roleScores?.[item.roleCode]?.adjustedTotal || 0);
}

function makeOption(teams) {
  const names = teams.map(t => {
    const project = (t.entryOrder ? t.entryOrder + '.' : '') + (t.title || '');
    const dev = t.subtitle ? ('  ' + t.subtitle) : '';
    return project + '\n' + dev;
  });
  const seriesDefs = isProjectMode.value && projectRoleSeriesDefs.value.length ? projectRoleSeriesDefs.value : [
    { name: primaryLegend.value, field: 'expertScore', from: '#2563eb', to: '#3b82f6' },
    { name: secondaryLegend.value, field: 'executiveScore', from: '#7c3aed', to: '#8b5cf6' }
  ];
  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: 'rgba(8, 12, 24, 0.92)',
      borderColor: 'rgba(255, 48, 0, 0.2)',
      borderWidth: 1,
      textStyle: { color: '#edf2f8', fontSize: 13 },
      padding: [10, 14],
      formatter: (params) => {
        const idx = names.length - 1 - params[0].dataIndex;
        const t = teams[idx];
        if (!t) return '';
        const lines = seriesDefs.map((item) => {
          const value = getSeriesValue(t, item);
          return `<span>● ${item.name}：${Number(value || 0).toFixed(2)}</span>`;
        }).join('<br/>');
        return `<b style="font-size:13px">${t.title || ''}</b><br/>`
          + `${lines}<br/>`
          + `<span style="color:#edf2f8;font-weight:700">总分：${Number(t.totalScore || 0).toFixed(2)}</span>`;
      }
    },
    grid: {
      left: 10,
      right: 36,
      top: 8,
      bottom: 8,
      containLabel: true
    },
    xAxis: {
      type: 'value',
      axisLabel: { color: '#4a5a74', fontSize: 12, fontFamily: 'Plus Jakarta Sans, Rajdhani, sans-serif' },
      splitLine: { lineStyle: { color: 'rgba(59, 130, 246, 0.06)' } },
      axisLine: { show: false },
      axisTick: { show: false }
    },
    yAxis: {
      type: 'category',
      data: names.reverse(),
      axisLabel: {
        color: '#c8d6e5',
        fontSize: 14,
        width: 220,
        lineHeight: 18,
        overflow: 'truncate',
        formatter: (value) => {
          const lines = value.split('\n');
          if (lines.length < 2) return value;
          return '{project|' + lines[0] + '}\n{dev|' + lines[1] + '}';
        },
        rich: {
          project: {
            color: '#c8d6e5',
            fontSize: 14,
            fontWeight: 600,
            lineHeight: 20
          },
          dev: {
            color: '#7b8da8',
            fontSize: 12,
            lineHeight: 18
          }
        }
      },
      axisLine: { show: false },
      axisTick: { show: false }
    },
    series: seriesDefs.map((item, index) => ({
      name: item.name,
      type: 'bar',
      stack: 'total',
      data: teams.map(t => getSeriesValue(t, item)).reverse(),
      itemStyle: {
        color: {
          type: 'linear', x: 0, y: 0, x2: 1, y2: 0,
          colorStops: [
            { offset: 0, color: item.from },
            { offset: 1, color: item.to }
          ]
        }
      },
      label: index === seriesDefs.length - 1 ? {
        show: true,
        position: 'right',
        formatter: (params) => {
          const idx = names.length - 1 - params.dataIndex;
          const t = teams[idx];
          if (!t || t.totalScore === 0) return '';
          return Number(t.totalScore || 0).toFixed(2);
        },
        color: '#edf2f8',
        fontSize: 14,
        fontWeight: 600,
        fontFamily: 'Plus Jakarta Sans, Rajdhani, sans-serif'
      } : undefined,
      barWidth: '55%'
    })),
    animationDuration: 600,
    animationEasing: 'cubicOut'
  };
}

const columnSplitIndex = computed(() => {
  const total = sortedTeams.value.length;
  return total > 10 ? Math.ceil(total / 2) : total;
});

const hasRightColumn = computed(() => sortedTeams.value.length > 10);

const leftChartOption = computed(() => {
  const all = sortedTeams.value;
  const left = all.slice(0, columnSplitIndex.value);
  return makeOption(left);
});

const rightChartOption = computed(() => {
  const all = sortedTeams.value;
  const right = all.slice(columnSplitIndex.value);
  return makeOption(right);
});

function connectWS() {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const query = isProjectMode.value ? `?projectId=${projectId.value}` : '';
  const url = `${protocol}//${location.host}/ws${query}`;
  ws = new WebSocket(url);

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data);
      if (msg.type === 'summary') {
        applySummary(msg.data);
      }
    } catch (err) {
      console.error('解析 WS 消息失败:', err);
    }
  };

  ws.onclose = () => {
    reconnectTimer = setTimeout(connectWS, 3000);
  };

  ws.onerror = () => {
    ws.close();
  };
}

onMounted(async () => {
  try {
    const res = isProjectMode.value
      ? await voteApi.getProjectSummary(projectId.value)
      : await voteApi.getSummary();
    if (res.data.success) {
      summary.value = res.data.data;
    }
  } catch (err) {
    console.error('初始加载失败:', err);
  }

  connectWS();

  updateClock();
  clockTimer = setInterval(updateClock, 1000);
});

onUnmounted(() => {
  if (ws) ws.close();
  if (reconnectTimer) clearTimeout(reconnectTimer);
  if (clockTimer) clearInterval(clockTimer);
  if (pendingTimer) clearTimeout(pendingTimer);
});
</script>

<style scoped>
.bigscreen-page {
  --accent-cyan: #00d4ff;
  --accent-green: #10b981;
  --accent-brand: #ff3000;
  --gradient-main: linear-gradient(135deg, #ff3000 0%, #ff6b3d 100%);
  --border-color: rgba(59, 130, 246, 0.1);
  display: flex;
  flex-direction: column;
  height: 100vh;
  overflow: hidden;
  background: #04060c;
  padding: 16px 24px;
  color: #edf2f8;
  position: relative;
  font-family: 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif;
}

.bs-bg {
  position: fixed;
  inset: 0;
  z-index: 0;
  background:
    radial-gradient(ellipse 80% 60% at 20% 10%, rgba(59, 130, 246, 0.06) 0%, transparent 60%),
    radial-gradient(ellipse 60% 50% at 80% 90%, rgba(139, 92, 246, 0.04) 0%, transparent 60%),
    linear-gradient(180deg, #04060c 0%, #080c18 50%, #06090f 100%);
  pointer-events: none;
}

.bs-header {
  position: relative;
  z-index: 1;
  text-align: center;
  flex-shrink: 0;
  margin-bottom: 12px;
}
.bs-title {
  font-size: 24px;
  font-weight: 700;
  background: var(--gradient-main);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  margin-bottom: 10px;
}
.title-text {
  font-family: 'Noto Sans SC', 'PingFang SC', sans-serif;
}
.title-divider {
  width: 1px;
  height: 18px;
  background: rgba(255, 48, 0, 0.4);
  -webkit-text-fill-color: initial;
}
.title-sub {
  font-family: 'Plus Jakarta Sans', 'Rajdhani', sans-serif;
  font-size: 18px;
  letter-spacing: 2px;
}

.bs-meta {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  font-size: 13px;
}
.meta-item {
  display: flex;
  align-items: center;
  gap: 5px;
}
.meta-label {
  color: #7b8da8;
  font-size: 16px;
}
.meta-value {
  font-family: 'Plus Jakarta Sans', 'Rajdhani', sans-serif;
  color: var(--accent-cyan);
  font-weight: 700;
  font-size: 24px;
}
.meta-sep {
  width: 1px;
  height: 12px;
  background: rgba(59, 130, 246, 0.15);
}
.meta-live {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--accent-green);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 1px;
}
.live-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent-green);
  animation: live-pulse 1.5s ease-in-out infinite;
  box-shadow: 0 0 6px rgba(16, 185, 129, 0.5);
}
.meta-time {
  color: #94a3b8;
  font-family: 'Plus Jakarta Sans', 'Rajdhani', sans-serif;
  font-size: 14px;
  letter-spacing: 1px;
}

.bs-ranking {
  flex: 1;
  min-height: 0;
  display: flex;
  position: relative;
  z-index: 1;
  background: rgba(8, 12, 24, 0.5);
  border: 1px solid var(--border-color);
  border-radius: 16px;
  overflow: hidden;
  box-shadow: 0 0 40px rgba(59, 130, 246, 0.04);
}
.chart-col {
  flex: 1;
  min-width: 0;
  min-height: 0;
}
.chart-col > :deep(.echarts) {
  width: 100% !important;
  height: 100% !important;
}
.chart-divider {
  width: 1px;
  background: rgba(59, 130, 246, 0.08);
}

.bs-footer {
  position: relative;
  z-index: 1;
  text-align: center;
  font-size: 11px;
  color: #4a5a74;
  margin-top: 8px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  letter-spacing: 1px;
  font-family: 'Plus Jakarta Sans', 'Rajdhani', sans-serif;
}
.footer-line {
  flex: 0 0 40px;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(59, 130, 246, 0.15), transparent);
}
.legend-item {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: #7b8da8;
}
.legend-dot {
  width: 10px;
  height: 10px;
  border-radius: 2px;
}

@keyframes live-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.3; }
}
</style>
