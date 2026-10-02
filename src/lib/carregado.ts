/**
 * RÉGUA ÚNICA do "carregado" (decidida pela Logística em 02/10/2026):
 * cargas CONFIRMADAS na Programação de Carregamento (`confirmado_em` não nulo),
 * agrupadas pelo dia PROGRAMADO (`data`), tonelagem = soma dos itens
 * programados (`programacao_itens.tons`).
 *
 * Usada pelo Resumo, pelo painel do login e igual ao total do dia da
 * Programação. Não somar `ordens_diarias` em lugar nenhum pra esse número:
 * ajustes e exclusões nas Ordens do Dia fazem divergir (foi o bug de 25/09).
 */
export interface DiaCarregado { tons: number; cargas: number }

// Aceita qualquer cliente Supabase (tipado do app, service role, server) — só usa .from().
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DB = { from: (tabela: string) => any }

export async function carregadoPorDia(supabase: DB, inicio: string, fim: string): Promise<Record<string, DiaCarregado>> {
  const { data, error } = await supabase
    .from('programacao_carregamento')
    .select('data, itens:programacao_itens(tons)')
    .not('confirmado_em', 'is', null)
    .gte('data', inicio)
    .lte('data', fim)
  if (error) throw error

  const dias: Record<string, DiaCarregado> = {}
  for (const c of (data ?? []) as { data: string; itens: { tons: number | null }[] | null }[]) {
    const tons = (c.itens ?? []).reduce((s, i) => s + (Number(i.tons) || 0), 0)
    const atual = dias[c.data] ?? { tons: 0, cargas: 0 }
    dias[c.data] = { tons: atual.tons + tons, cargas: atual.cargas + 1 }
  }
  return dias
}

/** Dia da primeira carga confirmada (limite inferior do seletor de mês do Resumo). */
export async function primeiraDataCarregada(supabase: DB): Promise<string | null> {
  const { data } = await supabase
    .from('programacao_carregamento')
    .select('data')
    .not('confirmado_em', 'is', null)
    .order('data', { ascending: true })
    .limit(1)
    .maybeSingle()
  return (data?.data as string | undefined) ?? null
}
