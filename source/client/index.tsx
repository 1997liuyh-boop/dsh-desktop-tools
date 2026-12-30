/** 桌面工具 Client 插件和设置入口注册。 */
import type { Context } from '@deepseek-ai/cordis'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { DesktopToolsSettings, type DesktopToolsSettingsServices, type ModelCatalog } from './DesktopToolsSettings.tsx'
import { en, zh } from './locales.ts'
import desktopToolsCss from './desktop-tools.tw.css?inline'
import type { DesktopDiagnostics, DesktopToolsConfig, DesktopToolsSnapshot, DesktopToolsUpdateResult } from '../apps/desktop/src/desktop-tools-types.ts'
import remote from '../apps/desktop/native-extension-runtime/remote.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap { desktopTools: keyof typeof zh }
}

interface DesktopToolsRemote {
  widgetSnapshot(refresh: boolean): Promise<RemoteResult<import('../apps/desktop/src/desktop-tools-types.ts').DesktopWidgetSnapshot>>
  snapshot(): Promise<RemoteResult<DesktopToolsSnapshot>>
  update(config: DesktopToolsConfig): Promise<RemoteResult<DesktopToolsUpdateResult>>
  restart(): Promise<RemoteResult<DesktopToolsSnapshot>>
  openCapture(mode: 'image' | 'video' | 'long' | 'pins' | 'history'): Promise<RemoteResult<{ readonly opened: true }>>
  installVision(): Promise<RemoteResult<{ readonly snapshot: DesktopToolsSnapshot; readonly restartRequired: boolean }>>
  diagnose(): Promise<RemoteResult<DesktopDiagnostics>>
  clearHistory(): Promise<RemoteResult<{ readonly cleared: true }>>
  avatar(): Promise<RemoteResult<{ readonly dataUrl?: string; readonly defaultDataUrl?: string }>>
  setAvatar(dataUrl: string, fileName: string): Promise<RemoteResult<{ readonly saved: boolean; readonly applied: boolean; readonly error?: string }>>
  restoreAvatar(): Promise<RemoteResult<{ readonly saved: boolean; readonly applied: boolean; readonly error?: string }>>
  systemPermissions(): Promise<RemoteResult<{ readonly screen?: boolean; readonly accessibility?: boolean }>>
  openSystemPermission(right: 'screen' | 'accessibility'): Promise<RemoteResult<unknown>>
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteNamespaceMap { desktopTools: DesktopToolsRemote }
}

// 只等待挂载前就存在的服务；desktopTools 远程命名空间由下方 apply 中的 $mount 创建，
// 若列入 inject 会形成自等待，插件永远停在 pending 并导致 web boot 失败（与官方 action-cards 一致）
export const inject = ['slots', 'locale', 'remote']

export async function apply(ctx: Context): Promise<() => Promise<void>> {
  const unmount = await ctx.remote.$mount(remote)
  const style = document.createElement('style')
  style.dataset.dshDesktopTools = ''
  style.textContent = desktopToolsCss
  document.head.append(style)
  const namespace = 'desktopTools'
  ctx.effect(() => ctx.locale.register(namespace, { en, zh }), 'desktop-tools: dictionaries')
  const t = ctx.locale.bind(namespace)
  // desktopTools 远程命名空间由上面的 $mount 创建，不在插件 inject 中；
  // 必须在声明了它的内层上下文里读取，否则 cordis 报「cannot get property without inject」（与官方 action-cards 一致）。
  // 服务键 0.4.0 起是 remote:<名>，更早是 remote.<名>；挂载已完成，按实际存在的键等待。
  const lookup = ctx as unknown as { get(name: string): unknown }
  const remoteService = (name: string): unknown => lookup.get(`remote:${name}`) ?? lookup.get(`remote.${name}`)
  const toolsKey = lookup.get('remote:desktopTools') === undefined ? 'remote.desktopTools' : 'remote:desktopTools'
  const section = ctx.inject([toolsKey] as never, (inner: Context) => {
    const tools = (): DesktopToolsRemote => inner.remote.desktopTools
    const services: DesktopToolsSettingsServices = {
      widgetSnapshot: refresh => tools().widgetSnapshot(refresh),
      snapshot: () => tools().snapshot(), update: config => tools().update(config),
      restart: () => tools().restart(), avatar: () => tools().avatar(),
      setAvatar: (dataUrl, fileName) => tools().setAvatar(dataUrl, fileName),
      restoreAvatar: () => tools().restoreAvatar(), systemPermissions: () => tools().systemPermissions(),
      openSystemPermission: right => tools().openSystemPermission(right),
      installVision: () => tools().installVision(),
      openCapture: mode => tools().openCapture(mode),
      diagnose: () => tools().diagnose(),
      clearHistory: () => tools().clearHistory(),
      async modelCatalog() {
        // 与「模型」设置一致的模型目录：0.3.0 起在 models 命名空间，更早在 session；缺失时只影响模型下拉。
        type Catalog = () => Promise<RemoteResult<ModelCatalog>>
        const models = remoteService('models') as { catalog?: Catalog } | undefined
        const session = remoteService('session') as { modelCatalog?: Catalog } | undefined
        const result = await (models?.catalog?.() ?? session?.modelCatalog?.())
        if (result === undefined) return undefined
        return result.ok ? result.value : undefined
      },
    }
    inner.effect(() => inner.slots.inject('settings.section', () => inner.slots.register({
      name: 'settings.section', id: 'desktop-tools', order: 40, label: () => t('title'), locale: namespace,
      inject: () => ({ services }),
    }, DesktopToolsSettings)), 'desktop-tools: settings section')
  })
  try { await section } catch (error) { await section.dispose(); style.remove(); await unmount(); throw error }
  let disposed = false
  const dispose = async (): Promise<void> => {
    if (disposed) return
    disposed = true
    await section.dispose()
    style.remove()
    await unmount()
  }
  ctx.effect(() => dispose, 'desktop-tools: Client resources')
  return dispose
}
