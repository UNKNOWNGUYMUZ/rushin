import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/geologica/300.css'
import '@fontsource/montserrat/400.css'
import '@fontsource/montserrat/700.css'
import '@fontsource/unbounded/400.css'
import '@fontsource/unbounded/300.css'
import '@fontsource/unbounded/500.css'
import '@fontsource/unbounded/600.css'
import '@fontsource/unbounded/700.css'
import './index.css'
import App from './App.tsx'
import { loadRuntimeConfig } from './api'
import { initVkBridge, setVkInsets, subscribeToVkInsets } from './vk'

const vkAppId = import.meta.env.VITE_VK_APP_ID
if (vkAppId) {
  const appIdMeta = document.createElement('meta')
  appIdMeta.name = 'vk:app_id'
  appIdMeta.content = vkAppId
  document.head.appendChild(appIdMeta)
}

void initVkBridge().then((ready) => {
  if (ready) {
    subscribeToVkInsets(setVkInsets)
  }
})

async function bootstrap() {
  await loadRuntimeConfig()

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

void bootstrap()

