/**
 * Endereço pela API: CEP, cidade de um ponto no mapa e busca de município.
 * Cada resposta de endereço já vem com o `municipioId` da nossa tabela.
 */

import api from '@/lib/api';

export async function consultarCep(digitos) {
  const dados = await api.get(`/localizacao/cep/${digitos}`);
  return dados?.encontrado ? dados.endereco : null;
}

export async function cidadeDoPonto(latitude, longitude) {
  const dados = await api.get(`/localizacao/reverso?latitude=${latitude}&longitude=${longitude}`);
  return dados?.encontrado ? dados.endereco : null;
}

export const buscarMunicipios = (texto) =>
  api.get(`/localizacao/municipios?porPagina=8&busca=${encodeURIComponent(texto)}`);
