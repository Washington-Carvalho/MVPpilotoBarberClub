import { Pipe, PipeTransform } from '@angular/core';

// Somente apresentação: não altera valores enviados à API nem transições de status.
const rotulos: Readonly<Record<string, string>> = {
  agendado: 'Agendado', confirmado: 'Confirmado', em_atendimento: 'Em atendimento',
  concluido: 'Concluído', cancelado: 'Cancelado', ativa: 'Ativa', pendente: 'Pendente',
  suspensa: 'Suspensa', cancelada: 'Cancelada', expirada: 'Expirada',
  pix_presencial: 'PIX presencial', dinheiro: 'Dinheiro', cartao_presencial: 'Cartão na barbearia',
  outro: 'Outro', pago: 'Pago', confirmado_manual: 'Confirmado manualmente',
};
@Pipe({ name: 'rotuloApresentacao' })
export class RotuloApresentacaoPipe implements PipeTransform {
  transform(valor: string | null | undefined): string {
    return valor ? rotulos[valor] ?? valor : 'Não informado';
  }
}
