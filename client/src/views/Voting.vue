<template>
  <Transition name="toast-fade">
    <div class="custom-toast" v-if="toastVisible">{{ toastMsg }}</div>
  </Transition>

  <div class="voting-page">
    <div class="voting-header">
      <div class="header-row">
        <div>
          <h1 class="page-title">{{ projectName }}</h1>
          <div class="page-subtitle">{{ themeName }}</div>
        </div>
        <div class="judge-identity">
          <span>{{ judgeRoleLabel }}</span>
          <strong>{{ judgeName }}</strong>
        </div>
      </div>

      <div class="card quota-card" :class="quotaStatus">
        <div class="quota-row">
          <div class="quota-label">{{ progressTitle }}</div>
          <div class="quota-hint">{{ progressHint }}</div>
        </div>
        <div class="quota-value">
          <span class="used">{{ progressUsed }}</span>
          <span class="sep">/</span>
          <span class="total">{{ progressTotal }}</span>
        </div>
        <div v-if="canUseNegativeVotes" class="negative-quota">
          负票已用 <strong>{{ negativeVoteUsed }}</strong> / {{ negativeVoteQuota }}
        </div>
        <div class="quota-bar">
          <div class="quota-bar-fill" :style="{ width: barWidth + '%' }"></div>
        </div>
        <div class="rule-hint">{{ ruleHint }}</div>
      </div>
    </div>

    <div class="voting-body">
      <div v-if="loading" class="state">加载中...</div>
      <div v-else-if="!entries.length" class="state">当前项目暂无作品</div>
      <div v-else class="entry-list">
        <div
          class="card entry-card"
          v-for="(entry, idx) in entries"
          :key="entry.id"
          :style="{ animationDelay: idx * 25 + 'ms' }"
        >
          <div class="entry-header">
            <div class="entry-order">{{ entry.sort_order || idx + 1 }}</div>
            <div class="entry-info">
              <div class="entry-name">{{ entry.entry_name }}</div>
              <div class="entry-tags">
                <span class="entry-tag" v-if="entry.department_name">{{ entry.department_name }}</span>
                <span class="entry-tag" v-if="entry.leader_name">{{ entry.leader_name }}</span>
              </div>
              <div class="entry-desc" v-if="entry.description">{{ entry.description }}</div>
            </div>
          </div>

          <div class="entry-controls">
            <button class="score-btn btn-minus" :disabled="!canEdit" @click="changeValue(entry.id, -1)">-1</button>
            <div class="score-input-wrap">
              <input
                type="number"
                class="score-input"
                :value="scores[entry.id] ?? 0"
                @input="setValue(entry.id, $event)"
                :min="inputMin"
                :max="inputMax"
                :disabled="!canEdit"
              />
            </div>
            <button class="score-btn" :disabled="!canEdit" @click="changeValue(entry.id, 1)">+1</button>
            <button class="score-btn btn-fill" :disabled="!canEdit" @click="fillUpper(entry.id)">
              {{ upperButtonLabel }}
            </button>
          </div>

        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { showToast } from 'vant';
import { useUserStore } from '../stores/user';
import { voteApi } from '../api/vote';

const router = useRouter();
const route = useRoute();
const userStore = useUserStore();

const projectId = computed(() => Number(route.params.projectId || 0));
const loading = ref(true);
const project = ref({});
const projectJudge = ref({});
const rule = ref({});
const entries = ref([]);
const scores = reactive({});
const savedEntryIds = ref(new Set());
const toastVisible = ref(false);
const toastMsg = ref('');
let toastTimer = null;
const saveTimers = {};
const defaultDocumentTitle = '方片投票系统';

function showPageToast(msg) {
  toastMsg.value = msg;
  toastVisible.value = true;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastVisible.value = false;
  }, 2000);
}

function judgeRoleText(role) {
  const roleMap = {
    expert: '专家评委',
    shareholder: '大众股东评委',
    executive: '大众股东评委',
    normal: '普通评委',
    judge: '普通评委',
    guest: '高管评委',
    special: '特别评委'
  };
  return roleMap[role] || role || '评委';
}

