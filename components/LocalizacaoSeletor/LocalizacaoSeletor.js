'use client';

/**
 * Como o anunciante informa onde a peça ou o serviço está.
 *
 * Três caminhos, e **nenhum é obrigatório** — regra registrada em
 * `Maturacao/05_perfis_e_funcoes.md` §9.1.1:
 *
 *   · **Mapa** — marca o ponto e o endereço é resolvido a partir dele
 *   · **CEP** — digita o CEP e o resto vem preenchido
 *   · **Texto** — escreve à mão, sem mapa
 *
 * O texto livre existe porque no campo há endereço sem CEP útil e sem ponto
 * reconhecível («Fazenda Santa Luzia, km 42 da MT-140»). Obrigar mapa ou CEP
 * travaria o cadastro de quem a plataforma mais quer atender.
 *
 * Trocar de aba **não apaga** o que já foi preenchido: quem tenta pelo CEP,
 * não acha e vai para o texto não pode perder o número que já digitou.
 */

import { useRef, useState } from 'react';
import Field from '@/components/Field/Field';
import Input from '@/components/Input/Input';
import Icon from '@/components/Icon/Icon';
import MapaPicker from '@/components/MapaPicker/MapaPicker';
import { consultarCep as buscarCep, cidadeDoPonto, buscarMunicipios } from '@/lib/dados/localizacao';
import styles from './LocalizacaoSeletor.module.css';

const MODOS = [
  { id: 'mapa', rotulo: 'No mapa', icone: 'pin', ajuda: 'Marque o ponto onde a peça está.' },
  { id: 'cep', rotulo: 'Por CEP', icone: 'search', ajuda: 'Informe o CEP e conferimos o endereço.' },
  { id: 'texto', rotulo: 'Escrever', icone: 'edit', ajuda: 'Sem CEP nem mapa — descreva como se chega.' },
];

/* acima disso a "minha localização" não serve para dizer a cidade */
const MARGEM_MAXIMA_M = 5000;

const somenteDigitos = (valor) => valor.replace(/\D/g, '');

const mascararCep = (valor) => {
  const digitos = somenteDigitos(valor).slice(0, 8);
  return digitos.length > 5 ? `${digitos.slice(0, 5)}-${digitos.slice(5)}` : digitos;
};

