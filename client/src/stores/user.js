import { defineStore } from 'pinia';
import { authApi } from '../api/auth';

export const useUserStore = defineStore('user', {
  state: () => ({
    token: localStorage.getItem('token') || null,
    user: JSON.parse(localStorage.getItem('user') || 'null')
  }),
  getters: {
    isLoggedIn: (state) => !!state.token,
    role: (state) => state.user?.role || '',
    quota: (state) => state.user?.quota || 0,
    username: (state) => state.user?.username || ''
  },
  actions: {
    async login(username, password) {
      const res = await authApi.login(username, password);
      this.token = res.data.data.token;
      this.user = res.data.data.user;
      localStorage.setItem('token', this.token);
      localStorage.setItem('user', JSON.stringify(this.user));
    },
    logout() {
      this.token = null;
      this.user = null;
      localStorage.removeItem('token');
      localStorage.removeItem('user');
    }
  }
});
