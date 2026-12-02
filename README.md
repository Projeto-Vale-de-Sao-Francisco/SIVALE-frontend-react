# Campo Vivo · Monitoramento Agrícola IoT (React + Vite)

Front-end do sistema de monitoramento agrícola, migrado do protótipo HTML para **React 18 + Vite 5**, com **mapa real (Leaflet + imagens de satélite Esri / OpenStreetMap)** e layout responsivo (desktop, tablet e celular). Também pode ser instalado como PWA (manifest incluso).

## Como rodar

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # testes (node:test; as telas são renderizadas com o Vite)
npm run build      # gera /dist
npm run preview    # serve o /dist
```

## API real e demonstração

**O padrão é a API real.** Copie `.env.example` para `.env`:

```
VITE_API_URL=http://localhost:3000
VITE_USE_MOCK=false    # só "true" liga a demonstração
```

| Ambiente | Configuração |
|---|---|
| Azure (real) | `VITE_USE_MOCK=false` e `VITE_API_URL`, definidos no workflow em `.github/workflows/` |
| Demonstração (ex.: Vercel) | `VITE_USE_MOCK=true` nas variáveis do ambiente, antes do build |
| Desenvolvimento local | `.env`. Sem ele, o app usa a API em `http://localhost:3000` |

As variáveis entram no build: ao mudá-las, publique de novo.

O backend precisa liberar o domínio do front em `CORS_ORIGINS`. `http://localhost:5173` só é liberado quando o backend não roda com `NODE_ENV=production`.

No modo real, o que não tem fonte aparece como indisponível. Dados ilustrativos nunca substituem uma falha da API.

Rotas, formatos e limitações estão em [`API.md`](API.md) e [`CONTRATO-BACKEND.md`](CONTRATO-BACKEND.md).

## Perfis

- **API real:** o perfil vem de `tipo`. `ADMIN` vê tudo e pode cadastrar. `COMUM` e valores desconhecidos ficam em consulta, sem Administração. A permissão de verdade é validada pelo backend.
- **Demonstração:** na tela de login, escolha Administrador, Produtor, Analista ou Operador; qualquer senha funciona.

## Estrutura

```
src/
  api/client.js            cliente REST + adaptadores (objeto MAP)
  data/mock.js             dados da demonstração e itens fixos de interface (menu, matriz de acesso)
  state/store.jsx          estado global, carregamento da API, ações
  state/model.js           valores derivados (talhões da propriedade, sensores, alertas, perfis)
  state/session.js         login, sessão e perfis
  state/catalog.js         estado inicial e catálogo de propriedades e talhões
  state/telemetry.js       última leitura, situação por cultura, CSV
  state/market.js          séries e referências de mercado
  lib/geo.js               área geodésica, centroide, limites
  components/map/FarmMap   mapa Leaflet (satélite/ruas, rótulos, sensores, desenho, minimapa)
  components/ui            Seg, Dropdown, DataTable responsiva, LineChart, Dialog…
  components/layout        Sidebar, Header, navegação mobile
  components/overlays      cadastros, seletor de propriedade, notificações, exportação, sair
  screens/                 as 11 telas + login
test/                      testes; test/stubs substitui o mapa nos testes de tela
```

A pasta `frontend/` é um front anterior, usado só como referência. O `package.json` da raiz compila `src/`.
