import { useHealth } from '@/api/queries'

function ApiStatus() {
  const health = useHealth()
  const ok = health.data?.status === 'ok'
  const label = health.isPending ? 'API…' : ok ? 'API connectée' : 'API injoignable'
  return (
    <span
      role="status"
      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
        ok ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
      }`}
    >
      {label}
    </span>
  )
}

export default function App() {
  return (
    <div className="flex h-screen flex-col bg-slate-50 text-slate-900">
      <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-2">
        <h1 className="text-lg font-semibold">AgentFlow</h1>
        <ApiStatus />
      </header>
      <main className="grid min-h-0 flex-1 grid-cols-[14rem_1fr_22rem]">
        <aside aria-label="Palette de blocs" className="border-r border-slate-200 bg-white p-3" />
        <section aria-label="Canevas" className="min-h-0" />
        <aside aria-label="Panneau latéral" className="border-l border-slate-200 bg-white p-3" />
      </main>
    </div>
  )
}
