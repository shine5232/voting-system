<template>
  <div class="admin-shell">
    <aside class="sidebar">
      <div class="side-brand">
        <div class="side-logo">V</div>
        <div>
          <strong>投票后台</strong>
          <span>{{ adminStore.realName || adminStore.username }}</span>
        </div>
      </div>
      <a-button :class="{ active: section === 'projects' }" type="text" @click="section = 'projects'">
        <template #icon><ProjectOutlined /></template>
        项目管理
      </a-button>
      <a-button :class="{ active: section === 'judges' }" type="text" @click="section = 'judges'">
        <template #icon><TeamOutlined /></template>
        评委管理
      </a-button>
      <a-button :class="{ active: section === 'judgeRoles' }" type="text" @click="section = 'judgeRoles'">
        <template #icon><SettingOutlined /></template>
        评委角色
      </a-button>
      <a-button :class="{ active: section === 'logs' }" type="text" @click="section = 'logs'">
        <template #icon><FileTextOutlined /></template>
        操作日志
      </a-button>
      <a-button class="logout" type="text" @click="confirmLogout">
        <template #icon><LogoutOutlined /></template>
        退出后台
      </a-button>
    </aside>

    <main class="workspace">
      <header class="topbar">
        <div>
          <h1>{{ sectionTitle }}</h1>
          <p>{{ sectionDesc }}</p>
        </div>
        <div class="top-actions">
          <a-button v-if="selectedProjectId" :href="`/bigscreen/${selectedProjectId}`" target="_blank">
            <template #icon><FundProjectionScreenOutlined /></template>
            项目大屏
          </a-button>
          <a-button @click="confirmAction('刷新数据', '确认刷新当前页面数据？', reloadCurrent)">
            <template #icon><ReloadOutlined /></template>
            刷新
          </a-button>
        </div>
      </header>

      <section v-if="section === 'projects'" class="panel">
        <div class="panel-head">
          <div class="filters">
            <input v-model="projectQuery.keyword" placeholder="搜索项目/主题" @keyup.enter="loadProjects" />
            <a-select
              v-model:value="projectQuery.status"
              :options="[{ value: '', label: '全部状态' }, ...projectStatusOptions]"
              popup-class-name="admin-mobile-dropdown"
              @change="loadProjects"
            />
          </div>
          <a-button type="primary" @click="openProjectForm()">
            <template #icon><PlusOutlined /></template>
            新建项目
          </a-button>
        </div>

        <div class="split">
          <div class="list-pane">
            <div
              v-for="project in projects"
              :key="project.id"
              class="project-row"
              :class="{ active: selectedProjectId === project.id }"
              @click="selectProject(project.id)"
            >
              <div>
                <strong>{{ project.project_name }}</strong>
                <span>{{ project.theme_name }}</span>
              </div>
              <em :class="'tag-' + project.status">{{ statusText(project.status) }}</em>
            </div>
          </div>

          <div class="detail-pane" v-if="selectedProject">
            <div class="detail-title">
              <div>
                <h2>{{ selectedProject.project_name }}</h2>
                <p>{{ selectedProject.theme_name }}</p>
              </div>
              <div class="row-actions">
                <a-button @click="confirmAction('确认复制投票链接', '确认复制当前项目的评委投票链接？', copyVotingLink)">
                  <template #icon><LinkOutlined /></template>
                  复制投票链接
                </a-button>
                <a-button @click="openCopyProject">
                  <template #icon><CopyOutlined /></template>
                  复制项目
                </a-button>
                <a-button @click="confirmAction('确认生成二维码', '确认生成当前项目投票链接二维码？', showQrCode)">
                  <template #icon><QrcodeOutlined /></template>
                  生成二维码
                </a-button>
                <a-button @click="openProjectForm(selectedProject)">
                  <template #icon><EditOutlined /></template>
                  编辑
                </a-button>
                <a-button danger @click="confirmAction('确认删除项目', `删除项目「${selectedProject.project_name}」后将级联清理作品、评委绑定和结果记录，确认继续？`, deleteProject)">
                  <template #icon><DeleteOutlined /></template>
                  删除
                </a-button>
                <a-select
                  class="status-select"
                  :value="selectedProject.status"
                  :options="projectStatusOptions"
                  popup-class-name="admin-mobile-dropdown"
                  @change="requestStatusChange"
                />
              </div>
            </div>

            <div class="stats">
              <div><span>作品</span><strong>{{ selectedProject.entry_count || 0 }}</strong></div>
              <div><span>评委</span><strong>{{ selectedProject.active_judge_count || 0 }}</strong></div>
              <div><span>票池</span><strong>{{ selectedProject.total_pool || selectedProject.pool_total || 0 }}</strong></div>
              <div><span>结果</span><strong>{{ selectedProject.result_status === 'published' ? '已发布' : '未发布' }}</strong></div>
            </div>

            <nav class="tabs">
              <a-button v-for="tab in projectTabs" :key="tab.key" :class="{ active: projectTab === tab.key }" type="text" @click="projectTab = tab.key">
                <template #icon><component :is="tab.icon" /></template>
                {{ tab.label }}
              </a-button>
            </nav>

            <div v-if="projectTab === 'entries'" class="sub-panel">
              <div class="sub-head">
                <strong>参赛作品</strong>
                <div class="row-actions">
                  <input
                    ref="entryImportInput"
                    class="hidden-file"
                    type="file"
                    accept=".xlsx,.xls"
                    @change="handleEntryImport"
                  />
                  <a-button @click="downloadEntryTemplate">
                    <template #icon><DownloadOutlined /></template>
                    下载模板
                  </a-button>
                  <a-button :loading="entryImporting" @click="triggerEntryImport">
                    <template #icon><UploadOutlined /></template>
                    批量导入
                  </a-button>
                  <a-button @click="openEntryForm()">
                    <template #icon><PlusOutlined /></template>
                    新增作品
                  </a-button>
                </div>
              </div>
              <a-table
                row-key="id"
                size="small"
                :columns="entryColumns"
                :data-source="entries"
                :pagination="tablePagination"
              >
                <template #bodyCell="{ column, record }">
                  <template v-if="column.key === 'entry'">
                    <strong>{{ record.entry_name }}</strong>
                    <small>{{ record.team_name }}</small>
                  </template>
                  <template v-else-if="column.key === 'owner'">
                    {{ record.department_name || '-' }} / {{ record.leader_name || '-' }}
                  </template>
                  <template v-else-if="column.key === 'cardCount'">
                    <div class="table-actions card-count-control">
                      <input
                        class="card-count-input"
                        type="number"
                        min="0"
                        step="1"
                        :value="cardCountDrafts[record.id] ?? record.card_count ?? 0"
                        :disabled="selectedProject?.status !== 'voting' || savingCardEntryId === record.id"
                        @input="setCardCountDraft(record.id, $event)"
                      />
                      <a-button
                        v-if="selectedProject?.status === 'voting'"
                        size="small"
                        type="primary"
                        :loading="savingCardEntryId === record.id"
                        :disabled="savingCardEntryId !== 0 && savingCardEntryId !== record.id"
                        @click="saveEntryCardCount(record)"
                      >保存</a-button>
                    </div>
                  </template>
                  <template v-else-if="column.key === 'cardRank'">
                    {{ record.card_rank ?? '—' }}
                  </template>
                  <template v-else-if="column.key === 'cardScore'">
                    {{ record.card_score ?? 0 }}
                  </template>
                  <template v-else-if="column.key === 'status'">
                    {{ entryStatusText(record.status) }}
                  </template>
                  <template v-else-if="column.key === 'actions'">
                    <div class="table-actions">
                      <a-button size="small" @click="openEntryForm(record)">
                        <template #icon><EditOutlined /></template>
                        编辑
                      </a-button>
                      <a-button size="small" danger @click="confirmAction('确认停用作品', `确认停用作品「${record.entry_name}」？`, () => disableEntry(record.id))">
                        <template #icon><StopOutlined /></template>
                        停用
                      </a-button>
                    </div>
                  </template>
                </template>
              </a-table>
            </div>

            <div v-if="projectTab === 'rules'" class="sub-panel">
              <div class="sub-head"><strong>投票/评分规则</strong><a-button type="primary" :disabled="!canEditProjectRules" @click="confirmAction('确认保存规则', '确认保存当前投票/评分规则？', saveRule)"><template #icon><SaveOutlined /></template>保存规则</a-button></div>
              <div class="form-grid">
                <label><span>模式</span><a-select v-model:value="ruleForm.voteMode" :options="voteModeOptions" popup-class-name="admin-mobile-dropdown" /></label>
                <label>
                  <span>评委计分类型</span>
                  <a-select v-model:value="ruleForm.voteScoreType" :options="voteScoreTypeOptions" :disabled="!canEditProjectRules" popup-class-name="admin-mobile-dropdown" />
                </label>
                <label class="check"><input v-model="ruleForm.cardsEnabled" type="checkbox" :disabled="!canEditProjectRules" /> 启用卡牌</label>
                <template v-if="ruleForm.cardsEnabled">
                  <label>
                    <span>卡牌计分类型</span>
                    <a-select v-model:value="ruleForm.cardScoreType" :options="cardScoreTypeOptions" :disabled="!canEditProjectRules" popup-class-name="admin-mobile-dropdown" />
                  </label>
                  <label v-if="ruleForm.cardScoreType === 'exchange'">
                    <span>每张卡牌兑换分值</span>
                    <input v-model.number="ruleForm.cardScorePerCard" type="number" min="0" step="1" :disabled="!canEditProjectRules" />
                  </label>
                </template>
                <fieldset v-for="section in rankScoreSections" :key="section.field" class="wide rank-score-rules" :disabled="!canEditProjectRules">
                  <legend>{{ section.title }}</legend>
                  <p v-if="!rankCount">添加参赛作品后即可设置各名次的积分。</p>
                  <template v-else>
                    <p>留空使用默认积分。并列时名次连续，例如 1、1、2。{{ section.note }}</p>
                    <div class="rank-score-fields">
                      <label v-for="rank in rankCount" :key="rank">
                        <span>第 {{ rank }} 名</span>
                        <input
                          v-model.number="ruleForm[section.field][rank]"
                          type="number"
                          min="0"
                          step="1"
                          :placeholder="String(rankCount - rank + 1)"
                        />
                      </label>
                    </div>
                  </template>
                </fieldset>
                <label v-if="ruleForm.voteMode === 'score'"><span>评分下限</span><input v-model.number="ruleForm.scoreMin" type="number" /></label>
                <label v-if="ruleForm.voteMode === 'score'"><span>评分上限</span><input v-model.number="ruleForm.scoreMax" type="number" /></label>
                <label v-if="ruleForm.voteMode === 'vote'"><span>单作品票数上限</span><input v-model.number="ruleForm.singleEntryMaxVotes" type="number" /></label>
                <label v-if="ruleForm.voteMode === 'vote'" class="check"><input v-model="ruleForm.allowNegativeVotes" type="checkbox" /> 允许负票</label>
                <label v-if="ruleForm.voteMode === 'vote' && ruleForm.allowNegativeVotes"><span>负票单作品上限</span><input v-model.number="ruleForm.negativeSingleEntryMaxVotes" type="number" /></label>
                <label v-if="ruleForm.voteMode === 'weighted_group'"><span>单作品上限比例(%)</span><input v-model.number="ruleForm.singleEntryMaxPercent" type="number" /></label>
                <template v-if="ruleForm.voteMode === 'weighted_group'">
                  <label v-for="role in weightedRuleRoles" :key="role.role_code">
                    <span>{{ role.role_name }}权重(%)</span>
                    <input v-model.number="ruleForm.roleWeights[role.role_code]" type="number" />
                  </label>
                </template>
                <label class="check"><input v-model="ruleForm.mustUseAllVotes" type="checkbox" /> 必须用完票数</label>
                <label class="check"><input v-model="ruleForm.mustScoreAllEntries" type="checkbox" /> 必须评完全部作品</label>
                <div v-if="ruleForm.voteMode === 'weighted_group'" class="wide weighted-rule-card">
                  <div v-for="group in weightedGroups" :key="group.roleCode">
                    <strong>{{ group.roleName }}</strong>
                    <span>{{ group.quota }} 票 / 单项上限 {{ Math.floor(group.quota * (ruleForm.singleEntryMaxPercent || 20) / 100) }} 票 / 权重 {{ group.weightText }}</span>
                  </div>
                </div>
              </div>
            </div>

            <div v-if="projectTab === 'projectJudges'" class="sub-panel">
              <div class="sub-head">
                <strong>项目评委</strong>
                <div class="row-actions">
                  <input
                    ref="projectJudgeImportInput"
                    class="hidden-file"
                    type="file"
                    accept=".xlsx,.xls"
                    @change="handleProjectJudgeImport"
                  />
                  <a-button @click="downloadProjectJudgeTemplate">
                    <template #icon><DownloadOutlined /></template>
                    下载导入模板
                  </a-button>
                  <a-button :loading="projectJudgeImporting" @click="triggerProjectJudgeImport">
                    <template #icon><UploadOutlined /></template>
                    导入评委
                  </a-button>
                  <a-button @click="exportProjectJudges">
                    <template #icon><DownloadOutlined /></template>
                    导出评委
                  </a-button>
                  <a-button danger :disabled="!projectJudges.length" @click="confirmAction('确认清空评委', `将物理删除项目「${selectedProject?.project_name || ''}」的全部评委绑定，并清理对应投票与修正记录，确认继续？`, clearProjectJudges)">
                    <template #icon><DeleteOutlined /></template>
                    清空评委
                  </a-button>
                  <a-button @click="openBindForm()"><template #icon><UserAddOutlined /></template>绑定评委</a-button>
                </div>
              </div>
              <a-table
                row-key="id"
                size="small"
                :columns="projectJudgeColumns"
                :data-source="projectJudges"
                :pagination="tablePagination"
              >
                <template #bodyCell="{ column, record }">
                  <template v-if="column.key === 'role'">{{ record.role_name || judgeRoleText(record.project_role) }}</template>
                  <template v-else-if="column.key === 'progress'">
                    <div>{{ record.used_quota }}/{{ record.quota }}</div>
                    <small v-if="record.single_entry_no_limit">正票单项不限</small>
                  </template>
                  <template v-else-if="column.key === 'negativeProgress'">
                    <div>{{ record.negative_used_quota || 0 }}/{{ record.negative_vote_quota || 0 }}</div>
                    <small v-if="record.negative_single_entry_no_limit">负票单项不限</small>
                  </template>
                  <template v-else-if="column.key === 'status'">{{ commonStatusText(record.status) }}</template>
                  <template v-else-if="column.key === 'actions'">
                    <div class="table-actions">
                      <a-button size="small" @click="openBindForm(record)"><template #icon><EditOutlined /></template>编辑</a-button>
                      <a-button size="small" danger @click="confirmAction('确认禁用项目评委', `确认禁用评委「${record.real_name || record.username}」？`, () => disableProjectJudge(record.id))"><template #icon><StopOutlined /></template>禁用</a-button>
                    </div>
                  </template>
                </template>
              </a-table>
            </div>

            <div v-if="projectTab === 'results'" class="sub-panel">
              <div class="sub-head">
                <strong>实时结果</strong>
                <div class="result-actions">
                  <a-button :href="`/votedetail/${selectedProjectId}`" target="_blank"><template #icon><FileTextOutlined /></template>投票明细</a-button>
                  <a-button @click="confirmAction('确认锁榜', '锁榜后将进入结果锁定状态，确认继续？', lockResults)"><template #icon><LockOutlined /></template>锁榜</a-button>
                  <a-button type="primary" @click="confirmAction('确认发布结果', '发布后结果不可回滚，确认继续？', publishResults)"><template #icon><SendOutlined /></template>发布</a-button>
                </div>
              </div>
              <a-table
                row-key="entryId"
                size="small"
                :columns="resultColumns"
                :data-source="resultRows"
                :pagination="tablePagination"
              >
                <template #bodyCell="{ column, record, index }">
                  <template v-if="column.key === 'rank'">{{ index + 1 }}</template>
                  <template v-else-if="column.key === 'total'"><strong>{{ resultMainScore(record) }}</strong></template>
                  <template v-else-if="column.key === 'voteScore'">{{ record.voteScore ?? record.adjustedTotalScore ?? record.totalScore ?? 0 }}</template>
                  <template v-else-if="column.key === 'voteRank'">{{ record.voteRank ?? '—' }}</template>
                  <template v-else-if="column.key === 'votePoints'">{{ record.votePoints ?? 0 }}</template>
                  <template v-else-if="column.key === 'cardCount'">{{ record.cardCount ?? 0 }}</template>
                  <template v-else-if="column.key === 'cardRank'">{{ record.cardRank ?? '—' }}</template>
                  <template v-else-if="column.key === 'cardScore'">{{ record.cardScore ?? 0 }}</template>
                  <template v-else-if="column.key?.startsWith('group:')">{{ groupScore(record, column.roleCode) }}</template>
                  <template v-else-if="column.key === 'adjusted'">{{ record.adjustedTotalScore ?? '-' }}</template>
                </template>
              </a-table>
            </div>
          </div>

          <div class="empty-pane" v-else>请选择一个项目</div>
        </div>
      </section>

      <section v-if="section === 'judges'" class="panel">
        <div class="panel-head">
          <div class="filters">
            <input v-model="judgeQuery.keyword" placeholder="搜索账号/姓名/部门" @keyup.enter="searchJudges" />
            <a-select v-model:value="judgeQuery.status" :options="statusFilterOptions" popup-class-name="admin-mobile-dropdown" @change="searchJudges" />
            <a-button @click="searchJudges">搜索</a-button>
            <a-button @click="resetJudgeSearch">重置</a-button>
          </div>
          <div class="row-actions">
            <input
              ref="judgeImportInput"
              class="hidden-file"
              type="file"
              accept=".xlsx,.xls"
              @change="handleJudgeImport"
            />
            <a-button @click="downloadJudgeTemplate">
              <template #icon><DownloadOutlined /></template>
              下载模板
            </a-button>
            <a-button :loading="judgeImporting" @click="triggerJudgeImport">
              <template #icon><UploadOutlined /></template>
              批量导入
            </a-button>
            <a-button type="primary" @click="openJudgeForm()">
              <template #icon><UserAddOutlined /></template>
              新增评委
            </a-button>
          </div>
        </div>
        <a-table
          row-key="id"
          size="small"
          :columns="judgeColumns"
          :data-source="judges"
          :pagination="judgePagination"
          @change="handleJudgeTableChange"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'status'">{{ commonStatusText(record.status) }}</template>
            <template v-else-if="column.key === 'actions'">
              <div class="table-actions">
                <a-button size="small" @click="openJudgeForm(record)"><template #icon><EditOutlined /></template>编辑</a-button>
                <a-button size="small" danger @click="confirmAction('确认删除评委', `删除后评委「${record.real_name || record.username}」将无法登录或参与投票，确认继续？`, () => deleteJudge(record.id))">
                  <template #icon><DeleteOutlined /></template>
                  删除
                </a-button>
              </div>
            </template>
          </template>
        </a-table>
      </section>

      <section v-if="section === 'logs'" class="panel">
        <a-table
          row-key="id"
          size="small"
          :columns="logColumns"
          :data-source="logs"
          :pagination="tablePagination"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'module'">{{ moduleText(record.module_name) }}</template>
            <template v-else-if="column.key === 'action'">{{ actionText(record.action_type) }}</template>
            <template v-else-if="column.key === 'target'">{{ targetText(record.target_type) }} #{{ record.target_id }}</template>
          </template>
        </a-table>
      </section>

      <section v-if="section === 'judgeRoles'" class="panel">
        <div class="panel-head">
          <div class="filters">
            <input v-model="roleQuery.keyword" placeholder="搜索角色编码/名称" @keyup.enter="loadJudgeRoles" />
            <a-select v-model:value="roleQuery.status" :options="statusFilterOptions" popup-class-name="admin-mobile-dropdown" @change="loadJudgeRoles" />
          </div>
          <a-button type="primary" @click="openRoleForm()">
            <template #icon><PlusOutlined /></template>
            新增角色
          </a-button>
        </div>
        <a-table
          row-key="id"
          size="small"
          :columns="roleColumns"
          :data-source="judgeRoles"
          :pagination="tablePagination"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'status'">{{ commonStatusText(record.status) }}</template>
            <template v-else-if="column.key === 'actions'">
              <div class="table-actions">
                <a-button size="small" @click="openRoleForm(record)"><template #icon><EditOutlined /></template>编辑</a-button>
                <a-button size="small" danger @click="confirmAction('确认删除评委角色', `删除后角色「${record.role_name}」将不能继续用于新绑定，确认继续？`, () => deleteJudgeRole(record.id))">
                  <template #icon><DeleteOutlined /></template>
                  删除
                </a-button>
              </div>
            </template>
          </template>
        </a-table>
      </section>
    </main>

    <div v-if="modal.type" class="modal-mask">
      <form class="modal-card" @submit.prevent="confirmAction('确认保存', '确认保存当前表单内容？', submitModal)">
        <h3>{{ modalTitle }}</h3>

        <div v-if="modal.type === 'project'" class="form-grid">
          <label><span>项目名称</span><input v-model="projectForm.projectName" required /></label>
          <label><span>比赛主题</span><input v-model="projectForm.themeName" /></label>
          <label><span>模式</span><a-select v-model:value="projectForm.voteMode" :options="voteModeOptions" popup-class-name="admin-mobile-dropdown" /></label>
          <label>
            <span>开始时间</span>
            <a-date-picker
              v-model:value="projectForm.startAtValue"
              show-time
              value-format="YYYY-MM-DD HH:mm:ss"
              placeholder="选择开始时间"
            />
          </label>
          <label>
            <span>结束时间</span>
            <a-date-picker
              v-model:value="projectForm.endAtValue"
              show-time
              value-format="YYYY-MM-DD HH:mm:ss"
              placeholder="选择结束时间"
            />
          </label>
          <label class="wide"><span>说明</span><textarea v-model="projectForm.description"></textarea></label>
        </div>

        <div v-if="modal.type === 'entry'" class="form-grid">
          <label><span>作品名称</span><input v-model="entryForm.entryName" required /></label>
          <label><span>团队名称</span><input v-model="entryForm.teamName" /></label>
          <label><span>部门名称</span><input v-model="entryForm.departmentName" /></label>
          <label><span>负责人</span><input v-model="entryForm.leaderName" /></label>
          <label><span>排序号</span><input v-model.number="entryForm.sortOrder" type="number" /></label>
          <label><span>状态</span><a-select v-model:value="entryForm.status" :options="enabledStatusOptions" popup-class-name="admin-mobile-dropdown" /></label>
          <label class="wide"><span>简介</span><textarea v-model="entryForm.description"></textarea></label>
        </div>

        <div v-if="modal.type === 'judge'" class="form-grid">
          <label><span>账号</span><input v-model="judgeForm.username" required /></label>
          <label><span>密码</span><input v-model="judgeForm.password" :required="!judgeForm.id" /></label>
          <label><span>姓名</span><input v-model="judgeForm.realName" required /></label>
          <label><span>手机号</span><input v-model="judgeForm.phone" /></label>
          <label><span>部门</span><input v-model="judgeForm.departmentName" /></label>
          <label><span>状态</span><a-select v-model:value="judgeForm.status" :options="judgeStatusOptions" popup-class-name="admin-mobile-dropdown" /></label>
          <label class="wide"><span>备注</span><textarea v-model="judgeForm.remark"></textarea></label>
        </div>

        <div v-if="modal.type === 'bind'" class="form-grid">
          <label>
            <span>评委</span>
            <a-select
              v-model:value="bindForm.judgeId"
              :disabled="!!bindForm.id"
              :filter-option="filterJudgeOption"
              :options="judgeSelectOptions"
              option-filter-prop="label"
              placeholder="请选择评委"
              popup-class-name="admin-mobile-dropdown"
              show-search
            />
          </label>
          <label>
            <span>评委角色</span>
            <a-select v-model:value="bindForm.projectRole" :options="activeJudgeRoleOptions" popup-class-name="admin-mobile-dropdown" @change="applyRoleQuota" />
          </label>
          <label><span>配额</span><input v-model.number="bindForm.quota" type="number" /></label>
          <label v-if="selectedProject?.vote_mode === 'vote'"><span>负票配额</span><input v-model.number="bindForm.negativeVoteQuota" type="number" /></label>
          <label v-if="selectedProject?.vote_mode === 'vote'" class="check">
            <input v-model="bindForm.negativeSingleEntryNoLimit" type="checkbox" />
            负票单项不限
          </label>
          <label v-if="selectedProject?.vote_mode !== 'score'" class="check">
            <input v-model="bindForm.singleEntryNoLimit" type="checkbox" />
            正票单项不限
          </label>
          <label><span>状态</span><a-select v-model:value="bindForm.status" :options="judgeStatusOptions" popup-class-name="admin-mobile-dropdown" /></label>
        </div>

        <div v-if="modal.type === 'role'" class="form-grid">
          <label><span>角色编码</span><input v-model="roleForm.roleCode" required /></label>
          <label><span>角色名称</span><input v-model="roleForm.roleName" required /></label>
          <label><span>默认配额</span><input v-model.number="roleForm.defaultQuota" type="number" /></label>
          <label><span>排序号</span><input v-model.number="roleForm.sortOrder" type="number" /></label>
          <label><span>状态</span><a-select v-model:value="roleForm.status" :options="judgeStatusOptions" popup-class-name="admin-mobile-dropdown" /></label>
          <label class="wide"><span>备注</span><textarea v-model="roleForm.remark"></textarea></label>
        </div>

        <div class="modal-actions">
          <a-button type="button" @click="closeModal"><template #icon><CloseOutlined /></template>取消</a-button>
          <a-button type="primary" html-type="submit"><template #icon><SaveOutlined /></template>保存</a-button>
        </div>
      </form>
    </div>

    <div v-if="copyModal.visible" class="modal-mask">
      <form class="modal-card" @submit.prevent="submitCopy">
        <h3>复制项目</h3>
        <p class="copy-summary">来源：{{ copyForm.sourceName }}。将复制 {{ copyForm.entryCount }} 个作品、{{ copyForm.judgeCount }} 个评委绑定，包含停用数据。</p>
        <div class="form-grid">
          <label><span>项目名称</span><input v-model="copyForm.projectName" required /></label>
          <label><span>比赛主题</span><input v-model="copyForm.themeName" /></label>
          <label><span>投票模式</span><input :value="voteModeText(copyForm.voteMode)" readonly /></label>
          <label>
            <span>开始时间</span>
            <a-date-picker
              v-model:value="copyForm.startAtValue"
              show-time
              value-format="YYYY-MM-DD HH:mm:ss"
              placeholder="选择开始时间"
            />
          </label>
          <label>
            <span>结束时间</span>
            <a-date-picker
              v-model:value="copyForm.endAtValue"
              show-time
              value-format="YYYY-MM-DD HH:mm:ss"
              placeholder="选择结束时间"
            />
          </label>
          <label class="wide"><span>说明</span><textarea v-model="copyForm.description"></textarea></label>
        </div>
        <div class="modal-actions">
          <a-button type="button" @click="copyModal.visible = false"><template #icon><CloseOutlined /></template>取消</a-button>
          <a-button type="primary" html-type="submit" :loading="copying"><template #icon><CopyOutlined /></template>确认复制</a-button>
        </div>
      </form>
    </div>

    <div v-if="qrModal.visible" class="modal-mask">
      <div class="qr-card">
        <h3>项目投票二维码</h3>
        <p>{{ selectedProject?.project_name }}</p>
        <div class="qr-image-wrap">
          <img :src="qrModal.dataUrl" alt="项目投票二维码" />
        </div>
        <div class="qr-link">{{ qrModal.link }}</div>
        <div class="modal-actions">
          <a-button @click="qrModal.visible = false"><template #icon><CloseOutlined /></template>关闭</a-button>
          <a-button type="primary" @click="downloadQrCode"><template #icon><DownloadOutlined /></template>下载二维码</a-button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, h, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { message, Modal } from 'ant-design-vue';
