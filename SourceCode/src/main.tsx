import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './app/App'

if (import.meta.env.MODE === 'android') {
  void import('@capacitor/app').then(({ App: device }) => {
    void device.addListener('backButton', ({ canGoBack }) => {
      const modal = document.querySelectorAll<HTMLDialogElement>('dialog[open]')
      const dialog = modal.item(modal.length - 1)
      if (dialog) {
        if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close()
      } else if (!document.dispatchEvent(new Event('exitAppFullscreen', { cancelable: true }))) {
        return
      } else if (document.fullscreenElement) {
        void document.exitFullscreen()
      } else if (!document.dispatchEvent(new Event('pauseCampusPractice', { cancelable: true }))) {
        return
      } else if (canGoBack) {
        window.history.back()
      } else {
        void device.minimizeApp()
      }
    })
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
