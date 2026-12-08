/**
 * Conta do Mercado Pago do vendedor (split de pagamentos).
 *
 *   GET    /pagamentos/conexao           → { conectado, disponivel, mpUserId? }
 *   POST   /pagamentos/conexao/iniciar   → { url } do Mercado Pago, para onde o vendedor segue
 *   DELETE /pagamentos/conexao           → desconecta
 *
 * O dinheiro de cada venda cai direto nesta conta; a plataforma recebe só a
 * comissão, separada no próprio pagamento.
 */

import api from '@/lib/api';

/** "Fazer depois" vale até fechar a aba: no próximo acesso a conexão é oferecida de novo */
export const CHAVE_ADIADO = 'agropecas:conexao-mp-adiada';

export const situacaoConexaoMp = (opcoes) => api.get('/pagamentos/conexao', undefined, opcoes);
export const iniciarConexaoMp = () => api.post('/pagamentos/conexao/iniciar', {});
export const desconectarMp = () => api.delete('/pagamentos/conexao');
