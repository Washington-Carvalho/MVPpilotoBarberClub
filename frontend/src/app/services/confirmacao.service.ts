import { Injectable, signal } from '@angular/core';
@Injectable({providedIn:'root'})
export class ConfirmacaoService{
 readonly aberto=signal(false);readonly titulo=signal('Confirmar exclusão');readonly mensagem=signal('');readonly acao=signal('Sim, excluir');private resolver?: (valor:boolean)=>void;
 pedir(mensagem:string,titulo='Confirmar exclusão',acao='Sim, excluir'):Promise<boolean>{if(this.aberto())return Promise.resolve(false);this.titulo.set(titulo);this.mensagem.set(mensagem);this.acao.set(acao);this.aberto.set(true);return new Promise(resolve=>this.resolver=resolve);}
 responder(valor:boolean):void{this.aberto.set(false);this.resolver?.(valor);this.resolver=undefined;}
}
