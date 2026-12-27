import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDownLeft, ArrowLeftRight, ArrowRight, ArrowUpRight, Bell, Building2,
  Check, ChevronDown, ChevronRight, CircleHelp, Clock3, Download,
  FileBarChart2, Filter, LayoutDashboard, Link2, Menu, MoreHorizontal, Plus,
  Search, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, WalletCards, X,
} from 'lucide-react'
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'

type Transaction = { name: string; detail: string; date: string; category: string; amount: number; status: 'Conciliado' | 'Pendente' | 'Revisar'; initials: string; color: string }
type Company = { id?: string; name: string; cnpj: string; initials: string; color: string; bank: string; status: string }

const emptyCompany: Company = { name: 'Nenhuma empresa cadastrada', cnpj: '', initials: '—', color: 'blue', bank: 'Sem conexão', status: 'Conexão necessária' }

const chartData = [
  { month: 'Jan', receita: 0, despesa: 0 }, { month: 'Fev', receita: 0, despesa: 0 },
  { month: 'Mar', receita: 0, despesa: 0 }, { month: 'Abr', receita: 0, despesa: 0 },
  { month: 'Mai', receita: 0, despesa: 0 }, { month: 'Jun', receita: 0, despesa: 0 },
]

const navItems = [
  { label: 'Visão geral', icon: LayoutDashboard }, { label: 'Empresas', icon: Building2 },
  { label: 'Conciliação', icon: ArrowLeftRight }, { label: 'Relatórios', icon: FileBarChart2 },
]

const currency = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)
const currentDate = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).format(new Date())

