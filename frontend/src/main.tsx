import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { GamePage } from './app/GamePage'
import { StartPage } from './app/StartPage'
import { RulesPage } from './rules/RulesPage'
import { OpenSituation, TestPage } from './app/TestPage'
import './i18n'
import './settings'
import './theme/tokens.css'

const queryClient = new QueryClient()
const root = document.getElementById('root')

if (!root) {
  throw new Error('The page root is missing.')
}

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<StartPage />} />
          <Route path="/game/:id" element={<GamePage />} />
          <Route path="/rules" element={<RulesPage />} />
          <Route path="/test" element={<TestPage />} />
          <Route path="/test/:name" element={<OpenSituation />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
