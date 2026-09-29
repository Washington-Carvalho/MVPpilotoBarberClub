import { DataUnidadePipe } from './data-unidade.pipe';
describe('Data da unidade', () => {
  const pipe = new DataUnidadePipe();
  it('utiliza fuso da unidade independentemente do navegador', () => {
    expect(pipe.transform('2099-05-11T13:00:00Z', 'America/Sao_Paulo')).toContain('10:00');
    expect(pipe.transform('2099-05-11T13:00:00Z', 'America/Manaus')).toContain('09:00');
  });
  it('diferencia horas repetidas no DST pelo deslocamento', () => {
    const a = pipe.transform('2026-11-01T05:30:00Z', 'America/New_York');
    const b = pipe.transform('2026-11-01T06:30:00Z', 'America/New_York');
    expect(a).toContain('01:30'); expect(b).toContain('01:30'); expect(a).not.toBe(b);
  });
  it('não inventa fuso de registro antigo sem unidade', () => {
    expect(pipe.transform('2020-01-01T13:00:00Z', null)).toContain('fuso não registrado');
  });
});
