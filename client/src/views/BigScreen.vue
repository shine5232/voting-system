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

    <div class="bs-ranking" :class="{ 'one-column': !hasRightColumn, 'has-breakdown': showBreakdown }">
      <div class="chart-col chart-left" :style="breakdownChartSize">
        <v-chart :option="leftChartOption" autoresize />
      </div>
      <div v-if="hasRightColumn" class="chart-divider"></div>
      <div v-if="hasRightColumn" class="chart-col chart-right" :style="breakdownChartSize">
        <v-chart :option="rightChartOption" autoresize />
      </div>
    </div>

    <div class="bs-footer">
      <div class="legend-group">
        <span class="legend-label">得分</span>
        <span v-for="item in scoreSeries" :key="item.field" class="legend-item">
          <span class="legend-dot" :style="{ background: item.color }"></span>{{ item.name }}
        </span>
      </div>
      <div v-if="showBreakdown" class="legend-group">
        <span class="legend-label">明细</span>
        <span v-for="item in roleBreakdownSeries" :key="item.roleCode" class="legend-item">
          <span class="legend-dot" :style="{ background: item.color }"></span>{{ item.name }}
        </span>
        <span v-if="cardsEnabled" class="legend-item">
          <span class="legend-dot" :style="{ background: cardBreakdown.color }"></span>{{ cardBreakdown.name }}
        </span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';
import { use } from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { BarChart, CustomChart } from 'echarts/charts';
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
  CustomChart,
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
const cardsEnabled = computed(() => !!summary.value.project?.cardsEnabled);
const usesVoteRank = computed(() => summary.value.project?.voteScoreType === 'rank');
const judgeInputLabel = computed(() => {
  if (summary.value.project?.voteMode === 'score') return '评委原始评分';
  return Number(summary.value.rule?.allow_negative_votes) === 1 ? '评委原始净票' : '评委原始票数';
});
const judgeInputUnit = computed(() => summary.value.project?.voteMode === 'score' ? '分' : '票');
const voteScoreLabel = computed(() => isWeightedGroupMode.value ? '评委加权得分' : '评委投票分');
const judgeInputFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });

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
    judgeInputTotal: Number(t.totalScore ?? 0),
    totalScore: t.finalScore ?? t.adjustedTotalScore ?? t.totalScore ?? 0,
    voteScore: t.voteScore ?? t.adjustedTotalScore ?? t.totalScore ?? 0,
    votePoints: t.votePoints ?? t.voteScore ?? t.adjustedTotalScore ?? t.totalScore ?? 0,
    voteRank: t.voteRank,
    cardCount: Number(t.cardCount ?? 0),
    cardScore: Number(t.cardScore || 0),
    cardRank: t.cardRank,
    groupScores: t.groupScores || {},
    roleScores: t.roleScores || {}
  }));
  return isProjectMode.value ? projectEntries : legacyTeams.sort((a, b) => b.totalScore - a.totalScore);
});

const pageTitle = computed(() => {
  return summary.value.project?.projectName || '方片投票系统';
});

const pageSubTitle = computed(() => {
  if (summary.value.project?.themeName) return summary.value.project.themeName;
  return isProjectMode.value ? '实时排行' : '实时投票排行';
});

const totalVotesText = computed(() => String(Math.round(Number(summary.value.totalVotes || 0))));

const projectRoleGroups = computed(() => {
  const groups = isWeightedGroupMode.value ? (summary.value.weightedGroups || []) : (summary.value.roleGroups || []);
  return groups.filter((group) => Number(group.judgeCount ?? 1) > 0);
});
const showBreakdown = computed(() => isProjectMode.value && (projectRoleGroups.value.length > 0 || cardsEnabled.value));
const VOTE_BAR_COLOR = '#4DA6FF';
const CARD_SCORE_COLOR = '#FFB024';
const CARD_COUNT_COLOR = '#A78BFA';
const ROLE_BAR_COLORS = ['#2ED9C0', '#CBD5E1', '#79E9DC', '#9FAFC5', '#16BDA8', '#E4EBF3'];

const scoreSeries = computed(() => {
  if (!isProjectMode.value) {
    return [
      { name: '专家', field: 'expertScore', color: VOTE_BAR_COLOR },
      { name: '股东', field: 'executiveScore', color: ROLE_BAR_COLORS[0] }
    ];
  }
  const series = [{
    name: usesVoteRank.value ? '评委排名积分' : voteScoreLabel.value,
    field: 'votePoints',
    color: VOTE_BAR_COLOR
  }];
  if (cardsEnabled.value) {
    series.push({
      name: summary.value.project?.cardScoreType === 'rank' ? '卡牌排名积分' : '卡牌兑换分',
      field: 'cardScore',
      color: CARD_SCORE_COLOR
    });
  }
  return series;
});

