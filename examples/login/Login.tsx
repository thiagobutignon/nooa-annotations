import React, { useEffect, useState } from 'react'
import {
  ArrowRight, Check, CircleAlert, Clock3, Eye, EyeOff, Fingerprint, KeyRound, LockKeyhole,
  LogOut, Mail, Play, ShieldCheck, UserRound
} from 'lucide-react'

/**
 * @nooa
 * Function: loginView(status: int): string
 * Description: Seleciona a resposta visual da tela React conforme o retorno da API de login.
 * Tests:
 *   case(200).expect("active")
 *   case(401).expect("denied")
 *   case(429).expect("blocked")
 *   case(500).expect("error")
 * Origin: ai
 * Alternatives: Mapear códigos HTTP no componente ou isolá-los em uma função pura.
 * Reason: O formulário e o diagrama precisam mostrar o mesmo estado, inclusive quando a rede falha.
 */
export function loginView(status: number): string {
  if (status === 200) return 'active'
  if (status === 401) return 'denied'
  if (status === 429) return 'blocked'
  return 'error'
}

type Session = {email: string, expires: number}
type Credentials = {email: string, password: string}

function request(path: string, credentials?: Credentials) {
  return fetch('/api/' + path, path === 'session' ? {cache: 'no-store'} : {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(credentials ?? {})
  })
}

function Flow({state}: {state: string}) {
  const ok = state === 'active'
  const failed = ['denied', 'blocked', 'error'].includes(state)
  const pending = state === 'loading'
  const verdict = ok ? 'Sessão ativa' : state === 'blocked' ? 'Bloqueado' : failed ? 'Sem acesso' : 'Aguardando'
  const Icon = ok ? ShieldCheck : failed ? CircleAlert : Clock3
  return <aside className={'flow ' + state} aria-label="Fluxo de autenticação">
    <div className="flow-title"><span>Fluxo de autenticação</span><small><i/> Ao vivo</small></div>
    <div className="diagram">
      <div className={'node ' + (ok || failed || pending ? 'done' : '')}><span><UserRound/></span>
        <div><b>Identificação</b><small>E-mail e senha</small></div>{(ok || pending || failed) && <Check/>}</div>
      <div className="wire"/>
      <div className="node verify"><span><Fingerprint/></span>
        <div><b>Verificação</b><small>{pending ? 'Validando…' : 'Servidor local'}</small></div>{ok && <Check/>}</div>
      <div className="wire"/>
      <div className="node verdict"><span><Icon/></span>
        <div><b>{verdict}</b><small>{ok ? 'Acesso autorizado' : failed ? 'Revise a mensagem' : 'Resultado do login'}</small></div></div>
    </div>
    <div className="flow-note"><LockKeyhole size={15}/> Nenhuma credencial aparece no fluxo.</div>
  </aside>
}

