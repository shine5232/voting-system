import request from './request';

export const voteApi = {
  getMyProjects() {
    return request.get('/projects/my');
  },
  getProjectInfo(projectId) {
    return request.get(`/projects/${projectId}/info`);
  },
  getProjectEntries(projectId) {
    return request.get(`/projects/${projectId}/entries`);
  },
  getMyEvaluation(projectId) {
    return request.get(`/projects/${projectId}/my-evaluation`);
  },
  saveEvaluation(projectId, payload) {
    return request.post(`/projects/${projectId}/evaluation/save`, payload);
  },
  getSummary() {
    return request.get('/result/summary');
  },
  getProjectSummary(projectId) {
    return request.get(`/projects/${projectId}/results/summary`);
  },
  getVoteDetail(projectId = 0) {
    const params = projectId ? { projectId } : {};
    return request.get('/result/vote-detail', { params });
  }
};
