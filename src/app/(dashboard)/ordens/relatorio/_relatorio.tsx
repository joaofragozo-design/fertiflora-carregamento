'use client'

import { comBase } from '@/lib/base'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Printer, ArrowLeft, Mail } from 'lucide-react'
import { toast } from 'sonner'
import { ROUTES } from '@/constants/routes'
import type { OrdemDiaria, Formula, StatusOrdem } from '@/types/formula'
import { MATERIAS_PRIMA, EMBALAGEM_LABEL, calcularMateriaPrima, labelMateriaPrima, calcularTons, tonsDaOrdem, getStatus, formatDuracao, tonPorHora } from '@/types/formula'
import { cn } from '@/lib/utils/cn'

interface RelatorioDiarioProps {
  ordens: OrdemDiaria[]
  data:   string
}

const STATUS_LABEL: Record<StatusOrdem, string> = {
  AGUARDANDO:   'Aguardando',
  EM_ANDAMENTO: 'Em andamento',
  FINALIZADO:   'Finalizado',
}

// Fundo da linha por status — claro e legível, força impressão da cor.
// EM_ANDAMENTO usa `info` (mesmo critério do painel de ordens: amber fica
// só pra estado de atenção, não pra "em andamento" neutro).
const ROW_STYLES: Record<StatusOrdem, string> = {
  AGUARDANDO:   '',
  EM_ANDAMENTO: 'bg-info-500/15 print:bg-info-500/15',
  FINALIZADO:   'bg-brand-500/25 print:bg-brand-200',
}

function fmtKg(n: number): string {
  return n.toFixed(1).replace(/\.0$/, '')
}

function fmtNum(n: number, casas = 0): string {
  return n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })
}