/**
 * @nooa
 * Component: Login
 * Description: Valida o formulário React, a sessão e o fluxo de autenticação no Chromium.
 * Fixture: ./fixture.ts
 * Policy: ./policy.ts
 * Tests:
 *   render().expectVisible("Boas-vindas!").expectEnabled("Entrar")
 *   render().expectSnapshot("Entrar", "- button \"Entrar\"")
 *   render().expectAccessible()
 *   mobile().expectNoOverflow()
 *   click("Entrar").expectValidation("email").expectCalls("/api/login", 0)
 *   submit("badEmail").expectValidation("email")
 *   submit("missingPassword").expectValidation("password")
 *   click("Mostrar senha").expectType("password", "text").click("Ocultar senha").expectType("password", "password")
 *   click("Criar conta").submit("shortPassword").expectValidation("password").expectCalls("/api/register", 0)
 *   click("Criar conta").click("Entrar").expectVisible("Boas-vindas!")
 *   mobile().click("Criar conta").submit("newUser").expectVisible("Você entrou!").expectStatus("/api/register", 201)
 *   click("Criar conta").submit("validUser").expectVisible("Este e-mail já foi cadastrado. Tente entrar.")
 *   mock("/api/register", 500).click("Criar conta").submit("newUser").expectVisible("Não foi possível criar a conta. Confira os dados.")
 *   click("Entrar com conta de teste").expectVisible("Conta de demonstração").expectVisible("Sessão ativa")
 *   submit("validUser").expectVisible("Você entrou!").expectCookie("nooa_session").reload().expectVisible("Você entrou!")
 *   submit("invalidUser").expectVisible("E-mail ou senha incorretos.").expectStatus("/api/login", 401)
 *   submit("invalidUser").repeat(3).expectVisible("Bloqueado").expectDisabled("Entrar").expectStatus("/api/login", 429).expectCalls("/api/login", 3)
 *   submit("invalidUser").repeat(3).expectVisible("Bloqueado").advance(31000).expectEnabled("Entrar").submit("validUser").expectVisible("Você entrou!")
 *   hold("/api/login").submit("validUser").expectDisabled("Aguarde…").expectVisible("Validando…").release().expectVisible("Você entrou!").expectCalls("/api/login", 1)
 *   mock("/api/login", 500).submit("validUser").expectVisible("Não foi possível entrar. Tente novamente.")
 *   offline("/api/login").submit("validUser").expectVisible("Servidor indisponível. Tente novamente.")
 *   mock("/api/session", 500).expectVisible("Não foi possível consultar a sessão.")
 *   submit("validUser").expectVisible("Você entrou!").click("Sair da conta").expectVisible("Boas-vindas!").reload().expectStatus("/api/session", 401)
 *   submit("validUser").expectVisible("Você entrou!").click("Sair da conta").expectVisible("Boas-vindas!").submit("validUser").expectVisible("Você entrou!").expectCalls("/api/login", 2)
 *   mock("/api/logout", 500).submit("validUser").expectVisible("Você entrou!").click("Sair da conta").expectVisible("Não foi possível sair. Tente novamente.")
 *   submit("validUser").expectVisible("Você entrou!").advance(901000).expectVisible("Sua sessão expirou. Entre novamente.")
 * Origin: ai
 * Alternatives: Testes separados do componente ou cenários declarados junto ao formulário.
 * Reason: A API local exercita cookies e bloqueio. Respostas simuladas reproduzem falhas e espera de rede.
 */
