// Gera a demonstração (site estático) em dist/demo.
import fs from 'node:fs';
const out = 'dist/demo'; fs.rmSync(out, { recursive: true, force: true }); fs.cpSync('public', out, { recursive: true });
const h = fs.readFileSync('public/index.html', 'utf8').replace('<title>Comandas do Sol</title>', `<title>Comandas do Sol</title>
<meta name="claude:search" content="Demonstração do Comandas do Sol, um aplicativo de comandas para restaurante em português. Permite abrir mesas, montar pedidos, acompanhar cozinha, balcão, retirada e caixa, e testar temas, cardápio, impressoras e nota fiscal com dados de exemplo.">
<meta name="description" content="Comandas para restaurante pelo Wi-Fi, sem depender da internet. Teste com dados de exemplo e baixe para Windows.">`)
  .replace('<script type="module"', `<script>globalThis.COMANDA_DEMO = true; globalThis.COMANDA_BAIXAR = 'https://github.com/dusoup/comandasdosol/releases/latest';</script>\n<script type="module"`);
fs.writeFileSync(out + '/index.html', h); fs.writeFileSync(out + '/.nojekyll', '');