import QRCode from 'qrcode';
import {
  CloseOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  FileTextOutlined,
  FundProjectionScreenOutlined,
  LinkOutlined,
  LockOutlined,
  LogoutOutlined,
  PlusOutlined,
  ProjectOutlined,
  QrcodeOutlined,
  ReloadOutlined,
  SaveOutlined,
  SendOutlined,
  StopOutlined,
  TeamOutlined,
  UserAddOutlined,
  UploadOutlined,
  UnorderedListOutlined,
  TrophyOutlined,
  SettingOutlined
} from '@ant-design/icons-vue';
import { adminApi } from '../../api/admin';
import { useAdminStore } from '../../stores/admin';

const router = useRouter();
const adminStore = useAdminStore();
const section = ref('projects');
const projectTab = ref('entries');
const projects = ref([]);
const selectedProjectId = ref(0);
const selectedProject = ref(null);
const entries = ref([]);
const cardCountDrafts = reactive({});
const savingCardEntryId = ref(0);
const cardsEnabled = ref(false);
const cardScoreType = ref('rank');
const resultVoteScoreType = ref('vote');
const judges = ref([]);
const allJudges = ref([]);
const judgeRoles = ref([]);
const projectJudges = ref([]);
const logs = ref([]);
const resultRows = ref([]);
const resultWeightedGroups = ref([]);
const entryImportInput = ref(null);
const entryImporting = ref(false);
const judgeImportInput = ref(null);
const judgeImporting = ref(false);
const projectJudgeImportInput = ref(null);
const projectJudgeImporting = ref(false);
const projectQuery = reactive({ keyword: '', status: '', page: 1, pageSize: 100 });
const judgeQuery = reactive({ keyword: '', status: '', page: 1, pageSize: 100 });
const roleQuery = reactive({ keyword: '', status: '' });
const ruleForm = reactive({});
const modal = reactive({ type: '', editingId: 0 });
const qrModal = reactive({ visible: false, dataUrl: '', link: '' });
const copyModal = reactive({ visible: false });
const copying = ref(false);
const copyForm = reactive({});
const projectForm = reactive({});
const entryForm = reactive({});
const judgeForm = reactive({});
const bindForm = reactive({});
const roleForm = reactive({});

