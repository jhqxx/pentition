<template>
  <div class="login">
    <header class="hd">
      <div class="brand">
        <img class="brand-logo" :src="logoUrl" alt="" />
        <span class="brand-name">审查调查工作平台</span>
      </div>
      <WindowControls class="win-ctl" />
    </header>

    <main class="body">
      <div class="inner">
        <div class="lock" aria-hidden="true">
          <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="35" cy="17" r="5.5" />
            <path d="M35 22.5V34" />
            <path d="M35 28h4.6M35 32h3.6" />
            <rect x="10" y="19" width="22" height="19" rx="3.8" fill="#e8f1fb" />
            <path d="M15.6 19v-4.6a6.4 6.4 0 0 1 12.8 0V19" />
            <circle cx="21" cy="27" r="2.2" />
            <path d="M21 29.2v3.6" />
          </svg>
        </div>

        <h2>欢迎登录</h2>
        <p class="sub">请使用分配的账号登录</p>

        <el-form
          ref="formRef"
          class="form"
          :model="form"
          :rules="rules"
          label-position="top"
          hide-required-asterisk
          @submit.prevent="submit"
        >
          <div class="field">
            <div class="field-top">
              <span class="flabel">用户名</span>
            </div>
            <el-form-item prop="username">
              <el-autocomplete
                v-model="form.username"
                data-testid="login-username"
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
          </div>

          <div class="field">
            <div class="field-top">
              <span class="flabel">密码</span>
              <span class="fhint">区分大小写</span>
            </div>
            <el-form-item prop="password">
              <el-input
                v-model="form.password"
                data-testid="login-password"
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
          </div>

          <div class="row">
            <el-checkbox v-model="remember" data-testid="login-remember" class="remember">记住密码</el-checkbox>
            <span class="fhint">仅保存于本机</span>
          </div>

          <el-button data-testid="login-submit" class="submit" :loading="loading" native-type="submit">登 录</el-button>
        </el-form>

        <div class="acct">
          <div class="acct-title">初始默认账户</div>
          <div class="acct-line">
            <code class="chip">admin</code>
            <span class="sep">/</span>
            <code class="chip">admin123</code>
          </div>
        </div>

        <footer class="foot">
          <span class="foot-left">
            <svg class="foot-ico" viewBox="0 0 24 24" fill="none"><rect x="5" y="10.5" width="14" height="9" rx="2.2" stroke="currentColor" stroke-width="1.6"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5" stroke="currentColor" stroke-width="1.6"/></svg>
            数据加密保存在本机 · 断网可用
          </span>
          <span class="ver">v{{ version }}</span>
        </footer>
      </div>
    </main>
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
  display: flex;
  flex-direction: column;
  background: #fff;
  color: #1f2329;
  overflow: hidden;
}
.hd {
  position: relative;
  flex: 0 0 100px;
  display: grid;
  place-items: center;
  background: #1f6fb2;
  -webkit-app-region: drag;
  user-select: none;
}
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
}
.brand-logo {
  width: 30px;
  height: 30px;
  border-radius: 7px;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.28);
}
.brand-name {
  color: #fff;
  font-size: 19px;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-indent: 0.1em;
}
.win-ctl {
  position: absolute;
  top: 10px;
  right: 12px;
  -webkit-app-region: no-drag;
  color: #fff;
  --wc-hover: rgba(255, 255, 255, 0.16);
}
.body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  background: #fff;
  display: flex;
  justify-content: center;
}
.inner {
  width: 344px;
  max-width: calc(100% - 64px);
  padding: 34px 0 26px;
}
.lock {
  width: 64px;
  height: 64px;
  margin: 0 auto 18px;
  display: grid;
  place-items: center;
  border-radius: 14px;
  background: #e8f1fb;
  color: #1f6fb2;
}
.lock svg {
  width: 40px;
  height: 40px;
  display: block;
}
h2 {
  margin: 0 0 8px;
  text-align: center;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: #1f2329;
}
.sub {
  margin: 0 0 26px;
  text-align: center;
  font-size: 13px;
  color: #7b8794;
  letter-spacing: 0.02em;
}
.field {
  margin-bottom: 16px;
}
.field-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 7px;
}
.form :deep(.el-form-item) {
  margin-bottom: 0;
}
.flabel {
  font-size: 13px;
  color: #5a6b7c;
  line-height: 1.4;
}
.fhint {
  font-size: 12px;
  color: #93a1b0;
  line-height: 1.4;
}
.form :deep(.el-input__wrapper) {
  height: 44px;
  border-radius: 6px;
  box-shadow: 0 0 0 1px #dbe4ee inset;
  background: #f7fafd;
  padding: 0 12px;
  transition: box-shadow 0.15s ease, background 0.15s ease;
}
.form :deep(.el-input__wrapper:hover) {
  box-shadow: 0 0 0 1px #c2d4e4 inset;
  background: #fff;
}
.form :deep(.el-input__wrapper.is-focus) {
  background: #fff;
  box-shadow: 0 0 0 1px #1f6fb2 inset, 0 0 0 3px rgba(31, 111, 178, 0.12);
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
  margin-top: 4px;
}
.form :deep(.el-input__inner) {
  font-size: 13.5px;
  color: #1f2329;
}
.form :deep(.el-autocomplete) {
  width: 100%;
}
.remember {
  height: auto;
  --el-checkbox-text-color: #303740;
  --el-checkbox-checked-text-color: #303740;
}
.form :deep(.el-checkbox__label) {
  font-size: 13px;
}
.form :deep(.el-checkbox__inner) {
  width: 15px;
  height: 15px;
  border-radius: 2px;
}
.form :deep(.el-checkbox__input.is-checked .el-checkbox__inner) {
  background: #1f6fb2;
  border-color: #1f6fb2;
}
.submit {
  --el-button-bg-color: #2f7cc1;
  --el-button-text-color: #fff;
  --el-button-border-color: #2f7cc1;
  --el-button-hover-bg-color: #276aa8;
  --el-button-hover-text-color: #fff;
  --el-button-hover-border-color: #276aa8;
  --el-button-active-bg-color: #1f5c92;
  --el-button-active-border-color: #1f5c92;
  width: 100%;
  height: 48px;
  margin-top: 20px;
  border-radius: 10px;
  background-color: #2f7cc1 !important;
  border-color: #2f7cc1 !important;
  color: #fff !important;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 0.45em;
  text-indent: 0.45em;
  box-shadow: 0 6px 14px rgba(47, 124, 193, 0.22);
}
.submit:hover,
.submit:focus {
  background-color: #276aa8 !important;
  border-color: #276aa8 !important;
  color: #fff !important;
}
.acct {
  margin-top: 18px;
  padding: 12px 16px;
  background: #f4f9fe;
  border: 1px solid #e2ecf7;
  border-radius: 10px;
}
.acct-title {
  margin-bottom: 8px;
  font-size: 12.5px;
  color: #7b8794;
}
.acct-line {
  display: flex;
  align-items: center;
  gap: 8px;
}
.chip {
  padding: 3px 10px;
  background: #fff;
  border: 1px solid #e2ecf7;
  border-radius: 6px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  color: #14212e;
}
.sep {
  color: #b6c2cf;
}
.foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid #eef2f6;
  font-size: 12px;
  color: #8a97a5;
}
.foot-left {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.foot-ico {
  width: 14px;
  height: 14px;
}
.ver {
  color: #a8b4c0;
}
@media (max-width: 560px) {
  .hd { flex-basis: 88px; }
  .hd-title { font-size: 19px; }
  .inner { padding-top: 26px; }
}
</style>