function statusLabelText(status) {
  const map = {
    draft: '草稿',
    ready: '待开始',
    voting: '投票中',
    ended: '已结束',
    locked: '已锁定',
    published: '已发布'
  };
  return map[status] || '未知';
}

function syncScoresFromRecords(records = []) {
  entries.value.forEach((entry) => {
    scores[entry.id] = 0;
  });
  savedEntryIds.value = new Set(records.map((record) => Number(record.entry_id)));
  records.forEach((record) => {
    scores[record.entry_id] = Number(record.score_value || 0);
  });
}

function updateFromEvaluation(data) {
  if (data?.projectJudge) {
    projectJudge.value = data.projectJudge;
  }
  syncScoresFromRecords(data?.records || []);
}

const canEdit = computed(() => project.value?.status === 'voting');
const projectName = computed(() => project.value?.project_name || '比赛项目');
const themeName = computed(() => project.value?.theme_name || '项目投票');
const statusLabel = computed(() => statusLabelText(project.value?.status));
const judgeRoleLabel = computed(() => projectJudge.value?.role_name || judgeRoleText(projectJudge.value?.project_role));
const judgeName = computed(() => userStore.user?.realName || userStore.username || '评委');
const isScoreMode = computed(() => project.value?.vote_mode === 'score');
const isWeightedGroupMode = computed(() => project.value?.vote_mode === 'weighted_group');
const isSingleEntryUnlimited = computed(() => !isScoreMode.value && !!Number(projectJudge.value?.single_entry_no_limit || 0));
const allowNegativeVotes = computed(() => !isScoreMode.value && !isWeightedGroupMode.value && Number(rule.value?.allow_negative_votes || 0) === 1);
const negativeVoteQuota = computed(() => allowNegativeVotes.value ? Number(projectJudge.value?.negative_vote_quota || 0) : 0);
const canUseNegativeVotes = computed(() => allowNegativeVotes.value && negativeVoteQuota.value > 0);
const isNegativeSingleEntryUnlimited = computed(() => canUseNegativeVotes.value && !!Number(projectJudge.value?.negative_single_entry_no_limit || 0));
const negativeSingleEntryMax = computed(() => {
  if (!canUseNegativeVotes.value || isNegativeSingleEntryUnlimited.value) return 0;
  return Number(rule.value?.negative_single_entry_max_votes || 0);
});
const minScore = computed(() => Number(rule.value?.score_min ?? 0));
const maxScore = computed(() => Number(rule.value?.score_max ?? 0));
const inputMin = computed(() => (canUseNegativeVotes.value ? -negativeVoteQuota.value : minScore.value));
const inputMax = computed(() => (isScoreMode.value ? maxScore.value : totalQuota.value));
const totalQuota = computed(() => Number(projectJudge.value?.quota ?? 0));
const voteEntryMax = computed(() => {
  if (isSingleEntryUnlimited.value) return 0;
  if (isWeightedGroupMode.value) {
    const ratio = Number(rule.value?.single_entry_max_ratio ?? 0.2);
    return Math.floor(totalQuota.value * ratio);
  }
  return Number(rule.value?.single_entry_max_votes ?? 0);
});

const currentTotal = computed(() => {
  return entries.value.reduce((sum, entry) => {
    const value = Number(scores[entry.id] || 0);
    return sum + (isScoreMode.value ? value : Math.max(value, 0));
  }, 0);
});

const negativeVoteUsed = computed(() => {
  return entries.value.reduce((sum, entry) => {
    const value = Number(scores[entry.id] || 0);
    return sum + (value < 0 ? Math.abs(value) : 0);
  }, 0);
});
const negativeVoteRemaining = computed(() => Math.max(negativeVoteQuota.value - negativeVoteUsed.value, 0));

const scoredCount = computed(() => {
  return savedEntryIds.value.size;
});

const progressUsed = computed(() => {
  return isScoreMode.value ? scoredCount.value : currentTotal.value;
});

const progressTotal = computed(() => {
  if (isScoreMode.value) return entries.value.length;
  return totalQuota.value;
});

const remainingQuota = computed(() => Math.max(totalQuota.value - currentTotal.value, 0));
const barWidth = computed(() => {
  if (!progressTotal.value) return 0;
  return Math.min((progressUsed.value / progressTotal.value) * 100, 100);
});

