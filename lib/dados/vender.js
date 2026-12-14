/**
 * Conta de quem só compra passando a anunciar — `POST /perfis/meu/vender`.
 *
 * Devolve a sessão relida do servidor: o tipo de perfil muda o painel inteiro,
 * e a cópia guardada no navegador ainda diria `cliente`.
 */

import api from '@/lib/api';
import { atualizarSessaoSalva } from '@/lib/dados/auth';

export async function comecarAVender(tipo) {
  await api.post('/perfis/meu/vender', { tipo });
  const sessao = await api.get('/auth/eu');
  atualizarSessaoSalva(sessao);
  return sessao;
}
