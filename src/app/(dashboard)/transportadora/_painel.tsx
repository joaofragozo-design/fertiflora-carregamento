'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, X, Truck, Clock, CheckCircle2, Send, AlertTriangle, Pencil, Trash2, Users, ClipboardList } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { ProgramacaoService } from '@/services/programacao.service'
import { TransportadorasService } from '@/services/transportadoras.service'
import type { Programacao } from '@/types/programacao'
import type { Transportadora, Motorista } from '@/types/transportadora'
import { VALIDADE_LIBERACAO_HORAS } from '@/types/transportadora'
import { EMBALAGEM_LABEL, mascararNomeFormula } from '@/types/formula'
import { regrasFabrica, LOCALIZACAO_FABRICA_URL } from '@/lib/whatsapp'
import { cn } from '@/lib/utils/cn'
import { formatPlacaCompleta } from '@/lib/utils/format'
import { PageTitle } from '@/components/ui/page-header'

interface PainelTransportadoraProps {
  transportadora:      Transportadora
  initialAgendamentos: Programacao[]
  initialMotoristas:   Motorista[]
}

const POLL_MS = 30_000

interface FormMotoristaState {
  nome:         string
  whatsapp:     string
  cpf:          string
  rg:           string
  cnh:          string
  placa_cavalo: string
  placa_1:      string
  placa_2:      string
  placa_3:      string
  placa_4:      string
}

const FORM_MOTORISTA_VAZIO: FormMotoristaState = {
  nome: '', whatsapp: '', cpf: '', rg: '', cnh: '',
  placa_cavalo: '', placa_1: '', placa_2: '', placa_3: '', placa_4: '',
}

function fmtData(iso: string): string {
  return new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })
}

/** Painel da transportadora: vê os carregamentos endereçados a ela, cadastra
 *  motorista (WhatsApp obrigatório) e envia a solicitação pra Fertiflora liberar. */