export function Login() {
  const [register, setRegister] = useState(false)
  const [show, setShow] = useState(false)
  const [session, setSession] = useState<Session | null>(null)
  const [state, setState] = useState('loading')
  const [message, setMessage] = useState('')
  const [until, setUntil] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const [email, setEmail] = useState('')
  const busy = state === 'loading'

  useEffect(() => {
    let mounted = true
    request('session').then(async res => {
      if (res.status !== 401 && !res.ok) throw Error()
      const data = res.ok ? await res.json() : null
      if (mounted) {
        setSession(data)
        setState(data ? 'active' : 'ready')
      }
    }).catch(() => {
      if (mounted) { setState('error'); setMessage('Não foi possível consultar a sessão.') }
    })
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    if (!session) return
    const timer = setTimeout(() => {
      setSession(null)
      setState('ready')
      setMessage('Sua sessão expirou. Entre novamente.')
    }, Math.max(0, session.expires - Date.now()))
    return () => clearTimeout(timer)
  }, [session])

  useEffect(() => {
    if (!until) return
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((until - Date.now()) / 1000))
      setSeconds(left)
      if (!left) { setUntil(0); setState('ready') }
    }, 250)
    return () => clearInterval(timer)
  }, [until])

  async function enter(credentials: Credentials, create: boolean) {
    setMessage('')
    setState('loading')
    try {
      if (create) {
        const res = await request('register', credentials)
        if (!res.ok) {
          setState('error')
          setMessage(res.status === 409 ? 'Este e-mail já foi cadastrado. Tente entrar.' : 'Não foi possível criar a conta. Confira os dados.')
          return
        }
      }
      const response = await request('login', credentials)
      const next = loginView(response.status)
      const body = await response.json()
      if (next === 'active') { setSession(body); setRegister(false); setShow(false) }
      if (next === 'denied') setMessage('E-mail ou senha incorretos.')
      if (next === 'error') setMessage('Não foi possível entrar. Tente novamente.')
      if (next === 'blocked') {
        setSeconds(Math.ceil((body.until - Date.now()) / 1000))
        setUntil(body.until)
      }
      setState(next)
    } catch {
      setMessage('Servidor indisponível. Tente novamente.')
      setState('error')
    }
  }

  async function leave() {
    setState('loading')
    try {
      if (!(await request('logout')).ok) throw Error()
      setSession(null)
      setEmail('')
      setState('ready')
      setMessage('')
    } catch {
      setState('active')
      setMessage('Não foi possível sair. Tente novamente.')
    }
  }

  function demo() {
    const email = crypto.randomUUID() + '@example.test'
    return enter({email, password: crypto.randomUUID()}, true)
  }

  return <main>
    <section className="account">
      <header><div className="logo">N</div>nooa</header>
      <div className="content">
        {session ? <>
          <div className="success"><ShieldCheck size={32}/></div>
          <h1>Você entrou!</h1>
          <p className="identity">{session.email.endsWith('@example.test') ? 'Conta de demonstração' : session.email}</p>
          <p>Sessão válida até {new Date(session.expires).toLocaleTimeString('pt-BR')}.</p>
          <button disabled={busy} className="primary" onClick={leave}><LogOut/> Sair da conta</button>
          {message && <p role="alert">{message}</p>}
        </> : <>
          <h1>{register ? 'Criar conta' : 'Boas-vindas!'}</h1>
          <p>{register ? 'Use dados fictícios para experimentar o login.' : 'Entre com sua conta para continuar.'}</p>
          <form onSubmit={e => {
            e.preventDefault()
            const password = String(new FormData(e.currentTarget).get('password'))
            void enter({email, password}, register)
          }}>
            <label htmlFor="email">E-mail</label>
            <div className="input"><Mail/><input id="email" type="email" autoComplete="username" placeholder="voce@exemplo.com" required maxLength={254}
              disabled={busy} value={email} onChange={e => setEmail(e.target.value)}/></div>
            <label htmlFor="password">Senha</label>
            <div className="input"><KeyRound/><input key={String(register)} id="password" type={show ? 'text' : 'password'} name="password"
              autoComplete={register ? 'new-password' : 'current-password'} maxLength={128} minLength={register ? 15 : 1}
              placeholder={register ? 'No mínimo 15 caracteres' : 'Digite sua senha'} required/>
              <button type="button" aria-label={show ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setShow(!show)}>{show ? <EyeOff/> : <Eye/>}</button>
            </div>
            {(message || until > 0) && <div className="error-text" role="alert">
              {until ? 'Muitas tentativas. Tente novamente em ' + seconds + ' s.' : message}
            </div>}
            <button className="primary" disabled={busy || !!until}>{busy ? 'Aguarde…' : register ? 'Criar conta e entrar' : 'Entrar'}<ArrowRight/></button>
          </form>
          {!register && <><div className="or">ou</div>
            <button className="secondary" onClick={demo} disabled={busy || !!until}><Play/> Entrar com conta de teste</button></>}
          <div className="switch">{register ? 'Já tem uma conta?' : 'Primeiro acesso?'} <button onClick={() => {
            setRegister(!register); setShow(false); setMessage(''); setState('ready')
          }} disabled={busy || !!until}>{register ? 'Entrar' : 'Criar conta'}</button></div>
        </>}
      </div>
      <footer><i/> Ambiente local <span>·</span> Dados temporários</footer>
    </section>
    <Flow state={state}/>
  </main>
}
