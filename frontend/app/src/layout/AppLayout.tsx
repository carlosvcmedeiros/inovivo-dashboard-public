import { Outlet, NavLink } from 'react-router-dom';
import { useEffect } from 'react';

export default function AppLayout() {
  const linkBase = 'inline-flex items-center gap-2 px-1.5 py-0.5 rounded-full leading-tight text-xs md:text-sm transition-colors';
  const active = 'outline outline-2 outline-white/50 border border-white/40 bg-[hsl(var(--card)/0.70)] backdrop-blur-xl ring-1 ring-white/40 shadow-xl shadow-black/20 text-foreground';
  const inactive = 'border border-transparent text-muted-foreground hover:border-white/30 hover:bg-white/40 hover:backdrop-blur-xl';

  useEffect(() => {
    const root = document.body;
    const handle = (e: PointerEvent) => {
      root.style.setProperty('--spotlight-x', `${e.clientX}px`);
      root.style.setProperty('--spotlight-y', `${e.clientY}px`);
    };
    window.addEventListener('pointermove', handle, { passive: true });
    return () => window.removeEventListener('pointermove', handle);
  }, []);

  return (
    <div className="min-h-screen flex flex-col">
      {/* Conteúdo principal com menu rolando junto */}
      <main className="max-w-6xl mx-auto p-4 flex-1 flex flex-col">
        {/* Logo no canto superior esquerdo */}
            <div className="flex items-center mb-2">
              <img
                src="/inovivo-logo.png"
                alt="Inovivo"
                className="h-[46px] md:h-[61px] select-none drop-shadow-sm"
                loading="eager"
                decoding="async"
              />
            </div>
        {/* Menu superior flutuante com glassmorphism, dentro do main para rolar junto */}
        <div
          className="glass-card z-20 w-fit mx-auto mt-2 mb-3 rounded-2xl px-2 py-1"
        >
          <div className="flex items-center justify-center">
            <nav className="flex items-center gap-2">
              <NavLink to="/" end className={({ isActive }) => `${linkBase} ${isActive ? active : inactive}`}>
                <span>Geral</span>
              </NavLink>
              <NavLink to="/produto" className={({ isActive }) => `${linkBase} ${isActive ? active : inactive}`}>
                <span>Produto</span>
              </NavLink>
              <NavLink to="/clientes" className={({ isActive }) => `${linkBase} ${isActive ? active : inactive}`}>
                <span>Clientes</span>
              </NavLink>
              <NavLink to="/vendedores" className={({ isActive }) => `${linkBase} ${isActive ? active : inactive}`}>
                <span>Vendedores</span>
              </NavLink>
              <NavLink to="/equipes" className={({ isActive }) => `${linkBase} ${isActive ? active : inactive}`}>
                <span>Equipes</span>
              </NavLink>
            </nav>
          </div>
        </div>
        <Outlet />
        {/* Rodapé padrão fixado ao fundo da página */}
        <footer className="mt-auto pt-8">
          <div className="flex items-center justify-center gap-2 text-xs md:text-sm text-muted-foreground">
            <span>Desenvolvido e mantido por:</span>
            <img
              src="/LOGO_GOLDEN_RATIO_SEM_FUNDO_PRETO.png"
              alt="Inovivo"
              className="h-5 md:h-6 align-middle select-none drop-shadow-sm"
              loading="eager"
              decoding="async"
            />
          </div>
        </footer>
      </main>
    </div>
  );
}