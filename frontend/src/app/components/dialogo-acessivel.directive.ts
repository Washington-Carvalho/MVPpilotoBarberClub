import { AfterViewInit, Directive, ElementRef, HostListener, OnDestroy, output } from '@angular/core';

@Directive({ selector: 'dialog[appDialogoAcessivel]' })
export class DialogoAcessivelDirective implements AfterViewInit, OnDestroy {
  readonly cancelar = output<void>();
  private anterior: HTMLElement | null = null;
  constructor(private elemento: ElementRef<HTMLDialogElement>) {}
  ngAfterViewInit(): void {
    this.anterior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.elemento.nativeElement.showModal();
    this.elemento.nativeElement.querySelector<HTMLButtonElement>('button')?.focus();
  }
  @HostListener('cancel', ['$event']) aoCancelar(evento: Event): void {
    evento.preventDefault();
    this.cancelar.emit();
  }
  ngOnDestroy(): void {
    this.elemento.nativeElement.close();
    if (this.anterior?.isConnected) this.anterior.focus();
  }
}
