<template>
  <div class="admin-login">
    <div class="login-panel">
      <div class="brand">
        <div class="brand-mark">V</div>
        <div>
          <h1>投票后台管理</h1>
          <p>赛事项目、作品、规则、评委与结果管理</p>
        </div>
      </div>

      <form class="login-form" @submit.prevent="handleLogin">
        <label>
          <span>管理员账号</span>
          <input v-model="username" autocomplete="username" placeholder="admin" required />
        </label>
        <label>
          <span>密码</span>
          <input v-model="password" type="password" autocomplete="current-password" placeholder="admin123" required />
        </label>
        <a-button type="primary" html-type="submit" :loading="loading" block>
          <template #icon><LoginOutlined /></template>
          {{ loading ? '登录中...' : '进入后台' }}
        </a-button>
      </form>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { message, Modal } from 'ant-design-vue';
import { LoginOutlined } from '@ant-design/icons-vue';
import { useAdminStore } from '../../stores/admin';

const router = useRouter();
const route = useRoute();
const adminStore = useAdminStore();
const username = ref('admin');
const password = ref('admin123');
const loading = ref(false);

async function handleLogin() {
  Modal.confirm({
    title: '确认登录后台？',
    content: '确认后将使用当前账号进入后台管理系统。',
    okText: '确认',
    cancelText: '取消',
    async onOk() {
      await doLogin();
    }
  });
}

async function doLogin() {
  loading.value = true;
  try {
    await adminStore.login(username.value, password.value);
    message.success('登录成功');
    router.push(route.query.redirect || '/admin');
  } catch (err) {
    message.error(err.response?.data?.message || '登录失败');
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
.admin-login {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  background:
    linear-gradient(135deg, rgba(255, 48, 0, 0.06), transparent 34%),
    linear-gradient(180deg, #f7f8fb 0%, #eef1f5 100%);
}
.login-panel {
  width: min(440px, 100%);
  background: #fff;
  border: 1px solid #e8eaf0;
  border-radius: 8px;
  box-shadow: 0 18px 60px rgba(18, 24, 40, 0.10);
  padding: 28px;
}
.brand {
  display: flex;
  gap: 14px;
  align-items: center;
  margin-bottom: 28px;
}
.brand-mark {
  width: 48px;
  height: 48px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  background: #1f2937;
  color: #fff;
  font-weight: 800;
  font-size: 24px;
}
h1 {
  font-size: 22px;
  margin-bottom: 4px;
}
p {
  color: #667085;
  font-size: 13px;
}
.login-form {
  display: grid;
  gap: 16px;
}
label span {
  display: block;
  font-size: 13px;
  color: #475467;
  font-weight: 700;
  margin-bottom: 8px;
}
input {
  width: 100%;
  height: 44px;
  border: 1px solid #d9dee8;
  border-radius: 6px;
  padding: 0 12px;
  outline: none;
  font-size: 14px;
}
input:focus {
  border-color: #ff3000;
  box-shadow: 0 0 0 3px rgba(255, 48, 0, 0.08);
}
</style>