export function RelatorioDiario({ ordens, data }: RelatorioDiarioProps) {
  const [enviando, setEnviando] = useState(false)
  const totalTons = useMemo(() => ordens.reduce((s, o) => s + tonsDaOrdem(o), 0), [ordens])

  async function enviarPorEmail() {
    setEnviando(true)
    try {
      const res = await fetch(comBase('/api/relatorio/enviar-email'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Erro ao enviar e-mail.')
      const emCopia = Array.isArray(json.cc) && json.cc.length > 0 ? ` (cópia: ${json.cc.join(', ')})` : ''
      const para = Array.isArray(json.para) ? json.para.join(', ') : json.para
      toast.success(`Relatório enviado para ${para}.${emCopia}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao enviar e-mail.')
    } finally {
      setEnviando(false)
    }
  }

  // Consumo de matéria-prima do dia: Σ (tons do item × kg/ton da matéria-prima).
  // Agrupa por RÓTULO (não pela chave da coluna) porque a mesma coluna
  // `caltimag` pode representar CALTIMAG numa fórmula e FERTIMAG noutra.
  const consumo = useMemo(() => {
    const acc: Record<string, number> = {}
    for (const o of ordens) {
      for (const item of o.itens ?? []) {
        const f = item.formula as Formula | undefined
        if (!f) continue
        const tons = item.tons ?? calcularTons(item.quantidade, item.embalagem)
        for (const mp of MATERIAS_PRIMA) {
          const kgPorTon = calcularMateriaPrima(f, mp.key)
          if (kgPorTon > 0) {
            const label = labelMateriaPrima(f, mp.key)
            acc[label] = (acc[label] ?? 0) + tons * kgPorTon
          }
        }
      }
    }
    return Object.entries(acc)
      .map(([label, kg]) => ({ label, kg }))
      .sort((a, b) => b.kg - a.kg)
  }, [ordens])

  const dataLonga = new Date(data + 'T12:00:00').toLocaleDateString('pt-BR', {
    weekday: 'long', day: '2-digit', month: 'long', year: 'numeric',
  })

  const th = 'px-2 py-1.5 text-left text-[10px] uppercase tracking-wider text-industrial-500 font-semibold border-b-2 border-industrial-300 whitespace-nowrap'
  const td = 'px-2 py-1.5 border-b border-industrial-300 align-middle text-industrial-900'

  return (
    <div className="flex flex-col gap-5 text-industrial-900 print:text-black">
      {/* Regras de impressão: força cores de fundo e margem de página */}
      <style>{`@media print {
        body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        @page { size: landscape; margin: 10mm; }
      }`}</style>

      {/* Ações (não imprimem) */}
      <div className="flex items-center justify-between gap-3 print:hidden">
        <Link
          href={ROUTES.ORDENS}
          className="flex items-center gap-1.5 text-sm text-industrial-600 hover:text-industrial-900 transition-colors"
        >
          <ArrowLeft className="size-4" /> Voltar
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={enviarPorEmail}
            disabled={enviando}
            className="flex items-center gap-2 rounded-lg border border-industrial-300 text-industrial-800 hover:border-brand-500 hover:text-brand-300 px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Mail className="size-4" /> {enviando ? 'Enviando…' : 'Enviar por e-mail'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-2 rounded-lg bg-brand-700 hover:bg-brand-600 text-white px-4 py-2 text-sm font-medium transition-colors"
          >
            <Printer className="size-4" /> Imprimir
          </button>
        </div>
      </div>

      {/* Cabeçalho do relatório */}
      <div className="border-b-2 border-industrial-300 pb-3">
        <h1 className="font-display tracking-tight text-xl font-bold text-industrial-950 print:text-black">FERTIFLORA — Relatório Diário de Carregamento</h1>
        <p className="text-sm text-industrial-600 capitalize mt-0.5">{dataLonga}</p>
        <div className="flex gap-6 mt-3 text-sm">
          <div>
            <span className="text-industrial-600">Cargas: </span>
            <span className="font-bold text-industrial-900 print:text-black">{ordens.length}</span>
          </div>
          <div>
            <span className="text-industrial-600">Total do dia: </span>
            <span className="font-bold text-brand-300">{totalTons.toFixed(2)} ton</span>
          </div>
        </div>
      </div>

      {/* Tabela de ordens */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead className="font-display">
            <tr>
              <th className={cn(th, 'text-center w-8')}>#</th>
              <th className={cn(th, 'min-w-[120px]')}>Cliente</th>
              <th className={cn(th, 'text-center w-24')}>Status</th>
              <th className={cn(th, 'w-24')}>Placa</th>
              <th className={cn(th, 'text-center w-16')}>Envel.</th>
              <th className={cn(th, 'text-center w-40')}>Tempo · Ritmo</th>
              <th className={cn(th, 'text-right w-16')}>Quant.</th>
              <th className={cn(th, 'text-center w-20')}>Embalagem</th>
              <th className={cn(th, 'text-right w-16')}>Tons</th>
              <th className={cn(th, 'min-w-[190px]')}>Fórmula</th>
              <th className={cn(th, 'min-w-[260px]')}>Matéria Prima (kg/ton)</th>
            </tr>
          </thead>
          <tbody>
            {ordens.map((o) => {
              const status = getStatus(o)
              const itens = o.itens ?? []
              const tonsCarga = tonsDaOrdem(o)
              const durMs = o.iniciado_em && o.finalizado_em
                ? new Date(o.finalizado_em).getTime() - new Date(o.iniciado_em).getTime()
                : 0
              const rowSpan = Math.max(itens.length, 1)

              if (itens.length === 0) {
                return (
                  <tr key={o.id} className={cn(ROW_STYLES[status], 'print:text-black')}>
                    <td className={cn(td, 'text-center font-mono text-industrial-500')}>{o.sequencia}</td>
                    <td className={cn(td, 'font-medium')}>{o.cliente || '—'}</td>
                    <td className={cn(td, 'text-center font-semibold')}>{STATUS_LABEL[status]}</td>
                    <td className={cn(td, 'font-mono uppercase')}>{o.placa || '—'}</td>
                    <td className={cn(td, 'text-center font-bold')}>{o.envelopar ? 'SIM' : 'NÃO'}</td>
                    <td className={cn(td, 'text-center')}>—</td>
                    <td className={cn(td, 'text-center text-industrial-600')} colSpan={5}>Sem itens</td>
                  </tr>
                )
              }

              return itens.map((item, idx) => {
                const f = item.formula as Formula | undefined
                const usados = f
                  ? MATERIAS_PRIMA.map((mp) => ({ mp, label: labelMateriaPrima(f, mp.key), kg: calcularMateriaPrima(f, mp.key) })).filter((x) => x.kg > 0)
                  : []
                const tons = item.tons ?? calcularTons(item.quantidade, item.embalagem)
                return (
                  <tr key={item.id} className={cn(ROW_STYLES[status], 'print:text-black')}>
                    {idx === 0 && (
                      <>
                        <td className={cn(td, 'text-center font-mono text-industrial-500')} rowSpan={rowSpan}>{o.sequencia}</td>
                        <td className={cn(td, 'font-medium')} rowSpan={rowSpan}>{o.cliente || '—'}</td>
                        <td className={cn(td, 'text-center font-semibold')} rowSpan={rowSpan}>{STATUS_LABEL[status]}</td>
                        <td className={cn(td, 'font-mono uppercase')} rowSpan={rowSpan}>{o.placa || '—'}</td>
                        <td className={cn(td, 'text-center font-bold')} rowSpan={rowSpan}>{o.envelopar ? 'SIM' : 'NÃO'}</td>
                        <td className={cn(td, 'text-center font-mono whitespace-nowrap')} rowSpan={rowSpan}>
                          {durMs > 0 ? (
                            <span className="inline-flex items-center justify-center gap-2">
                              <span className="font-semibold text-industrial-900">{formatDuracao(durMs)}</span>
                              <span className="font-bold text-brand-300">{tonPorHora(tonsCarga, durMs).toFixed(2)} t/h</span>
                            </span>
                          ) : <span className="text-industrial-500">—</span>}
                        </td>
                      </>
                    )}
                    <td className={cn(td, 'text-right font-mono')}>{item.quantidade}</td>
                    <td className={cn(td, 'text-center')}>{EMBALAGEM_LABEL[item.embalagem]}</td>
                    <td className={cn(td, 'text-right font-mono font-bold text-brand-300')}>{tons.toFixed(2)}</td>
                    <td className={cn(td, 'font-bold')}>{f?.nome ?? '—'}</td>
                    <td className={td}>
                      {f ? (
                        <div className="flex flex-wrap gap-1">
                          {usados.map(({ mp, label, kg }) => (
                            <span key={mp.key} className="inline-flex items-center gap-1 rounded border border-industrial-400 px-1.5 py-0.5">
                              <span className="text-[10px] text-industrial-500">{label}</span>
                              <span className="text-[10px] font-mono font-bold">{fmtKg(kg)}</span>
                            </span>
                          ))}
                        </div>
                      ) : '—'}
                    </td>
                  </tr>
                )
              })
            })}
            {ordens.length === 0 && (
              <tr><td colSpan={11} className="text-center py-8 text-industrial-600">Nenhuma ordem neste dia.</td></tr>
            )}
          </tbody>
          {ordens.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={8} className="px-2 py-2 text-right text-xs font-semibold text-industrial-700">Total do dia:</td>
                <td className="px-2 py-2 text-right font-mono font-bold text-brand-300">{totalTons.toFixed(2)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Consumo de matéria-prima do dia */}
      {consumo.length > 0 && (
        <div className="break-inside-avoid">
          <h2 className="font-display text-sm font-bold text-industrial-950 print:text-black mb-2">Consumo de matéria-prima do dia</h2>
          <table className="w-full max-w-2xl text-xs border-collapse">
            <thead className="font-display">
              <tr>
                <th className={cn(th)}>Matéria Prima</th>
                <th className={cn(th, 'text-right')}>Total (kg)</th>
                <th className={cn(th, 'text-right')}>Total (ton)</th>
              </tr>
            </thead>
            <tbody>
              {consumo.map(({ label, kg }) => (
                <tr key={label}>
                  <td className={cn(td, 'font-medium')}>{label}</td>
                  <td className={cn(td, 'text-right font-mono')}>{fmtNum(kg)}</td>
                  <td className={cn(td, 'text-right font-mono')}>{fmtNum(kg / 1000, 2)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td className="px-2 py-2 text-xs font-bold text-industrial-900 print:text-black">Total geral</td>
                <td className="px-2 py-2 text-right font-mono font-bold text-brand-300">
                  {fmtNum(consumo.reduce((s, x) => s + x.kg, 0))}
                </td>
                <td className="px-2 py-2 text-right font-mono font-bold text-brand-300">
                  {fmtNum(consumo.reduce((s, x) => s + x.kg, 0) / 1000, 2)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  )
}
