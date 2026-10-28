import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DialogoAcessivelDirective } from './dialogo-acessivel.directive';
import { ConfirmacaoService } from '../services/confirmacao.service';

@Component({ imports: [DialogoAcessivelDirective], template: '<dialog appDialogoAcessivel (cancelar)="cancelou=true"><button>Cancelar</button><button>Confirmar</button></dialog>' })
class Host { cancelou = false; }

describe('Diálogo acessível', () => {
  it('usa modal nativo, foca cancelamento, trata Escape e restaura foco', async () => {
    // jsdom não implementa top layer; geometria/trap nativo são verificados no navegador.
    const abrir = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
    const fechar = vi.fn(function (this: HTMLDialogElement) { this.open = false; });
    const originalAbrir = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
    const originalFechar = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: abrir });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value: fechar });
    const origem = document.createElement('button'); document.body.append(origem); origem.focus();
    const f = TestBed.createComponent(Host); await f.whenStable();
    expect(abrir).toHaveBeenCalled(); expect(document.activeElement?.textContent).toBe('Cancelar');
    f.nativeElement.querySelector('dialog').dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(f.componentInstance.cancelou).toBe(true);
    f.destroy(); expect(fechar).toHaveBeenCalled(); expect(document.activeElement).toBe(origem);
    origem.remove();
    if (originalAbrir) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', originalAbrir);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    if (originalFechar) Object.defineProperty(HTMLDialogElement.prototype, 'close', originalFechar);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  });
  it('não substitui uma confirmação pendente por outra', async () => {
    const service = new ConfirmacaoService();
    const primeira = service.pedir('Primeira');
    expect(await service.pedir('Segunda')).toBe(false);
    expect(service.mensagem()).toBe('Primeira'); service.responder(true); expect(await primeira).toBe(true);
  });
});
