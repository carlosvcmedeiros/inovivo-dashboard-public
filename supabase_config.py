import os
from supabase import create_client, Client
from dotenv import load_dotenv

# Carrega as variáveis de ambiente
load_dotenv('.env.local')

# Configurações do Supabase
SUPABASE_URL = os.getenv('SUPABASE_URL')
SUPABASE_KEY = os.getenv('SUPABASE_ANON_KEY')

def get_supabase_client() -> Client:
    """
    Cria e retorna um cliente Supabase configurado.
    """
    if not SUPABASE_URL or not SUPABASE_KEY:
        raise ValueError("SUPABASE_URL e SUPABASE_ANON_KEY devem estar definidas no arquivo .env.local")
    
    supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)
    return supabase

def test_connection():
    """
    Testa a conexão com o Supabase.
    """
    try:
        supabase = get_supabase_client()
        # Testa a conexão fazendo uma requisição simples
        response = supabase.auth.get_session()
        print("✅ Conexão com Supabase estabelecida com sucesso!")
        print(f"📊 URL do projeto: {SUPABASE_URL}")
        return True
    except Exception as e:
        print(f"❌ Erro ao conectar com Supabase: {e}")
        return False

if __name__ == "__main__":
    test_connection()