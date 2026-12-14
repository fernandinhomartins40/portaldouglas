/** Portão do painel: entrar com e-mail e senha e, para dono e editor, o código do app autenticador. */
import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ErroApi } from './api';
import type { Sessao } from './tipos';

const CHAVE = ['sessao'];

export function useSessao() {
  return useQuery({
    queryKey: CHAVE,
    queryFn: () => api<Sessao>('/api/auth/me').catch((e: unknown) => (e instanceof ErroApi && e.status === 401 ? null : Promise.reject(e))),
    staleTime: 5 * 60_000,
  });
}

export function useSair() {
  const qc = useQueryClient();
  return () =>
    api('/api/auth/logout', { method: 'POST' })
      .catch(() => undefined)
      .then(() => {
        qc.clear();
        qc.setQueryData(CHAVE, null);
      });
}

export function Portao({ children }: { children: ReactNode }) {
  const sessao = useSessao();
  if (sessao.isPending) return <p className="carregando tela">Carregando…</p>;
  if (sessao.isError)
    return (
      <Moldura titulo="Não conseguimos abrir o painel">
        <p className="erro" role="alert">{sessao.error.message}</p>
        <button className="botao primario" onClick={() => void sessao.refetch()}>Tentar de novo</button>
      </Moldura>
    );
  if (!sessao.data) return <Entrar />;
  if (sessao.data.doisFatores === 'ativar') return <AtivarDoisFatores email={sessao.data.usuario.email} />;
  if (sessao.data.doisFatores === 'verificar') return <ConfirmarCodigo />;
  return children;
}

function Moldura({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <main className="entrada">
      <div className="entrada-cartao">
        <img src={`${import.meta.env.BASE_URL}logo-portal-douglas.png`} alt="Portal Douglas" className="entrada-logo" width={223} height={50} />
        <h1 className="hl">{titulo}</h1>
        {children}
      </div>
    </main>
  );
}

function Entrar() {
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const entrar = useMutation({
    mutationFn: () => api<Sessao>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, senha }) }),
    onSuccess: (s) => qc.setQueryData(CHAVE, s),
  });
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    entrar.mutate();
  };
  return (
    <Moldura titulo="Painel da redação">
      <form className="pilha" onSubmit={enviar}>
        <label className="campo">
          E-mail
          <input className="fld" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="campo">
          Senha
          <input className="fld" type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
        </label>
        {entrar.error && <p className="erro" role="alert">{entrar.error.message}</p>}
        <button className="botao primario grande" disabled={entrar.isPending}>
          {entrar.isPending ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </Moldura>
  );
}

function CampoCodigo({ valor, mudar, recuperacao }: { valor: string; mudar: (v: string) => void; recuperacao?: boolean }) {
  return (
    <label className="campo">
      {recuperacao ? 'Código de recuperação' : 'Código de 6 números do app'}
      <input
        className="fld codigo"
        required
        autoFocus
        autoComplete="one-time-code"
        inputMode={recuperacao ? 'text' : 'numeric'}
        pattern={recuperacao ? undefined : '[0-9]{6}'}
        maxLength={recuperacao ? 11 : 6}
        placeholder={recuperacao ? 'ABCDE-FGHJK' : '000000'}
        value={valor}
        onChange={(e) => mudar(recuperacao ? e.target.value.toUpperCase() : e.target.value.replace(/\D/g, ''))}
      />
    </label>
  );
}

