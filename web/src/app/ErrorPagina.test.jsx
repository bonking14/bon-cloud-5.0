import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import ErrorPagina from './ErrorPagina.jsx';
import cargarModulo from './cargarModulo.js';

function Rompe() { throw new Error('falló'); }

afterEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); });

describe('página que falla', () => {
  it('muestra un aviso con botón para recargar en vez de quedar en blanco', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ErrorPagina><Rompe /></ErrorPagina>);
    expect(screen.getByRole('alert').textContent).toMatch(/No se pudo abrir esta página/);
    expect(screen.getByText('Recargar la página')).toBeTruthy();
  });

  it('si un módulo no carga se recarga una sola vez; la segunda vez deja ver el error', async () => {
    const recargar = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload: recargar });
    const falla = () => Promise.reject(new Error('Failed to fetch dynamically imported module'));
    // La primera vez marca y recarga
    const Primero = cargarModulo(falla);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ErrorPagina><Primero /></ErrorPagina>);
    await new Promise((r) => setTimeout(r, 0));
    expect(recargar).toHaveBeenCalledTimes(1);
    // Ya recargada, el error llega al aviso
    const Segundo = cargarModulo(falla);
    render(<ErrorPagina><Segundo /></ErrorPagina>);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(recargar).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
