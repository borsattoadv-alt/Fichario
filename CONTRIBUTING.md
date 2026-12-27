# Como contribuir

Que bom ter você aqui! Você pode ajudar mesmo sem programar.

## Relatar um problema ou sugerir algo

Abra uma [issue](https://github.com/borsattoadv-alt/Fichario/issues) dizendo o que esperava, o que aconteceu, o aparelho e o navegador. Não envie cópias completas do seu perfil nem dados pessoais, porque as issues são públicas.

## Enviar uma mudança

1. Faça um fork do repositório e crie uma branch.
2. Altere os arquivos da raiz. A pasta `docs/` é gerada, então não a edite à mão.
3. Rode os testes com `node --test` (Node 22 ou mais novo). Não é preciso instalar pacotes.
4. Para ver o resultado, rode `node solo/build.js dist` e abra `dist/Flashcards-em-Dia.html` no navegador.
5. Abra um pull request explicando o que mudou e por quê.

Pontos de atenção:

- Textos do app em português do Brasil, simples e diretos.
- Não mude os nomes dos dados salvos (`people`, `profile`, `deck-`, `cards-`, `month-`) sem converter o que as pessoas já têm.
- Não inclua baralhos ou textos de terceiros sem indicar a fonte e conferir se a licença permite.

## Licença das contribuições

Ao enviar uma contribuição, você declara que tem o direito de enviá-la e concorda em licenciá-la nos termos da [PolyForm Noncommercial 1.0.0](LICENSE.md), a mesma do projeto. Você continua titular dos direitos sobre o que escreveu.