function formatJudgeInput(value, unit = judgeInputUnit.value) {
  return `${judgeInputFormat.format(Number(value ?? 0))} ${unit}`;
}

function getRoleScore(team, roleCode) {
  const scores = isWeightedGroupMode.value ? team.groupScores : team.roleScores;
  return scores[roleCode] || {};
}

const maximumCardCount = computed(() => sortedTeams.value.reduce(
  (maximum, team) => Math.max(maximum, team.cardCount ?? 0), 1
));

function breakdownBar({ x, y, width, height, name, value, color, fillRatio = 1 }) {
  if (width <= 0 || height <= 0) return [];
  const fontSize = Math.min(12, Math.floor(height - 1));
  const textWidth = (value.length - 1) * fontSize * 0.6 + fontSize;
  const textStyle = {
    y: y + height / 2, fontSize, fontFamily: 'Noto Sans SC, Microsoft YaHei, sans-serif', verticalAlign: 'middle',
    ...(fillRatio === 1 ? { fill: '#0b1525' } : { fill: '#edf4ff', stroke: '#0b1525', lineWidth: 3 })
  };
  const children = [];
  if (fillRatio < 1) {
    children.push({
      type: 'rect', shape: { x, y, width, height },
      style: { fill: color, opacity: 0.22 }
    });
  }
  if (fillRatio > 0) {
    children.push({
      type: 'rect', shape: { x, y, width: width * fillRatio, height },
      style: { fill: color }
    });
  }
  if (fontSize < 9 || width < textWidth + 10) return children;
  const nameWidth = width - textWidth - 14;
  if (name && nameWidth >= fontSize * 2) {
    children.push({
      type: 'text', style: { ...textStyle, x: x + 5, text: name, width: nameWidth, overflow: 'truncate' }
    });
  }
  children.push({
    type: 'text', style: { ...textStyle, x: x + width - 5, text: value, align: 'right', fontWeight: 700 }
  });
  return children;
}

const PROJECT_BAR_RATIO = 0.42;
const PROJECT_BAR_MAX_WIDTH = 36;
const cardBreakdown = { name: '卡牌数量', color: CARD_COUNT_COLOR };
const roleBreakdownSeries = computed(() => projectRoleGroups.value.map(({ roleCode, roleName }, index) => ({
  roleCode,
  name: roleName || roleCode,
  color: ROLE_BAR_COLORS[index % ROLE_BAR_COLORS.length]
})));

function makeBreakdownSeries(chartTeams, roles, showCards, judgeUnit) {
  const maxCards = maximumCardCount.value;
  return {
    id: 'entry-breakdown',
    type: 'custom',
    silent: true,
    tooltip: { show: false },
    encode: { x: -1, y: 0 },
    data: chartTeams.map((_, index) => [index]),
    renderItem: (params, api) => {
      const index = api.value(0);
      const team = chartTeams[index];
      const [origin, centerY] = api.coord([0, index]);
      const [judgeEnd] = api.coord([team.votePoints, index]);
      const [cardEnd] = api.coord([team.totalScore, index]);
      const bandHeight = Math.abs(api.size([0, 1])[1]);
      const halfBar = Math.min(bandHeight * PROJECT_BAR_RATIO, PROJECT_BAR_MAX_WIDTH) / 2;
      const height = Math.min(20, Math.floor(bandHeight / 2 - halfBar - 3));
      if (height < 10) return null;

      const top = centerY + halfBar + 2;
      const judgeWidth = Math.abs(judgeEnd - origin);
      const hasCardSegment = showCards && team.cardScore > 0;
      const overlaps = hasCardSegment && team.votePoints < 0;
      const rowHeight = overlaps ? (height - 2) / 2 : height;
      const roleValues = roles.map(({ roleCode }) => Number(getRoleScore(team, roleCode).rawTotal ?? 0));
      const roleTotal = roleValues.reduce((sum, value) => sum + Math.abs(value), 0);
      const children = [];
      let roleStart = Math.min(origin, judgeEnd);
      if (judgeWidth > 0 && roleTotal > 0) {
        roles.forEach(({ name, color }, i) => {
          const value = roleValues[i];
          const width = judgeWidth * Math.abs(value) / roleTotal;
          children.push(...breakdownBar({
            x: roleStart, y: top, width, height: rowHeight,
            name, value: formatJudgeInput(value, judgeUnit), color
          }));
          roleStart += width;
        });
      }
      if (hasCardSegment) {
        children.push(...breakdownBar({
          x: Math.min(judgeEnd, cardEnd), y: overlaps ? top + rowHeight + 2 : top,
          width: Math.abs(cardEnd - judgeEnd), height: rowHeight,
          ...cardBreakdown, value: formatJudgeInput(team.cardCount, '张'),
          fillRatio: team.cardCount / maxCards
        }));
      }
      return { type: 'group', $mergeChildren: false, children };
    }
  };
}

