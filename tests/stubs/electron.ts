type Handler = (event: unknown, ...args: any[]) => any

interface MockState {
  paths: Record<string, string>
  version: string
  packaged: boolean
  handlers: Map<string, Handler>
  openDialogQueue: Array<Electron.OpenDialogReturnValue>
  messageBoxQueue: Array<Electron.MessageBoxReturnValue>
  openPathResult: string
  openPaths: string[]
  itemInFolder: string[]
  externalUrls: string[]
  errorBoxes: Array<[string, string]>
  relaunchCount: number
  exitCodes: number[]
  encryptionAvailable: boolean
  encryptionBroken: boolean
  encrypted: Map<string, string>
  windows: FakeBrowserWindow[]
  exposed: Record<string, unknown>
  invokeCalls: Array<{ channel: string; args: unknown[] }>
}

const state: MockState = {
  paths: {},
  version: '0.4.2',
  packaged: false,
  handlers: new Map(),
  openDialogQueue: [],
  messageBoxQueue: [],
  openPathResult: '',
  openPaths: [],
  itemInFolder: [],
  externalUrls: [],
  errorBoxes: [],
  relaunchCount: 0,
  exitCodes: [],
  encryptionAvailable: true,
  encryptionBroken: false,
  encrypted: new Map(),
  windows: [],
  exposed: {},
  invokeCalls: [],
}

export class FakeBrowserWindow {
  options: Record<string, any>
  destroyed = false
  visible = false
  maximized = false
  minimized = false
  opacity = 1
  bounds = { x: 0, y: 0, width: 1280, height: 800 }
  minimumSize = { width: 0, height: 0 }
  fullScreen = false
  loadedUrl = ''
  loadedFile = ''
  listeners = new Map<string, Array<(...args: any[]) => void>>()
  webContents = {
    send: (_channel: string, _payload: unknown) => undefined,
    executeJavaScript: async (_code: string, _userGesture?: boolean) => '',
    printToPDF: async () => Buffer.from('%PDF-1.4 mock'),
    setWindowOpenHandler: (_handler: (details: { url: string }) => unknown) => undefined,
    openDevTools: () => undefined,
  }

  constructor(options: Record<string, any> = {}) {
    this.options = options
    state.windows.push(this)
  }

  static getAllWindows(): FakeBrowserWindow[] {
    return state.windows.filter((win) => !win.destroyed)
  }

  static fromWebContents(contents: unknown): FakeBrowserWindow | null {
    return state.windows.find((win) => win.webContents === contents) ?? null
  }

  on(event: string, listener: (...args: any[]) => void): this {
    const list = this.listeners.get(event) ?? []
    list.push(listener)
    this.listeners.set(event, list)
    return this
  }

  emit(event: string, ...args: any[]): void {
    for (const listener of this.listeners.get(event) ?? []) listener(...args)
  }

  loadURL(url: string): Promise<void> {
    this.loadedUrl = url
    this.emit('ready-to-show')
    return Promise.resolve()
  }

  loadFile(file: string): Promise<void> {
    this.loadedFile = file
    this.emit('ready-to-show')
    return Promise.resolve()
  }

  show(): void {
    this.visible = true
  }

  hide(): void {
    this.visible = false
  }

  isVisible(): boolean {
    return this.visible
  }

  isDestroyed(): boolean {
    return this.destroyed
  }

  focus(): void {}

  maximize(): void {
    this.maximized = true
  }

  unmaximize(): void {
    this.maximized = false
  }

  isMaximized(): boolean {
    return this.maximized
  }

  isFullScreen(): boolean {
    return this.fullScreen
  }

  setMinimumSize(width: number, height: number): void {
    this.minimumSize = { width, height }
  }

  minimize(): void {
    this.minimized = true
  }

  restore(): void {
    this.minimized = false
  }

  isMinimized(): boolean {
    return this.minimized
  }

  setOpacity(value: number): void {
    this.opacity = value
  }

  setBounds(bounds: typeof this.bounds): void {
    this.bounds = { ...this.bounds, ...bounds }
  }

  getBounds(): typeof this.bounds {
    return this.bounds
  }

  close(): void {
    this.emit('close', { preventDefault: () => undefined })
  }

  destroy(): void {
    this.destroyed = true
  }
}

function dialogArgs(args: unknown[]): {
  win: FakeBrowserWindow | null
  options: Record<string, any>
} {
  if (args.length >= 2) {
    return { win: args[0] as FakeBrowserWindow, options: args[1] as Record<string, any> }
  }
  return { win: null, options: (args[0] ?? {}) as Record<string, any> }
}

export const app = {
  getPath(name: string): string {
    return state.paths[name] ?? ''
  },
  setPath(name: string, value: string): void {
    state.paths[name] = value
  },
  getAppPath(): string {
    return state.paths.appPath ?? process.cwd()
  },
  getVersion(): string {
    return state.version
  },
  get isPackaged(): boolean {
    return state.packaged
  },
  whenReady(): Promise<void> {
    return Promise.resolve()
  },
  requestSingleInstanceLock(): boolean {
    return true
  },
  relaunch(): void {
    state.relaunchCount += 1
  },
  exit(code = 0): void {
    state.exitCodes.push(code)
  },
  quit(): void {
    state.exitCodes.push(0)
  },
  on(): void {},
  dock: { setIcon: () => undefined },
}