const WEIGHTED_GROUP_MODE = 'weighted_group';
const QR_LOGO_URL = '/fangpian-logo.png';

const projectTabs = [
  { key: 'entries', label: '作品', icon: UnorderedListOutlined },
  { key: 'rules', label: '规则', icon: SettingOutlined },
  { key: 'projectJudges', label: '评委', icon: TeamOutlined },
  { key: 'results', label: '结果', icon: TrophyOutlined }
];

const projectStatusOptions = [
  { value: 'draft', label: '草稿' },
  { value: 'ready', label: '待开始' },
  { value: 'voting', label: '投票中' },
  { value: 'ended', label: '已结束' },
  { value: 'locked', label: '已锁定' },
  { value: 'published', label: '已发布' }
];
const voteModeOptions = [
  { value: 'vote', label: '投票' },
  { value: 'score', label: '评分' },
  { value: 'weighted_group', label: '加权分组投票' }
];
const voteScoreTypeOptions = [
  { value: 'rank', label: '排名积分' },
  { value: 'vote', label: '投票分数' }
];
const cardScoreTypeOptions = [
  { value: 'rank', label: '排名积分' },
  { value: 'exchange', label: '兑换分数' }
];
const statusFilterOptions = [
  { value: '', label: '全部' },
  { value: 'active', label: '启用' },
  { value: 'disabled', label: '停用' }
];
const enabledStatusOptions = [
  { value: 'active', label: '启用' },
  { value: 'inactive', label: '停用' }
];
const judgeStatusOptions = [
  { value: 'active', label: '启用' },
  { value: 'disabled', label: '停用' }
];