const progressTitle = computed(() => {
  return isScoreMode.value ? '已评分作品' : '已分配票数';
});

const progressHint = computed(() => {
  if (project.value?.status && !canEdit.value) {
    return `${statusLabel.value}，当前不可提交`;
  }
  if (isScoreMode.value) {
    if (!entries.value.length) return '暂无作品';
    if (scoredCount.value >= entries.value.length) return '全部作品已评分';
    return `还需评分 ${entries.value.length - scoredCount.value} 个作品`;
  }
  if (!totalQuota.value) return '未配置配额';
  if (canUseNegativeVotes.value && negativeVoteRemaining.value > 0) {
    if (remainingQuota.value === 0) return `还需投 ${negativeVoteRemaining.value} 张负票`;
    return `还需分配 ${remainingQuota.value} 张正票，负票还差 ${negativeVoteRemaining.value} 张`;
  }
  if (remainingQuota.value === 0) return '配额已用完';
  return `还需分配 ${remainingQuota.value} 票`;
});

const ruleHint = computed(() => {
  if (isScoreMode.value) {
    return `评分规则：整数分，范围 ${minScore.value}-${maxScore.value}，${rule.value?.must_score_all_entries ? '需完成全部作品' : '可部分评分'}`;
  }
  if (isWeightedGroupMode.value) {
    return isSingleEntryUnlimited.value
      ? `加权分组投票：按角色组内归一化后加权计算，单作品不限制上限，需用完本人 ${totalQuota.value} 票`
      : `加权分组投票：按角色组内归一化后加权计算，单作品最多 ${voteEntryMax.value} 票，需用完本人 ${totalQuota.value} 票`;
  }
  const maxText = voteEntryMax.value > 0 ? `，单作品最多 ${voteEntryMax.value} 票` : '';
  const singleEntryText = isSingleEntryUnlimited.value ? '，正票单项不限' : maxText;
  const negativeMaxText = isNegativeSingleEntryUnlimited.value
    ? '，负票单项不限'
    : (negativeSingleEntryMax.value > 0 ? `，单作品负票最多 ${negativeSingleEntryMax.value} 张` : '');
  const negativeText = canUseNegativeVotes.value ? `，负票必须投满 ${negativeVoteQuota.value} 张${negativeMaxText}` : '';
  return `投票规则：必须用完总票数${singleEntryText}${negativeText}${rule.value?.must_use_all_votes ? '，不允许留票' : ''}`;
});

const quotaStatus = computed(() => {
  if (isScoreMode.value) {
    if (project.value?.status !== 'voting') return 'status-muted';
    if (scoredCount.value === entries.value.length && entries.value.length > 0) return 'status-done';
    return 'status-progress';
  }
  if (!canEdit.value) return 'status-muted';
  if (remainingQuota.value > 0 || (canUseNegativeVotes.value && negativeVoteRemaining.value > 0)) return 'status-progress';
  return 'status-done';
});

const upperButtonLabel = computed(() => {
  if (isScoreMode.value) return '上限';
  return voteEntryMax.value > 0 ? `满${voteEntryMax.value}` : '满额';
});

function getMaxAllowed(entryId) {
  if (isScoreMode.value) {
    return maxScore.value;
  }
  const current = Math.max(Number(scores[entryId] || 0), 0);
  const otherTotal = currentTotal.value - current;
  const quotaCap = Math.max(totalQuota.value - otherTotal, 0);
  return voteEntryMax.value > 0 ? Math.min(voteEntryMax.value, quotaCap) : quotaCap;
}

function getMinAllowed(entryId) {
  if (isScoreMode.value) {
    return minScore.value;
  }
  if (!canUseNegativeVotes.value) {
    return 0;
  }
  const current = Number(scores[entryId] || 0);
  const currentNegative = current < 0 ? Math.abs(current) : 0;
  const otherNegativeTotal = negativeVoteUsed.value - currentNegative;
  const remainingNegativeQuota = Math.max(negativeVoteQuota.value - otherNegativeTotal, 0);
  const entryNegativeCap = negativeSingleEntryMax.value > 0
    ? negativeSingleEntryMax.value
    : remainingNegativeQuota;
  return -Math.min(remainingNegativeQuota, entryNegativeCap);
}

