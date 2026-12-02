// Leaflet precisa de navegador; nos testes de tela o mapa não é desenhado.
export default { divIcon: () => ({}), DomEvent: { stopPropagation() {} } };
