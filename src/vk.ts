import bridge from '@vkontakte/vk-bridge'

type VkInsets = {
  top: number
  bottom: number
  left: number
  right: number
}

let bridgeReady: Promise<boolean> | null = null

export type VkLaunchParams = {
  appId: string | null
  userId: string | null
  accessToken: string | null
  sign: string | null
  platform: string | null
  isMobile: boolean
}

export function getVkLaunchParams(): VkLaunchParams {
  const parameters = new URLSearchParams(window.location.search)
  const platform = parameters.get('vk_platform')
  return {
    appId: parameters.get('vk_app_id'),
    userId: parameters.get('vk_user_id'),
    accessToken: parameters.get('vk_access_token'),
    sign: parameters.get('vk_sign'),
    platform,
    isMobile: platform !== null || /Android|iPhone|iPad/i.test(navigator.userAgent),
  }
}

export function isVkMiniApp() {
  const parameters = getVkLaunchParams()
  const appId = import.meta.env.VITE_VK_APP_ID
  return (
    parameters.accessToken !== null ||
    parameters.appId !== null ||
    parameters.userId !== null ||
    (appId === '54817117' && window.location.hostname === 'ruseen.ru' && window.self !== window.top) ||
    window.location.hash.includes('vk_')
  )
}

export async function initVkBridge(): Promise<boolean> {
  if (!isVkMiniApp()) return false
  if (!bridgeReady) {
    bridgeReady = bridge
      .send('VKWebAppInit', {})
      .then(() => true)
      .catch((error) => {
        console.error('VK Bridge initialization failed.', error)
        return false
      })
  }
  return bridgeReady
}

export type VkUser = {
  id: number
  firstName: string
  lastName: string
  photo200?: string
}

export async function getVkUserInfo(): Promise<VkUser | null> {
  if (!isVkMiniApp()) return null
  try {
    const user = await bridge.send('VKWebAppGetUserInfo', {})
    return {
      id: user.id,
      firstName: user.first_name,
      lastName: user.last_name,
      photo200: user.photo_200,
    }
  } catch (error) {
    console.error('VK user info request failed.', error)
    return null
  }
}

export async function setVkInsets(insets: VkInsets) {
  document.documentElement.style.setProperty('--vk-safe-top', `${insets.top}px`)
  document.documentElement.style.setProperty('--vk-safe-bottom', `${insets.bottom}px`)
  document.documentElement.style.setProperty('--vk-safe-left', `${insets.left}px`)
  document.documentElement.style.setProperty('--vk-safe-right', `${insets.right}px`)
}

export function subscribeToVkInsets(callback: (insets: VkInsets) => void) {
  bridge.subscribe((event) => {
    if (event.detail.type !== 'VKWebAppUpdateInsets') return
    const insets = event.detail.data as Partial<VkInsets>
    callback({
      top: Number(insets.top || 0),
      bottom: Number(insets.bottom || 0),
      left: Number(insets.left || 0),
      right: Number(insets.right || 0),
    })
  })
}

export async function vkHaptic(type: 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error' = 'light') {
  if (!isVkMiniApp()) return
  await bridge.send('VKWebAppTapticImpactOccurred', {
    style: type === 'success' || type === 'warning' || type === 'error' ? 'light' : type,
  }).catch(() => undefined)
}

export async function openVkLink(url: string) {
  if (!isVkMiniApp()) {
    window.open(url, '_blank', 'noopener,noreferrer')
    return
  }
  await bridge.send('VKWebAppOpenLink' as never, { url } as never).catch(() => {
    window.open(url, '_blank', 'noopener,noreferrer')
  })
}

export async function shareVkText(text: string) {
  if (!isVkMiniApp()) {
    if (navigator.share) {
      await navigator.share({ title: 'Русин', text }).catch(() => undefined)
      return
    }
    await navigator.clipboard?.writeText(text).catch(() => undefined)
    return
  }
  await bridge.send('VKWebAppShare', { link: `${window.location.href}` }).catch(() => undefined)
}