const tablePagination = {
  pageSize: 100,
  showSizeChanger: false,
  showTotal: (total) => `共 ${total} 条`
};

const judgePagination = reactive({
  current: 1,
  pageSize: 100,
  total: 0,
  showSizeChanger: true,
  pageSizeOptions: ['20', '50', '100', '200'],
  showTotal: (total) => `共 ${total} 条`
});

const entryColumns = computed(() => [
  { title: '排序', dataIndex: 'sort_order', width: 90 },
  { title: '作品', key: 'entry', dataIndex: 'entry_name' },
  { title: '部门/负责人', key: 'owner', width: 220 },
  ...(cardsEnabled.value ? [
    { title: '卡牌数量', key: 'cardCount', width: 175 },
    ...(cardScoreType.value === 'rank' ? [{ title: '卡牌排名', key: 'cardRank', width: 100 }] : []),
    { title: '卡牌分', key: 'cardScore', width: 100 }
  ] : []),
  { title: '状态', key: 'status', width: 100 },
  { title: '操作', key: 'actions', width: 180 }
]);

const projectJudgeColumns = [
  { title: '账号', dataIndex: 'username', width: 140 },
  { title: '姓名', dataIndex: 'real_name', width: 120 },
  { title: '部门', dataIndex: 'department_name', width: 150 },
  { title: '角色', key: 'role', width: 120 },
  { title: '正票进度', key: 'progress', width: 120 },
  { title: '负票进度', key: 'negativeProgress', width: 100 },
  { title: '状态', key: 'status', width: 90 },
  { title: '操作', key: 'actions', width: 180 }
];

const resultColumns = computed(() => {
  const voteColumns = [
    { title: '评委投票分', key: 'voteScore', width: 110 },
    ...(resultVoteScoreType.value === 'rank' ? [
      { title: '评委排名', key: 'voteRank', width: 100 },
      { title: '评委排名积分', key: 'votePoints', width: 120 }
    ] : [])
  ];
  const cardColumns = cardsEnabled.value ? [
    { title: '卡牌数量', key: 'cardCount', width: 100 },
    ...(cardScoreType.value === 'rank' ? [{ title: '卡牌排名', key: 'cardRank', width: 100 }] : []),
    { title: '卡牌分', key: 'cardScore', width: 100 }
  ] : [];
  if (selectedProject.value?.vote_mode === WEIGHTED_GROUP_MODE) {
    return [
      { title: '排名', key: 'rank', width: 90 },
      { title: '作品', dataIndex: 'entryName' },
      { title: '最终得分', key: 'total', width: 120 },
      ...voteColumns,
      ...cardColumns,
      ...resultWeightedGroups.value.map((group) => ({
        title: group.roleName,
        key: `group:${group.roleCode}`,
        roleCode: group.roleCode,
        width: 120
      })),
      { title: '原始票数', dataIndex: 'totalScore', width: 120 }
    ];
  }
  return [
    { title: '排名', key: 'rank', width: 90 },
    { title: '作品', dataIndex: 'entryName' },
    { title: '总分', key: 'total', width: 120 },
    ...voteColumns,
    ...cardColumns,
    { title: '原始', dataIndex: 'totalScore', width: 120 },
    { title: '修正', key: 'adjusted', width: 120 }
  ];
});

const judgeColumns = [
  { title: '账号', dataIndex: 'username', width: 150 },
  { title: '姓名', dataIndex: 'real_name', width: 120 },
  { title: '手机', dataIndex: 'phone', width: 140 },
  { title: '部门', dataIndex: 'department_name', width: 160 },
  { title: '状态', key: 'status', width: 100 },
  { title: '备注', dataIndex: 'remark' },
  { title: '操作', key: 'actions', width: 180 }
];

const roleColumns = [
  { title: '编码', dataIndex: 'role_code', width: 140 },
  { title: '名称', dataIndex: 'role_name', width: 160 },
  { title: '默认配额', dataIndex: 'default_quota', width: 100 },
  { title: '排序', dataIndex: 'sort_order', width: 90 },
  { title: '状态', key: 'status', width: 90 },
  { title: '备注', dataIndex: 'remark' },
  { title: '操作', key: 'actions', width: 180 }
];

const logColumns = [
  { title: '时间', dataIndex: 'created_at', width: 180 },
  { title: '模块', key: 'module', width: 140 },
  { title: '动作', key: 'action', width: 140 },
  { title: '对象', key: 'target', width: 180 },
  { title: '管理员', dataIndex: 'admin_id', width: 100 }
];

const sectionTitle = computed(() => ({ projects: '项目管理', judges: '评委管理', judgeRoles: '评委角色', logs: '操作日志' }[section.value]));
const sectionDesc = computed(() => ({
  projects: '按比赛项目隔离作品、规则、评委、票池和结果。',
  judges: '维护评委账号，评委可被绑定到多个项目。',
  judgeRoles: '维护全局评委角色，绑定项目时从这里选择。',
  logs: '查看管理员关键操作记录。'
}[section.value]));
const modalTitle = computed(() => ({
  project: modal.editingId ? '编辑项目' : '新建项目',
  entry: modal.editingId ? '编辑作品' : '新增作品',
  judge: modal.editingId ? '编辑评委' : '新增评委',
  bind: modal.editingId ? '编辑项目评委' : '绑定项目评委',
  role: modal.editingId ? '编辑评委角色' : '新增评委角色'
}[modal.type] || ''));
const activeJudgeRoles = computed(() => judgeRoles.value
  .filter((role) => role.status === 'active'));
const activeJudgeRoleOptions = computed(() => activeJudgeRoles.value.map((role) => ({
  value: role.role_code,
  label: role.role_name
})));
const weightedRuleRoles = computed(() => activeJudgeRoles.value);
const weightedGroups = computed(() => weightedRuleRoles.value.map((role) => ({
  roleCode: role.role_code,
  roleName: role.role_name,
  quota: Number(role.default_quota || 0),
  weightText: `${Number(ruleForm.roleWeights?.[role.role_code] ?? 0)}%`
})));
const judgeSelectOptions = computed(() => allJudges.value.map((judge) => ({
  value: judge.id,
  label: `${judge.real_name || '-'}（${judge.username || '-'}）${judge.department_name ? ` - ${judge.department_name}` : ''}`
})));
const canEditProjectRules = computed(() => ['draft', 'ready'].includes(selectedProject.value?.status));
const rankCount = computed(() => Number(selectedProject.value?.active_entry_count ?? 0));
const rankScoreSections = computed(() => [
  ...(ruleForm.voteScoreType === 'rank' ? [{
    field: 'voteRankScores', title: '评委各名次积分', note: '评委投票分为 0 或负分的作品得 0 积分。'
  }] : []),
  ...(ruleForm.cardsEnabled && ruleForm.cardScoreType === 'rank' ? [{
    field: 'cardRankScores', title: '卡牌各名次积分', note: '零张卡牌得 0 分。'
  }] : [])
]);

function statusText(status) {
  return { draft: '草稿', ready: '待开始', voting: '投票中', ended: '已结束', locked: '已锁定', published: '已发布' }[status] || status;
}

function commonStatusText(status) {
  return { active: '启用', disabled: '停用', inactive: '停用' }[status] || status;
}

function entryStatusText(status) {
  return { active: '启用', inactive: '停用' }[status] || status;
}

function judgeRoleText(role) {
  const normalized = role === 'judge' ? 'normal' : role;
  return judgeRoles.value.find((item) => item.role_code === normalized)?.role_name || role || '-';
}

function resultMainScore(record) {
  return record.finalScore ?? record.adjustedTotalScore ?? record.totalScore ?? 0;
}

function groupScore(record, roleCode) {
  return record.groupScores?.[roleCode]?.groupScore ?? '-';
}

function parseRoleWeights(rule = {}) {
  if (rule.group_weights_json) {
    try {
      const parsed = JSON.parse(rule.group_weights_json);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (err) {}
  }
  return {
    expert: Number(rule.group_weight_expert ?? 0.5),
    guest: Number(rule.group_weight_guest ?? 0.3),
    shareholder: Number(rule.group_weight_shareholder ?? 0.2)
  };
}

function actionText(action) {
  return {
    create: '创建',
    update: '更新',
    delete: '删除',
    disable: '停用',
    clear: '清空',
    import: '导入',
    bind: '绑定',
    change_status: '状态流转',
    copy: '复制项目',
    lock: '锁榜',
    publish: '发布'
  }[action] || action;
}

function moduleText(moduleName) {
  return {
    project: '项目',
    entry: '作品',
    rule: '规则',
    judge: '评委',
    judge_role: '评委角色',
    project_judge: '项目评委',
    result: '结果',
    result_adjustment: '结果修正'
  }[moduleName] || moduleName;
}

function targetText(target) {
  return {
    project: '项目',
    entry: '作品',
    judge: '评委',
    judge_role: '评委角色',
    project_judge: '项目评委',
    project_rule: '项目规则'
  }[target] || target;
}

function filterJudgeOption(input, option) {
  return String(option?.label || '').toLowerCase().includes(String(input || '').toLowerCase());
}

function confirmAction(title, content, action) {
  Modal.confirm({
    title,
    content,
    okText: '确认',
    cancelText: '取消',
    async onOk() {
      await action();
    }
  });
}

function getVotingLink() {
  if (!selectedProjectId.value) return '';
  return `${window.location.origin}/voting/${selectedProjectId.value}`;
}

async function copyVotingLink() {
  const link = getVotingLink();
  if (!link) {
    message.error('请先选择项目');
    return;
  }
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(link);
    } else {
      const input = document.createElement('input');
      input.value = link;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
    }
    message.success('投票链接已复制');
  } catch (err) {
    message.error('复制失败，请手动复制链接');
  }
}