function makeOption(teams) {
  const chartTeams = [...teams].reverse();
  const names = chartTeams.map(t => (t.entryOrder ? t.entryOrder + '.' : '') + (t.title || ''));
  const seriesDefs = scoreSeries.value;
  const roles = projectRoleGroups.value;
  const withBreakdown = showBreakdown.value;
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
        const t = chartTeams[params[0]?.dataIndex];
        if (!t) return '';
        const lines = seriesDefs.map((item) => {
          const value = t[item.field];
          return `<span>● ${item.name}：${Number(value || 0).toFixed(2)}</span>`;
        }).join('<br/>');
        const roleLines = isProjectMode.value ? roles.map(({ roleCode, roleName }) => {
          const role = getRoleScore(t, roleCode);
          const score = isWeightedGroupMode.value ? role.weightedScore : role.adjustedTotal;
          const input = formatJudgeInput(role.rawTotal);
          return `<span>${roleName || roleCode}：${input} · 计分贡献 ${Number(score || 0).toFixed(2)}</span><br/>`;
        }).join('') : '';
        return `<b style="font-size:13px">${t.title || ''}</b><br/>`
          + (isProjectMode.value ? `<span>${judgeInputLabel.value}：${formatJudgeInput(t.judgeInputTotal)}</span><br/>` : '')
          + `${lines}<br/>`
          + (usesVoteRank.value ? `<span>${voteScoreLabel.value}：${Number(t.voteScore || 0).toFixed(2)}</span><br/>` : '')
          + (t.voteRank ? `<span>评委排名：第 ${t.voteRank} 名</span><br/>` : '')
          + (t.cardRank ? `<span>卡牌排名：第 ${t.cardRank} 名</span><br/>` : '')
          + roleLines
          + (isProjectMode.value && cardsEnabled.value ? `<span>卡牌数量：${judgeInputFormat.format(t.cardCount)} 张</span><br/>` : '')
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
      data: names,
      axisLabel: {
        color: '#c8d6e5',
        fontSize: 14,
        width: 220,
        lineHeight: 18,
        overflow: 'truncate',
        formatter: (title, index) => {
          const team = chartTeams[index];
          if (!team) return title;
          const subtitle = team.subtitle ? `\n{dev|${team.subtitle}}` : '';
          return `{project|${title}}${subtitle}`;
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
    series: [...seriesDefs.map((item, index) => ({
      name: item.name,
      type: 'bar',
      stack: 'total',
      stackStrategy: isProjectMode.value ? 'all' : 'samesign',
      data: chartTeams.map(t => Number(t[item.field] || 0)),
      itemStyle: { color: item.color },
      label: index === seriesDefs.length - 1 ? {
        show: true,
        position: 'right',
        formatter: (params) => {
          const t = chartTeams[params.dataIndex];
          if (!t || t.totalScore === 0) return '';
          return Number(t.totalScore || 0).toFixed(2);
        },
        color: '#edf2f8',
        fontSize: 14,
        fontWeight: 600,
        fontFamily: 'Plus Jakarta Sans, Rajdhani, sans-serif'
      } : undefined,
      barWidth: withBreakdown ? `${PROJECT_BAR_RATIO * 100}%` : '55%',
      barMaxWidth: withBreakdown ? PROJECT_BAR_MAX_WIDTH : undefined
    })), ...(withBreakdown ? [makeBreakdownSeries(chartTeams, roleBreakdownSeries.value, cardsEnabled.value, judgeInputUnit.value)] : [])],
    animationDuration: 600,
    animationEasing: 'cubicOut'
  };
}

const columnSplitIndex = computed(() => {
  const total = sortedTeams.value.length;
  return total > 10 ? Math.ceil(total / 2) : total;
});

const hasRightColumn = computed(() => sortedTeams.value.length > 10);
const breakdownChartSize = computed(() => showBreakdown.value && columnSplitIndex.value
  ? { minHeight: `${columnSplitIndex.value * 50 + 16}px` }
  : undefined);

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
.bs-ranking.has-breakdown {
  overflow-y: auto;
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
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px 18px;
  letter-spacing: 1px;
  font-family: 'Plus Jakarta Sans', 'Rajdhani', sans-serif;
}
.legend-group {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 4px 12px;
}
.legend-label {
  color: #b6c8dd;
  font-weight: 700;
}
.legend-item {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: #7b8da8;
}
.legend-dot {
  flex: 0 0 10px;
  width: 10px;
  height: 10px;
  border-radius: 2px;
}

@keyframes live-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.3; }
}
</style>
