import { supabase } from './supabase';

export class ApiError extends Error {
  code: string;
  network: boolean;
  constructor(message: string, code = 'ERRO', network = false) {
    super(message);
    this.code = code;
    this.network = network;
  }
}

const NETWORK_RE = /failed to fetch|networkerror|network request failed|load failed|fetch failed|timeout|aborted/i;

export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  const e = err as { message?: string; hint?: string | null; code?: string; details?: string };
  const msg = e?.message ?? String(err);
  if (NETWORK_RE.test(msg) || (e?.code === '' && !e?.hint)) {
    return new ApiError('Sem conexão com o servidor. Verifique a internet e tente novamente.', 'SEM_CONEXAO', true);
  }
  if (e?.hint && /^[A-Z_]+$/.test(e.hint)) return new ApiError(msg, e.hint);
  if (e?.code === '42501') return new ApiError('Você não tem permissão para esta ação.', 'ACESSO_NEGADO');
  if (e?.code === 'PGRST301' || e?.code === 'PGRST303') return new ApiError('Sua sessão expirou. Faça login novamente.', 'NAO_AUTENTICADO');
  if (e?.code === 'PGRST202') return new ApiError('O banco de dados não está atualizado (função não encontrada). Avise o administrador.', 'BANCO_DESATUALIZADO');
  if (e?.code === '23505') return new ApiError('Registro duplicado.', 'DUPLICADO');
  if (e?.code === '23514') return new ApiError('Valor inválido para este campo.', 'DADOS_INVALIDOS');
  return new ApiError(msg || 'Erro inesperado. Tente novamente.', e?.code || 'ERRO');
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Chama uma função RPC do banco. Só repete automaticamente em falha de rede
 * (e apenas quando a operação é segura para repetir: leituras ou chamadas com chave de idempotência).
 */
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}, opts: { retries?: number } = {}): Promise<T> {
  const retries = opts.retries ?? 0;
  let last: ApiError | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const { data, error } = await supabase.rpc(fn, args);
      if (error) throw error;
      return data as T;
    } catch (e) {
      last = toApiError(e);
      if (!last.network || attempt === retries) throw last;
      await sleep(Math.min(800 * 2 ** attempt, 5000));
    }
  }
  throw last ?? new ApiError('Erro inesperado.');
}
