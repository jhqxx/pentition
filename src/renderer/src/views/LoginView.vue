<template>
  <div class="login">
    <header class="tb">
      <img class="tb-logo" :src="logoApp" alt="" />
      <span class="tb-title">审查调查工作平台</span>
      <WindowControls class="tb-right" />
    </header>

    <div class="canvas">
      <section class="card">
        <div class="lock" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <rect x="4.4" y="10" width="15.2" height="10.6" rx="2.6" stroke="currentColor" stroke-width="1.5" />
            <path d="M8 10V7.9a4 4 0 0 1 8 0V10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            <circle cx="12" cy="15.1" r="1.25" fill="currentColor" />
            <path d="M12 16.4v1.7" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
          </svg>
        </div>

        <div class="card-head">
          <h2>欢迎登录</h2>
          <p>信访管理系统 · 审查调查工作平台</p>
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
          <div class="flabel"><span>用户名</span></div>
          <el-form-item prop="username">
            <el-autocomplete
              v-model="form.username"
              :fetch-suggestions="suggestAccounts"
              :trigger-on-focus="true"
              value-key="username"
              placeholder="请输入用户名"
              aria-label="用户名"
              autocomplete="username"
              clearable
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

          <div class="flabel"><span>密码</span><span class="hint">区分大小写</span></div>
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
            <span class="hint">仅保存于本机</span>
          </div>

          <el-button class="submit" :loading="loading" native-type="submit">登 录</el-button>
        </el-form>

        <div class="demo"><span class="tagx">初始默认账户</span><code>admin</code><i>/</i><code>admin123</code></div>
        <div class="trust">
          <svg viewBox="0 0 24 24" fill="none"><path d="M12 3l7 3v5c0 4.4-3 8-7 10-4-2-7-5.6-7-10V6l7-3Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M9.2 12l2 2 3.6-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
          数据加密保存在本机 · 断网可用<span class="ver">v{{ version }}</span>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import { setUser } from '@/stores/session'
import logoApp from '@/assets/logo-app.png'
import WindowControls from '@/components/WindowControls.vue'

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
  --canvas: #eef4f9;
  --card: #fff;
  --ink: #0f2029;
  --ink2: #33485a;
  --ink3: #4f6374;
  --rule: #d7e5f0;
  --rule2: #c3d8e7;
  --blue: #17629e;
  --blue2: #1f6fb2;
  --blue3: #10456f;

  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--canvas);
  color: var(--ink);
  font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Segoe UI', 'Microsoft YaHei', sans-serif;
}

