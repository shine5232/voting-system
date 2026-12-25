import request from './request';

export const adminApi = {
  login(username, password) {
    return request.post('/admin/auth/login', { username, password });
  },
  listProjects(params = {}) {
    return request.get('/admin/projects', { params });
  },
  getProject(id) {
    return request.get(`/admin/projects/${id}`);
  },
  createProject(data) {
    return request.post('/admin/projects', data);
  },
  updateProject(id, data) {
    return request.put(`/admin/projects/${id}`, data);
  },
  deleteProject(id) {
    return request.delete(`/admin/projects/${id}`);
  },
  changeProjectStatus(id, status) {
    return request.put(`/admin/projects/${id}/status`, { status });
  },
  copyProject(id, data) {
    return request.post(`/admin/projects/${id}/copy`, data);
  },
  getRule(projectId) {
    return request.get(`/admin/projects/${projectId}/rules`);
  },
  saveRule(projectId, data) {
    return request.put(`/admin/projects/${projectId}/rules`, data);
  },
  listEntries(projectId, params = {}) {
    return request.get(`/admin/projects/${projectId}/entries`, { params });
  },
  createEntry(projectId, data) {
    return request.post(`/admin/projects/${projectId}/entries`, data);
  },
  updateEntry(id, data) {
    return request.put(`/admin/entries/${id}`, data);
  },
  updateEntryCardCount(id, cardCount) {
    return request.put(`/admin/entries/${id}/cards`, { cardCount });
  },
  disableEntry(id) {
    return request.delete(`/admin/entries/${id}`);
  },
  importEntries(projectId, data) {
    return request.post(`/admin/projects/${projectId}/entries/import`, data);
  },
  downloadEntryTemplate(projectId) {
    return request.get(`/admin/projects/${projectId}/entries/template`, { responseType: 'blob' });
  },
  listJudges(params = {}) {
    return request.get('/admin/judges', { params });
  },
  createJudge(data) {
    return request.post('/admin/judges', data);
  },
  updateJudge(id, data) {
    return request.put(`/admin/judges/${id}`, data);
  },
  deleteJudge(id) {
    return request.delete(`/admin/judges/${id}`);
  },
  importJudges(data) {
    return request.post('/admin/judges/import', data);
  },
  downloadJudgeTemplate() {
    return request.get('/admin/judges/template', { responseType: 'blob' });
  },
  listJudgeRoles(params = {}) {
    return request.get('/admin/judge-roles', { params });
  },
  createJudgeRole(data) {
    return request.post('/admin/judge-roles', data);
  },
  updateJudgeRole(id, data) {
    return request.put(`/admin/judge-roles/${id}`, data);
  },
  deleteJudgeRole(id) {
    return request.delete(`/admin/judge-roles/${id}`);
  },
  listProjectJudges(projectId, params = {}) {
    return request.get(`/admin/projects/${projectId}/judges`, { params });
  },
  importProjectJudges(projectId, data) {
    return request.post(`/admin/projects/${projectId}/judges/import`, data);
  },
  downloadProjectJudgeTemplate(projectId) {
    return request.get(`/admin/projects/${projectId}/judges/template`, { responseType: 'blob' });
  },
  exportProjectJudges(projectId) {
    return request.get(`/admin/projects/${projectId}/judges/export`, { responseType: 'blob' });
  },
  clearProjectJudges(projectId) {
    return request.delete(`/admin/projects/${projectId}/judges/clear`);
  },
  bindProjectJudge(projectId, data) {
    return request.post(`/admin/projects/${projectId}/judges/bind`, data);
  },
  updateProjectJudge(id, data) {
    return request.put(`/admin/project-judges/${id}`, data);
  },
  disableProjectJudge(id) {
    return request.delete(`/admin/project-judges/${id}`);
  },
  getResultSummary(projectId) {
    return request.get(`/admin/projects/${projectId}/results/summary`);
  },
  lockResults(projectId) {
    return request.post(`/admin/projects/${projectId}/results/lock`);
  },
  publishResults(projectId) {
    return request.post(`/admin/projects/${projectId}/results/publish`);
  },
  listLogs(params = {}) {
    return request.get('/admin/logs', { params });
  }
};
