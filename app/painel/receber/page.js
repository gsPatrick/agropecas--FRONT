'use client';

/**
 * /painel/receber — conectar a conta do Mercado Pago.
 *
 * É o passo que liga o "Comprar agora" dos anúncios do vendedor: o pagamento
 * cai direto na conta dele, e a plataforma fica só com a comissão. Sem a
 * conexão o anúncio segue funcionando por WhatsApp e chat.
 *
 * Também é a tela de boas-vindas depois do cadastro (`?primeiro=1`) e a que
 * recebe o resultado do Mercado Pago (`?mp=ok|recusado|erro`).
 */

import { useEffect, useState } from 'react';
import PainelTopo from '@/components/PainelTopo/PainelTopo';
import PainelCartao from '@/components/PainelCartao/PainelCartao';
import Button from '@/components/Button/Button';
import Esqueleto from '@/components/Esqueleto/Esqueleto';
import Icon from '@/components/Icon/Icon';
import { useAviso } from '@/components/Aviso/AvisoProvider';
import { useSessao, retornoSeguro } from '@/lib/sessao';
import { useRouter } from 'next/navigation';
import { situacaoConexaoMp, iniciarConexaoMp, desconectarMp, CHAVE_ADIADO } from '@/lib/dados/conexao-mp';
import styles from './page.module.css';

const PASSOS = [
  'Você entra na sua conta do Mercado Pago (ou cria uma, é grátis).',
  'Autoriza a AgroPeças MT a criar cobranças em seu nome. Nunca vemos sua senha.',
  'Pronto: seus anúncios ganham o botão “Comprar agora” e o dinheiro cai direto na sua conta.',
];

export default function ReceberPage() {
  const { perfil } = useSessao();
  const aviso = useAviso();
  const router = useRouter();

  const [estado, setEstado] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [primeiro, setPrimeiro] = useState(false);

  useEffect(() => {
    const parametros = new URLSearchParams(window.location.search);
    setPrimeiro(parametros.get('primeiro') === '1');

    const resultado = parametros.get('mp');
    if (resultado === 'ok') aviso.sucesso('Conta do Mercado Pago conectada!');
    if (resultado === 'recusado') aviso.erro('A autorização foi cancelada. Você pode tentar de novo quando quiser.');
    if (resultado === 'erro') aviso.erro('Não foi possível concluir a conexão. Tente de novo.');

    const controle = new AbortController();
    situacaoConexaoMp({ sinal: controle.signal })
      .then(setEstado)
      .catch((erro) => {
        if (erro.name === 'AbortError') return;
        setEstado({ conectado: false, disponivel: false });
        aviso.erro(erro.message);
      });
    return () => controle.abort();
  }, [aviso]);

  async function conectar() {
    setOcupado(true);
    try {
      const { url } = await iniciarConexaoMp();
      window.location.href = url;
    } catch (erro) {
      aviso.erro(erro.message);
      setOcupado(false);
    }
  }

  function adiar() {
    try {
      sessionStorage.setItem(CHAVE_ADIADO, '1');
    } catch {
      /* sem sessionStorage a pessoa só segue para o painel */
    }
    const voltar = new URLSearchParams(window.location.search).get('voltar');
    router.push(retornoSeguro(voltar) || '/painel');
  }

  async function desconectar() {
    setOcupado(true);
    try {
      await desconectarMp();
      setEstado((atual) => ({ ...atual, conectado: false }));
      aviso.sucesso('Conta desconectada. Seus anúncios voltam a aceitar só contato direto.');
    } catch (erro) {
      aviso.erro(erro.message);
    } finally {
      setOcupado(false);
    }
  }

  const conectado = Boolean(estado?.conectado);

  return (
    <>
      <PainelTopo
        perfil={perfil}
        titulo={primeiro ? 'Bem-vindo! Falta um passo' : 'Receber pagamentos'}
        descricao="Conecte sua conta do Mercado Pago para vender pelo site. O dinheiro cai direto na sua conta, na hora."
      />

      <div className={styles.pilha}>
        {!estado ? (
          <Esqueleto altura={180} />
        ) : (
          <PainelCartao
            titulo={conectado ? 'Conta do Mercado Pago conectada' : 'Conectar o Mercado Pago'}
            icone="store"
            descricao={
              conectado
                ? 'Seus anúncios de peças já mostram o botão “Comprar agora”.'
                : 'Sem a conexão, seus anúncios aceitam só contato por WhatsApp e chat.'
            }
          >
            {conectado ? (
              <div className={styles.status}>
                <span className={styles.selo}>
                  <Icon name="check" size={14} /> Conectada
                </span>
                <Button variant="outline" onClick={desconectar} disabled={ocupado}>
                  Desconectar
                </Button>
              </div>
            ) : (
              <>
                <ol className={styles.passos}>
                  {PASSOS.map((passo) => (
                    <li key={passo}>{passo}</li>
                  ))}
                </ol>

                {estado.disponivel === false ? (
                  <p className={styles.aviso}>
                    A conexão com o Mercado Pago ainda não está disponível. Tente novamente mais tarde.
                  </p>
                ) : null}

                <div className={styles.status}>
                  <Button iconRight="arrow-right" onClick={conectar} disabled={ocupado || estado.disponivel === false}>
                    {ocupado ? 'Abrindo o Mercado Pago…' : 'Conectar Mercado Pago'}
                  </Button>
                  {primeiro ? (
                    <Button variant="ghost" onClick={adiar}>
                      Fazer depois
                    </Button>
                  ) : null}
                </div>
              </>
            )}
          </PainelCartao>
        )}

        <PainelCartao
          titulo="Como funciona o pagamento"
          icone="lock"
          descricao="O comprador paga pelo Mercado Pago e a venda é dividida na hora."
        >
          <ul className={styles.lista}>
            <li>O valor da peça cai direto na <strong>sua</strong> conta do Mercado Pago.</li>
            <li>A AgroPeças MT recebe apenas a comissão, descontada no próprio pagamento.</li>
            <li>A taxa do Mercado Pago é descontada do seu recebimento, como em qualquer venda.</li>
            <li>Se houver estorno, a devolução ao comprador sai do saldo da sua conta.</li>
          </ul>
        </PainelCartao>
      </div>
    </>
  );
}
