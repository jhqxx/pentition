<template>
  <div class="login">
    <section class="card">
      <header class="card-hd">
        <div class="brand">
          <img class="brand-logo" :src="logoUrl" alt="" />
          <span class="brand-name">审查调查工作平台</span>
        </div>
        <WindowControls class="win-ctl" />
      </header>

      <div class="intro">
        <h2>欢迎登录</h2>
        <p>请使用管理员账号登录系统</p>
      </div>

      <el-form
        ref="formRef"
        class="form"
        :model="form"
        :rules="rules"
        label-position="top"
        hide-required-asterisk
        @submit.prevent="submit"
      >
        <el-form-item prop="username">
          <el-autocomplete
            v-model="form.username"
            :fetch-suggestions="suggestAccounts"
            :trigger-on-focus="true"
            value-key="username"
            placeholder="请输入用户名"
            aria-label="用户名"
            autocomplete="username"
            @focus="onFocus"
            @blur="onBlur"
            @input="onInput"
            @select="pickAccount"
          >
            <template #prefix>
              <svg class="fico" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="8" r="3.6" stroke="currentColor" stroke-width="1.6"/><path d="M5 20c0-3.5 3.1-5.6 7-5.6s7 2.1 7 5.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
            </template>
          </el-autocomplete>
        </el-form-item>

        <el-form-item prop="password">
          <el-input
            v-model="form.password"
            type="password"
            placeholder="请输入密码"
            aria-label="密码"
            autocomplete="current-password"
            show-password
          >
            <template #prefix>
              <svg class="fico" viewBox="0 0 24 24" fill="none"><rect x="5" y="10.5" width="14" height="9" rx="2.2" stroke="currentColor" stroke-width="1.6"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5" stroke="currentColor" stroke-width="1.6"/></svg>
            </template>
          </el-input>
        </el-form-item>

        <div class="row">
          <el-checkbox v-model="remember" class="remember">记住密码</el-checkbox>
          <button type="button" class="forgot" @click="onForgot">忘记密码？</button>
        </div>

        <el-button class="submit" :loading="loading" native-type="submit">登 录</el-button>
      </el-form>

      <div class="acct">
        <span class="acct-label">默认账号</span>
        <span class="acct-val">admin / admin123</span>
      </div>

      <footer class="foot">
        <span>数据加密保存在本机 · 断网可用</span>
        <span class="ver">v{{ version }}</span>
      </footer>
    </section>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import { setUser } from '@/stores/session'
import WindowControls from '@/components/WindowControls.vue'
import logoUrl from '@/assets/logo-app.png'

interface RememberedAccount {
  username: string
  password: string
}

const router = useRouter()
const route = useRoute()
const formRef = ref<FormInstance>()
const loading = ref(false)
const version = ref('')
const remember = ref(false)
const accounts = ref<RememberedAccount[]>([])

const form = reactive({ username: '', password: '' })

const rules: FormRules = {
  username: [{ required: true, message: '请输入用户名', trigger: 'change' }],
  password: [{ required: true, message: '请输入密码', trigger: 'change' }]
}

/** 刚聚焦时先把已记住的账号全部列出，便于直接切换；一旦输入就转为按片段匹配 */
const browsing = ref(false)

function onFocus(): void {
  browsing.value = true
}

function onInput(): void {
  browsing.value = false
}

function onBlur(): void {
  browsing.value = false
}

function suggestAccounts(query: string, done: (items: RememberedAccount[]) => void): void {
  const pool = accounts.value
  if (!pool.length) {
    done([])
    return
  }
  const q = (query ?? '').trim().toLowerCase()
  if (browsing.value || !q) {
    done(pool)
    return
  }
  done(pool.filter((a) => a.username.toLowerCase().includes(q)))
}

function onForgot(): void {
  ElMessage.info('请联系系统管理员重置密码')
}

function pickAccount(item: RememberedAccount): void {
  form.username = item.username
  if (item.password) form.password = item.password
  // 选中已记住的账号即视为继续记住它，避免下次登录把这条记录删掉
  remember.value = true
}

onMounted(async () => {
  const meta = await window.api.app.meta()
  if (meta?.ok) version.value = meta.version

  // 回填上次登录的账号；该账号记住过密码时一并回填密码
  const saved = await window.api.auth.remember.get()
  if (saved?.ok && saved.data) {
    accounts.value = saved.data.accounts ?? []
    const last = saved.data.lastUsername || accounts.value[0]?.username || ''
    if (last) form.username = last
    const hit = accounts.value.find((a) => a.username === last)
    if (hit) {
      if (hit.password) form.password = hit.password
      remember.value = true
    }
  }
})

