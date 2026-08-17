import { defineStore } from 'pinia';
import { adminApi } from '../api/admin';

export const useAdminStore = defineStore('admin', {
  state: () => ({
    token: localStorage.getItem('adminToken') || null,
    admin: JSON.parse(localStorage.getItem('adminUser') || 'null')
  }),
  getters: {
    isLoggedIn: (state) => !!state.token,
    username: (state) => state.admin?.username || '',
    realName: (state) => state.admin?.realName || ''
  },
  actions: {
    async login(username, password) {
      const res = await adminApi.login(username, password);
      this.token = res.data.data.token;
      this.admin = res.data.data.admin;
      localStorage.setItem('adminToken', this.token);
      localStorage.setItem('adminUser', JSON.stringify(this.admin));
    },
    logout() {
      this.token = null;
      this.admin = null;
      localStorage.removeItem('adminToken');
      localStorage.removeItem('adminUser');
    }
  }
});
