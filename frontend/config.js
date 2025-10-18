// Edite estes valores antes de usar em produção.
// NUNCA commite chaves reais em repositórios públicos.
window.SUPABASE_CONFIG = {
  // Ex.: 'https://your-project-id.supabase.co'
  url: 'https://zxyjllqwofnugvokwwiq.supabase.co',
  // Ex.: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inp4eWpsbHF3b2ZudWd2b2t3d2lxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTU2NTM4ODEsImV4cCI6MjA3MTIyOTg4MX0.ETvfWuG2EecBL6E-3L5bURxIpmzMYBfwMIifHVyX7RA',
};

// Campos adicionais opcionais para ajustes futuros
window.APP_OPTIONS = {
  defaultPageSize: 50,
  tables: {
    pedidos: 'pedidos',
    clientes: 'clientes',
    vendedores: 'vendedores',
    pedido_itens: 'pedido_itens',
  }
};