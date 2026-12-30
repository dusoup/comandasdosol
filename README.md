# Comandas do Sol

Sistema de comandas para restaurante, bar e lanchonete. Roda num computador do próprio restaurante e atende celulares, tablets e telas pelo Wi-Fi. **Os pedidos continuam funcionando sem internet.**

- **[Baixar para Windows](https://github.com/dusoup/comandasdosol/raw/main/download/ComandasDoSol-Instalador.exe)**: `ComandasDoSol-Instalador.exe`, também nas [releases](https://github.com/dusoup/comandasdosol/releases/latest)
- **[Testar a demonstração](https://dusoup.github.io/comandasdosol/)**: no navegador, com dados de exemplo

## O que faz

| Quem | O que faz |
| --- | --- |
| Garçom | Abre mesas, monta o pedido tocando nos produtos, marca retirado, atrasado ou cancelado |
| Cozinha e balcão | Recebem só os itens do próprio setor, com som e via impressa |
| Caixa | Divide a conta, dá desconto, calcula troco, emite NFC-e e reabre conta |
| Administrador | Cardápio, mesas, equipe, temas, logo, impressoras, dados fiscais e relatórios |

Se um celular perde o Wi-Fi, os pedidos ficam guardados nele e seguem quando o sinal volta, sem duplicar.

## Impressoras

Térmicas ESC/POS de 80 e 58 mm, pela rede (porta 9100) ou instaladas no Windows. Sem térmica, a conta sai pela impressão do navegador.

## NFC-e

A emissão usa a API da [Focus NFe](https://focusnfe.com.br), serviço pago à parte, onde ficam o certificado A1 e o CSC. Atende Simples Nacional e MEI. O sistema vem com a nota desligada: os códigos fiscais precisam vir do contador, e o primeiro uso deve ser em homologação.

Sem internet, a nota espera numa fila e é enviada quando a conexão volta. O sistema não faz a contingência offline da NFC-e.

## Desenvolvimento

Precisa do Node.js 22.16 ou mais novo. O servidor não tem dependências.

```sh
npm start        # abre em http://localhost:8090
npm test         # servidor real, com impressora e Focus NFe simuladas
npm run demo     # gera a demonstração em dist/demo
npm ci && npm run exe   # no Windows, gera dist/ComandasDoSol.exe
```

| Pasta | Conteúdo |
| --- | --- |
| `public/core.js` | Regras do sistema, usadas pelo servidor e pelos aparelhos |
| `public/` | Telas, em Preact, sem etapa de compilação |
| `server.js` | Servidor, login, SQLite, tempo real e cópia de segurança |
| `src/` | Impressora térmica e NFC-e |
| `download/` | Instalador pronto da última versão |
| `instalador/` | Instalador do Windows (Inno Setup) |

Para lançar uma versão, mude `version` no `package.json` e crie a release `vX.Y.Z` (ou envie a tag): o GitHub testa no Windows, monta o instalador e anexa os arquivos à release.

## Licença

**Todos os direitos reservados. Não é permitido modificar nem reutilizar este código**, inteiro ou em partes, sem autorização por escrito do autor. Você pode baixar e usar o programa oficial no seu estabelecimento. O texto completo está em [LICENSE.txt](LICENSE.txt).

As licenças dos componentes de terceiros estão em [`licencas/`](licencas/LEIA.txt).