async function showQrCode() {
  const link = getVotingLink();
  if (!link) {
    message.error('请先选择项目');
    return;
  }
  try {
    qrModal.link = link;
    qrModal.dataUrl = await createQrDataUrl(link);
    qrModal.visible = true;
    message.success('二维码已生成');
  } catch (err) {
    message.error('二维码生成失败');
  }
}

async function createQrDataUrl(link) {
  const qrSize = 560;
  const qrDataUrl = await QRCode.toDataURL(link, {
    width: qrSize,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: {
      dark: '#111827',
      light: '#ffffff'
    }
  });

  const qrImage = await loadImage(qrDataUrl);
  const logoImage = await loadImage(QR_LOGO_URL);
  const canvas = document.createElement('canvas');
  canvas.width = qrSize;
  canvas.height = qrSize;
  const context = canvas.getContext('2d');
  context.drawImage(qrImage, 0, 0, qrSize, qrSize);

  const logoBoxSize = 128;
  const logoBoxX = (qrSize - logoBoxSize) / 2;
  const logoBoxY = (qrSize - logoBoxSize) / 2;
  const logoPadding = 10;
  const logoAreaSize = logoBoxSize - logoPadding * 2;
  const logoScale = Math.min(
    logoAreaSize / logoImage.width,
    logoAreaSize / logoImage.height
  );
  const logoWidth = logoImage.width * logoScale;
  const logoHeight = logoImage.height * logoScale;

  context.fillStyle = '#ffffff';
  context.fillRect(logoBoxX, logoBoxY, logoBoxSize, logoBoxSize);
  context.drawImage(
    logoImage,
    logoBoxX + (logoBoxSize - logoWidth) / 2,
    logoBoxY + (logoBoxSize - logoHeight) / 2,
    logoWidth,
    logoHeight
  );

  return canvas.toDataURL('image/png');
}

function loadImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = source;
  });
}

