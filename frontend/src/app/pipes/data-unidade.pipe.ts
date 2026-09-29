import { Pipe, PipeTransform } from '@angular/core';

@Pipe({ name: 'dataUnidade' })
export class DataUnidadePipe implements PipeTransform {
  transform(valor: string | null | undefined, timezone?: string | null, formato: 'dataHora' | 'hora' = 'dataHora'): string {
    if (!valor || !Number.isFinite(Date.parse(valor))) return 'Data não disponível';
    const opcoes: Intl.DateTimeFormatOptions = { timeZone: timezone || 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'shortOffset' };
    if (formato === 'dataHora') Object.assign(opcoes, { day: '2-digit', month: '2-digit', year: 'numeric' });
    try {
      const texto = new Intl.DateTimeFormat('pt-BR', opcoes).format(new Date(valor));
      return timezone ? texto : `${texto} (fuso não registrado)`;
    } catch { return `${new Date(valor).toISOString()} (fuso inválido)`; }
  }
}
