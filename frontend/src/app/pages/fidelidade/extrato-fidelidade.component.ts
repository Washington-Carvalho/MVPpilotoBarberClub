import { DatePipe } from '@angular/common';
import { Component, input } from '@angular/core';
import { MovimentoFidelidade } from '../../services/fidelidade.service';

@Component({
  selector: 'app-extrato-fidelidade', imports: [DatePipe], styleUrl: './fidelidade.scss',
  template: `
    <div class="extrato">
      @for (item of itens(); track item._id) {
        <article class="movimento">
          <div><strong>{{rotulos[item.tipo]}} @if(item.cliente) { · {{item.cliente.nome}} }</strong>
            <p>{{item.descricao}}</p><small>{{item.data | date:'dd/MM/yyyy HH:mm'}} · horário local</small>
            @if(item.programaVersao) {<small> · Regra v{{item.programaVersao}}</small>}
          </div>
          <strong class="pontos" [class.debito]="item.pontos < 0">{{item.pontos > 0 ? '+' : ''}}{{item.pontos}} pts</strong>
        </article>
      }
    </div>`
})
export class ExtratoFidelidadeComponent {
  readonly itens = input.required<MovimentoFidelidade[]>();
  readonly rotulos = { credito: 'Crédito', resgate: 'Resgate', ajuste: 'Ajuste' };
}
