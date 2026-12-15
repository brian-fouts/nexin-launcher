import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import './index.css'
import { mountFps } from "./fpsMeter";
import { LAUNCHER_URL } from './game/protocol'
import { boot, bootRejoin, nav } from './game/rejoin'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

// a reload after the first state (the ticket is gone from the URL): one hop to the launcher's /rejoin/<id> (rejoin R5)
const next = bootRejoin(window.location.search, LAUNCHER_URL, sessionStorage, Date.now())
if (next.kind === 'hop') nav.replace(next.url)
else {
  boot.notice = next.kind === 'notice' ? next.text : ''
  mountFps(); // owner: every game shows its framerate at all times, its ping next to it
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </QueryClientProvider>
    </StrictMode>,
  )
}
