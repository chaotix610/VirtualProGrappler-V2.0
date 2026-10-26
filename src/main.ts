import { createApp } from 'vue'
import App from './ui/App.vue'
import { saves } from './data/save/runtime'

window.addEventListener('beforeunload', (event) => {
  if (saves.status.unsaved || saves.status.pending > 0) {
    event.preventDefault()
    event.returnValue = ''
  }
})

createApp(App).mount('#app')