function App() {
  const [activePage, setActivePage] = useState('Visão geral')
  const [selectedCompany, setSelectedCompany] = useState<Company>(emptyCompany)
  const [companyMenuOpen, setCompanyMenuOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('Todas')
  const [showConnect, setShowConnect] = useState(false)
  const [showAddCompany, setShowAddCompany] = useState(false)
  const [notice, setNotice] = useState('')
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [companiesList, setCompaniesList] = useState<Company[]>([])

  useEffect(() => {
    const loadCompanies = async () => {
      try {
        const response = await fetch('/api/companies')
        if (!response.ok) throw new Error('Não foi possível carregar as empresas')
        const rows = await response.json() as Array<{ id: string; name: string; cnpj: string; bankConnections?: Array<{ institution: string }> }>
        const loaded = rows.map((row) => ({
          id: row.id,
          name: row.name,
          cnpj: row.cnpj,
          initials: row.name.split(' ').slice(0, 2).map((part) => part[0]).join('').toUpperCase(),
          color: 'blue',
          bank: row.bankConnections?.[0]?.institution ?? 'Sem conexão',
          status: row.bankConnections?.length ? 'Conectada' : 'Conexão necessária',
        }))
        setCompaniesList(loaded)
        setSelectedCompany((current) => loaded.find((company) => company.id === current.id) ?? loaded[0] ?? emptyCompany)
      } catch (error) {
        showNotice(error instanceof Error ? error.message : 'Falha ao carregar dados.')
      }
    }
    void loadCompanies()
  }, [])

  useEffect(() => {
    const loadTransactions = async () => {
      if (!selectedCompany.id) {
        setTransactions([])
        return
      }
      try {
        const response = await fetch(`/api/transactions?companyId=${encodeURIComponent(selectedCompany.id)}`)
        if (!response.ok) throw new Error('Não foi possível carregar as movimentações')
        const rows = await response.json() as Array<{ description: string; amount: string | number; date: string; category: string | null; status: 'PENDING' | 'MATCHED' | 'REVIEW' }>
        setTransactions(rows.map((row) => ({
          name: row.description,
          detail: 'Movimentação bancária',
          date: new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' }).format(new Date(row.date)),
          category: row.category ?? 'Sem categoria',
          amount: Number(row.amount),
          status: row.status === 'MATCHED' ? 'Conciliado' : row.status === 'REVIEW' ? 'Revisar' : 'Pendente',
          initials: row.description.slice(0, 2).toUpperCase(),
          color: 'blue',
        })))
      } catch (error) {
        showNotice(error instanceof Error ? error.message : 'Falha ao carregar movimentações.')
      }
    }
    void loadTransactions()
  }, [selectedCompany.id])

  const visibleTransactions = useMemo(() => transactions.filter((item) => {
    const matchesSearch = `${item.name} ${item.category} ${item.detail}`.toLowerCase().includes(search.toLowerCase())
    const matchesFilter = filter === 'Todas' || item.status === filter
    return matchesSearch && matchesFilter
  }), [transactions, search, filter])

  const showNotice = (message: string) => {
    setNotice(message)
    window.setTimeout(() => setNotice(''), 3200)
  }

  const simulateConnection = () => {
    setShowConnect(false)
    showNotice('Modo demonstração: configure as credenciais Pluggy no backend para conectar uma instituição real.')
  }

  const addCompany = async (formData: FormData) => {
    const name = String(formData.get('companyName') || '').trim()
    const cnpj = String(formData.get('companyCnpj') || '').trim()
    if (!name || !cnpj) return
    try {
      const response = await fetch('/api/companies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, cnpj }),
      })
      if (!response.ok) throw new Error((await response.json()).error ?? 'Não foi possível cadastrar a empresa')
      const row = await response.json() as { id: string; name: string; cnpj: string }
      const company = {
        id: row.id,
        name: row.name,
        cnpj: row.cnpj,
        initials: row.name.split(' ').slice(0, 2).map((part) => part[0]).join('').toUpperCase(),
        color: 'blue',
        bank: 'Sem conexão',
        status: 'Conexão necessária',
      }
      setCompaniesList((current) => [...current, company])
      setSelectedCompany(company)
      setShowAddCompany(false)
      showNotice(`${name} foi adicionada à carteira.`)
    } catch (error) {
      showNotice(error instanceof Error ? error.message : 'Falha ao cadastrar empresa.')
    }
  }

  const markReviewed = (transaction: Transaction) => {
    setTransactions((current) => current.map((item) => item === transaction ? { ...item, status: 'Conciliado' } : item))
  }

  const downloadReport = () => {
    const rows = [['Empresa', 'Data', 'Descrição', 'Categoria', 'Valor', 'Status'], ...transactions.map((item) => [selectedCompany.name, item.date, item.name, item.category, item.amount.toFixed(2), item.status])]
    const csv = rows.map((row) => row.map((field) => `"${field}"`).join(';')).join('\n')
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'contaflow-transacoes.csv'
    anchor.click()
    URL.revokeObjectURL(url)
    showNotice('Relatório CSV exportado.')
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#inicio" onClick={() => setActivePage('Visão geral')}>
          <span className="brand-mark"><span /><span /><span /></span>
          <span className="brand-name">conta<span>flow</span></span>
        </a>
        <div className="workspace-label">ESCRITÓRIO</div>
        <button className="workspace-switch" onClick={() => setCompanyMenuOpen((open) => !open)}>
          <span className="workspace-avatar">M</span><span className="workspace-copy"><b>Martins & Co.</b><small>Plano profissional</small></span><ChevronDown size={15} />
        </button>
        <div className="side-divider" />
        <div className="nav-caption">MENU PRINCIPAL</div>
        <nav className="main-nav" aria-label="Navegação principal">
          {navItems.map(({ label, icon: Icon, badge }) => (
            <button key={label} className={`nav-item ${activePage === label ? 'active' : ''}`} onClick={() => setActivePage(label)}>
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>{badge && <small className="nav-badge">{badge}</small>}
            </button>
          ))}
        </nav>
        <div className="nav-caption companies-caption">CARTEIRA DE CLIENTES <button aria-label="Adicionar empresa" onClick={() => setShowAddCompany(true)}><Plus size={15} /></button></div>
        <div className="client-list">
          {companiesList.slice(0, 4).map((company) => (
            <button key={company.cnpj} className={`client-item ${selectedCompany.cnpj === company.cnpj ? 'selected' : ''}`} onClick={() => { setSelectedCompany(company); setActivePage('Visão geral') }}>
              <span className={`client-avatar ${company.color}`}>{company.initials}</span><span className="client-name">{company.name}</span><span className={`connection-dot ${company.bank !== 'Sem conexão' ? 'online' : ''}`} />
            </button>
          ))}
          {companiesList.length > 4 && <button className="more-clients" onClick={() => setActivePage('Empresas')}>+ {companiesList.length - 4} empresas</button>}
        </div>
        <div className="sidebar-bottom">
          <button className="nav-item" onClick={() => setActivePage('Configurações')}><Settings2 size={18} strokeWidth={1.8} /><span>Configurações</span></button>
          <button className="nav-item" onClick={() => showNotice('Central de ajuda disponível em breve.')}><CircleHelp size={18} strokeWidth={1.8} /><span>Central de ajuda</span></button>
          <div className="profile-row"><div className="profile-avatar">RM</div><div className="profile-copy"><b>Rafael Martins</b><small>Administrador</small></div><button aria-label="Opções do perfil" onClick={() => showNotice('Perfil conectado como administrador.')}><MoreHorizontal size={19} /></button></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button className="mobile-menu" aria-label="Abrir menu" onClick={() => showNotice('Use a navegação lateral para trocar de seção.')}><Menu size={20} /></button>
          <div className="breadcrumb"><span>Martins & Co.</span><ChevronRight size={14} /><b>{activePage}</b></div>
          <div className="topbar-actions">
            <label className="global-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar movimentações" /><kbd>⌘ K</kbd></label>
            <button className="icon-button notification-button" aria-label="Notificações" onClick={() => showNotice('Você está em dia com as notificações.')}><Bell size={18} /><i /></button>
            <div className="top-divider" />
            <button className="help-link" onClick={() => showNotice('Fale com nosso time pelo suporte@contaflow.app.')}>Ajuda</button>
          </div>
        </header>

        <div className="page-content">
          {activePage === 'Visão geral' && <>
            <section className="page-heading">
              <div><div className="eyebrow"><span className="eyebrow-line" /> {currentDate.toLocaleUpperCase('pt-BR')}</div><h1>Bom dia, Rafael <span className="wave">✳</span></h1><p>Aqui está o resumo financeiro da sua carteira.</p></div>
              <div className="heading-actions"><button className="button button-quiet" onClick={downloadReport}><Download size={16} /> Exportar</button><button className="button button-primary" onClick={() => setShowConnect(true)}><Link2 size={16} /> Conectar banco</button></div>
            </section>

            <div className="scope-row"><div className="company-select-wrap"><button className="company-select" onClick={() => setCompanyMenuOpen((open) => !open)}><span className={`client-avatar ${selectedCompany.color}`}>{selectedCompany.initials}</span><span><small>VISUALIZANDO</small><b>{selectedCompany.name}</b></span><ChevronDown size={16} /></button>{companyMenuOpen && <div className="company-menu">{companiesList.map((company) => <button key={company.cnpj} onClick={() => { setSelectedCompany(company); setCompanyMenuOpen(false) }}><span className={`client-avatar ${company.color}`}>{company.initials}</span><span>{company.name}</span>{company.cnpj === selectedCompany.cnpj && <Check size={15} />}</button>)}</div>}</div><div className="sync-status"><span className="sync-dot" /> Dados atualizados há 12 min <button aria-label="Atualizar dados" onClick={() => showNotice('Sincronização solicitada. Os dados serão atualizados quando o backend Pluggy estiver configurado.')}><Clock3 size={14} /></button></div></div>

            <section className="metrics-grid" aria-label="Indicadores financeiros">
              <article className="metric-card balance-card"><div className="metric-top"><span>Saldo em contas</span><span className="metric-icon"><WalletCards size={17} /></span></div><div className="metric-value">R$ 0<span>,00</span></div><div className="metric-foot"><span>Sem dados financeiros</span></div></article>
              <article className="metric-card"><div className="metric-top"><span>Receitas do mês</span><span className="metric-icon income"><ArrowDownLeft size={17} /></span></div><div className="metric-value">R$ 0<span>,00</span></div><div className="metric-foot"><span>Sem movimentações</span></div></article>
              <article className="metric-card"><div className="metric-top"><span>Despesas do mês</span><span className="metric-icon expense"><ArrowUpRight size={17} /></span></div><div className="metric-value">R$ 0<span>,00</span></div><div className="metric-foot"><span>Sem movimentações</span></div></article>
              <article className="metric-card"><div className="metric-top"><span>A conciliar</span><span className="metric-icon pending"><ArrowLeftRight size={17} /></span></div><div className="metric-value">0<span className="metric-unit"> lançamentos</span></div><div className="metric-foot"><span className="pending-caption">Nenhum item pendente</span><button className="text-action" onClick={() => setActivePage('Conciliação')}>Revisar <ArrowRight size={13} /></button></div></article>
            </section>

            <section className="overview-grid">
              <article className="panel chart-panel"><div className="panel-heading"><div><h2>Fluxo financeiro</h2><p>Receitas e despesas ao longo do tempo</p></div><button className="period-select" onClick={() => showNotice('Exibindo os últimos 6 meses.')} >Últimos 6 meses <ChevronDown size={14} /></button></div><div className="chart-legend"><span><i className="legend-income" /> Receitas <b>R$ 0,00</b></span><span><i className="legend-expense" /> Despesas <b>R$ 0,00</b></span></div><div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 8, right: 6, left: -20, bottom: 0 }}><defs><linearGradient id="incomeFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#209878" stopOpacity={0.19} /><stop offset="100%" stopColor="#209878" stopOpacity={0} /></linearGradient><linearGradient id="expenseFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#ef9d76" stopOpacity={0.13} /><stop offset="100%" stopColor="#ef9d76" stopOpacity={0} /></linearGradient></defs><CartesianGrid vertical={false} stroke="#eef0eb" /><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#92988f', fontSize: 11 }} dy={9} /><YAxis axisLine={false} tickLine={false} tick={{ fill: '#92988f', fontSize: 11 }} tickFormatter={(value: number) => `R$ ${value}k`} /><Tooltip formatter={(value: number) => [`R$ ${value} mil`, '']} contentStyle={{ borderRadius: 8, border: '1px solid #e8ebe5', fontFamily: 'DM Sans', fontSize: 12 }} /><Area type="monotone" dataKey="receita" stroke="#218b6e" strokeWidth={2.5} fill="url(#incomeFill)" /><Area type="monotone" dataKey="despesa" stroke="#eaa17f" strokeWidth={2} fill="url(#expenseFill)" /></AreaChart></ResponsiveContainer></div><div className="chart-foot"><span><span className="foot-dot" /> Saldo acumulado</span><b>+ R$ 72.720,00 <ArrowUpRight size={14} /></b></div></article>
              <article className="panel connections-panel"><div className="panel-heading"><div><h2>Contas conectadas</h2><p>Instituições financeiras</p></div><button className="icon-button small-icon" aria-label="Conectar instituição" onClick={() => setShowConnect(true)}><Plus size={18} /></button></div><div className="account-total"><b>R$ 0,00</b><span>saldo consolidado</span></div><div className="bank-list"><div className="bank-row"><div className="bank-logo nubank">nu</div><div className="bank-copy"><b>Nubank Empresas</b><small>•••• 4821 · atualizado agora</small></div><b>R$ 52.840,50</b><span className="bank-online" /></div><div className="bank-row"><div className="bank-logo itau">itaú</div><div className="bank-copy"><b>Itaú Empresas</b><small>•••• 1904 · há 28 min</small></div><b>R$ 31.450,00</b><span className="bank-online" /></div></div><button className="all-accounts" onClick={() => setShowConnect(true)}>Gerenciar conexões <ArrowRight size={14} /></button><div className="connection-security"><ShieldCheck size={15} /><span>Conexões protegidas pelo Open Finance</span></div></article>
            </section>

            <section className="panel transactions-panel"><div className="transactions-heading"><div><div className="title-with-count"><h2>Movimentações recentes</h2><span className="count-pill">{visibleTransactions.length}</span></div><p>Entradas e saídas da sua conta principal</p></div><div className="transaction-actions"><label className="table-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar" /></label><label className="filter-select"><SlidersHorizontal size={15} /><select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filtrar movimentações"><option>Todas</option><option>Conciliado</option><option>Pendente</option><option>Revisar</option></select></label><button className="button button-quiet compact" onClick={downloadReport}><Download size={15} /> Exportar</button></div></div><div className="table-scroll"><table><thead><tr><th>DESCRIÇÃO</th><th>CATEGORIA</th><th>DATA</th><th>STATUS</th><th className="amount-heading">VALOR</th><th /></tr></thead><tbody>{visibleTransactions.map((transaction, index) => <tr key={`${transaction.name}-${index}`}><td><div className="transaction-name"><span className={`transaction-avatar ${transaction.color}`}>{transaction.initials}</span><span><b>{transaction.name}</b><small>{transaction.detail}</small></span></div></td><td><span className="category-label">{transaction.category}</span></td><td className="date-cell">{transaction.date}</td><td><span className={`status-pill ${transaction.status.toLowerCase()}`}>{transaction.status === 'Conciliado' ? <Check size={12} /> : transaction.status === 'Pendente' ? <Clock3 size={12} /> : <Sparkles size={12} />}{transaction.status}</span></td><td className={`amount-cell ${transaction.amount > 0 ? 'amount-positive' : ''}`}>{transaction.amount > 0 ? '+' : '−'} {currency(Math.abs(transaction.amount))}</td><td>{transaction.status !== 'Conciliado' && <button className="row-action" aria-label="Marcar como conciliado" onClick={() => markReviewed(transaction)}><Check size={15} /></button>}</td></tr>)}</tbody></table>{visibleTransactions.length === 0 && <div className="empty-state">Nenhuma movimentação encontrada para este filtro.</div>}</div><button className="all-transactions" onClick={() => setActivePage('Conciliação')}>Ver todas as movimentações <ArrowRight size={14} /></button></section>

            <footer className="page-footer"><span>© 2026 ContaFlow</span><span><i /> Todos os dados sincronizados</span><button onClick={() => showNotice('Versão de demonstração 0.1.0')}>Versão 0.1.0 <ChevronRight size={13} /></button></footer>
          </>}

          {activePage === 'Empresas' && <section className="secondary-page"><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> CARTEIRA</div><h1>Empresas clientes</h1><p>Acompanhe os dados e as conexões de cada negócio.</p></div><button className="button button-primary" onClick={() => setShowAddCompany(true)}><Plus size={16} /> Adicionar empresa</button></div><div className="company-list-panel">{companiesList.map((company) => <div className="company-list-row" key={company.cnpj}><span className={`client-avatar large ${company.color}`}>{company.initials}</span><div className="company-list-name"><b>{company.name}</b><small>{company.cnpj}</small></div><div className="company-bank"><span className={`connection-dot ${company.bank !== 'Sem conexão' ? 'online' : ''}`} />{company.bank}</div><div className="company-sync">{company.status}</div><button className="button button-quiet compact" onClick={() => { setSelectedCompany(company); setActivePage('Visão geral') }}>Abrir <ArrowRight size={14} /></button></div>)}</div></section>}

          {activePage === 'Conciliação' && <section className="secondary-page"><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> MOVIMENTAÇÕES</div><h1>Conciliação bancária</h1><p>Revise as movimentações e associe cada uma à categoria correta.</p></div><button className="button button-quiet" onClick={downloadReport}><Download size={16} /> Exportar CSV</button></div><div className="reconcile-summary"><div><span className="reconcile-icon"><ArrowLeftRight size={18} /></span><span><b>12 lançamentos aguardando conciliação</b><small>As correspondências sugeridas aparecem primeiro.</small></span></div><button className="button button-primary" onClick={() => { setFilter('Pendente'); setActivePage('Visão geral') }}>Começar revisão <ArrowRight size={15} /></button></div><div className="panel transactions-panel full-transactions"><div className="transactions-heading"><div><h2>Movimentações bancárias</h2><p>{selectedCompany.name} · últimos lançamentos</p></div><div className="transaction-actions"><label className="filter-select"><Filter size={15} /><select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filtrar conciliação"><option>Todas</option><option>Conciliado</option><option>Pendente</option><option>Revisar</option></select></label></div></div><div className="table-scroll"><table><thead><tr><th>DESCRIÇÃO</th><th>CATEGORIA</th><th>DATA</th><th>STATUS</th><th className="amount-heading">VALOR</th><th /></tr></thead><tbody>{visibleTransactions.map((transaction, index) => <tr key={`${transaction.name}-${index}`}><td><div className="transaction-name"><span className={`transaction-avatar ${transaction.color}`}>{transaction.initials}</span><span><b>{transaction.name}</b><small>{transaction.detail}</small></span></div></td><td><span className="category-label">{transaction.category}</span></td><td className="date-cell">{transaction.date}</td><td><span className={`status-pill ${transaction.status.toLowerCase()}`}>{transaction.status === 'Conciliado' ? <Check size={12} /> : <Clock3 size={12} />}{transaction.status}</span></td><td className={`amount-cell ${transaction.amount > 0 ? 'amount-positive' : ''}`}>{transaction.amount > 0 ? '+' : '−'} {currency(Math.abs(transaction.amount))}</td><td>{transaction.status !== 'Conciliado' && <button className="row-action" onClick={() => markReviewed(transaction)} aria-label="Confirmar conciliação"><Check size={15} /></button>}</td></tr>)}</tbody></table></div></div></section>}

          {activePage === 'Relatórios' && <section className="secondary-page"><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> ANÁLISES</div><h1>Relatórios financeiros</h1><p>Visão organizada das receitas e despesas da carteira.</p></div><button className="button button-primary" onClick={downloadReport}><Download size={16} /> Baixar CSV</button></div><div className="report-stats"><article className="panel"><span>Receitas no período</span><b>R$ 171.240,00</b><small className="trend positive"><ArrowUpRight size={14} /> 12,5% em relação ao período anterior</small></article><article className="panel"><span>Despesas no período</span><b>R$ 98.520,00</b><small className="trend negative"><ArrowDownLeft size={14} /> 3,1% em relação ao período anterior</small></article><article className="panel"><span>Resultado líquido</span><b>R$ 72.720,00</b><small>Margem positiva no período</small></article></div><article className="panel report-chart"><div className="panel-heading"><div><h2>Desempenho financeiro</h2><p>Consolidado dos últimos seis meses</p></div><button className="period-select" onClick={() => showNotice('Exibindo os últimos 6 meses.')}>Jan – Jun 2026 <ChevronDown size={14} /></button></div><div className="chart-legend"><span><i className="legend-income" /> Receitas</span><span><i className="legend-expense" /> Despesas</span></div><div className="chart-wrap tall"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 8, right: 6, left: -20, bottom: 0 }}><CartesianGrid vertical={false} stroke="#eef0eb" /><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#92988f', fontSize: 11 }} dy={9} /><YAxis axisLine={false} tickLine={false} tick={{ fill: '#92988f', fontSize: 11 }} tickFormatter={(value: number) => `R$ ${value}k`} /><Tooltip formatter={(value: number) => [`R$ ${value} mil`, '']} /><Area type="monotone" dataKey="receita" stroke="#218b6e" strokeWidth={2.5} fill="#e2f1e9" /><Area type="monotone" dataKey="despesa" stroke="#eaa17f" strokeWidth={2} fill="#faeee8" /></AreaChart></ResponsiveContainer></div></article></section>}

          {activePage === 'Configurações' && <section className="secondary-page"><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> PREFERÊNCIAS</div><h1>Configurações</h1><p>Gerencie o escritório, integrações e permissões.</p></div></div><div className="settings-layout"><div className="settings-nav"><button className="selected"><Building2 size={16} /> Escritório</button><button onClick={() => showNotice('A gestão de usuários estará disponível na próxima etapa.')}><ShieldCheck size={16} /> Acessos e permissões</button><button onClick={() => setShowConnect(true)}><Link2 size={16} /> Integrações</button></div><div className="panel settings-panel"><h2>Dados do escritório</h2><p>Informações da sua organização contábil.</p><label>Nome do escritório<input defaultValue="Martins & Co. Contabilidade" /></label><label>E-mail de contato<input defaultValue="rafael@martinseco.com.br" /></label><label>Plano atual<div className="plan-field"><span>Profissional · até 20 empresas</span><button onClick={() => showNotice('O gerenciamento de assinatura estará disponível em breve.')}>Gerenciar plano</button></div></label><button className="button button-primary" onClick={() => showNotice('Configurações salvas.')}>Salvar alterações</button></div></div></section>}
        </div>
      </main>

      {showConnect && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowConnect(false) }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="connect-title"><button className="modal-close" aria-label="Fechar" onClick={() => setShowConnect(false)}><X size={18} /></button><div className="modal-icon"><Link2 size={21} /></div><div className="modal-eyebrow">OPEN FINANCE</div><h2 id="connect-title">Conecte uma conta bancária</h2><p>Compartilhe os dados de {selectedCompany.name} com autorização do titular. A conexão é criptografada e pode ser revogada a qualquer momento.</p><div className="modal-security"><ShieldCheck size={17} /><span>Seus dados são protegidos e acessíveis somente à equipe autorizada.</span></div><div className="institution-list"><button onClick={() => showNotice('No modo demo, nenhuma autorização real será solicitada.')}><span className="bank-logo nubank">nu</span><span><b>Nubank</b><small>Conta PJ</small></span><ChevronRight size={17} /></button><button onClick={() => showNotice('No modo demo, nenhuma autorização real será solicitada.')}><span className="bank-logo itau">itaú</span><span><b>Itaú</b><small>Conta empresarial</small></span><ChevronRight size={17} /></button><button onClick={() => showNotice('No modo demo, nenhuma autorização real será solicitada.')}><span className="bank-logo inter">in</span><span><b>Banco Inter</b><small>Conta PJ</small></span><ChevronRight size={17} /></button></div><button className="button button-primary modal-submit" onClick={simulateConnection}>Continuar em demonstração <ArrowRight size={15} /></button><small className="demo-note">Conexão real requer credenciais Pluggy no backend.</small></section></div>}

      {showAddCompany && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowAddCompany(false) }}><form className="modal add-company-modal" onSubmit={(event) => { event.preventDefault(); addCompany(new FormData(event.currentTarget)) }}><button type="button" className="modal-close" aria-label="Fechar" onClick={() => setShowAddCompany(false)}><X size={18} /></button><div className="modal-icon"><Building2 size={21} /></div><div className="modal-eyebrow">CARTEIRA DE CLIENTES</div><h2>Adicionar empresa</h2><p>Cadastre os dados básicos. Você poderá conectar a conta bancária depois.</p><label>Razão social ou nome fantasia<input name="companyName" placeholder="Ex.: Acme Comércio Ltda." required /></label><label>CNPJ<input name="companyCnpj" placeholder="00.000.000/0000-00" required /></label><button className="button button-primary modal-submit" type="submit"><Plus size={16} /> Adicionar empresa</button></form></div>}

      {notice && <div className="toast"><span><Check size={15} /></span>{notice}<button aria-label="Dispensar aviso" onClick={() => setNotice('')}><X size={15} /></button></div>}
    </div>
  )
}

export default App