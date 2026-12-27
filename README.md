# Fichário

Aplicativo de flashcards em português, com repetição programada (FSRS), perfis separados, pontos, prêmios, sons e modo de idiomas. Funciona no navegador, pode ser instalado no iPhone e no Windows e abre sem internet.

Os cartões e o progresso ficam só no aparelho de quem usa. Nada é enviado para este repositório.

## Instalar

- **iPhone:** abra o endereço do app no Safari, toque em Compartilhar e em "Adicionar à Tela de Início". Use sempre pelo ícone.
- **Windows:** abra o endereço no Edge ou no Chrome e clique em Instalar.

## Para quem mexe no código

- `index.html`, `app.css`, `logic.js` (regras), `store.js` (armazenamento), `app.js` (telas).
- `node solo/build.js <pasta>` monta o site instalável em `app/` e o arquivo único `Fichario.html`.
- O site servido pelo GitHub Pages fica em `docs/`, uma cópia de `app/`.
- Testes: `node --test`.

Licenças das bibliotecas e fontes em `vendor/LICENCAS.txt`.