function clampValue(entryId, value) {
  const min = getMinAllowed(entryId);
  const max = getMaxAllowed(entryId);
  const next = Number.isFinite(value) ? Math.trunc(value) : 0;
  return Math.min(Math.max(next, min), max);
}

function scheduleSave(entryId) {
  if (saveTimers[entryId]) clearTimeout(saveTimers[entryId]);
  saveTimers[entryId] = setTimeout(async () => {
    if (!canEdit.value) return;
    try {
      const res = await voteApi.saveEvaluation(projectId.value, {
        entryId,
        scoreValue: Number(scores[entryId] || 0)
      });
      if (res.data.success) {
        updateFromEvaluation(res.data.data);
      } else {
        showPageToast(res.data.message || '保存失败');
      }
    } catch (err) {
      const msg = err.response?.data?.message || '保存失败';
      showPageToast(msg);
      console.error(err);
    }
  }, 500);
}

function changeValue(entryId, delta) {
  if (!canEdit.value) return;
  const current = Number(scores[entryId] || 0);
  const next = clampValue(entryId, current + delta);
  if (next === current) return;
  scores[entryId] = next;
  scheduleSave(entryId);
}

function setValue(entryId, event) {
  if (!canEdit.value) return;
  const next = clampValue(entryId, Number(event.target.value || 0));
  scores[entryId] = next;
  event.target.value = next;
  scheduleSave(entryId);
}

function fillUpper(entryId) {
  if (!canEdit.value) return;
  const max = getMaxAllowed(entryId);
  if (scores[entryId] === max) return;
  scores[entryId] = max;
  scheduleSave(entryId);
}

async function loadProject() {
  if (!projectId.value) {
    router.replace('/projects');
    return;
  }

  loading.value = true;
  try {
    const [infoRes, entriesRes, evaluationRes] = await Promise.all([
      voteApi.getProjectInfo(projectId.value),
      voteApi.getProjectEntries(projectId.value),
      voteApi.getMyEvaluation(projectId.value)
    ]);

    const infoData = infoRes.data.data || {};
    const { projectJudge: infoJudge, rule: infoRule, ...projectData } = infoData;
    project.value = projectData || {};
    rule.value = infoRule || {};
    projectJudge.value = infoJudge || {};
    entries.value = entriesRes.data.data || [];
    syncScoresFromRecords([]);
    updateFromEvaluation(evaluationRes.data.data);
  } catch (err) {
    const msg = err.response?.data?.message || '加载项目失败';
    showPageToast(msg);
    console.error(err);
    router.replace('/projects');
  } finally {
    loading.value = false;
  }
}

watch(projectId, loadProject);
watch(projectName, (name) => {
  document.title = name || defaultDocumentTitle;
});

onMounted(loadProject);

onUnmounted(() => {
  Object.values(saveTimers).forEach((timer) => clearTimeout(timer));
  if (toastTimer) clearTimeout(toastTimer);
  document.title = defaultDocumentTitle;
});
</script>

<style scoped>
.custom-toast {
  position: fixed;
  top: 80px;
  left: 50%;
  transform: translateX(-50%);
  background: var(--accent-red);
  color: #fff;
  padding: 10px 24px;
  border-radius: var(--radius-sm);
  font-size: 14px;
  font-weight: 600;
  z-index: 9999;
  white-space: nowrap;
  box-shadow: 0 6px 20px rgba(255, 59, 92, 0.3);
}
.toast-fade-enter-active,
.toast-fade-leave-active {
  transition: opacity 0.3s, transform 0.3s;
}
.toast-fade-enter-from,
.toast-fade-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-12px);
}

.voting-page {
  display: flex;
  flex-direction: column;
  height: 100vh;
  overflow: hidden;
  background: var(--bg-primary);
}
.voting-header {
  flex-shrink: 0;
  padding: 16px 16px 0;
}
.header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.page-title {
  font-size: 22px;
  font-weight: 800;
  color: var(--text-primary);
}
.page-subtitle {
  margin-top: 4px;
  font-size: 13px;
  color: var(--text-secondary);
}
.judge-identity {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 3px;
  flex-shrink: 0;
  text-align: right;
}
.judge-identity span {
  color: var(--accent-brand);
  background: var(--accent-brand-bg);
  border-radius: 6px;
  padding: 3px 8px;
  font-size: 11px;
  font-weight: 700;
}
.judge-identity strong {
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 700;
}
.voting-body {
  flex: 1;
  overflow-y: auto;
  padding: 0 16px 40px;
}
.state {
  text-align: center;
  padding: 48px 0;
  color: var(--text-secondary);
}