export default function LocalizacaoSeletor({ valor, onChange }) {
  const [modo, setModo] = useState('cep');
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [erroCep, setErroCep] = useState('');
  const [avisoLocal, setAvisoLocal] = useState('');
  /* só a resposta da consulta mais recente vale: a rede não respeita a ordem */
  const pedidoCep = useRef(0);
  const pedidoPonto = useRef(0);
  const pedidoBusca = useRef(0);

  /* busca da aba do mapa: aceita CEP ou nome e leva o mapa até lá. Marcar
     continua sendo clique no mapa — isto só poupa o arrasto desde o estado
     inteiro até a cidade certa */
  const [busca, setBusca] = useState('');
  const [achados, setAchados] = useState([]);
  const [alvo, setAlvo] = useState(null);

  /* CEP e endereço são buscas diferentes: uma é numérica e exata, a outra é
     texto e aproximada. Antes o campo adivinhava pelo número de dígitos, o que
     funcionava mas não dizia à pessoa o que ele aceitava */
  const [modoBusca, setModoBusca] = useState('texto');
  const [semResultado, setSemResultado] = useState(false);

  /* na forma de função: as consultas respondem depois, e partir do `valor` de
     quando foram disparadas apagaria o que a pessoa fez nesse meio-tempo */
  const atualizar = (mudancas) => onChange((atual) => ({ ...atual, ...mudancas }));

  const SEM_CIDADE = { municipio: null, municipioId: null, logradouro: null, bairro: null };

  const doEndereco = (endereco) => ({
    municipio: endereco.municipioNome,
    municipioId: endereco.municipioId,
    uf: endereco.uf,
    logradouro: endereco.logradouro,
    bairro: endereco.bairro,
    latitude: endereco.latitude,
    longitude: endereco.longitude,
  });

  /* ── CEP ──────────────────────────────────────────────── */
  async function consultarCep(cepDigitado) {
    const digitos = somenteDigitos(cepDigitado);
    if (digitos.length !== 8) return;

    const pedido = ++pedidoCep.current;
    setBuscandoCep(true);
    setErroCep('');

    try {
      const endereco = await buscarCep(digitos);
      if (pedido !== pedidoCep.current) return;

      if (!endereco) {
        setErroCep('CEP não encontrado. Você pode escrever o endereço à mão.');
        atualizar(SEM_CIDADE);
        return;
      }

      /* o CEP dá o endereço, não o ponto exato: a coordenada é a da cidade */
      atualizar({ origem: 'cep', ...doEndereco(endereco), precisao: 'aproximada' });
    } catch (erro) {
      if (pedido === pedidoCep.current) {
        setErroCep(erro.message || 'Não foi possível consultar o CEP agora.');
      }
    } finally {
      if (pedido === pedidoCep.current) setBuscandoCep(false);
    }
  }

  /* ── ponto no mapa ────────────────────────────────────── */
  async function marcarPonto(latitude, longitude) {
    const pedido = ++pedidoPonto.current;
    setAvisoLocal('');
    atualizar({ origem: 'mapa', latitude, longitude, precisao: 'exata', ...SEM_CIDADE });

    try {
      const endereco = await cidadeDoPonto(latitude, longitude);
      if (endereco && pedido === pedidoPonto.current) {
        atualizar({
          municipio: endereco.municipioNome,
          municipioId: endereco.municipioId,
          uf: endereco.uf,
        });
      }
    } catch {
      /* sem o nome da cidade o ponto continua valendo */
    }
  }

  /* ── busca dentro do mapa ─────────────────────────────── */
  async function buscarNoMapa(texto) {
    const porCep = modoBusca === 'cep';
    const valorCampo = porCep ? mascararCep(texto) : texto;
    const pedido = ++pedidoBusca.current;

    setBusca(valorCampo);
    setSemResultado(false);
    setAchados([]);

    const termo = porCep ? somenteDigitos(valorCampo) : valorCampo.trim();
    if (porCep ? termo.length < 8 : termo.length < 3) return;

    try {
      let encontrados;

      if (porCep) {
        const endereco = await buscarCep(termo);
        encontrados = endereco?.latitude
          ? [
              {
                id: termo,
                nome: endereco.logradouro || endereco.municipioNome,
                detalhe: `${endereco.municipioNome} · ${endereco.uf}`,
                latitude: endereco.latitude,
                longitude: endereco.longitude,
              },
            ]
          : [];
      } else {
        const municipios = await buscarMunicipios(termo);
        encontrados = municipios
          .filter((m) => m.latitude && m.longitude)
          .map((m) => ({ id: m.id, nome: m.nome, detalhe: m.uf, latitude: m.latitude, longitude: m.longitude }));
      }

      if (pedido !== pedidoBusca.current) return;
      setAchados(encontrados);
      setSemResultado(encontrados.length === 0);
    } catch {
      if (pedido === pedidoBusca.current) setSemResultado(true);
    }
  }

  function trocarModoBusca(novoModo) {
    /* limpa ao trocar: um CEP meio digitado não é um endereço, e deixá-lo no
       campo faria a busca por texto procurar por «7855» */
    setModoBusca(novoModo);
    setBusca('');
    setAchados([]);
    setSemResultado(false);
  }

  function irPara(lugar) {
    /* move o mapa e já marca o ponto: quem buscou um endereço quer o pino ali,
       e ainda pode arrastar para acertar */
    setAlvo({ latitude: lugar.latitude, longitude: lugar.longitude, zoom: 14 });
    marcarPonto(lugar.latitude, lugar.longitude);
    setAchados([]);
    setSemResultado(false);
    setBusca(lugar.nome);
  }

  /* ── mapa ─────────────────────────────────────────────── */
  function usarLocalizacaoAtual() {
    if (!navigator.geolocation) return;
    setAvisoLocal('');

    navigator.geolocation.getCurrentPosition(
      (posicao) => {
        /* computador sem GPS costuma se localizar pelo provedor de internet,
           com margem de muitos quilômetros: marcar isso poria o anúncio em
           outra cidade */
        if (posicao.coords.accuracy > MARGEM_MAXIMA_M) {
          setAvisoLocal(
            'Este aparelho só informou uma localização aproximada, que pode apontar outra cidade. Busque pela cidade ou CEP, ou toque no mapa.'
          );
          return;
        }

        const latitude = Number(posicao.coords.latitude.toFixed(5));
        const longitude = Number(posicao.coords.longitude.toFixed(5));

        setAlvo({ latitude, longitude, zoom: 16 });
        marcarPonto(latitude, longitude);
      },
      () => {
        setAvisoLocal('Não foi possível ler sua localização. Busque pela cidade ou CEP.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  const temCoordenada = Boolean(valor.latitude && valor.longitude);

  return (
    <div className={styles.root}>
      <div className={styles.abas} role="tablist" aria-label="Como informar o endereço">
        {MODOS.map((opcao) => (
          <button
            key={opcao.id}
            type="button"
            role="tab"
            aria-selected={modo === opcao.id}
            className={`${styles.aba} ${modo === opcao.id ? styles.abaAtiva : ''}`}
            onClick={() => setModo(opcao.id)}
          >
            <Icon name={opcao.icone} size={16} />
            {opcao.rotulo}
          </button>
        ))}
      </div>

      <p className={styles.ajuda}>{MODOS.find((m) => m.id === modo).ajuda}</p>

      {modo === 'cep' ? (
        <div className={styles.corpo}>
          <Field label="CEP" htmlFor="loc-cep" error={erroCep}>
            <Input
              id="loc-cep"
              inputMode="numeric"
              placeholder="00000-000"
              iconLeft="pin"
              value={valor.cep || ''}
              onChange={(evento) => {
                const mascarado = mascararCep(evento.target.value);
                atualizar({ cep: mascarado });
                if (somenteDigitos(mascarado).length === 8) consultarCep(mascarado);
                else {
                  pedidoCep.current += 1;
                  setBuscandoCep(false);
                  setErroCep('');
                }
              }}
            />
          </Field>

          {buscandoCep ? <p className={styles.estado}>Consultando CEP…</p> : null}

          {valor.municipio && valor.origem === 'cep' ? (
            <div className={styles.resultado}>
              <Icon name="check" size={15} className={styles.resultadoIcone} />
              <span>
                {[valor.logradouro, valor.bairro].filter(Boolean).join(', ')}
                {valor.logradouro || valor.bairro ? ' — ' : ''}
                <strong>{valor.municipio} · {valor.uf}</strong>
              </span>
            </div>
          ) : null}

          <Field label="Número e complemento" htmlFor="loc-numero" hint="Opcional">
            <Input
              id="loc-numero"
              placeholder="Ex.: 1420, galpão 3"
              value={valor.numero || ''}
              onChange={(evento) => atualizar({ numero: evento.target.value })}
            />
          </Field>
        </div>
      ) : null}

      {modo === 'texto' ? (
        <div className={styles.corpo}>
          <Field
            label="Endereço"
            htmlFor="loc-texto"
            hint="Escreva como alguém chegaria até aí."
          >
            <Input
              id="loc-texto"
              as="textarea"
              rows={3}
              placeholder="Ex.: Fazenda Santa Luzia, km 42 da MT-140, depois da ponte do rio Verde"
              value={valor.enderecoLivre || ''}
              onChange={(evento) =>
                atualizar({
                  origem: 'texto',
                  enderecoLivre: evento.target.value,
                  precisao: 'municipio',
                })
              }
            />
          </Field>

          <p className={styles.nota}>
            Sem mapa, o anúncio aparece com a localização do município. Ainda funciona na busca.
          </p>
        </div>
      ) : null}

      {modo === 'mapa' ? (
        <div className={styles.corpo}>
          {/* buscar leva o mapa até o lugar. Marcar continua sendo no mapa —
              isto só evita arrastar desde o estado inteiro até a rua certa */}
          <div className={styles.busca}>
            <div className={styles.buscaTopo}>
              <span className={styles.buscaRotulo}>Encontrar no mapa</span>

              <div className={styles.buscaModos} role="tablist" aria-label="Buscar por">
                <button
                  type="button"
                  role="tab"
                  aria-selected={modoBusca === 'texto'}
                  className={`${styles.buscaModo} ${modoBusca === 'texto' ? styles.buscaModoAtivo : ''}`}
                  onClick={() => trocarModoBusca('texto')}
                >
                  Cidade
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={modoBusca === 'cep'}
                  className={`${styles.buscaModo} ${modoBusca === 'cep' ? styles.buscaModoAtivo : ''}`}
                  onClick={() => trocarModoBusca('cep')}
                >
                  CEP
                </button>
              </div>
            </div>

            {/* o campo e a lista ficam no mesmo bloco relativo: a lista flutua
                por cima do mapa em vez de empurrá-lo para baixo, que fazia a
                página saltar a cada letra digitada */}
            <div className={styles.buscaCampo}>
              <Input
                id="loc-busca"
                iconLeft="search"
                autoComplete="off"
                inputMode={modoBusca === 'cep' ? 'numeric' : 'text'}
                placeholder={
                  modoBusca === 'cep' ? '00000-000' : 'Nome da cidade'
                }
                aria-label={modoBusca === 'cep' ? 'Buscar por CEP' : 'Buscar por cidade'}
                value={busca}
                onChange={(evento) => buscarNoMapa(evento.target.value)}
              />

              {achados.length ? (
                <ul className={styles.dropdown} role="listbox">
                  {achados.map((lugar) => (
                    <li key={lugar.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected="false"
                        className={styles.opcao}
                        onClick={() => irPara(lugar)}
                      >
                        <Icon name="pin" size={16} className={styles.opcaoIcone} />

                        <span className={styles.opcaoTexto}>
                          <strong>{lugar.nome}</strong>
                          {lugar.detalhe ? <span>{lugar.detalhe}</span> : null}
                        </span>

                        <Icon name="arrow-right" size={14} className={styles.opcaoSeta} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}

              {semResultado ? (
                <p className={styles.semResultado}>
                  {modoBusca === 'cep'
                    ? 'CEP não encontrado. Você pode marcar direto no mapa.'
                    : 'Nada encontrado com esse nome. Marque direto no mapa.'}
                </p>
              ) : null}
            </div>

            <p className={styles.buscaAjuda}>
              Escolher um resultado leva o mapa até lá e já marca o ponto — depois é só arrastar
              o pino para acertar.
            </p>
          </div>

          <button type="button" className={styles.botaoLocal} onClick={usarLocalizacaoAtual}>
            <Icon name="pin" size={17} />
            Usar minha localização agora
          </button>

          {avisoLocal ? (
            <p className={styles.nota} role="alert">
              {avisoLocal}
            </p>
          ) : null}

          <MapaPicker
            latitude={valor.latitude}
            longitude={valor.longitude}
            alvo={alvo}
            onMarcar={({ latitude, longitude }) => marcarPonto(latitude, longitude)}
          />

          {temCoordenada ? (
            <div className={styles.resultado}>
              <Icon name="check" size={15} className={styles.resultadoIcone} />
              <span>
                Ponto marcado
                {valor.municipio ? (
                  <>
                    {' '}em <strong>{valor.municipio} · {valor.uf}</strong>
                  </>
                ) : (
                  ''
                )}
              </span>
            </div>
          ) : (
            <p className={styles.nota}>
              Nenhum ponto marcado ainda. Toque no mapa para marcar.
            </p>
          )}
        </div>
      ) : null}

      <label className={styles.privacidade}>
        <input
          type="checkbox"
          checked={valor.exibirExato || false}
          onChange={(evento) => atualizar({ exibirExato: evento.target.checked })}
        />
        <span>
          <strong>Mostrar o endereço exato no anúncio</strong>
          <span className={styles.privacidadeAjuda}>
            Desmarcado, aparece só o município e a região aproximada. É o padrão para quem
            anuncia de casa.
          </span>
        </span>
      </label>
    </div>
  );
}
