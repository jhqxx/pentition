import { app, BrowserWindow, dialog, shell } from 'electron'
import fs from 'node:fs'

type OpenDialogOptions = Electron.OpenDialogOptions
type OpenDialogReturnValue = Electron.OpenDialogReturnValue
type MessageBoxOptions = Electron.MessageBoxOptions
type MessageBoxReturnValue = Electron.MessageBoxReturnValue

interface E2eIoState {
  openDialog: Array<Partial<OpenDialogReturnValue>>
  messageBox: Array<number | Partial<MessageBoxReturnValue>>
  openPath: string[]
  events: Array<Record<string, unknown>>
}

function isE2e(): boolean {
  return process.env['PETITION_E2E'] === '1'
}

function ioFile(): string {
  return process.env['PETITION_E2E_IO'] ?? ''
}

function emptyState(): E2eIoState {
  return { openDialog: [], messageBox: [], openPath: [], events: [] }
}

function readState(): E2eIoState {
  const file = ioFile()
  if (!file) return emptyState()
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<E2eIoState>
    return {
      openDialog: Array.isArray(parsed.openDialog) ? parsed.openDialog : [],
      messageBox: Array.isArray(parsed.messageBox) ? parsed.messageBox : [],
      openPath: Array.isArray(parsed.openPath) ? parsed.openPath : [],
      events: Array.isArray(parsed.events) ? parsed.events : [],
    }
  } catch {
    return emptyState()
  }
}

function writeState(state: E2eIoState): void {
  const file = ioFile()
  if (!file) return
  const dir = file.replace(/[\\/][^\\/]+$/, '')
  if (dir && dir !== file) fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
}

function recordEvent(name: string, detail: Record<string, unknown> = {}): void {
  if (!isE2e()) return
  const state = readState()
  state.events.push({ name, at: new Date().toISOString(), ...detail })
  writeState(state)
}

function consumeOpenDialog(options: OpenDialogOptions): OpenDialogReturnValue {
  const state = readState()
  const next = state.openDialog.shift() ?? { canceled: true, filePaths: [] }
  state.events.push({
    name: 'openDialog',
    at: new Date().toISOString(),
    title: options.title ?? '',
    properties: options.properties ?? [],
    response: { canceled: Boolean(next.canceled), filePaths: next.filePaths ?? [] },
  })
  writeState(state)
  return { canceled: Boolean(next.canceled), filePaths: next.filePaths ?? [] }
}

function consumeMessageBox(
  options: MessageBoxOptions,
  win?: BrowserWindow | null,
): MessageBoxReturnValue {
  const state = readState()
  const next = state.messageBox.shift()
  const response =
    typeof next === 'number'
      ? next
      : Number.isFinite(next?.response)
        ? Number(next?.response)
        : (options.cancelId ?? 2)
  state.events.push({
    name: 'messageBox',
    at: new Date().toISOString(),
    title: options.title ?? '',
    message: options.message ?? '',
    response,
    parent: Boolean(win),
  })
  writeState(state)
  return { response, checkboxChecked: Boolean(next && typeof next === 'object' && next.checkboxChecked) }
}

function instrumentPrintHtml(html: string): string {
  if (!isE2e()) return html
  const script = `<script>
window.__petitionPrintCalls = 0;
window.print = function () {
  window.__petitionPrintCalls += 1;
  document.documentElement.setAttribute('data-petition-print', '1');
};
</script>`
  return html.includes('</body>') ? html.replace('</body>', `${script}</body>`) : `${html}${script}`
}

export const nativeBridge = {
  isE2e,

  recordTestEvent(name: string, detail: Record<string, unknown> = {}): void {
    recordEvent(name, detail)
  },

  async showOpenDialog(
    win: BrowserWindow | null,
    options: OpenDialogOptions,
  ): Promise<OpenDialogReturnValue> {
    if (isE2e()) return consumeOpenDialog(options)
    return win ? dialog.showOpenDialog(win, options) : dialog.showOpenDialog(options)
  },

  async showMessageBox(
    win: BrowserWindow | null,
    options: MessageBoxOptions,
  ): Promise<MessageBoxReturnValue> {
    if (isE2e()) return consumeMessageBox(options, win)
    return win ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options)
  },

  showErrorBox(title: string, content: string): void {
    if (isE2e()) {
      recordEvent('errorBox', { title, content })
      console.error(`[errorBox] ${title}: ${content}`)
      return
    }
    dialog.showErrorBox(title, content)
  },

  async openExternal(url: string): Promise<void> {
    if (isE2e()) {
      recordEvent('openExternal', { url })
      return
    }
    await shell.openExternal(url)
  },

  async openPath(target: string): Promise<string> {
    if (isE2e()) {
      const state = readState()
      const result = state.openPath.shift() ?? ''
      state.events.push({ name: 'openPath', at: new Date().toISOString(), target, result })
      writeState(state)
      return result
    }
    return shell.openPath(target)
  },

  showItemInFolder(target: string): void {
    if (isE2e()) {
      recordEvent('showItemInFolder', { target })
      return
    }
    shell.showItemInFolder(target)
  },

  openPrintPreview(title: string, html: string): BrowserWindow {
    recordEvent('printPreview', { title })
    const win = new BrowserWindow({
      width: 960,
      height: 1040,
      title,
      backgroundColor: '#f2f6fb',
      autoHideMenuBar: true,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    })
    void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(instrumentPrintHtml(html))}`)
    return win
  },

  relaunchAndExit(delayMs = 500): void {
    if (isE2e()) {
      recordEvent('relaunchAndExit', { delayMs })
      return
    }
    setTimeout(() => {
      app.relaunch()
      app.exit(0)
    }, delayMs)
  },
}

