<template>
  <div class="login">
    <div class="shell">
      <header class="topline">
        <img class="logo" :src="logoApp" alt="" />
        <span class="name">审查调查工作平台</span>
        <span class="sep">·</span>
        <span class="sub">信访管理系统</span>
        <WindowControls class="win-ctl" />
      </header>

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
          <p>请使用分配的账号登录</p>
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
  --ink: #0f2029;
  --ink2: #33485a;
  --ink3: #4f6374;
  --rule: #d7e5f0;
  --rule2: #c3d8e7;
  --blue2: #1f6fb2;

  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: linear-gradient(180deg, #223f5c 0%, #1b4a73 58%, #175a93 100%);
  color: var(--ink);
  font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Segoe UI', 'Microsoft YaHei', sans-serif;
}

.shell {
  width: min(440px, 100%);
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 24px;
}

/* 卡片正上方：标题 + 窗口控制 */
.topline {
  height: 40px;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 0 4px;
  color: #fff;
  -webkit-app-region: drag;
  user-select: none;
}
.logo { width: 22px; height: 22px; border-radius: 6px; display: block; }
.name { font-size: 13px; font-weight: 600; letter-spacing: 0.06em; white-space: nowrap; }
.sep { color: rgba(255, 255, 255, 0.4); font-size: 12px; }
.sub { font-size: 12px; color: rgba(255, 255, 255, 0.66); letter-spacing: 0.08em; white-space: nowrap; }
.win-ctl { margin-left: auto; --wc-hover: rgba(255, 255, 255, 0.16); }

/* 悬浮白卡 */
.card {
  background: #fff;
  border-radius: 14px;
  box-shadow: 0 34px 70px -26px rgba(3, 18, 34, 0.6), 0 2px 10px rgba(3, 18, 34, 0.16);
  padding: 30px 34px 22px;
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

.form { margin-top: 22px; }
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
  height: 44px;
  padding: 0 13px;
  border-radius: 8px;
  background: #fbfdff;
  box-shadow: 0 0 0 1px var(--rule2) inset;
}
.form :deep(.el-input__wrapper:hover) { box-shadow: 0 0 0 1px #a9c4d8 inset; }
.form :deep(.el-input__wrapper.is-focus) {
  background: #fff;
  box-shadow: 0 0 0 1px var(--blue2) inset, 0 0 0 3px rgba(31, 111, 178, 0.14);
}
.form :deep(.el-input__inner) { height: 44px; font-size: 14.5px; color: var(--ink); }
.form :deep(.el-input__prefix) { color: #8aa0b0; }
.form :deep(.el-autocomplete) { width: 100%; }
.fico { width: 16px; height: 16px; }

.submit {
  width: 100%;
  height: 46px;
  margin-top: 20px;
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
  margin-top: 15px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 11.5px;
  color: var(--ink3);
  border: 1px solid var(--rule);
  border-radius: 8px;
  padding: 9px 12px;
  background: #f4f8fc;
}
.demo .tagx { font-size: 10px; letter-spacing: 0.1em; color: #64798a; }
.demo code { font-family: 'SF Mono', Menlo, monospace; font-size: 11.5px; color: var(--ink2); background: #e8f1f9; border-radius: 4px; padding: 2px 7px; }
.demo i { color: #b3c4d1; font-style: normal; }

.trust { margin-top: 13px; padding-top: 13px; border-top: 1px solid var(--rule); display: flex; align-items: center; justify-content: center; gap: 7px; font-size: 10.5px; color: #64798a; letter-spacing: 0.03em; }
.trust svg { width: 12px; height: 12px; color: #9fb2c0; }
.trust .ver { margin-left: auto; font-family: 'SF Mono', Menlo, monospace; font-size: 9.5px; letter-spacing: 0.08em; color: #7d92a1; }
</style>
