import { lazy, Suspense, Component, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ConfirmProvider, Spinner, ToastProvider, Button } from './components/ui';
import { ConfigMissing, OfflineBanner } from './components/common';
import { isConfigured } from './lib/supabase';
import { AuthProvider } from './lib/auth';
import MenuPage from './pages/public/MenuPage';
import OrderPage from './pages/public/OrderPage';
import { MyOrdersPage, NotFoundPage, ReviewInfoPage } from './pages/public/SimplePages';

const CheckoutPage = lazy(() => import('./pages/public/CheckoutPage'));
const BoardPage = lazy(() => import('./pages/public/BoardPage'));
const AboutPage = lazy(() => import('./pages/public/AboutPage'));
const LoginPage = lazy(() => import('./pages/staff/LoginPage'));
const StaffRoutes = lazy(() => import('./pages/staff/StaffRoutes'));

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto max-w-lg p-6">
        <div className="card p-6">
          <h1 className="text-xl font-bold text-dark">Ops! A tela travou.</h1>
          <p className="mt-2 text-gray-700">Seus pedidos e o carrinho continuam salvos. Recarregue a página para continuar.</p>
          <Button className="mt-4" onClick={() => window.location.reload()}>Recarregar</Button>
        </div>
      </div>
    );
  }
}

export default function App() {
  if (!isConfigured) return <ConfigMissing />;
  return (
    <ErrorBoundary>
      <ToastProvider>
        <ConfirmProvider>
          <OfflineBanner />
          <Suspense fallback={<Spinner />}>
            <Routes>
              <Route path="/" element={<MenuPage />} />
              <Route path="/e/:slug" element={<MenuPage />} />
              <Route path="/e/:slug/finalizar" element={<CheckoutPage />} />
              <Route path="/pedido/:code" element={<OrderPage />} />
              <Route path="/meus-pedidos" element={<MyOrdersPage />} />
              <Route path="/avaliar" element={<ReviewInfoPage />} />
              <Route path="/painel" element={<BoardPage />} />
              <Route path="/painel/:slug" element={<BoardPage />} />
              <Route path="/sobre" element={<AboutPage />} />
              <Route path="/sobre/:slug" element={<AboutPage />} />
              <Route path="/login" element={<AuthProvider><LoginPage /></AuthProvider>} />
              <Route path="/equipe/*" element={<AuthProvider><StaffRoutes /></AuthProvider>} />
              <Route path="/admin" element={<Navigate to="/equipe" replace />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </ConfirmProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
