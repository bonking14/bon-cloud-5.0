import { Component } from 'react';

// Si una página falla al dibujarse, en vez de dejar todo en blanco se muestra un aviso
// con un botón para recargar.
export default class ErrorPagina extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    console.error('Error al mostrar la página:', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" style={{ maxWidth: 520, margin: '60px auto', padding: '0 16px', textAlign: 'center', fontFamily: 'inherit' }}>
        <h1 style={{ fontSize: '1.25rem' }}>No se pudo abrir esta página</h1>
        <p>Puede que BonCloud se haya actualizado mientras la tenías abierta. Recarga para ver la versión nueva.</p>
        <button type="button" className="btn-card" onClick={() => window.location.reload()}>Recargar la página</button>
      </div>
    );
  }
}