export const safeStorage = {
  isEncryptionAvailable(): boolean {
    return state.encryptionAvailable
  },
  async isAsyncEncryptionAvailable(): Promise<boolean> {
    return state.encryptionAvailable
  },
  encryptString(value: string): Buffer {
    if (state.encryptionBroken) throw new Error('encryption failed')
    const token = `enc:${Buffer.from(value, 'utf8').toString('base64')}`
    state.encrypted.set(token, value)
    return Buffer.from(token, 'utf8')
  },
  decryptString(value: Buffer): string {
    if (state.encryptionBroken) throw new Error('decryption failed')
    const token = value.toString('utf8')
    const decoded = state.encrypted.get(token)
    if (decoded !== undefined) return decoded
    if (token.startsWith('enc:')) return Buffer.from(token.slice(4), 'base64').toString('utf8')
    throw new Error('invalid ciphertext')
  },
  async encryptStringAsync(value: string): Promise<{ result: Buffer }> {
    return { result: this.encryptString(value) }
  },
  async decryptStringAsync(value: Buffer): Promise<{ result: string }> {
    return { result: this.decryptString(value) }
  },
}

export const ipcMain = {
  handle(channel: string, listener: Handler): void {
    state.handlers.set(channel, listener)
  },
  removeHandler(channel: string): void {
    state.handlers.delete(channel)
  },
}

export const ipcRenderer = {
  invoke(channel: string, ...args: unknown[]): Promise<unknown> {
    state.invokeCalls.push({ channel, args })
    const handler = state.handlers.get(channel)
    return Promise.resolve(handler ? handler({}, ...args) : undefined)
  },
  on(): void {},
  removeListener(): void {},
}

export const contextBridge = {
  exposeInMainWorld(name: string, api: unknown): void {
    state.exposed[name] = api
  },
}

export const dialog = {
  async showOpenDialog(...args: unknown[]): Promise<Electron.OpenDialogReturnValue> {
    dialogArgs(args)
    return state.openDialogQueue.shift() ?? { canceled: true, filePaths: [] }
  },
  async showMessageBox(...args: unknown[]): Promise<Electron.MessageBoxReturnValue> {
    const { options } = dialogArgs(args)
    return (
      state.messageBoxQueue.shift() ?? {
        response: Number(options.cancelId ?? 0),
        checkboxChecked: false,
      }
    )
  },
  showErrorBox(title: string, content: string): void {
    state.errorBoxes.push([title, content])
  },
}

export const shell = {
  async openPath(target: string): Promise<string> {
    state.openPaths.push(target)
    return state.openPathResult
  },
  showItemInFolder(target: string): void {
    state.itemInFolder.push(target)
  },
  async openExternal(url: string): Promise<void> {
    state.externalUrls.push(url)
  },
}

export const nativeTheme = {
  themeSource: 'system',
}

export const screen = {
  getPrimaryDisplay(): { workAreaSize: { width: number; height: number }; workArea: Electron.Rectangle } {
    return {
      workAreaSize: { width: 1440, height: 900 },
      workArea: { x: 0, y: 0, width: 1440, height: 900 },
    }
  },
  getDisplayMatching(): { workAreaSize: { width: number; height: number }; workArea: Electron.Rectangle } {
    return this.getPrimaryDisplay()
  },
}

export const BrowserWindow = FakeBrowserWindow

export const __electronMock = {
  state,
  setPath(name: string, value: string): void {
    state.paths[name] = value
  },
  setVersion(version: string): void {
    state.version = version
  },
  setPackaged(value: boolean): void {
    state.packaged = value
  },
  queueOpenDialog(result: Electron.OpenDialogReturnValue): void {
    state.openDialogQueue.push(result)
  },
  queueMessageBox(response: number | Electron.MessageBoxReturnValue): void {
    state.messageBoxQueue.push(
      typeof response === 'number' ? { response, checkboxChecked: false } : response,
    )
  },
  getHandler(channel: string): Handler | undefined {
    return state.handlers.get(channel)
  },
  async invoke(channel: string, ...args: unknown[]): Promise<any> {
    const handler = state.handlers.get(channel)
    if (!handler) throw new Error(`IPC handler not registered: ${channel}`)
    return handler({}, ...args)
  },
  reset(): void {
    state.paths = {}
    state.version = '0.4.2'
    state.packaged = false
    state.handlers.clear()
    state.openDialogQueue = []
    state.messageBoxQueue = []
    state.openPathResult = ''
    state.openPaths = []
    state.itemInFolder = []
    state.externalUrls = []
    state.errorBoxes = []
    state.relaunchCount = 0
    state.exitCodes = []
    state.encryptionAvailable = true
    state.encryptionBroken = false
    state.encrypted.clear()
    state.windows = []
    state.exposed = {}
    state.invokeCalls = []
  },
}

export default {
  app,
  safeStorage,
  ipcMain,
  ipcRenderer,
  contextBridge,
  dialog,
  shell,
  nativeTheme,
  screen,
  BrowserWindow,
}