async function submit(): Promise<void> {
  if (!formRef.value || loading.value) return
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) return
  loading.value = true
  try {
    const res = await window.api.auth.login({
      username: form.username.trim(),
      password: form.password
    })
    if (!res.ok) {
      ElMessage.error(res.error || '登录失败')
      return
    }

    const saved = await window.api.auth.remember.save({
      remember: remember.value,
      username: form.username.trim(),
      password: form.password
    })
    if (remember.value && saved?.ok && saved.data && !saved.data.encrypted) {
      ElMessage.warning('当前系统不支持安全存储，仅记住了账号')
    }

    setUser(res.data)
    // 默认账号首次登录：登录后提示修改密码
    if (form.username.trim() === 'admin' && form.password === 'admin123') {
      sessionStorage.setItem('pwd-default-hint', '1')
    }
    ElMessage.success('登录成功')
    router.replace((route.query.redirect as string) || '/home')
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.login {
  height: 100%;
  display: grid;
  place-items: center;
  padding: 22px;
  overflow: auto;
  background: #eef5fb;
  color: #14212e;
}
.card {
  width: min(440px, 100%);
  padding: 24px 30px 16px;
  background: #fff;
  border-radius: 12px;
  box-shadow: 0 18px 44px rgba(24, 74, 120, 0.14), 0 2px 6px rgba(24, 74, 120, 0.06);
}
.card-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  -webkit-app-region: drag;
  user-select: none;
}
.brand {
  display: flex;
  align-items: center;
  gap: 9px;
}
.brand-logo {
  width: 32px;
  height: 32px;
  border-radius: 8px;
}
.brand-name {
  font-size: 16.5px;
  font-weight: 700;
  color: #14212e;
  letter-spacing: 0.02em;
}
.win-ctl {
  color: #64748b;
  --wc-hover: rgba(31, 111, 178, 0.12);
  -webkit-app-region: no-drag;
}
.intro {
  margin: 28px 0 22px;
}
.intro h2 {
  margin: 0;
  font-size: 27px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: #14212e;
}
.intro p {
  margin: 8px 0 0;
  font-size: 13px;
  color: #7b8794;
}
.form :deep(.el-form-item) {
  margin-bottom: 16px;
}
.form :deep(.el-input__wrapper) {
  height: 44px;
  padding: 0 12px;
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 0 0 1px #dbe4ee inset;
  transition: box-shadow 0.15s ease;
}
.form :deep(.el-input__wrapper:hover) {
  box-shadow: 0 0 0 1px #c2d4e4 inset;
}
.form :deep(.el-input__wrapper.is-focus) {
  box-shadow: 0 0 0 1px #1f6fb2 inset, 0 0 0 3px rgba(31, 111, 178, 0.12);
}
.form :deep(.el-input__inner) {
  font-size: 13.5px;
  color: #14212e;
}
.form :deep(.el-autocomplete) {
  width: 100%;
}
.fico {
  width: 16px;
  height: 16px;
  color: #93a1b0;
}
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 2px 0 18px;
}
.remember {
  height: auto;
  --el-checkbox-text-color: #3a4a5a;
  --el-checkbox-checked-text-color: #3a4a5a;
}
.form :deep(.el-checkbox__label) {
  font-size: 13px;
}
.form :deep(.el-checkbox__inner) {
  width: 15px;
  height: 15px;
  border-radius: 3px;
}
.form :deep(.el-checkbox__input.is-checked .el-checkbox__inner) {
  background: #1f6fb2;
  border-color: #1f6fb2;
}
.forgot {
  border: 0;
  padding: 0;
  background: none;
  font-size: 13px;
  color: #1f6fb2;
  cursor: pointer;
}
.forgot:hover {
  color: #175a93;
  text-decoration: underline;
}
.submit {
  --el-button-bg-color: #1f6fb2;
  --el-button-text-color: #fff;
  --el-button-border-color: #1f6fb2;
  --el-button-hover-bg-color: #175a93;
  --el-button-hover-text-color: #fff;
  --el-button-hover-border-color: #175a93;
  --el-button-active-bg-color: #10456f;
  --el-button-active-border-color: #10456f;
  width: 100%;
  height: 46px;
  border-radius: 8px;
  background-color: #1f6fb2 !important;
  border-color: #1f6fb2 !important;
  color: #fff !important;
  font-size: 15px;
  letter-spacing: 0.3em;
  text-indent: 0.3em;
}
.submit:hover,
.submit:focus {
  background-color: #175a93 !important;
  border-color: #175a93 !important;
  color: #fff !important;
}
.acct {
  margin-top: 18px;
  padding: 12px 16px;
  background: #f2f7fc;
  border-radius: 8px;
  font-size: 12.5px;
  color: #5a6b7c;
}
.acct-label {
  margin-right: 8px;
  font-weight: 600;
  color: #14212e;
}
.foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 18px;
  font-size: 12px;
  color: #93a1b0;
}
@media (max-width: 560px) {
  .card { padding: 20px 20px 14px; }
  .intro h2 { font-size: 23px; }
}
</style>