export function PainelTransportadora({ transportadora, initialAgendamentos, initialMotoristas }: PainelTransportadoraProps) {
  const [agendamentos, setAgendamentos] = useState(initialAgendamentos)
  const [motoristas, setMotoristas] = useState(initialMotoristas)
  const [motoristaSel, setMotoristaSel] = useState<Record<string, string>>({}) // agendamento.id → motorista.id
  const [enviandoId, setEnviandoId] = useState<string | null>(null)
  const [formMotorista, setFormMotorista] = useState<FormMotoristaState | null>(null)
  const [editandoMotoristaId, setEditandoMotoristaId] = useState<string | null>(null)
  const [salvandoMotorista, setSalvandoMotorista] = useState(false)
  const [excluindoMotoristaId, setExcluindoMotoristaId] = useState<string | null>(null)

  const progSvc = useRef(new ProgramacaoService(createClient())).current
  const transpSvc = useRef(new TransportadorasService(createClient())).current

  // A tela fica aberta na transportadora — atualiza sozinha quando a
  // Fertiflora envia um agendamento novo ou libera uma solicitação.
  useEffect(() => {
    const refetch = async () => {
      try {
        setAgendamentos(await progSvc.getDaTransportadora(transportadora.id))
      } catch { /* silencioso — o polling tenta de novo */ }
    }
    const onVisibility = () => { if (document.visibilityState === 'visible') refetch() }
    document.addEventListener('visibilitychange', onVisibility)
    const timer = setInterval(refetch, POLL_MS)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      clearInterval(timer)
    }
  }, [progSvc, transportadora.id])

  const pendentes = useMemo(() => agendamentos.filter((a) => a.solicitacao_status === 'ENVIADO_TRANSPORTADORA'), [agendamentos])
  const aguardando = useMemo(() => agendamentos.filter((a) => a.solicitacao_status === 'SOLICITADO'), [agendamentos])
  const liberados = useMemo(() => agendamentos.filter((a) => a.solicitacao_status === 'LIBERADO'), [agendamentos])

  function abrirNovoMotorista() {
    setEditandoMotoristaId(null)
    setFormMotorista({ ...FORM_MOTORISTA_VAZIO })
  }

  function abrirEdicaoMotorista(m: Motorista) {
    setEditandoMotoristaId(m.id)
    setFormMotorista({
      nome: m.nome,
      whatsapp: m.whatsapp,
      cpf: m.cpf,
      rg: m.rg,
      cnh: m.cnh,
      placa_cavalo: m.placa_cavalo,
      placa_1: m.placa_1,
      placa_2: m.placa_2 ?? '',
      placa_3: m.placa_3 ?? '',
      placa_4: m.placa_4 ?? '',
    })
  }

  async function salvarMotorista() {
    if (!formMotorista) return
    setSalvandoMotorista(true)
    try {
      const dados = {
        nome: formMotorista.nome,
        whatsapp: formMotorista.whatsapp,
        cpf: formMotorista.cpf,
        rg: formMotorista.rg,
        cnh: formMotorista.cnh,
        placa_cavalo: formMotorista.placa_cavalo,
        placa_1: formMotorista.placa_1,
        placa_2: formMotorista.placa_2,
        placa_3: formMotorista.placa_3,
        placa_4: formMotorista.placa_4,
      }
      const salvo = editandoMotoristaId
        ? await transpSvc.atualizarMotorista(editandoMotoristaId, dados)
        : await transpSvc.criarMotorista({ transportadora_id: transportadora.id, ...dados })

      setMotoristas((prev) =>
        (editandoMotoristaId ? prev.map((m) => (m.id === salvo.id ? salvo : m)) : [...prev, salvo])
          .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
      )
      setFormMotorista(null)
      setEditandoMotoristaId(null)
      toast.success(editandoMotoristaId ? `Motorista ${salvo.nome} atualizado.` : `Motorista ${salvo.nome} cadastrado.`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao salvar motorista.')
    } finally {
      setSalvandoMotorista(false)
    }
  }

  async function excluirMotorista(m: Motorista) {
    if (!window.confirm(`Excluir o motorista ${m.nome}? Essa ação não pode ser desfeita.`)) return
    setExcluindoMotoristaId(m.id)
    try {
      await transpSvc.excluirMotorista(m.id)
      setMotoristas((prev) => prev.filter((x) => x.id !== m.id))
      toast.success('Motorista excluído.')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao excluir motorista.')
    } finally {
      setExcluindoMotoristaId(null)
    }
  }

  async function enviarSolicitacao(ag: Programacao) {
    const motoristaId = motoristaSel[ag.id]
    if (!motoristaId) {
      toast.error('Selecione o motorista antes de enviar.')
      return
    }
    setEnviandoId(ag.id)
    try {
      const upd = await progSvc.enviarSolicitacao(ag.id, motoristaId)
      setAgendamentos((prev) => prev.map((a) => (a.id === upd.id ? upd : a)))
      // Carga já confirmada pela Fertiflora: o banco libera na hora e gera a ordem (migration 074).
      if (upd.solicitacao_status === 'LIBERADO') {
        toast.success(`Carga liberada — ordem nº ${String(upd.numero_ordem ?? '').padStart(6, '0')} gerada.`)
      } else {
        toast.success('Solicitação enviada — aguarde a liberação da Fertiflora.')
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao enviar solicitação.')
    } finally {
      setEnviandoId(null)
    }
  }

  function CardItens({ ag }: { ag: Programacao }) {
    const total = (ag.itens ?? []).reduce((s, it) => s + (it.tons ?? 0), 0)
    return (
      <div className="flex flex-col gap-0.5 mt-1.5">
        {(ag.itens ?? []).map((item) => (
          <p key={item.id} className="text-xs text-industrial-600">
            {item.quantidade} {EMBALAGEM_LABEL[item.embalagem]}
            {item.formula?.nome && <> — Fórmula <span className="font-mono font-semibold text-industrial-800">{mascararNomeFormula(item.formula.nome)}</span></>}
            <span className="text-industrial-500"> · {(item.tons ?? 0).toFixed(2)} ton</span>
          </p>
        ))}
        <p className="text-xs font-bold text-brand-300 mt-0.5">Total: {total.toFixed(2)} ton</p>
      </div>
    )
  }

  const temSacaria = (ag: Programacao) => (ag.itens ?? []).some((it) => it.embalagem === 'SACOS')

  /** Observação lançada pela Fertiflora no agendamento (nº do pedido, referência da entrega etc.).
   *  É o dado que a transportadora usa pra identificar a carga ao fazer o agendamento dela —
   *  por isso aparece em destaque em todos os estágios do card. */
  function CardObservacao({ ag }: { ag: Programacao }) {
    const texto = (ag.observacao ?? '').trim()
    if (!texto) return null
    return (
      <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2">
        <ClipboardList className="mt-0.5 size-4 shrink-0 text-amber-300" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-wide text-amber-300">Observação / nº do pedido</p>
          <p className="break-words text-sm font-semibold text-industrial-900">{texto}</p>
        </div>
      </div>
    )
  }


  return (
    <div className="flex flex-col gap-5 max-w-4xl">
      <div>
        <PageTitle className="flex items-center gap-2">
          <Truck className="size-5 text-brand-600" /> {transportadora.nome}
        </PageTitle>
        <p className="text-xs text-industrial-600 mt-1">
          Carregamentos enviados pela Fertiflora. Selecione o motorista, envie a solicitação e aguarde a liberação.
        </p>
      </div>

      {/* Regras da fábrica — mesmo texto enviado por WhatsApp na liberação (regrasFabrica em @/lib/whatsapp),
       *  pra nunca ficar dessincronizado do que o motorista recebe. */}
      <div className="rounded-xl border border-amber-500 bg-amber-500/15 p-4">
        <p className="flex items-center gap-1.5 text-sm font-bold text-amber-200 mb-1.5">
          <AlertTriangle className="size-4" /> Orientações da fábrica
        </p>
        <ul className="text-xs text-amber-200 flex flex-col gap-0.5 list-none">
          {regrasFabrica(true).map((r, i) => <li key={i}>{r}</li>)}
        </ul>
        <p className="text-xs text-amber-200 mt-1.5">
          📍 <a href={LOCALIZACAO_FABRICA_URL} target="_blank" rel="noopener noreferrer" className="underline">Localização da fábrica</a>
        </p>
      </div>

      {/* MOTORISTAS CADASTRADOS — gerenciar a frota independente de ter agendamento pendente */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-display text-sm font-bold uppercase tracking-wide text-industrial-700 flex items-center gap-1.5">
            <Users className="size-4 text-brand-600" /> Meus motoristas · {motoristas.length}
          </h2>
          <button
            type="button"
            onClick={abrirNovoMotorista}
            className="flex items-center gap-1 rounded-lg border border-industrial-400 px-3 py-1.5 text-xs font-medium text-industrial-700 hover:border-brand-500 hover:text-brand-300 transition-colors"
          >
            <Plus className="size-3.5" /> Novo motorista
          </button>
        </div>
        {motoristas.length === 0 ? (
          <p className="text-sm text-industrial-500 py-3">Nenhum motorista cadastrado ainda.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {motoristas.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-3 flex-wrap rounded-xl border border-industrial-300 bg-industrial-100 px-4 py-2.5">
                <div className="min-w-0">
                  <p className="font-semibold text-industrial-900">{m.nome}</p>
                  <p className="text-xs text-industrial-600 font-mono">{m.whatsapp} · {formatPlacaCompleta(m)}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => abrirEdicaoMotorista(m)}
                    title="Editar motorista" aria-label="Editar motorista"
                    className="flex items-center justify-center rounded-lg border border-industrial-400 text-industrial-600 hover:border-brand-500 hover:text-brand-300 p-2 transition-colors"
                  >
                    <Pencil className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => excluirMotorista(m)}
                    disabled={excluindoMotoristaId === m.id}
                    title="Excluir motorista" aria-label="Excluir motorista"
                    className="flex items-center justify-center rounded-lg border border-industrial-400 text-industrial-600 hover:border-red-500 hover:text-red-400 p-2 transition-colors disabled:opacity-50"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* PENDENTES — precisa escolher motorista e enviar */}
      {pendentes.length > 0 && (
        <div>
          <h2 className="font-display text-sm font-bold uppercase tracking-wide text-industrial-700 mb-2">
            Aguardando você · {pendentes.length}
          </h2>
          <div className="flex flex-col gap-2">
            {pendentes.map((ag) => (
              <div key={ag.id} className="rounded-xl border-2 border-brand-500 bg-brand-500/10 p-4">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <p className="font-bold text-industrial-900">{ag.cliente || 'Cliente a definir'}</p>
                    <p className="text-xs text-industrial-500 capitalize">{fmtData(ag.data)}</p>
                  </div>
                  {temSacaria(ag) && (
                    <span className="rounded-full bg-amber-500 text-white text-[11px] font-bold px-2.5 py-1">
                      SACARIA — apresentar até 10h
                    </span>
                  )}
                </div>
                <CardItens ag={ag} />
                <CardObservacao ag={ag} />

                <div className="flex items-end gap-2 mt-3 flex-wrap">
                  <label className="text-xs font-medium text-industrial-600 flex-1 min-w-[200px]">Motorista
                    <select
                      value={motoristaSel[ag.id] ?? ''}
                      onChange={(e) => setMotoristaSel((prev) => ({ ...prev, [ag.id]: e.target.value }))}
                      className="mt-1 w-full bg-industrial-50 border border-industrial-400 rounded-lg px-3 py-2 text-base md:text-sm text-industrial-900 focus:outline-none focus:border-brand-500"
                    >
                      <option value="">Selecionar motorista…</option>
                      {motoristas.map((m) => (
                        <option key={m.id} value={m.id}>{m.nome} — {formatPlacaCompleta(m)} — {m.whatsapp}</option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={abrirNovoMotorista}
                    className="flex items-center gap-1 rounded-lg border border-industrial-400 px-3 py-2 text-xs font-medium text-industrial-700 hover:border-brand-500 hover:text-brand-300 transition-colors"
                  >
                    <Plus className="size-3.5" /> Novo motorista
                  </button>
                  <button
                    type="button"
                    onClick={() => enviarSolicitacao(ag)}
                    disabled={enviandoId === ag.id || !motoristaSel[ag.id]}
                    className="flex items-center gap-1.5 rounded-lg bg-brand-700 hover:bg-brand-600 text-white px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-50"
                  >
                    <Send className="size-4" /> {enviandoId === ag.id ? 'Enviando…' : 'Enviar solicitação'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* AGUARDANDO LIBERAÇÃO */}
      {aguardando.length > 0 && (
        <div>
          <h2 className="font-display text-sm font-bold uppercase tracking-wide text-industrial-700 mb-2">
            Aguardando liberação da Fertiflora · {aguardando.length}
          </h2>
          <div className="flex flex-col gap-2">
            {aguardando.map((ag) => (
              <div key={ag.id} className="rounded-xl border border-industrial-300 bg-industrial-100 p-4">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <p className="font-bold text-industrial-900">{ag.cliente || 'Cliente a definir'}</p>
                    <p className="text-xs text-industrial-500 capitalize">{fmtData(ag.data)} · Motorista: {ag.motorista?.nome ?? '—'} {ag.motorista && formatPlacaCompleta(ag.motorista) && `(${formatPlacaCompleta(ag.motorista)})`}</p>
                  </div>
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-400">
                    <Clock className="size-3.5" /> Solicitação enviada
                  </span>
                </div>
                <CardItens ag={ag} />
                <CardObservacao ag={ag} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* LIBERADOS */}
      {liberados.length > 0 && (
        <div>
          <h2 className="font-display text-sm font-bold uppercase tracking-wide text-industrial-700 mb-2">
            Liberados · {liberados.length}
          </h2>
          <div className="flex flex-col gap-2">
            {liberados.map((ag) => {
              const validade = ag.liberado_em
                ? new Date(new Date(ag.liberado_em).getTime() + VALIDADE_LIBERACAO_HORAS * 3_600_000)
                : null
              const expirado = validade != null && validade.getTime() < Date.now()
              return (
                <div
                  key={ag.id}
                  className={cn(
                    'rounded-xl border p-4',
                    expirado ? 'border-industrial-300 bg-industrial-100 opacity-70' : 'border-brand-500 bg-brand-500/15',
                  )}
                >
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div>
                      <p className="font-bold text-industrial-900">{ag.cliente || 'Cliente a definir'}</p>
                      <p className="text-xs text-industrial-500 capitalize">
                        {fmtData(ag.data)} · Motorista: {ag.motorista?.nome ?? '—'} {ag.motorista && formatPlacaCompleta(ag.motorista) && `— ${formatPlacaCompleta(ag.motorista)}`} ({ag.motorista?.whatsapp ?? '—'})
                      </p>
                    </div>
                    <div className="text-right">
                      <span className={cn('flex items-center gap-1.5 text-xs font-bold', expirado ? 'text-industrial-500' : 'text-brand-300')}>
                        <CheckCircle2 className="size-4" />
                        {expirado ? 'Liberação expirada' : `Liberado ${ag.liberado_em ? new Date(ag.liberado_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}`}
                      </span>
                      {validade && !expirado && (
                        <p className="text-[11px] text-industrial-500 mt-0.5">
                          Válido até {validade.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                        </p>
                      )}
                    </div>
                  </div>
                  <CardItens ag={ag} />
                  <CardObservacao ag={ag} />
                  {temSacaria(ag) && !expirado && (
                    <p className="text-[11px] font-bold text-amber-300 mt-1.5">⚠ Carga em sacaria: apresentar-se até as 10h da manhã.</p>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {agendamentos.length === 0 && (
        <p className="text-sm text-industrial-500 text-center py-16">Nenhum carregamento enviado pra você ainda.</p>
      )}

      {/* Modal novo/editar motorista */}
      {formMotorista && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto" onClick={() => { setFormMotorista(null); setEditandoMotoristaId(null) }}>
          <div className="w-full max-w-md rounded-xl bg-industrial-100 border border-industrial-300 p-5 flex flex-col gap-3 my-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-industrial-900">{editandoMotoristaId ? 'Editar motorista' : 'Novo motorista'}</h2>
              <button type="button" onClick={() => { setFormMotorista(null); setEditandoMotoristaId(null) }} aria-label="Fechar" className="text-industrial-600 hover:text-industrial-900"><X className="size-5" aria-hidden="true" /></button>
            </div>

            <label className="text-xs font-medium text-industrial-600">Nome do motorista
              <input
                autoFocus
                value={formMotorista.nome}
                onChange={(e) => setFormMotorista({ ...formMotorista, nome: e.target.value })}
                placeholder="ex.: José da Silva"
                className="mt-1 w-full bg-industrial-50 border border-industrial-400 rounded-lg px-3 py-2 text-base md:text-sm text-industrial-900 placeholder-industrial-500 focus:outline-none focus:border-brand-500"
              />
            </label>
            <label className="text-xs font-medium text-industrial-600">WhatsApp com DDD (obrigatório — recebe o aviso de liberação)
              <input
                value={formMotorista.whatsapp}
                onChange={(e) => setFormMotorista({ ...formMotorista, whatsapp: e.target.value })}
                placeholder="ex.: (45) 99999-9999"
                className="mt-1 w-full bg-industrial-50 border border-industrial-400 rounded-lg px-3 py-2 text-base md:text-sm font-mono text-industrial-900 placeholder-industrial-500 focus:outline-none focus:border-brand-500"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-medium text-industrial-600">CPF
                <input
                  value={formMotorista.cpf}
                  onChange={(e) => setFormMotorista({ ...formMotorista, cpf: e.target.value })}
                  placeholder="000.000.000-00"
                  className="mt-1 w-full bg-industrial-50 border border-industrial-400 rounded-lg px-3 py-2 text-base md:text-sm font-mono text-industrial-900 placeholder-industrial-500 focus:outline-none focus:border-brand-500"
                />
              </label>
              <label className="text-xs font-medium text-industrial-600">RG
                <input
                  value={formMotorista.rg}
                  onChange={(e) => setFormMotorista({ ...formMotorista, rg: e.target.value })}
                  className="mt-1 w-full bg-industrial-50 border border-industrial-400 rounded-lg px-3 py-2 text-base md:text-sm font-mono text-industrial-900 focus:outline-none focus:border-brand-500"
                />
              </label>
            </div>

            <label className="text-xs font-medium text-industrial-600">Número da CNH
              <input
                value={formMotorista.cnh}
                onChange={(e) => setFormMotorista({ ...formMotorista, cnh: e.target.value })}
                className="mt-1 w-full bg-industrial-50 border border-industrial-400 rounded-lg px-3 py-2 text-base md:text-sm font-mono text-industrial-900 focus:outline-none focus:border-brand-500"
              />
            </label>

            <div className="border-t border-industrial-300 pt-3 mt-1">
              <p className="text-xs font-semibold text-industrial-700 mb-2">Placas do veículo</p>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs font-medium text-industrial-600">Placa cavalo
                  <input
                    value={formMotorista.placa_cavalo}
                    onChange={(e) => setFormMotorista({ ...formMotorista, placa_cavalo: e.target.value.toUpperCase() })}
                    placeholder="ABC1D23"
                    className="mt-1 w-full bg-industrial-50 border border-industrial-400 rounded-lg px-3 py-2 text-base md:text-sm font-mono uppercase text-industrial-900 placeholder-industrial-500 focus:outline-none focus:border-brand-500"
                  />
                </label>
                <label className="text-xs font-medium text-industrial-600">Placa 1
                  <input
                    value={formMotorista.placa_1}
                    onChange={(e) => setFormMotorista({ ...formMotorista, placa_1: e.target.value.toUpperCase() })}
                    placeholder="ABC1D23"
                    className="mt-1 w-full bg-industrial-50 border border-industrial-400 rounded-lg px-3 py-2 text-base md:text-sm font-mono uppercase text-industrial-900 placeholder-industrial-500 focus:outline-none focus:border-brand-500"
                  />
                </label>
              </div>
              <div className="grid grid-cols-3 gap-3 mt-3">
                <label className="text-xs font-medium text-industrial-600">Placa 2
                  <input
                    value={formMotorista.placa_2}
                    onChange={(e) => setFormMotorista({ ...formMotorista, placa_2: e.target.value.toUpperCase() })}
                    placeholder="opcional"
                    className="mt-1 w-full bg-industrial-50 border border-industrial-400 rounded-lg px-3 py-2 text-base md:text-sm font-mono uppercase text-industrial-900 placeholder-industrial-500 focus:outline-none focus:border-brand-500"
                  />
                </label>
                <label className="text-xs font-medium text-industrial-600">Placa 3
                  <input
                    value={formMotorista.placa_3}
                    onChange={(e) => setFormMotorista({ ...formMotorista, placa_3: e.target.value.toUpperCase() })}
                    placeholder="opcional"
                    className="mt-1 w-full bg-industrial-50 border border-industrial-400 rounded-lg px-3 py-2 text-base md:text-sm font-mono uppercase text-industrial-900 placeholder-industrial-500 focus:outline-none focus:border-brand-500"
                  />
                </label>
                <label className="text-xs font-medium text-industrial-600">Placa 4
                  <input
                    value={formMotorista.placa_4}
                    onChange={(e) => setFormMotorista({ ...formMotorista, placa_4: e.target.value.toUpperCase() })}
                    placeholder="opcional"
                    className="mt-1 w-full bg-industrial-50 border border-industrial-400 rounded-lg px-3 py-2 text-base md:text-sm font-mono uppercase text-industrial-900 placeholder-industrial-500 focus:outline-none focus:border-brand-500"
                  />
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => { setFormMotorista(null); setEditandoMotoristaId(null) }}
                className="rounded-lg border border-industrial-400 px-4 py-2 text-sm font-medium text-industrial-700 hover:bg-industrial-200">Cancelar</button>
              <button
                type="button"
                onClick={salvarMotorista}
                disabled={
                  salvandoMotorista ||
                  !formMotorista.nome.trim() ||
                  formMotorista.whatsapp.replace(/\D/g, '').length < 10 ||
                  formMotorista.cpf.replace(/\D/g, '').length !== 11 ||
                  !formMotorista.rg.trim() ||
                  !formMotorista.cnh.trim() ||
                  !formMotorista.placa_cavalo.trim() ||
                  !formMotorista.placa_1.trim()
                }
                className="rounded-lg bg-brand-700 hover:bg-brand-600 text-white px-4 py-2 text-sm font-medium disabled:opacity-50"
              >
                {salvandoMotorista ? 'Salvando…' : editandoMotoristaId ? 'Salvar' : 'Cadastrar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