function downloadQrCode() {
  if (!qrModal.dataUrl) return;
  const link = document.createElement('a');
  const projectName = selectedProject.value?.project_name || '项目投票';
  link.href = qrModal.dataUrl;
  link.download = `${projectName}-投票二维码.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  message.success('二维码已下载');
}

function assignForm(target, source) {
  Object.keys(target).forEach((key) => delete target[key]);
  Object.assign(target, source);
}

function downloadBlob(response, fileName) {
  const blob = response?.data instanceof Blob ? response.data : new Blob([response?.data]);
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}

function showImportResult(title, result) {
  const failedItems = (result.items || []).filter((item) => item.status === 'failed');
  const skippedItems = (result.items || []).filter((item) => item.status === 'skipped');
  const detail = failedItems.slice(0, 8).map((item) => {
    const rowText = `第 ${item.rowNo} 行`;
    return `${rowText}${item.targetName ? `（${item.targetName}）` : ''}：${item.errorMessage || '导入失败'}`;
  }).join('\n');
  const skippedDetail = skippedItems.slice(0, 8).map((item) => {
    const rowText = `第 ${item.rowNo} 行`;
    return `${rowText}${item.targetName ? `（${item.targetName}）` : ''}：${item.errorMessage || '已跳过'}`;
  }).join('\n');
  Modal.info({
    title,
    content: h('pre', { class: 'import-result' }, [
      `总行数：${result.totalRows || 0}`,
      `成功：${result.successRows || 0}`,
      `跳过：${result.skippedRows || 0}`,
      `失败：${result.failedRows || 0}`,
      skippedDetail ? `\n跳过明细：\n${skippedDetail}${skippedItems.length > 8 ? '\n...' : ''}` : '',
      detail ? `\n失败明细：\n${detail}${failedItems.length > 8 ? '\n...' : ''}` : ''
    ].filter(Boolean).join('\n')),
    okText: '知道了'
  });
}

function triggerJudgeImport() {
  judgeImportInput.value?.click();
}

function triggerEntryImport() {
  entryImportInput.value?.click();
}

function triggerProjectJudgeImport() {
  projectJudgeImportInput.value?.click();
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(reader.error || new Error('文件读取失败'));
    reader.readAsDataURL(file);
  });
}

async function handleJudgeImport(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;

  judgeImporting.value = true;
  try {
    const fileBase64 = await fileToBase64(file);
    const res = await adminApi.importJudges({ fileName: file.name, fileBase64 });
    const result = res.data.data || {};
    await loadJudges();
    message.success('导入完成');
    showImportResult('评委导入结果', result);
  } catch (err) {
    message.error(err.response?.data?.message || err.message || '导入失败');
  } finally {
    judgeImporting.value = false;
  }
}

async function handleEntryImport(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  if (!selectedProjectId.value) {
    message.error('请先选择项目');
    return;
  }

  entryImporting.value = true;
  try {
    const fileBase64 = await fileToBase64(file);
    const res = await adminApi.importEntries(selectedProjectId.value, { fileName: file.name, fileBase64 });
    const result = res.data.data || {};
    await Promise.all([loadEntries(), loadProjectDetail()]);
    message.success('导入完成');
    showImportResult('作品导入结果', result);
  } catch (err) {
    message.error(err.response?.data?.message || err.message || '导入失败');
  } finally {
    entryImporting.value = false;
  }
}

async function handleProjectJudgeImport(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  if (!selectedProjectId.value) {
    message.error('请先选择项目');
    return;
  }

  projectJudgeImporting.value = true;
  try {
    const fileBase64 = await fileToBase64(file);
    const res = await adminApi.importProjectJudges(selectedProjectId.value, { fileName: file.name, fileBase64 });
    const result = res.data.data || {};
    await Promise.all([loadProjectJudges(), loadProjectDetail(), loadAllJudges()]);
    message.success('导入完成');
    showImportResult('项目评委导入结果', result);
  } catch (err) {
    message.error(err.response?.data?.message || err.message || '导入失败');
  } finally {
    projectJudgeImporting.value = false;
  }
}

async function downloadEntryTemplate() {
  if (!selectedProjectId.value) {
    message.error('请先选择项目');
    return;
  }
  try {
    const res = await adminApi.downloadEntryTemplate(selectedProjectId.value);
    const projectName = selectedProject.value?.project_name || '作品导入';
    downloadBlob(res, `${projectName}-作品导入模板.xlsx`);
  } catch (err) {
    message.error(err.response?.data?.message || '模板下载失败');
  }
}

async function downloadJudgeTemplate() {
  try {
    const res = await adminApi.downloadJudgeTemplate();
    downloadBlob(res, '评委导入模板.xlsx');
  } catch (err) {
    message.error(err.response?.data?.message || '模板下载失败');
  }
}

async function downloadProjectJudgeTemplate() {
  if (!selectedProjectId.value) {
    message.error('请先选择项目');
    return;
  }
  try {
    const res = await adminApi.downloadProjectJudgeTemplate(selectedProjectId.value);
    const projectName = selectedProject.value?.project_name || '项目评委';
    downloadBlob(res, `${projectName}-项目评委绑定模板.xlsx`);
  } catch (err) {
    message.error(err.response?.data?.message || '模板下载失败');
  }
}

async function exportProjectJudges() {
  if (!selectedProjectId.value) {
    message.error('请先选择项目');
    return;
  }
  try {
    const res = await adminApi.exportProjectJudges(selectedProjectId.value);
    const projectName = selectedProject.value?.project_name || '项目评委';
    downloadBlob(res, `${projectName}-项目评委.xlsx`);
  } catch (err) {
    message.error(err.response?.data?.message || '评委导出失败');
  }
}

async function loadProjects() {
  const res = await adminApi.listProjects(projectQuery);
  projects.value = res.data.data.list || [];
  if (!selectedProjectId.value && projects.value[0]) {
    await selectProject(projects.value[0].id);
  } else if (selectedProjectId.value) {
    await loadProjectDetail();
  }
}

async function selectProject(id) {
  selectedProjectId.value = id;
  await loadProjectDetail();
  await loadProjectTab();
}

async function loadProjectDetail() {
  if (!selectedProjectId.value) return;
  const res = await adminApi.getProject(selectedProjectId.value);
  selectedProject.value = res.data.data;
}

async function loadProjectTab() {
  if (!selectedProjectId.value) return;
  if (projectTab.value === 'entries') await loadEntries();
  if (projectTab.value === 'rules') {
    await loadJudgeRoles({ activeOnly: true });
    await loadRule();
  }
  if (projectTab.value === 'projectJudges') await Promise.all([loadAllJudges(), loadJudgeRoles(), loadProjectJudges()]);
  if (projectTab.value === 'results') await loadResults();
}

async function loadEntries({ preserveDrafts = false } = {}) {
  const projectId = selectedProjectId.value;
  const [entriesRes, ruleRes] = await Promise.all([
    adminApi.listEntries(projectId),
    adminApi.getRule(projectId)
  ]);
  if (projectId !== selectedProjectId.value) return;
  entries.value = entriesRes.data.data || [];
  cardScoreType.value = ruleRes.data.data?.card_score_type ?? 'rank';
  cardsEnabled.value = Number(ruleRes.data.data?.cards_enabled || 0) === 1;
  if (!preserveDrafts) {
    for (const entryId of Object.keys(cardCountDrafts)) delete cardCountDrafts[entryId];
  }
}

async function loadRule() {
  const res = await adminApi.getRule(selectedProjectId.value);
  const rule = res.data.data || {};
  const savedRoleWeights = parseRoleWeights(rule);
  const roleWeights = {};
  for (const role of activeJudgeRoles.value) {
    roleWeights[role.role_code] = Number(((savedRoleWeights[role.role_code] ?? 0) * 100).toFixed(2));
  }
  assignForm(ruleForm, {
    voteMode: rule.vote_mode || selectedProject.value?.vote_mode || 'vote',
    voteScoreType: rule.vote_score_type ?? 'rank',
    voteRankScores: JSON.parse(rule.vote_rank_scores || '{}'),
    cardsEnabled: Number(rule.cards_enabled || 0) === 1,
    cardScoreType: rule.card_score_type ?? 'rank',
    cardRankScores: JSON.parse(rule.card_rank_scores || '{}'),
    cardScorePerCard: Number(rule.card_score_per_card ?? 1),
    scoreMin: Number(rule.score_min ?? 0),
    scoreMax: Number(rule.score_max ?? 100),
    mustScoreAllEntries: !!rule.must_score_all_entries,
    mustUseAllVotes: !!rule.must_use_all_votes,
    allowDraftSave: !!rule.allow_draft_save,
    allowModifyBeforeEnd: !!rule.allow_modify_before_end,
    singleEntryMaxVotes: Number(rule.single_entry_max_votes ?? 0),
    allowNegativeVotes: !!rule.allow_negative_votes,
    negativeSingleEntryMaxVotes: Number(rule.negative_single_entry_max_votes ?? 0),
    singleEntryMaxRatio: Number(rule.single_entry_max_ratio ?? 0.2),
    singleEntryMaxPercent: Number(((rule.single_entry_max_ratio ?? 0.2) * 100).toFixed(2)),
    roleWeights
  });
  cardsEnabled.value = Number(rule.cards_enabled || 0) === 1;
  cardScoreType.value = rule.card_score_type ?? 'rank';
}

function setCardCountDraft(entryId, event) {
  cardCountDrafts[entryId] = event.target.value === '' ? '' : Number(event.target.value);
}

async function saveEntryCardCount(entry) {
  const cardCount = cardCountDrafts[entry.id] ?? entry.card_count ?? 0;
  if (!Number.isSafeInteger(cardCount) || cardCount < 0) {
    message.error('卡牌数量必须为非负整数');
    cardCountDrafts[entry.id] = Number(entry.card_count || 0);
    return;
  }

  savingCardEntryId.value = entry.id;
  const projectId = selectedProjectId.value;
  try {
    const res = await adminApi.updateEntryCardCount(entry.id, cardCount);
    const updated = res.data.data || {};
    entry.card_count = Number(updated.card_count ?? cardCount);
    delete cardCountDrafts[entry.id];
    message.success('卡牌数量已保存');
    if (selectedProjectId.value === projectId) {
      try {
        await Promise.all([loadEntries({ preserveDrafts: true }), loadResults()]);
      } catch {
        message.warning('卡牌数量已保存，刷新页面可查看最新排名');
      }
    }
  } catch (err) {
    cardCountDrafts[entry.id] = Number(entry.card_count || 0);
    message.error(err.response?.data?.message || '卡牌数量保存失败');
  } finally {
    savingCardEntryId.value = 0;
  }
}

async function loadJudges(params = {}) {
  const next = {
    ...judgeQuery,
    page: judgePagination.current,
    pageSize: judgePagination.pageSize,
    ...params
  };
  const requestParams = {
    keyword: String(next.keyword || '').trim(),
    status: next.status || '',
    page: Number(next.page || 1),
    pageSize: Number(next.pageSize || 100)
  };
  judgeQuery.keyword = requestParams.keyword;
  judgeQuery.status = requestParams.status;
  judgeQuery.page = requestParams.page;
  judgeQuery.pageSize = requestParams.pageSize;
  const res = await adminApi.listJudges(requestParams);
  const data = res.data.data || {};
  judges.value = data.list || [];
  const pagination = data.pagination || {};
  judgePagination.current = Number(pagination.page || judgeQuery.page || 1);
  judgePagination.pageSize = Number(pagination.pageSize || judgeQuery.pageSize || 100);
  judgePagination.total = Number(pagination.total || 0);
}

async function loadAllJudges() {
  const res = await adminApi.listJudges({ page: 1, pageSize: 10000, status: 'active' });
  allJudges.value = res.data.data.list || [];
}

function searchJudges() {
  loadJudges({ page: 1 });
}

function resetJudgeSearch() {
  judgeQuery.keyword = '';
  judgeQuery.status = '';
  loadJudges({ page: 1 });
}

function handleJudgeTableChange(pagination) {
  loadJudges({
    page: pagination.current,
    pageSize: pagination.pageSize
  });
}

async function loadJudgeRoles(params = roleQuery) {
  const res = await adminApi.listJudgeRoles(params);
  judgeRoles.value = res.data.data || [];
}

async function loadProjectJudges() {
  const res = await adminApi.listProjectJudges(selectedProjectId.value);
  projectJudges.value = res.data.data || [];
}

async function loadResults() {
  const res = await adminApi.getResultSummary(selectedProjectId.value);
  const data = res.data.data || {};
  resultVoteScoreType.value = data.project?.voteScoreType ?? 'vote';
  cardsEnabled.value = !!data.project?.cardsEnabled;
  cardScoreType.value = data.project?.cardScoreType ?? 'rank';
  resultWeightedGroups.value = data.weightedGroups || [];
  resultRows.value = (data.entries || []).sort((a, b) => Number(resultMainScore(b)) - Number(resultMainScore(a)));
}

async function loadLogs() {
  const res = await adminApi.listLogs({ page: 1, pageSize: 100 });
  logs.value = res.data.data.list || [];
}

async function reloadCurrent() {
  try {
    if (section.value === 'projects') {
      await loadProjects();
      await loadProjectTab();
    }
    if (section.value === 'judges') await loadJudges();
    if (section.value === 'judgeRoles') await loadJudgeRoles();
    if (section.value === 'logs') await loadLogs();
    message.success('刷新成功');
  } catch (err) {
    message.error(err.response?.data?.message || '加载失败');
  }
}


function voteModeText(mode) {
  return { vote: '投票', score: '评分', weighted_group: '加权分组投票' }[mode] || mode || '';
}

function parseCopyTime(value) {
  const text = String(value || '').trim();
  if (!text) return NaN;
  const normalized = text.includes('T') ? text : text.replace(' ', 'T');
  const withTimezone = /(?:Z|[+-]\d{2}:\d{2})$/.test(normalized) ? normalized : `${normalized}+08:00`;
  return new Date(withTimezone).getTime();
}

function openCopyProject() {
  if (!selectedProject.value) {
    message.error('请先选择项目');
    return;
  }
  assignForm(copyForm, {
    sourceName: selectedProject.value.project_name || '',
    projectName: `${selectedProject.value.project_name || ''}-副本`,
    themeName: selectedProject.value.theme_name || '',
    description: selectedProject.value.description || '',
    voteMode: selectedProject.value.vote_mode || '',
    startAtValue: '',
    endAtValue: '',
    entryCount: Number(selectedProject.value.entry_count || 0),
    judgeCount: Number(selectedProject.value.judge_count || 0)
  });
  copyModal.visible = true;
}

async function submitCopy() {
  if (copying.value) return;
  const projectName = String(copyForm.projectName || '').trim();
  const startAt = copyForm.startAtValue || '';
  const endAt = copyForm.endAtValue || '';
  if (!projectName) {
    message.error('项目名称不能为空');
    return;
  }
  if (!startAt || !endAt) {
    message.error('请填写开始时间和结束时间');
    return;
  }
  const startTime = parseCopyTime(startAt);
  const endTime = parseCopyTime(endAt);
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime <= startTime) {
    message.error('结束时间必须晚于开始时间');
    return;
  }
  copying.value = true;
  try {
    const res = await adminApi.copyProject(selectedProjectId.value, {
      projectName,
      themeName: String(copyForm.themeName || '').trim(),
      description: copyForm.description || '',
      startAt,
      endAt
    });
    const newId = res.data.data?.project?.id;
    message.success(res.data.message || '复制成功');
    copyModal.visible = false;
    if (newId) selectedProjectId.value = newId;
    await loadProjects();
    await loadProjectTab();
  } catch (err) {
    message.error(err.response?.data?.message || '复制失败');
  } finally {
    copying.value = false;
  }
}

function openProjectForm(project) {
  modal.type = 'project';
  modal.editingId = project?.id || 0;
  assignForm(projectForm, {
    projectName: project?.project_name || '',
    themeName: project?.theme_name || '',
    voteMode: project?.vote_mode || 'vote',
    description: project?.description || '',
    startAtValue: project?.start_at || '',
    endAtValue: project?.end_at || ''
  });
}

function openEntryForm(entry) {
  modal.type = 'entry';
  modal.editingId = entry?.id || 0;
  assignForm(entryForm, {
    entryName: entry?.entry_name || '',
    teamName: entry?.team_name || '',
    departmentName: entry?.department_name || '',
    leaderName: entry?.leader_name || '',
    description: entry?.description || '',
    sortOrder: Number(entry?.sort_order || 0),
    status: entry?.status || 'active'
  });
}

function openJudgeForm(judge) {
  modal.type = 'judge';
  modal.editingId = judge?.id || 0;
  assignForm(judgeForm, {
    id: judge?.id || 0,
    username: judge?.username || '',
    password: '',
    realName: judge?.real_name || '',
    phone: judge?.phone || '',
    departmentName: judge?.department_name || '',
    status: judge?.status || 'active',
    remark: judge?.remark || ''
  });
}

function openRoleForm(role) {
  modal.type = 'role';
  modal.editingId = role?.id || 0;
  assignForm(roleForm, {
    roleCode: role?.role_code || '',
    roleName: role?.role_name || '',
    defaultQuota: Number(role?.default_quota ?? 0),
    sortOrder: Number(role?.sort_order ?? 0),
    status: role?.status || 'active',
    remark: role?.remark || ''
  });
}

async function openBindForm(binding) {
  await Promise.all([loadAllJudges(), loadJudgeRoles({ activeOnly: true })]);
  const defaultRole = selectedProject.value?.vote_mode === WEIGHTED_GROUP_MODE
    ? (activeJudgeRoles.value[0]?.role_code || 'normal')
    : 'normal';
  const roleCode = binding?.project_role === 'judge' ? defaultRole : (binding?.project_role || defaultRole);
  const role = judgeRoles.value.find((item) => item.role_code === roleCode);
  modal.type = 'bind';
  modal.editingId = binding?.id || 0;
  assignForm(bindForm, {
    id: binding?.id || 0,
    judgeId: binding?.judge_id || allJudges.value[0]?.id || 0,
    projectRole: roleCode,
    quota: Number(binding?.quota ?? role?.default_quota ?? 0),
    negativeVoteQuota: Number(binding?.negative_vote_quota ?? 0),
    negativeSingleEntryNoLimit: !!binding?.negative_single_entry_no_limit,
    singleEntryNoLimit: !!binding?.single_entry_no_limit,
    status: binding?.status || 'active'
  });
}

function applyRoleQuota() {
  const role = judgeRoles.value.find((item) => item.role_code === bindForm.projectRole);
  if (role) {
    bindForm.quota = role.default_quota;
  }
}

function buildProjectJudgePayload() {
  return {
    judgeId: Number(bindForm.judgeId || 0),
    projectRole: bindForm.projectRole || 'normal',
    quota: Number(bindForm.quota ?? 0),
    negativeVoteQuota: Number(bindForm.negativeVoteQuota ?? 0),
    negativeSingleEntryNoLimit: !!bindForm.negativeSingleEntryNoLimit,
    singleEntryNoLimit: !!bindForm.singleEntryNoLimit,
    status: bindForm.status === 'disabled' ? 'disabled' : 'active'
  };
}

function closeModal() {
  modal.type = '';
  modal.editingId = 0;
}

async function submitModal() {
  try {
    if (modal.type === 'project') {
      const payload = {
        ...projectForm,
        startAt: projectForm.startAtValue || '',
        endAt: projectForm.endAtValue || ''
      };
      if (modal.editingId) await adminApi.updateProject(modal.editingId, payload);
      else await adminApi.createProject(payload);
      await loadProjects();
    }
    if (modal.type === 'entry') {
      if (modal.editingId) await adminApi.updateEntry(modal.editingId, entryForm);
      else await adminApi.createEntry(selectedProjectId.value, entryForm);
      await Promise.all([loadEntries(), loadProjectDetail()]);
    }
    if (modal.type === 'judge') {
      if (modal.editingId) await adminApi.updateJudge(modal.editingId, judgeForm);
      else await adminApi.createJudge(judgeForm);
      await loadJudges();
    }
    if (modal.type === 'bind') {
      const payload = buildProjectJudgePayload();
      if (modal.editingId) await adminApi.updateProjectJudge(modal.editingId, payload);
      else await adminApi.bindProjectJudge(selectedProjectId.value, payload);
      await Promise.all([loadProjectJudges(), loadProjectDetail()]);
    }
    if (modal.type === 'role') {
      if (modal.editingId) await adminApi.updateJudgeRole(modal.editingId, roleForm);
      else await adminApi.createJudgeRole(roleForm);
      await loadJudgeRoles();
    }
    message.success('保存成功');
    closeModal();
  } catch (err) {
    message.error(err.response?.data?.message || '保存失败');
  }
}

async function saveRule() {
  try {
    const payload = {
      ...ruleForm,
      voteRankScores: Object.fromEntries(Object.entries(ruleForm.voteRankScores || {}).filter(([, score]) => score !== '')),
      cardRankScores: Object.fromEntries(Object.entries(ruleForm.cardRankScores || {}).filter(([, score]) => score !== '')),
      singleEntryMaxRatio: Number(ruleForm.singleEntryMaxPercent || 0) / 100,
      roleWeights: { ...(ruleForm.roleWeights || {}) }
    };
    const res = await adminApi.saveRule(selectedProjectId.value, payload);
    const rule = res.data.data;
    cardsEnabled.value = Number(rule.cards_enabled) === 1;
    cardScoreType.value = rule.card_score_type;
    await loadProjectDetail();
    message.success('规则已保存');
  } catch (err) {
    message.error(err.response?.data?.message || '保存失败');
  }
}

async function changeStatus(status) {
  if (!status) return;
  try {
    await adminApi.changeProjectStatus(selectedProjectId.value, status);
    await loadProjects();
    message.success('状态已更新');
  } catch (err) {
    message.error(err.response?.data?.message || '状态更新失败');
  }
}

function requestStatusChange(status) {
  if (!status || status === selectedProject.value?.status) return;
  confirmAction(
    '确认修改项目状态',
    `确认将项目状态修改为「${statusText(status)}」？`,
    () => changeStatus(status)
  );
}

async function deleteProject() {
  if (!selectedProjectId.value) return;
  try {
    await adminApi.deleteProject(selectedProjectId.value);
    selectedProjectId.value = 0;
    selectedProject.value = null;
    projectTab.value = 'entries';
    await loadProjects();
    message.success('已删除');
  } catch (err) {
    message.error(err.response?.data?.message || '删除失败');
  }
}

async function disableEntry(id) {
  try {
    await adminApi.disableEntry(id);
    await Promise.all([loadEntries(), loadProjectDetail()]);
    message.success('已停用');
  } catch (err) {
    message.error(err.response?.data?.message || '停用失败');
  }
}

async function disableProjectJudge(id) {
  try {
    await adminApi.disableProjectJudge(id);
    await Promise.all([loadProjectJudges(), loadProjectDetail()]);
    message.success('已禁用');
  } catch (err) {
    message.error(err.response?.data?.message || '禁用失败');
  }
}

async function clearProjectJudges() {
  if (!selectedProjectId.value) return;
  try {
    const res = await adminApi.clearProjectJudges(selectedProjectId.value);
    const result = res.data.data || {};
    await Promise.all([loadProjectJudges(), loadProjectDetail(), loadAllJudges()]);
    message.success(`已清空 ${result.deletedRows || 0} 名项目评委`);
  } catch (err) {
    message.error(err.response?.data?.message || '清空失败');
  }
}

async function deleteJudge(id) {
  try {
    await adminApi.deleteJudge(id);
    await loadJudges();
    message.success('已删除');
  } catch (err) {
    message.error(err.response?.data?.message || '删除失败');
  }
}

async function deleteJudgeRole(id) {
  try {
    await adminApi.deleteJudgeRole(id);
    await loadJudgeRoles();
    message.success('已删除');
  } catch (err) {
    message.error(err.response?.data?.message || '删除失败');
  }
}

async function lockResults() {
  try {
    await adminApi.lockResults(selectedProjectId.value);
    await loadProjectDetail();
    message.success('已锁榜');
  } catch (err) {
    message.error(err.response?.data?.message || '锁榜失败');
  }
}

async function publishResults() {
  try {
    await adminApi.publishResults(selectedProjectId.value);
    await loadProjectDetail();
    message.success('已发布');
  } catch (err) {
    message.error(err.response?.data?.message || '发布失败');
  }
}

function confirmLogout() {
  confirmAction('确认退出后台', '确认退出当前管理员账号？', logout);
}

function logout() {
  adminStore.logout();
  message.success('已退出后台');
  router.push('/admin/login');
}

watch(projectTab, loadProjectTab);
watch(section, async (value) => {
  if (value === 'projects') await loadProjects();
  if (value === 'judges') await loadJudges();
  if (value === 'judgeRoles') await loadJudgeRoles();
  if (value === 'logs') await loadLogs();
});

onMounted(loadProjects);
</script>

<style scoped>
.admin-shell {
  min-height: 100vh;
  display: grid;
  grid-template-columns: 224px 1fr;
  background: #f4f6f9;
  color: #182230;
}
.sidebar {
  background: #111827;
  color: #fff;
  padding: 18px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.side-brand {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 8px 8px 18px;
  border-bottom: 1px solid rgba(255,255,255,0.10);
  margin-bottom: 10px;
}
.side-logo {
  width: 38px;
  height: 38px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  background: #ff3000;
  font-weight: 900;
}
.side-brand span {
  display: block;
  margin-top: 3px;
  color: #aeb7c5;
  font-size: 12px;
}
.sidebar button {
  height: 40px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #cbd5e1;
  text-align: left;
  padding: 0 12px;
  font-weight: 700;
  cursor: pointer;
}
.sidebar button:hover {
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
}
.sidebar button.active {
  background: #ff3000;
  color: #fff;
}
.sidebar button.active:hover {
  background: #ff4d1f;
  color: #ffffff;
}
.sidebar .logout {
  margin-top: auto;
  color: #fca5a5;
}
.sidebar .logout:hover {
  background: rgba(248, 113, 113, 0.18);
  color: #fecaca;
}
.workspace {
  min-width: 0;
  padding: 22px;
}
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 18px;
}
h1 {
  font-size: 24px;
  margin-bottom: 4px;
}
.topbar p {
  color: #667085;
  font-size: 13px;
}
.top-actions {
  display: flex;
  gap: 8px;
  align-items: center;
}
.admin-shell :deep(.ant-btn) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  font-weight: 700;
}
.admin-shell :deep(.ant-btn .anticon) {
  display: inline-flex;
  align-items: center;
  line-height: 1;
}
.panel {
  background: #fff;
  border: 1px solid #e6e9ef;
  border-radius: 8px;
  min-height: calc(100vh - 110px);
  padding: 16px;
  box-shadow: 0 6px 24px rgba(16, 24, 40, 0.04);
}
.panel-head,
.sub-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}
.filters {
  display: flex;
  gap: 8px;
}
input,
select,
textarea {
  border: 1px solid #d9dee8;
  border-radius: 6px;
  background: #fff;
  color: #182230;
  outline: none;
  font-size: 13px;
}
input,
select {
  height: 34px;
  padding: 0 10px;
}
textarea {
  min-height: 84px;
  padding: 10px;
  resize: vertical;
}
input:focus,
textarea:focus {
  border-color: #ff3000;
  box-shadow: 0 0 0 3px rgba(255, 48, 0, 0.08);
}
.split {
  display: grid;
  grid-template-columns: 330px 1fr;
  gap: 16px;
  min-height: 620px;
}
.list-pane {
  border-right: 1px solid #eef1f5;
  padding-right: 12px;
  overflow-y: auto;
}
.project-row {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  padding: 12px;
  border: 1px solid transparent;
  border-radius: 8px;
  cursor: pointer;
}
.project-row:hover,
.project-row.active {
  border-color: #ffd7cc;
  background: #fff6f2;
}
.project-row span {
  display: block;
  margin-top: 4px;
  color: #667085;
  font-size: 12px;
}
.project-row em {
  flex-shrink: 0;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  line-height: 24px;
  font-style: normal;
  font-size: 12px;
  background: #eef2f6;
}
.tag-voting { color: #067647; background: #dcfae6 !important; }
.tag-published { color: #6941c6; background: #f4ebff !important; }
.detail-pane {
  min-width: 0;
}
.empty-pane {
  display: grid;
  place-items: center;
  color: #98a2b3;
}
.detail-title {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}
.detail-title h2 {
  font-size: 20px;
  margin-bottom: 4px;
}
.detail-title p {
  color: #667085;
}
.row-actions {
  display: flex;
  gap: 8px;
}
.result-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 14px;
}
.stats div {
  border: 1px solid #eef1f5;
  border-radius: 8px;
  padding: 12px;
  background: #fafbfc;
}
.stats span {
  display: block;
  color: #667085;
  font-size: 12px;
  margin-bottom: 4px;
}
.stats strong {
  font-size: 20px;
}
.tabs {
  display: flex;
  border-bottom: 1px solid #eef1f5;
  margin-bottom: 14px;
}
.tabs button {
  border: 0;
  border-radius: 0;
  background: transparent;
  height: 38px;
}
.tabs button.active {
  color: #ff3000;
  box-shadow: inset 0 -2px 0 #ff3000;
}
.sub-panel {
  min-width: 0;
}
.sub-panel :deep(.ant-table),
.panel :deep(.ant-table) {
  font-size: 13px;
}
.sub-panel :deep(.ant-table-thead > tr > th),
.panel :deep(.ant-table-thead > tr > th) {
  color: #667085;
  background: #f8fafc;
  font-weight: 800;
}
.sub-panel :deep(.ant-table-cell),
.panel :deep(.ant-table-cell) {
  vertical-align: middle;
}
.ant-table small,
.sub-panel small {
  display: block;
  color: #667085;
  margin-top: 3px;
}
.table-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 24px;
  white-space: nowrap;
}
.card-count-control {
  gap: 6px;
}
.card-count-input {
  width: 68px;
  height: 28px;
  padding: 0 6px;
  border: 1px solid #d9d9d9;
  border-radius: 5px;
}
.card-count-input:disabled {
  color: #8c8c8c;
  background: #f5f5f5;
}
.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
.form-grid label span {
  display: block;
  color: #475467;
  font-size: 12px;
  font-weight: 800;
  margin-bottom: 6px;
}
.rank-score-rules {
  min-width: 0;
  margin: 0;
  padding: 10px 12px 12px;
  border: 1px solid #d9dee8;
  border-radius: 6px;
}
.rank-score-rules p {
  margin: 0 0 10px;
  color: #475467;
  font-size: 13px;
}
.rank-score-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(88px, 1fr));
  gap: 10px;
}
.form-grid input,
.form-grid select,
.form-grid textarea {
  width: 100%;
}
.form-grid :deep(.ant-select) {
  width: 100%;
}
.hidden-file {
  display: none;
}
.import-result {
  margin: 0;
  white-space: pre-wrap;
  color: #475467;
  font-family: inherit;
  line-height: 1.7;
}
.wide {
  grid-column: 1 / -1;
}
.check {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
  color: #475467;
}
.check input {
  width: auto;
  height: auto;
}
.weighted-rule-card {
  display: grid;
  gap: 8px;
  border: 1px solid #eef1f5;
  border-radius: 8px;
  background: #fafbfc;
  padding: 12px;
}
.weighted-rule-card div {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  color: #475467;
  font-size: 13px;
}
.weighted-rule-card strong {
  color: #182230;
}
.modal-mask {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.42);
  display: grid;
  place-items: center;
  padding: 24px;
  z-index: 1000;
}
.modal-card {
  width: min(760px, 100%);
  max-height: 88vh;
  overflow: auto;
  background: #fff;
  border-radius: 8px;
  padding: 20px;
  box-shadow: 0 24px 80px rgba(15, 23, 42, 0.24);
}
.qr-card {
  width: min(420px, 100%);
  background: #fff;
  border-radius: 8px;
  padding: 22px;
  box-shadow: 0 24px 80px rgba(15, 23, 42, 0.24);
  text-align: center;
}
.qr-card h3 {
  font-size: 18px;
  margin-bottom: 6px;
}
.qr-card p {
  color: #667085;
  margin-bottom: 16px;
}
.qr-image-wrap {
  display: grid;
  place-items: center;
  padding: 16px;
  border: 1px solid #eef1f5;
  border-radius: 8px;
  background: #fafbfc;
}
.qr-image-wrap img {
  width: 280px;
  height: 280px;
  display: block;
}
.qr-link {
  margin-top: 12px;
  padding: 8px 10px;
  border-radius: 6px;
  background: #f8fafc;
  color: #475467;
  font-size: 12px;
  word-break: break-all;
  text-align: left;
}
.modal-card h3 {
  margin-bottom: 16px;
  font-size: 18px;
}
.copy-summary {
  margin: -6px 0 14px;
  color: #475467;
  line-height: 1.6;
}
.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 18px;
}
@media (max-width: 980px) {
  .admin-shell {
    grid-template-columns: 1fr;
  }
  .sidebar {
    position: sticky;
    top: 0;
    z-index: 10;
    flex-direction: row;
    align-items: center;
    overflow-x: auto;
  }
  .side-brand {
    border-bottom: 0;
    margin-bottom: 0;
    padding-bottom: 8px;
  }
  .sidebar .logout {
    margin-top: 0;
    margin-left: auto;
  }
  .split {
    grid-template-columns: 1fr;
  }
  .list-pane {
    border-right: 0;
    border-bottom: 1px solid #eef1f5;
    padding-right: 0;
    padding-bottom: 12px;
    max-height: 320px;
  }
}
@media (max-width: 640px) {
  .admin-shell {
    min-height: 100dvh;
    grid-template-rows: 56px minmax(0, 1fr);
  }
  .sidebar {
    height: 56px;
    min-height: 56px;
    gap: 4px;
    padding: 8px 10px;
    flex-wrap: nowrap;
    overflow-y: hidden;
  }
  .side-brand {
    flex: 0 0 auto;
    gap: 8px;
    padding: 4px 8px 4px 0;
    margin-right: 2px;
  }
  .side-logo {
    width: 32px;
    height: 32px;
  }
  .side-brand strong {
    white-space: nowrap;
    font-size: 13px;
  }
  .side-brand span {
    max-width: 72px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sidebar button {
    flex: 0 0 auto;
    height: 36px;
    padding: 0 9px;
    white-space: nowrap;
    font-size: 12px;
  }
  .sidebar .logout {
    margin-left: 0;
  }
  .workspace {
    padding: 14px 12px 24px;
  }
  .topbar {
    align-items: flex-start;
    gap: 10px;
  }
  h1 {
    font-size: 21px;
  }
  .topbar p {
    max-width: 34em;
    line-height: 1.5;
  }
  .top-actions {
    flex: 0 0 auto;
  }
  .panel {
    min-height: 0;
    padding: 12px;
  }
  .panel-head,
  .sub-head {
    align-items: stretch;
    flex-direction: column;
    gap: 10px;
  }
  .panel-head > .ant-btn,
  .sub-head > .ant-btn {
    align-self: flex-start;
  }
  .filters {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(104px, 0.62fr);
    width: 100%;
  }
  .filters input {
    min-width: 0;
  }
  .filters :deep(.ant-select) {
    min-width: 0;
    width: 100%;
  }
  .admin-shell :deep(.ant-select-selector) {
    min-height: 44px;
    align-items: center;
    padding-inline: 12px !important;
  }
  .admin-shell :deep(.ant-select-selection-item),
  .admin-shell :deep(.ant-select-selection-placeholder) {
    line-height: 42px !important;
    font-size: 16px;
  }
  .admin-shell :deep(.ant-select-arrow) {
    inset-inline-end: 12px;
  }
  :global(.admin-mobile-dropdown .ant-select-item) {
    min-height: 44px;
    padding: 10px 14px;
    font-size: 16px;
  }
  :global(.admin-mobile-dropdown) {
    max-height: min(50vh, 320px);
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
  }
  .split {
    min-height: 0;
    gap: 12px;
  }
  .list-pane {
    max-height: 230px;
  }
  .detail-title {
    display: block;
  }
  .detail-title h2 {
    overflow-wrap: anywhere;
    line-height: 1.35;
  }
  .detail-title p {
    overflow-wrap: anywhere;
  }
  .row-actions {
    display: flex;
    flex-wrap: wrap;
    width: 100%;
    margin-top: 10px;
  }
  .row-actions > .ant-btn {
    flex: 1 1 calc(50% - 8px);
    min-width: 0;
  }
  .row-actions .status-select {
    flex: 1 1 100%;
    width: 100%;
  }
  .stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .stats div {
    padding: 10px;
  }
  .stats strong {
    font-size: 18px;
    overflow-wrap: anywhere;
  }
  .tabs {
    overflow-x: auto;
    scrollbar-width: none;
  }
  .tabs::-webkit-scrollbar {
    display: none;
  }
  .tabs button {
    flex: 0 0 auto;
    padding-inline: 10px;
  }
  .sub-head .row-actions {
    margin-top: 0;
  }
  .sub-panel :deep(.ant-table-wrapper),
  .panel :deep(.ant-table-wrapper) {
    max-width: 100%;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }
  .sub-panel :deep(.ant-table),
  .panel :deep(.ant-table) {
    min-width: 620px;
  }
  .form-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .form-grid .wide {
    grid-column: auto;
  }
  .modal-mask {
    align-items: end;
    padding: 12px;
  }
  .modal-card {
    max-height: calc(100dvh - 24px);
    padding: 16px;
    border-radius: 12px;
  }
  .modal-actions {
    position: sticky;
    bottom: -16px;
    padding: 10px 0 2px;
    background: #fff;
  }
}
@media (max-width: 400px) {
  .topbar {
    flex-wrap: wrap;
  }
  .top-actions {
    margin-left: auto;
  }
  .row-actions > .ant-btn {
    flex-basis: 100%;
  }
}
</style>
