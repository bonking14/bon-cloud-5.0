import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import Adjuntos from './Adjuntos.jsx';
import { pedir } from '../auth/api.js';

vi.mock('../auth/api.js', () => ({ pedir: vi.fn() }));
afterEach(() => { cleanup(); pedir.mockReset(); vi.restoreAllMocks(); });

const doc = { id: 5, practica: 'sigloxxii-importacion', nombre: 'factura.pdf', tipo: 'application/pdf', tamano: 2048, subidoEn: '2026-12-09' };
const elegir = (archivos) => fireEvent.change(screen.getByLabelText('Elegir documentos para adjuntar'), { target: { files: archivos } });

describe('documentos adjuntos del estudiante', () => {
  it('el invitado ve la explicación y no pide nada al servidor', () => {
    render(<Adjuntos practica="sigloxxii-importacion" tokenApi={null} />);
    expect(screen.getByText(/Como invitado no se guardan/)).toBeTruthy();
    expect(pedir).not.toHaveBeenCalled();
  });

  it('lista los suyos, adjunta un PDF y rechaza en el navegador lo que no sirve', async () => {
    pedir.mockImplementation(async (ruta, op = {}) => {
      if (op.metodo === 'POST') return { documento: { ...doc, id: 6, nombre: 'bl.pdf' } };
      return { documentos: [doc] };
    });
    render(<Adjuntos practica="sigloxxii-importacion" tokenApi="jwt" />);
    await screen.findByText(/factura\.pdf/);
    const pdf = new File(['%PDF-1.4'], 'bl.pdf', { type: 'application/pdf' });
    const exe = new File(['MZ'], 'virus.exe', { type: 'application/x-msdownload' });
    const grande = new File([new Uint8Array(3 * 1024 * 1024 + 1)], 'grande.png', { type: 'image/png' });
    elegir([pdf, exe, grande]);
    await screen.findByText(/bl\.pdf/);
    const envios = pedir.mock.calls.filter(([, op]) => op?.metodo === 'POST');
    expect(envios).toHaveLength(1);
    expect(envios[0][0]).toBe('/documentos?practica=sigloxxii-importacion&nombre=bl.pdf');
    expect(envios[0][1].archivo).toBe(pdf);
    const aviso = await screen.findByRole('status');
    expect(aviso.textContent).toMatch(/Se adjuntaron 1/);
    expect(aviso.textContent).toMatch(/virus\.exe: solo PDF, JPG o PNG/);
    expect(aviso.textContent).toMatch(/grande\.png: pesa más de 3 MB/);
  });

  it('quitar pide confirmación y borra en el servidor', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    pedir.mockImplementation(async (ruta, op = {}) => (op.metodo === 'DELETE' ? { mensaje: 'ok' } : { documentos: [doc] }));
    render(<Adjuntos practica="sigloxxii-importacion" tokenApi="jwt" />);
    fireEvent.click(await screen.findByLabelText('Quitar factura.pdf'));
    await waitFor(() => expect(screen.queryByText(/factura\.pdf/)).toBeNull());
    expect(pedir).toHaveBeenCalledWith('/documentos/5', { metodo: 'DELETE', token: 'jwt' });
  });

  it('ver baja el archivo con la sesión y lo abre en otra pestaña', async () => {
    const ventana = { location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(ventana);
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    pedir.mockImplementation(async (ruta, op = {}) => (op.comoArchivo ? new Blob(['%PDF']) : { documentos: [doc] }));
    render(<Adjuntos practica="sigloxxii-importacion" tokenApi="jwt" />);
    fireEvent.click(await screen.findByLabelText('Ver factura.pdf'));
    await waitFor(() => expect(ventana.location.href).toBe('blob:x'));
    expect(pedir).toHaveBeenCalledWith('/documentos/5/archivo', { token: 'jwt', comoArchivo: true });
  });
});
