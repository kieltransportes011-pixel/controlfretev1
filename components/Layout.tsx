import React from 'react';
import { ViewState } from '../types';
import { useNavigate, useLocation } from 'react-router-dom';
import { brandLogo } from '../utils/christmasLogo';

interface LayoutProps {
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const path = location.pathname;

  // Telas que não devem exibir o menu inferior
  const hideNavPaths = ['/add-freight', '/add-expense', '/goals', '/payment', '/calculator', '/digitalizar'];
  const shouldShowNav = !hideNavPaths.includes(path);

  const getIsActive = (targetPath: string) => {
    if (targetPath === '/' && path === '/') return true;
    if (targetPath !== '/' && path.startsWith(targetPath)) return true;
    return false;
  };

  return (
    <div className="min-h-screen bg-base-bg dark:bg-slate-900 text-base-text dark:text-slate-100 font-sans w-full max-w-screen-xl mx-auto relative shadow-2xl transition-colors duration-200">
      <header className="sticky top-0 z-30 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-b border-slate-100 dark:border-slate-800 px-4 py-3 flex items-center justify-center gap-2.5 transition-colors duration-200" data-testid="topo-logo">
        <img
          src={brandLogo('/logo-symbol.png')}
          alt=""
          className="h-8 w-auto object-contain dark:brightness-110"
        />
        <span className="text-xl font-black tracking-tight text-blue-900 dark:text-white">
          Control <span className="text-blue-600 dark:text-blue-400">Frete</span>
        </span>
      </header>

      <main className="p-4 min-h-screen w-full">
        {children}
      </main>

      {/* Bottom Navigation */}
      {shouldShowNav && (
        <nav className="fixed bottom-0 left-0 right-0 glass border-t px-2 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] flex justify-between items-center z-40 w-full max-w-screen-xl mx-auto transition-colors duration-200">
          {[
            { to: '/', icon: '/assets/nav-icons/icon-inicio.webp', label: 'Início' },
            { to: '/receivables', icon: '/assets/nav-icons/icon-contas.webp', label: 'Contas' },
            { to: '/history', icon: '/assets/nav-icons/icon-historico.webp', label: 'Histórico' },
            { to: '/settings', icon: '/assets/nav-icons/icon-ajustes.webp', label: 'Ajustes' },
          ].map(({ to, icon, label }) => {
            const active = getIsActive(to);
            return (
              <button
                key={to}
                onClick={() => navigate(to)}
                className="relative flex flex-col items-center gap-1 flex-1 py-1 group"
              >
                {active && (
                  <span className="absolute -top-2.5 h-1 w-6 rounded-full bg-brand dark:bg-brand-400" />
                )}
                <img
                  src={icon}
                  alt=""
                  className={`w-6 h-6 rounded-md transition-all ${active ? 'scale-110' : 'opacity-60 group-hover:opacity-90'}`}
                />
                <span className={`text-[9px] font-roboto font-medium uppercase tracking-wider transition-colors ${active ? 'text-brand dark:text-brand-400' : 'text-slate-400'}`}>
                  {label}
                </span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
};