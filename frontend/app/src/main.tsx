import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import AppLayout from './layout/AppLayout.tsx'
import ProdutoPage from './pages/Produto'
import VendedoresPage from './pages/Vendedores.tsx'
import EquipesPage from './pages/Equipes.tsx'
import ClientesPage from './pages/Clientes'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout />}> 
          <Route index element={<App />} />
          <Route path="produto" element={<ProdutoPage />} />
          <Route path="clientes" element={<ClientesPage />} />
          <Route path="vendedores" element={<VendedoresPage />} />
          <Route path="equipes" element={<EquipesPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
