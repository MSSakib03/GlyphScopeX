import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-500.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import '@fontsource/ibm-plex-sans/latin-700.css'
import './index.css'
import App from './App.jsx'
import { startModels } from './fontlab/models.js'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { startWriters } from './desktop/writers.js'
import { startPwa } from './pwa.js'
import { offerUpdate, offlineReady } from './pwaToasts.jsx'

startModels()
startWriters()
startPwa({ onReady: offlineReady, onUpdate: offerUpdate })

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
