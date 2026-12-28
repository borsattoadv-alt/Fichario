# Flashcards em Dia

Aplicativo de flashcards em português, com repetição programada (FSRS), perfis separados, pontos, prêmios, sons e modo de idiomas. Funciona no navegador, pode ser instalado no iPhone e no Windows e abre sem internet.

A tela Desempenho mostra acertos, erros e os cartões e baralhos que mais precisam de estudo, com treino dirigido. O lembrete diário vai para o calendário do aparelho.

Os cartões e o progresso, inclusive os dados de uso, ficam no aparelho de quem usa. Só saem dele, cifrados, se a pessoa ligar a sincronização. Nada é enviado para este repositório.

**Usar agora:** https://borsattoadv-alt.github.io/Fichario/

## Instalar

- **iPhone:** abra o endereço do app no Safari, toque em Compartilhar e em "Adicionar à Tela de Início". Use sempre pelo ícone.
- **Windows:** abra o endereço no Edge ou no Chrome e clique em Instalar.

## Para quem mexe no código

- `index.html`, `app.css`, `logic.js` (regras), `store.js` (armazenamento), `app.js` (telas).
- `node solo/build.js <pasta>` monta o site instalável em `app/` e o arquivo único `Flashcards-em-Dia.html`.
- O site servido pelo GitHub Pages fica em `docs/`, uma cópia de `app/`.
- O nome antigo, Fichário, continua no endereço do site e nas chaves internas (`fichario`). Trocar qualquer um deles faria quem já usa perder o acesso ao progresso.
- Uso por cartão: documentos `use-AAAA-MM`, no formato `{ c: { <cartão>: { <aparelho>: [respostas, erros, "difícil", segundos, última resposta] } } }`. As contas de dificuldade ficam em `logic.js` (`sumUse`, `diagnose`, `hardest`, `weakDecks`, `period`), sem depender da tela.
- Testes: `node --test`.

## Contribuir

Correções, ideias e melhorias são bem-vindas, inclusive de quem está começando. Veja [CONTRIBUTING.md](CONTRIBUTING.md).

## Licença

O Flashcards em Dia usa a [PolyForm Noncommercial 1.0.0](LICENSE.md). Em resumo:

- **Pode:** usar, estudar, modificar e compartilhar para fins pessoais, de aprendizado, de pesquisa ou sem fins comerciais, inclusive em instituições de ensino.
- **Não pode:** vender, incluir em produto ou serviço pago ou usar de qualquer outra forma com fim comercial.
- **Ao compartilhar:** inclua a licença e o aviso de autoria que está no início dela.

Este resumo só ajuda a leitura. O que vale é o texto da licença. O código é aberto para consulta e colaboração, mas, por causa da restrição comercial, não é "open source" na definição da Open Source Initiative.

As bibliotecas e fontes de terceiros, em `vendor/` e `solo/fonts/`, mantêm as próprias licenças, reproduzidas em `vendor/LICENCAS.txt`.

## Livros na ordem da leitura

Baralhos com o mesmo começo de nome e numerados, como `Eneida 01. Livro I, versos 1 a 20` e `Eneida 02. Livro I, versos 21 a 47`, são tratados como trechos de um livro. As palavras novas são apresentadas do primeiro trecho ao último, qualquer que seja a ordem de importação, e a tela Hoje mostra o trecho atual. Se a tradução do exemplo terminar com a referência (`Eneida I, 2`), ela aparece como o ponto a que o vocabulário já chegou.

## Sincronização entre aparelhos

Fica em Ajustes, "Sincronizar aparelhos", e vale por perfil. Os dados vão para um repositório **privado** do GitHub da própria pessoa, nunca para este aqui, e saem do aparelho já cifrados (AES-GCM). Não há servidor.

1. Crie um repositório privado e uma [chave de acesso restrita a ele](https://github.com/settings/personal-access-tokens/new), com a permissão Contents em "Read and write".
2. No primeiro aparelho, escolha "É o primeiro aparelho" e informe o repositório e a chave.
3. Copie o código gerado e cole nos outros aparelhos, em "Já tenho um código".

O código contém a chave de acesso e a chave da cifra. Quem o tiver lê e altera os dados daquele perfil, por isso não deve ser publicado. As regras de junção estão em `sync.js`.
