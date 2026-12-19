import { Routes, Route } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { CartProvider } from './context/CartContext'
import { WishlistProvider } from './context/WishlistContext'
import { TiendaConfigProvider } from './context/TiendaConfigContext'
import Layout from './components/layout/Layout'
import PuertaAutorizacion from './components/legal/PuertaAutorizacion'
import Home from './pages/Home'
import Catalogo from './pages/Catalogo'
import ProductoDetalle from './pages/ProductoDetalle'
import Checkout from './pages/Checkout'
import PedidoConfirmado from './pages/PedidoConfirmado'
import Login from './pages/Login'
import Registro from './pages/Registro'
import Cuenta from './pages/Cuenta'
import MisPedidos from './pages/MisPedidos'
import MiListaDeseos from './pages/MiListaDeseos'
import Politicas from './pages/Politicas'
import Mayoristas from './pages/Mayoristas'
import Buscar from './pages/Buscar'

function App() {
  return (
    <TiendaConfigProvider>
      <AuthProvider>
        <PuertaAutorizacion>
          <WishlistProvider>
            <CartProvider>
              <Routes>
                <Route element={<Layout />}>
                  <Route path="/" element={<Home />} />
                  <Route path="/catalogo/:slug" element={<Catalogo />} />
                  <Route path="/producto/:id" element={<ProductoDetalle />} />
                  <Route path="/checkout" element={<Checkout />} />
                  <Route path="/pedido-confirmado" element={<PedidoConfirmado />} />
                  <Route path="/login" element={<Login />} />
                  <Route path="/registro" element={<Registro />} />
                  <Route path="/cuenta" element={<Cuenta />} />
                  <Route path="/mis-pedidos" element={<MisPedidos />} />
                  <Route path="/mi-lista-deseos" element={<MiListaDeseos />} />
                  <Route path="/politicas" element={<Politicas />} />
                  <Route path="/mayoristas" element={<Mayoristas />} />
                  <Route path="/buscar" element={<Buscar />} />
                </Route>
              </Routes>
            </CartProvider>
          </WishlistProvider>
        </PuertaAutorizacion>
      </AuthProvider>
    </TiendaConfigProvider>
  )
}

export default App