function AtivarDoisFatores({ email }: { email: string }) {
  const qc = useQueryClient();
  const sair = useSair();
  const [codigo, setCodigo] = useState('');
  const [copiado, setCopiado] = useState(false);
  // POST, mas idempotente o bastante: cada chamada gera um segredo novo, então só uma vez por tela.
  const inicio = useQuery({
    queryKey: ['2fa-iniciar'],
    queryFn: () => api<{ qrSvg: string; uri: string; chaveManual: string }>('/api/auth/2fa/iniciar', { method: 'POST' }),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });
  const ativar = useMutation({
    mutationFn: () => api<{ codigosRecuperacao: string[] }>('/api/auth/2fa/ativar', { method: 'POST', body: JSON.stringify({ codigo }) }),
  });

  if (ativar.data) {
    const lista = ativar.data.codigosRecuperacao.join('\n');
    return (
      <Moldura titulo="Guarde seus códigos de recuperação">
        <p>Se você perder o celular, cada um destes códigos entra no painel uma vez no lugar do código do app. Guarde num lugar seguro, fora do celular.</p>
        <ul className="codigos">
          {ativar.data.codigosRecuperacao.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <div className="linha-botoes">
          <button className="botao" onClick={() => void navigator.clipboard?.writeText(lista).then(() => setCopiado(true))}>
            {copiado ? 'Copiados' : 'Copiar os códigos'}
          </button>
          <button className="botao primario" onClick={() => qc.setQueryData<Sessao | null>(CHAVE, (s) => s && { ...s, doisFatores: null })}>
            Já guardei, continuar
          </button>
        </div>
      </Moldura>
    );
  }

  return (
    <Moldura titulo="Ative o login em duas etapas">
      <p>Para proteger o portal, quem publica entra com a senha e com um código que muda a cada 30 segundos no celular.</p>
      <ol className="passos">
        <li>Instale um app autenticador no celular (Google Authenticator, Microsoft Authenticator ou outro).</li>
        <li>
          No app, adicione uma conta lendo o QR code abaixo.
          {inicio.isPending && <span className="carregando"> Gerando o QR code…</span>}
          {inicio.error && <span className="erro"> {inicio.error.message}</span>}
          {inicio.data && (
            <span className="qr">
              <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(inicio.data.qrSvg)}`} alt="QR code para o app autenticador" width={220} height={220} />
              <a className="botao" href={inicio.data.uri}>Está no celular? Abrir no app autenticador</a>
              <small>
                Ou digite a chave: <code>{inicio.data.chaveManual}</code> (conta {email})
              </small>
            </span>
          )}
        </li>
        <li>Digite o código que aparece no app.</li>
      </ol>
      <form
        className="pilha"
        onSubmit={(e) => {
          e.preventDefault();
          ativar.mutate();
        }}
      >
        <CampoCodigo valor={codigo} mudar={setCodigo} />
        {ativar.error && <p className="erro" role="alert">{ativar.error.message}</p>}
        <button className="botao primario grande" disabled={ativar.isPending || !inicio.data}>Ativar</button>
        <button type="button" className="botao-link" onClick={() => void sair()}>Sair</button>
      </form>
    </Moldura>
  );
}

function ConfirmarCodigo() {
  const qc = useQueryClient();
  const sair = useSair();
  const [codigo, setCodigo] = useState('');
  const [recuperacao, setRecuperacao] = useState(false);
  const verificar = useMutation({
    mutationFn: () => api('/api/auth/2fa/verificar', { method: 'POST', body: JSON.stringify({ codigo }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVE }),
  });
  return (
    <Moldura titulo="Confirme que é você">
      <p>{recuperacao ? 'Digite um dos códigos de recuperação que você guardou.' : 'Abra o app autenticador no celular e digite o código do Portal Douglas.'}</p>
      <form
        className="pilha"
        onSubmit={(e) => {
          e.preventDefault();
          verificar.mutate();
        }}
      >
        <CampoCodigo key={String(recuperacao)} valor={codigo} mudar={setCodigo} recuperacao={recuperacao} />
        {verificar.error && <p className="erro" role="alert">{verificar.error.message}</p>}
        <button className="botao primario grande" disabled={verificar.isPending}>Confirmar</button>
        <button
          type="button"
          className="botao-link"
          onClick={() => {
            setRecuperacao(!recuperacao);
            setCodigo('');
          }}
        >
          {recuperacao ? 'Usar o código do app' : 'Perdi o celular: usar um código de recuperação'}
        </button>
        <button type="button" className="botao-link" onClick={() => void sair()}>Sair</button>
      </form>
    </Moldura>
  );
}
