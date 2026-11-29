/**
 * Application entry module. Teaching focus: how this file connects one project boundary to the next.
 * File: src/main.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { createApp } from 'vue'
import App from './ui/App.vue'
import './ui/global.css'
import { saves } from './data/save/runtime'

window.addEventListener('beforeunload', (event) => {
  if (saves.status.unsaved || saves.status.pending > 0) {
    event.preventDefault()
    event.returnValue = ''
  }
})

createApp(App).mount('#app')