/* ---------- 深蓝标题栏 ---------- */
.tb {
  height: 46px;
  flex: none;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 0 10px 0 18px;
  background: linear-gradient(180deg, #223f5c 0%, #1b4a73 100%);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  color: #fff;
  position: relative;
  z-index: 3;
  -webkit-app-region: drag;
  user-select: none;
  --wc-hover: rgba(255, 255, 255, 0.14);
}
.tb-logo { width: 20px; height: 20px; border-radius: 5px; display: block; }
.tb-name { font-size: 12px; font-weight: 500; letter-spacing: 0.04em; color: rgba(255, 255, 255, 0.72); }
.tb-title {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.2em;
  color: #fff;
  white-space: nowrap;
}
.tb-right { margin-left: auto; }

/* ---------- 画布 ---------- */
.canvas {
  flex: 1;
  min-height: 0;
  position: relative;
  display: grid;
  place-items: center;
  padding: 24px;
  background: linear-gradient(155deg, #1a3450 0%, #1b4a73 46%, #1f6fb2 100%);
}
.canvas::before {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background-image:
    linear-gradient(to right, rgba(255, 255, 255, 0.05) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(255, 255, 255, 0.05) 1px, transparent 1px);
  background-size: 32px 32px;
}
.canvas::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(ellipse at 50% 42%, rgba(255, 255, 255, 0.1), transparent 60%);
}

.card {
  position: relative;
  z-index: 2;
  width: min(432px, 100%);
  max-height: calc(100% - 8px);
  overflow: auto;
  background: var(--card);
  border: 1px solid var(--rule);
  border-radius: 14px;
  box-shadow: 0 30px 64px -26px rgba(16, 69, 111, 0.4), 0 2px 8px rgba(16, 69, 111, 0.05);
  padding: 30px 36px 22px;
}

.lock {
  width: 54px;
  height: 54px;
  margin: 0 auto 16px;
  display: grid;
  place-items: center;
  border-radius: 14px;
  background: linear-gradient(160deg, #eaf3fb, #dfeef9);
  color: var(--blue2);
  box-shadow: inset 0 0 0 1px rgba(31, 111, 178, 0.1);
}
.lock svg { width: 27px; height: 27px; }

.card-head { text-align: center; }
.card-head h2 { margin: 0; font-size: 22px; font-weight: 600; letter-spacing: 0.12em; color: var(--ink); line-height: 1.2; }
.card-head p { margin: 8px 0 0; font-size: 12px; color: var(--ink3); letter-spacing: 0.02em; }

.form { margin-top: 24px; }
.flabel { display: flex; justify-content: space-between; align-items: baseline; font-size: 12px; color: var(--ink2); letter-spacing: 0.04em; margin: 15px 0 7px; }
.flabel:first-child { margin-top: 0; }
.flabel .hint { font-size: 11px; color: #64798a; }
.row { display: flex; align-items: center; justify-content: space-between; margin-top: 15px; }
.row .hint { font-size: 11px; color: #64798a; letter-spacing: 0.02em; }
.remember {
  font-size: 12px;
  --el-checkbox-checked-bg-color: #1f6fb2;
  --el-checkbox-checked-input-border-color: #1f6fb2;
  --el-checkbox-input-border-color-hover: #1f6fb2;
  --el-checkbox-checked-text-color: #33485a;
  --el-checkbox-text-color: #33485a;
  height: 18px;
}

.form :deep(.el-form-item) { margin-bottom: 0; }
.form :deep(.el-form-item__content) { display: block; line-height: normal; }
.form :deep(.el-input__wrapper) {
  height: 46px;
  padding: 0 14px;
  border-radius: 8px;
  background: #fbfdff;
  box-shadow: 0 0 0 1px var(--rule2) inset;
}
.form :deep(.el-input__wrapper:hover) { box-shadow: 0 0 0 1px #a9c4d8 inset; }
.form :deep(.el-input__wrapper.is-focus) {
  background: #fff;
  box-shadow: 0 0 0 1px var(--blue2) inset, 0 0 0 3px rgba(31, 111, 178, 0.14);
}
.form :deep(.el-input__inner) { height: 46px; font-size: 14.5px; color: var(--ink); }
.form :deep(.el-input__prefix) { color: #8aa0b0; }
.form :deep(.el-autocomplete) { width: 100%; }
.fico { width: 16px; height: 16px; }

.submit {
  width: 100%;
  height: 48px;
  margin-top: 22px;
  border: 0;
  border-radius: 8px;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.32em;
  box-shadow: 0 12px 24px -10px rgba(31, 111, 178, 0.55);
  --el-button-bg-color: #1f6fb2;
  --el-button-border-color: #1f6fb2;
  --el-button-text-color: #fff;
  --el-button-hover-bg-color: #175a93;
  --el-button-hover-border-color: #175a93;
  --el-button-hover-text-color: #fff;
  --el-button-active-bg-color: #10456f;
  --el-button-active-border-color: #10456f;
  background: #1f6fb2 !important;
  border-color: #1f6fb2 !important;
  color: #fff !important;
}

.demo {
  margin-top: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 11.5px;
  color: var(--ink3);
  border: 1px solid var(--rule);
  border-radius: 8px;
  padding: 10px 13px;
  background: #f4f8fc;
}
.demo .tagx { font-size: 10px; letter-spacing: 0.1em; color: #64798a; }
.demo code { font-family: 'SF Mono', Menlo, monospace; font-size: 11.5px; color: var(--ink2); background: #e8f1f9; border-radius: 4px; padding: 2px 7px; }
.demo i { color: #b3c4d1; font-style: normal; }

.trust { margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--rule); display: flex; align-items: center; justify-content: center; gap: 7px; font-size: 10.5px; color: #64798a; letter-spacing: 0.03em; }
.trust svg { width: 12px; height: 12px; color: #9fb2c0; }
.trust .ver { margin-left: auto; font-family: 'SF Mono', Menlo, monospace; font-size: 9.5px; letter-spacing: 0.08em; color: #7d92a1; }
</style>