.quota-card {
  text-align: center;
  padding: 16px 20px;
  border: 1.5px solid var(--border-color);
  margin-top: 12px;
}
.quota-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}
.quota-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
}
.quota-hint {
  font-size: 12px;
  font-weight: 600;
}
.status-progress .quota-hint { color: var(--accent-brand); }
.status-done .quota-hint { color: var(--accent-green); }
.status-muted .quota-hint { color: var(--text-secondary); }

.quota-value {
  font-family: var(--font-display);
  font-size: 34px;
  font-weight: 800;
  margin-bottom: 10px;
}
.quota-value .used { color: var(--accent-brand); }
.quota-value .sep { color: var(--text-muted); margin: 0 4px; font-weight: 600; }
.quota-value .total { color: var(--text-primary); }
.negative-quota {
  margin: -4px 0 10px;
  color: var(--accent-red);
  font-size: 12px;
  font-weight: 700;
}

.quota-bar {
  height: 6px;
  background: var(--bg-secondary);
  border-radius: 3px;
  overflow: hidden;
}
.quota-bar-fill {
  height: 100%;
  border-radius: 3px;
  transition: width 0.35s ease;
}
.status-progress .quota-bar-fill { background: var(--gradient-main); }
.status-done .quota-bar-fill { background: linear-gradient(90deg, #00c48c, #34d399); }
.status-muted .quota-bar-fill { background: linear-gradient(90deg, #94a3b8, #cbd5e1); }

.status-muted { border-color: rgba(148, 163, 184, 0.18); }
.rule-hint {
  margin-top: 10px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--text-secondary);
  text-align: left;
}

.entry-list {
  display: grid;
  gap: 12px;
}
.entry-card {
  padding: 14px 16px;
  animation: fadeInUp 0.35s ease both;
}
.entry-header {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-bottom: 12px;
}
.entry-order {
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 800;
  color: var(--accent-brand);
  line-height: 1.1;
  min-width: 24px;
  opacity: 0.6;
}
.entry-info {
  flex: 1;
  min-width: 0;
}
.entry-name {
  font-size: 15px;
  font-weight: 700;
  color: var(--text-primary);
  line-height: 1.4;
}
.entry-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 6px;
}
.entry-tag {
  font-size: 11px;
  font-weight: 700;
  color: #7c3aed;
  background: #f3edff;
  padding: 2px 8px;
  border-radius: 5px;
}
.entry-desc {
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-secondary);
}

.entry-controls {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}
.score-btn {
  width: 42px;
  height: 34px;
  border: 1.5px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: #fafafa;
  color: var(--text-primary);
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s;
}
.score-btn:active {
  transform: scale(0.92);
}
.score-btn:disabled {
  cursor: not-allowed;
  opacity: 0.55;
  transform: none;
}
.btn-fill {
  width: 56px;
  background: var(--accent-brand-bg);
  border-color: rgba(255, 48, 0, 0.2);
  color: var(--accent-brand);
}
.btn-minus {
  background: #fff5f5;
  border-color: rgba(255, 59, 92, 0.15);
  color: var(--accent-red);
}
.score-input-wrap {
  position: relative;
}
.score-input {
  width: 72px;
  height: 34px;
  text-align: center;
  border: 1.5px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: #fafafa;
  color: var(--text-primary);
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 800;
  outline: none;
  transition: border-color 0.2s, background 0.2s;
}
.score-input:focus {
  border-color: var(--accent-brand);
  background: #fff;
}
.score-input:disabled {
  color: var(--text-secondary);
}
.score-input::-webkit-inner-spin-button,
.score-input::-webkit-outer-spin-button {
  -webkit-appearance: none;
}
@keyframes live-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.3; }
}
</style>
