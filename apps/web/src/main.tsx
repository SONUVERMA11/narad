import './install' // first: the browser's install offer fires once, early
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

// A new build's service worker takes over as soon as it is installed; reload once so this tab runs that build too.
// (Without this a page kept running the old code until its second refresh.)
if ('serviceWorker' in navigator) {
  let had = !!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (had) location.reload()
    had = true
  })
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
