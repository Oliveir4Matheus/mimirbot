# Spec: Projetos e instâncias de bot

> **Status:** aguardando aprovação por partes
> **Escopo:** produto + arquitetura. A implementação só começa depois da aprovação da spec.
> **Substitui:** departamentos (`section`/teams) como conceito de agrupamento de bots; pastas (`bot.projects`) continuam existindo com outro nome e outro papel.

## 1. Objetivo e resumo

**Objetivo.** Dar ao MimirBot projetos que sejam contexto de verdade — diretório de trabalho, instruções e `AGENTS.md` — e não apenas agrupamento visual, permitindo que o mesmo bot participe de vários projetos ao mesmo tempo sem misturar memória, skills, rotinas, permissões, histórico ou workspace entre eles. O bot original continua livre, com as conversas livres e pastas; cada projeto recebe uma instância do bot com estado próprio.

**Problema atual.** As pastas por bot são só organização visual, sem contexto nem isolamento, e os departamentos têm chief/instruções/memória compartilhada mas continuam sendo apenas um agrupamento global — o bot é o mesmo em todo lugar e qualquer conversa pode alterar a memória/skills/rotinas dele. Além disso, dois conceitos parecidos competem para dizer “onde este bot está”.

O MimirBot ganha **Projetos** como o único contêiner de contexto e coordenação do workspace. Um projeto tem diretório de trabalho, `AGENTS.md` (as instruções do projeto), chief obrigatório, salas, workflows, rotinas e um elenco de bots.

O mesmo bot pode participar de vários projetos ao mesmo tempo. Para isso, cada projeto recebe uma **instância do bot** (`ProjectBotInstance`), com identidade operacional própria:

- herda ao vivo do bot original a persona (nome, avatar, título, descrição, SOUL e modelo padrão, com override opcional);
- tem estado próprio: memória (começa vazia), skills, rotinas, permissões, workspace interno, histórico, custo e uso;
- executa no diretório de trabalho do projeto (`project.cwd`), que é a pasta compartilhada do projeto;
- não altera a memória, as skills, as rotinas, as permissões nem o workspace do bot original.

O bot original continua existindo fora de projetos, com conversas livres e pastas visuais, e nasce no **Projeto Geral** (o antigo “General”, padrão do app): um escopo embutido para os originais, sem diretório/`AGENTS.md`/chief/instâncias. Conversas de projeto continuam sendo threads normais: aparecem na visão do projeto e na visão geral de Conversas/busca.

Departamentos são absorvidos por Projetos. Workflows, salas, rotinas, memória compartilhada, chief e compartilhamento passam a seguir o escopo do projeto em vez da seção.

## 2. Contexto atual

Hoje o MimirBot tem dois conceitos legados que serão substituídos ou renomeados:

- **Pastas por bot** (`BotProject { id, name, emoji? }` em `bot.projects` + `WireTask.projectId`): agrupamento apenas visual dentro de um bot, sem contexto, sem diretório e sem isolamento. Comentário do contrato: “organizational grouping only; never a directory or provider context”.
- **Departamentos** (`section` em bots e salas): agrupam bots e salas na sidebar; têm instruções compartilhadas (`section-context`), memória de time por seção, um chief por departamento (`chiefOfStaff`/`managedSections`), computador de departamento e exportação/compartilhamento de departamento como pacote. Cada bot pertence a um único departamento.

Também já existem hoje, por bot e de forma global:

- persona/SOUL, modelo padrão, `cwd` padrão;
- memória (MEMORY.md, tópicos, captura automática pós-turno, dream/consolidação, auto-recall);
- ferramentas de memória (`memory_update`/`memory_log`), `session_search`;
- skills e revisão automática de skills;
- rotinas/automações e triggers;
- permissões/aprovações;
- workspace interno (`workspaces/<botId>`), rascunhos de tarefa e sessões de provedor;
- workflows escopados por departamento, com passos que apontam para `botId` e executam em pasta isolada da run;
- cloud/Team Cloud, sincronização de chats, backup/restauração e movimentação de time.

A conversa é uma thread com sessão própria de provedor; o `cwd` é fixado no primeiro turno (`pinTaskCwd`) e nunca muda no meio de uma sessão viva.

## 3. Decisões de produto aprovadas

1. **Projetos substituem departamentos** como conceito único de agrupamento, contexto e coordenação.
2. **Projeto é entidade de primeira classe do workspace**, não de um bot.
3. Contexto do projeto = `cwd` (pasta do projeto) + `AGENTS.md`/`CLAUDE.md` lidos do diretório de trabalho. As instruções do projeto são parte do `AGENTS.md`; se o arquivo não existir no diretório do projeto, ele é criado.
4. O mesmo bot pode estar em **vários projetos ao mesmo tempo**, por meio de instâncias.
5. A instância herda **ao vivo** do bot original: nome, avatar, título, descrição, SOUL e modelo padrão (override opcional).
6. O estado da instância é próprio: memória (começa vazia), skills (importação adiada), rotinas, workspace interno, permissões, histórico, custo e uso.
7. O diretório de trabalho padrão da instância é o diretório do projeto; o estado interno continua no armazenamento do MimirBot por instância.
8. Conversas de projeto pertencem à instância, mas são threads normais e aparecem tanto na visão Projetos quanto na visão Conversas/busca.
9. Conversas livres com bots originais continuam existindo.
10. O chief é obrigatório por projeto; por padrão é o primeiro bot adicionado.
11. O chief do projeto só vê/coordena/delega para instâncias daquele projeto, mantendo o comportamento de chief já existente, com escopo do projeto; não cria bots.
12. O chief global (fora de projeto) não enxerga instâncias de projetos; instâncias não enxergam o chief global.
13. Delegação dentro do projeto resolve para instâncias membros do projeto; bots fora do projeto não são encontrados.
14. Rotinas criadas dentro de projeto rodam dentro daquele projeto.
15. Remover um bot do projeto arquiva a instância; as conversas são preservadas. Se já existir instância arquivada daquele bot no projeto, ao adicioná-lo de novo o usuário escolhe entre reaproveitar a instância existente (reativando com o estado preservado) ou criar uma nova do zero (a arquivada continua arquivada e consultável).
16. Apagar o bot original oferece escolha: apagar todas as suas instâncias ou somente o original.
17. Skills do bot original não são importadas automaticamente nesta entrega.
18. Instâncias são finas e por referência no armazenamento: nunca copiam histórico, anexos, workspace ou sessões de provedor; avatar e identidade são referenciados.
19. As pastas visuais continuam existindo, dentro de cada bot/instância, com a mesma arquitetura atual; passam a ser conceitualmente `folders`/`folderId`, distintas de Projeto.
20. Pastas antigas não são convertidas automaticamente em projetos; existe conversão explícita.
21. Agentes fora de projeto são os **bots originais** e vivem no **Projeto Geral** (built-in, padrão, não deletável): não têm chief e são coordenados diretamente pelo usuário. O Projeto Geral não tem `cwd`, `AGENTS.md`, chief nem instâncias; abriga também conversas livres, pastas e workflows livres.
22. Workflows existem em dois escopos: livres (no Projeto Geral, com bots originais) ou de projeto (instâncias membros). Não se misturam escopos no mesmo workflow.
23. Projetos portáveis/exportáveis e conectáveis entre instâncias do MimirBot são feature futura; o formato atual deve estar preparado (IDs estáveis, sem depender de caminho absoluto/nome como identidade).

## 4. Modelo de domínio

### 4.1 Bot original

- Identidade, persona (SOUL), avatar, título, descrição e modelo padrão.
- Conversas livres, pastas visuais, memória, skills, rotinas, permissões, workspace interno e histórico próprios.
- Não pertence a projeto; pode ser adicionado a vários projetos por instâncias.
- Não enxerga instâncias de projetos.
- Serve de fonte da herança ao vivo para as instâncias.

### 4.2 Project

- Identidade estável (`id`), nome, emoji/descrição opcionais.
- `cwd`: diretório de trabalho compartilhado do projeto.
- `cwd` e `AGENTS.md`: as instruções do projeto ficam no `AGENTS.md` do diretório de trabalho (fonte única); não há cópia separada em banco. Se o `AGENTS.md` não existir, o app cria; se existir, a UI lê/edita o mesmo arquivo sem sobrescrever conteúdo sem ação do usuário. As instruções de departamento migradas são incorporadas a ele.
- `chiefInstanceId`: instância que exerce o papel de chief; obrigatório para o projeto operar.
- `archivedAt`: arquivamento.
- Elenco de instâncias membros.
- Salas, workflows, rotinas de projeto, memória compartilhada do projeto, computador do projeto e compartilhamento/exportação (absorvidos do antigo departamento).
- Estado compartilhado: arquivos no `cwd` do projeto são compartilhados por todos os membros por definição.

### 4.2.1 Projeto Geral (built-in)

- Todo bot original nasce e vive no Projeto Geral (o “General” padrão do app), que não pode ser apagado nem arquivado.
- Abriga os bots originais, suas conversas livres, pastas e workflows livres/salas livres.
- É um escopo de casa/agrupamento, não um projeto de contexto: não tem `cwd`, não tem `AGENTS.md`, não tem chief e não cria instâncias.
- O usuário coordena diretamente; não há chief global.
- As antigas instruções/memória compartilhada do departamento General são preservadas no espaço compartilhado do Geral durante a migração.
- Um bot original continua no Geral mesmo sendo instanciado em um ou mais projetos.

### 4.3 ProjectBotInstance

- Identidade operacional própria e persistente (`instanceId`), usada por todos os subsistemas que hoje recebem `botId`.
- `projectId` e `sourceBotId`.
- Unicidade: no máximo uma instância ativa por par `(projectId, sourceBotId)`; instâncias arquivadas podem coexistir como histórico. Ao adicionar um bot que já teve instância no projeto, o usuário escolhe reaproveitar a arquivada ou criar uma nova do zero.
- `archivedAt`.
- Override opcional de modelo.
- Herda ao vivo do `sourceBotId` (resolvido no início de cada turno, sem afetar turno em andamento).
- Estado próprio: memória (começa vazia), skills (não importadas), rotinas, permissões, workspace interno, histórico, custo/uso e pastas.
- Pode ser arquivada e reativada; enquanto arquivada, não executa nem recebe delegação, mas o histórico continua consultável. Instâncias arquivadas antigas de um mesmo bot no projeto permanecem consultáveis quando uma nova instância é criada do zero.

### 4.4 Hierarquia e identidade das conversas

- Toda conversa tem **um único dono**: bot original ou instância.
- O dono determina o contexto (escolha de projeto, diretório, instruções, memória, skills, permissões).
- A conversa pode ter uma pasta visual (`folderId`) para organização; pasta não é projeto.
- O projeto de uma conversa é derivado do dono (instância), não de um `projectId` opcional paralelo ao `botId`. Isso evita combinações `botId + projectId` espalhadas pelo código e vazamento por filtro esquecido.
- Uma conversa tem um único registro persistido e aparece em múltiplas projeções (visão Bots, visão Projetos, visão Conversas/busca).

### 4.5 Salas, workflows e rotinas

- **Salas:** quando de projeto, pertencem ao projeto e têm instâncias membros do projeto; sala livre pertence ao Projeto Geral e usa bots originais.
- **Workflows:** escopo livre (no Projeto Geral, com bots originais) ou de projeto (instâncias membros). Passos validados no salvamento e novamente na execução; instância arquivada/removida invalida o passo.
- **Workflows — diretório do passo:** continua sendo a pasta isolada da execução (`step-N`/iteração), com `input/` e `output/` controlados pelo motor. O contexto do projeto é fornecido ao passo (`AGENTS.md` do diretório do projeto); o passo não roda diretamente na pasta do projeto para não quebrar a garantia de artefatos.
- **Rotinas:** pertencem a uma identidade (original ou instância), herdam o escopo (livre ou projeto) e, quando de projeto, rodam dentro do projeto; o `instanceId` é validado na execução.
- **Triggers/webhooks/propostas de workflow** seguem o escopo do workflow.
- **Skills em workflows de projeto:** o passo usa apenas skills da instância (importação do original adiada). Workflow livre usa skills do bot original.

## 5. Contexto, diretório e armazenamento

### 5.1 Resolução de contexto

- Diretório de trabalho da instância = `project.cwd`.
- Novas conversas da instância fixam esse diretório no primeiro turno.
- O `cwd` fixado de uma conversa é imutável; mudar `project.cwd` só afeta novas sessões/conversas.
- As instruções do projeto são o `AGENTS.md` do diretório de trabalho: o engine lê o arquivo nativamente; para adaptadores que não leem, o MimirBot injeta o conteúdo no turno no mesmo papel das antigas instruções de departamento. O app cria o `AGENTS.md` se ele não existir. Precedência: pedido atual do usuário e limites de segurança > instruções do projeto (`AGENTS.md`) > memória geral.
- O engine lê `AGENTS.md`/`CLAUDE.md` nativamente do diretório de trabalho; o comportamento deve ser verificado por adaptador de provedor.
- Projeto apontando para pasta inexistente ou inacessível deve ser sinalizado e não pode rodar silenciosamente em outro lugar.
- Projetos diferentes apontando para a mesma pasta ou pastas aninhadas compartilham arquivos e `AGENTS.md` por natureza do filesystem; a UI deve avisar.

### 5.2 Armazenamento interno

- Memória, skills, histórico, sessões, logs, rascunhos de tarefa e pastas da instância ficam no armazenamento interno do MimirBot por identidade operacional (`workspaces/<instanceId>` etc.), fora da pasta do projeto.
- A pasta do projeto guarda os arquivos do projeto, não dados internos do app.
- Instância é fina e por referência: avatar compartilhado por referência; sem cópia de histórico, anexos, workspace ou sessões de provedor; diretórios internos criados sob demanda.
- Computador/cache de engine devem ser compartilhados quando possível; não provisionar computador dedicado por instância por padrão.
- Backup do workspace cobre o estado interno e as definições; pastas de projeto externas continuam fora do backup (comportamento atual do `bot.cwd`), incluindo o `AGENTS.md` do projeto, que vive na pasta do projeto. Na restauração em outra máquina, projeto com diretório ausente deve ser sinalizado para remapeamento, sem cair em fallback silencioso.

## 6. Isolamento de memória, histórico e efeitos colaterais

### 6.1 Regra central

> Uma execução de projeto usa a identidade operacional da instância. Ela nunca lê nem escreve a memória, skills, rotinas, permissões ou workspace do bot original, nem de outra instância/projeto.

### 6.2 Memória e histórico

- A memória da instância começa vazia; a memória do bot original não é copiada nem lida por padrão.
- Todos os caminhos usam a identidade da instância: `memory_update`/`memory_log`, captura automática pós-turno, dream/consolidação, auto-recall, `session_search`, skills/revisão automática, permissões/aprovações, uso/custo, rotinas e workspace.
- Processos assíncronos iniciados após o turno (captura, consolidação, dream) também usam a identidade da instância.
- Busca e recall da instância cobrem apenas histórico autorizado dela e do seu projeto/audiência; conversa livre/original não puxa conversa de projeto.
- Existe, além da memória de cada instância, uma **memória compartilhada do projeto** (absorvendo a antiga memória de time por seção), visível aos membros do projeto; ela nunca vai para o bot original nem para workflows livres.
- A conversa de projeto não pode alterar a memória do bot original por nenhum caminho, inclusive ferramentas e processos posteriores ao turno.

### 6.3 Ferramentas e efeitos colaterais

| Ferramenta/efeito | Política no escopo do projeto |
|---|---|
| `propose_profile` | Não altera a identidade original; mudanças de perfil da instância ficam na instância |
| `propose_model` | Override da instância, nunca muda o bot original |
| `propose_team_memory` | Limitado à memória compartilhada do projeto |
| `skill_manage` / revisão automática | Persiste nas skills da instância |
| `add_mcp_server` | Escopo definido e aprovação correspondente; não vira global sem ação explícita |
| `trigger` | Vinculado à instância e ao projeto |
| `coordinate_bots` | Resolve apenas membros autorizados do projeto |
| `session_search` | Histórico autorizado da instância/projeto |
| `memory_update`/`memory_log` | Memória da instância |
| Permissões/aprovações | Próprias da instância; nunca ampliam o bot original nem outro projeto |
| Workflows, salvos, notificações, anexos, aprovações | Seguem o mesmo escopo da identidade/projeto |

- `propose_profile`/ações de chief não podem alterar o cadastro do bot original nem criar bots.
- Ações de chief do projeto que hoje existem para o departamento (coordenar, propor setup dos membros do projeto, gerir salas do projeto) ficam escopadas ao projeto; não podem tocar recursos globais do workspace/time.

## 7. Chief, autorização e delegação

- O papel de chief pertence ao projeto (`chiefInstanceId`), não a um campo global de `bot` reutilizado sem escopo.
- Chief é obrigatório para o projeto operar; primeiro bot adicionado vira chief por padrão.
- Remoção do chief exige escolher sucessor ou arquivar o projeto.
- Remoção do último membro arquiva o projeto.
- Chief do projeto:
  - vê e delega somente instâncias ativas do projeto;
  - não enxerga bots originais de fora, instâncias de outros projetos, memória de time global nem configurações globais;
  - não cria nem apaga bots;
  - não altera o bot original;
  - pode propor mudanças de setup dos membros do projeto, conforme o comportamento atual de chief.
- Não existe chief global: o Projeto Geral não tem chief. Bots originais e conversas livres são coordenados pelo usuário e não enxergam instâncias de projetos.
- O dono humano continua vendo tudo (visões Bots, Projetos e Conversas).
- Delegação por nome, menção ou ID passa pela mesma política, validada no servidor; instância arquivada não recebe atribuição.
- Salas, menções, descoberta de agentes e retomada de tarefas obedecem à fronteira do projeto.

## 8. Ciclo de vida

- **Criar projeto:** exige nome e, para operar, diretório e chief definidos (o primeiro bot adicionado vira chief).
- **Adicionar bot ao projeto:** cria instância. Se já existir instância arquivada daquele bot no projeto, o usuário escolhe entre reaproveitar (reativar a existente com seu estado/histórico) ou criar uma nova do zero (a arquivada permanece arquivada). Se já existir instância ativa, o bot já está no projeto — não cria duplicata.
- **Remover bot do projeto:** arquiva a instância; conversas permanecem; não recebe mais tarefas/delegações.
- **Reativar:** reutiliza a mesma instância, com seu estado preservado, quando o usuário escolhe reaproveitar.
- **Arquivar projeto:** arquiva a execução das instâncias; histórico continua consultável; nada é apagado.
- **Apagar projeto:** operação destrutiva explícita (com confirmação); os bots originais permanecem intactos; conversas/estado das instâncias do projeto são removidos. Arquivar é a ação não destrutiva padrão.
- **Apagar bot original:** oferecer duas opções:
  1. apagar todas as suas instâncias (projetos afetados perdem esses membros; se um chief for apagado, o projeto exige novo chief ou arquivamento);
  2. apagar somente o original — cada instância existente materializa um snapshot da identidade herdada (nome, avatar, título, descrição, SOUL e modelo efetivo) e passa a ser independente, sem referência viva.
- **Herança ao vivo:** alterações no bot original (inclusive SOUL/modelo/nome/avatar) valem para os próximos turnos das instâncias; não alteram turno em andamento.
- **Avatar:** ao materializar instância independente, o recurso de avatar deve continuar existindo por ciclo de vida próprio/proteção por referência.

## 9. Interface e visões

- **Visão Bots:** bots originais (do Projeto Geral), conversas livres e pastas; indica em quais projetos o bot participa. Não mistura instâncias como se fossem bots originais.
- **Visão Projetos:** lista de projetos, incluindo o **Geral** embutido (originais, conversas livres, pastas, workflows livres); página de cada projeto de contexto com diretório, `AGENTS.md`, chief, elenco de instâncias, conversas do projeto, salas, workflows, rotinas, memória compartilhada, adicionar/remover bots e arquivar.
- **Visão Conversas:** lista unificada de threads autorizadas (livres e de projetos), com busca e identificação clara de projeto, bot e pasta.
- Conversa de projeto aparece na visão Projetos e na visão Conversas/busca; é o mesmo registro.
- Pastas (`folders`/`folderId`) continuam sendo o agrupamento visual dentro de cada bot/instância; a UI deve usar “Projeto” para o contêiner de contexto e “Pasta” para o agrupamento visual.
- Mover conversa entre pastas do mesmo dono é permitido. Reatribuir uma conversa para outro bot/instância/projeto não é um movimento simples: muda identidade operacional, memória, diretório e histórico; no v1 isso não é permitido (cria-se nova conversa no destino) — eventual fork/cópia fica fora de escopo.
- Nomenclatura: “diretório de trabalho” = pasta do projeto onde o bot executa; “armazenamento/workspace interno” = estado interno no data dir do MimirBot.
- Na interface, o bot de projeto é exibido como o próprio bot (nome, avatar e container iguais aos da tela Bots); **não** se rotula a linha/cabeçalho como “Instância”. O contexto de projeto já vem do agrupamento (Projeto > Bots), não de um selo de tipo.

### 9.1 Especificação visual aprovada — Bots, Projetos e Conversas

Esta seção descreve o visual aprovado para a feature. Ela vale como referência de UI para implementação. O princípio geral é: **o app continua parecendo o app**. Nada de paleta, fonte, carcaça ou componente novo fora do design system do MimirBot.

#### Princípios de design e componentes

- **Tema e tokens:** usar os tokens de `src/styles.css` e a **skin ativa do app** (padrão de instalação nova: Meadow, clara; as demais skins continuam funcionando automaticamente via `data-skin`). Fonte conforme `--font-sans` (Inter/system-ui), `applyFont/readFont`, espaçamentos, raios, bordas, sombras e tamanhos tipográficos já existentes.
- **Carcaça real:** rail esquerdo (`MimirRail`, 66 px quando aberto), sidebar de 292 px (`Sidebar`, com `GlassScrollFrame`/`GlassBar`), top bar de chat, transcrição com bolhas, composer em pílula, painel direito de detalhes, diálogos/modais e menus contextuais seguem exatamente os componentes e classes já usados pelo app.
- **Preservação de comportamento:** componentes existentes mantêm seus comportamentos padrão — hover, foco visível, teclado, menus, arrastar/soltar, reordenar, colapsar/expandir, busca, seleção em massa, atalhos, densidade (confortável/compacta), modo avançado, layout mobile/drawer, `prefers-reduced-motion`, i18n e acessibilidade. Não criar variantes visuais que divirjam do componente original.
- **Componentes novos reaproveitam comportamentos existentes:** árvore de projeto usa o mesmo padrão de item expansível/chevron/`aria-expanded` da sidebar; seções e cartões usam os padrões de cartão/KV já existentes; listas de conversas usam as linhas de thread existentes; diálogos usam o modal/focus-trap/Esc existente; chat de projeto e de sala usam o mesmo shell de chat existente. Se um comportamento já existe em um componente, o novo componente o reutiliza em vez de recriar.
- **Sem rótulo de “Instância” na UI:** a existência de instância é um detalhe de modelo interno. Visualmente, o bot aparece com o mesmo avatar, nome e container da tela Bots; o pertencimento ao projeto vem da navegação (Projeto > Bots). Não usar badges/tags “Instância”/“Instância do projeto” em linhas de bot, cabeçalhos de chat, filtros ou painéis.
- **Busca e filtros:** a busca da sidebar mantém o padrão existente (campo com lupa e limpar), filtrando os itens da visão atual. Filtros usam chips/botões já existentes no app.
- **Responsividade:** desktop com sidebar e painel direito; em telas menores, sidebar vira drawer e o painel de detalhe vira folha/overlay, seguindo os padrões responsivos e de foco já existentes.

#### Visão Bots (global)

- **Sidebar:** lista apenas os **bots originais**. Cada linha usa o mesmo container/design de bot da tela Bots atual (avatar `BotAvatar`/mascote, nome, selo discreto “Original”; mesma densidade, hover e foco). Não mostrar preview de última mensagem, notificação, badge de não lido, contador nem árvore de pastas/conversas expandida na lista.
- **Clique em um bot:** abre no painel principal a **última conversa livre** daquele bot (a thread livre mais recente). Se não houver conversa ainda, abre o estado de nova conversa/composer no contexto do bot original.
- **Painel direito (perfil do bot):** mantém o padrão de painel/cartões do app. Pode mostrar os projetos em que o bot participa, pastas visuais e informações de persona/escopo livre. Pastas continuam sendo agrupamento visual e podem ser acessadas aqui, sem poluir a lista da sidebar.
- **Selo “Original”:** discreto, no mesmo estilo de tag existente, para distinguir o bot original do espaço livre; não usar selo “Instância” em nenhum lugar.

#### Visão Projetos

- **Sidebar:** lista os projetos — **Geral** (embutido, não apagável) e os projetos de contexto. Cada projeto pode ser expandido em uma árvore no próprio menu lateral:
  - `Projeto`
    - `Home`
    - `Bots`
      - bot 1
      - bot 2
      - ...
    - `Chats em grupo`
      - sala 1
      - sala 2
      - ...
- **Aninhamento obrigatório:** a lista de bots do projeto fica **logo abaixo do item “Bots”**, indentada como filha da árvore; a lista de salas fica **logo abaixo do item “Chats em grupo”**, também indentada. Não existe uma segunda lista de bots/salas “lá embaixo” no corpo da sidebar. Os itens pais podem expandir/colapsar com o mesmo comportamento de árvore/chevron já usado na sidebar.
- **Home do projeto:** página central de visão geral, no padrão de painel/cartões do app, com:
  - diretório de trabalho do projeto;
  - prévia do `AGENTS.md` (fonte das instruções do projeto);
  - chief do projeto;
  - elenco de bots membros (com o mesmo container visual da tela Bots);
  - pastas visuais dentro dos bots/instâncias;
  - salas (`Chats em grupo`), workflows, rotinas e memória compartilhada;
  - conversas do projeto;
  - ações “Adicionar bot” e “Arquivar projeto”/“Reativar projeto” (com confirmação e diálogo no padrão existente).
- **Bots do projeto:** ao clicar em “Bots” na árvore, abre no centro a **conversa mais recente do projeto** (a thread mais recente entre todos os bots membros). A lista de bots do projeto aparece aninhada sob “Bots”, usando **exatamente o mesmo design/container de bot da tela Bots global** (avatar, nome, altura, espaçamento, hover, foco, tipografia). Clicar em um bot filho abre a última conversa daquele bot no projeto. Sem selo “Instância”.
- **Chats em grupo:** ao clicar em “Chats em grupo”, abre no centro a **sala mais recente do projeto** (por última atividade/mensagem). As salas aparecem aninhadas sob “Chats em grupo”; clicar em uma sala abre aquela sala no shell de chat de grupo (membros, mensagens, composer), reaproveitando o visual do chat existente.
- **Geral:** funciona como um projeto embutido, com a mesma árvore `Geral > Home / Bots / Chats em grupo`: Home resume os bots originais e conversas livres; Bots lista os originais (mesmo container da visão Bots) e abre a conversa livre mais recente; Chats em grupo lista as salas livres e abre a sala mais recente.
- **Estado inicial/URL:** abrir o projeto (ou entrar por URL/estado persistido) em `Bots` seleciona a conversa mais recente do projeto; em `Chats em grupo` seleciona a sala mais recente. Trocar de projeto mantém o padrão de abrir a seção pedida com o item mais recente.

#### Visão Conversas

- **Sidebar:** lista unificada de threads (livres e de projetos), no padrão de linha de conversa do app, com busca funcional e filtros (Todas / Livres / De projeto / por projeto). Cada linha mostra título, tempo e badges discretos de **projeto** e **pasta** (e “Original” quando livre, sem rótulo “Instância”); a mesma conversa não é duplicada.
- **Painel principal/detalhe:** ao selecionar uma conversa, abre o shell de chat ou o painel de detalhe no padrão do app, com contexto: projeto, dono (bot), pasta, diretório de trabalho e memória; para conversa de projeto, oferece link cruzado “Também em Projetos > {Projeto}” que navega para `Projetos > {Projeto} > Bots` e abre a conversa daquele bot.
- **Relação com Projetos:** a conversa de projeto aparece tanto em `Projetos > {Projeto} > Bots` quanto em `Conversas` — é o mesmo registro, apenas projetado em dois lugares. Busca e filtros seguem funcionando sobre o conjunto unificado.
- **Comportamento:** seleção, teclado, foco, hover, menus contextuais e estados vazios seguem os componentes existentes de lista de conversas; não criar um segundo padrão visual.

## 10. Substituição de departamentos e workflows

- Departamentos deixam de existir como conceito de produto; tudo que era escopo de departamento passa a ser escopo de projeto:
  - agrupamento na sidebar;
  - instruções compartilhadas;
  - memória de time (vira memória compartilhada do projeto);
  - chief e permissões de coordenação;
  - salas;
  - computador;
  - compartilhamento/exportação.
- Multi-usuário/Team Cloud e pacotes de organização continuam sendo escopo do workspace, não do projeto.
- Workflows:
  - escopo livre (bot original) ou de projeto (instância);
  - sem mistura de escopos no mesmo workflow;
  - passos validados ao salvar e ao executar;
  - pasta isolada da run continua sendo o `cwd` do passo; contexto do projeto (`AGENTS.md`) é fornecido ao passo;
  - triggers/webhooks/propostas/rotas seguem o escopo do workflow;
  - rotinas com alvo workflow validam o projeto;
  - skills disponíveis ao passo são as da instância (até a feature futura de importação).
- Fluxo aprovado de agentes sem projeto: continuam como bots originais no Projeto Geral e podem participar de workflows livres normalmente.

## 11. Migração de dados existentes

- A migração é versionada, idempotente, recuperável após interrupção e precedida de backup.
- **Pastas atuais (`bot.projects` / `task.projectId`):**
  - passam a `folders` / `folderId` do bot/instância, preservando IDs e agrupamento visual;
  - não viram projetos automaticamente;
  - conversões explícitas de pasta → projeto são opcionais e controladas pelo usuário; nunca deduplicar pastas de bots diferentes só pelo nome.
- **Departamentos (`section`):**
  - o departamento General (chave vazia) vira o Projeto Geral embutido; os demais departamentos viram `Project` de contexto, preservando nome, instruções (incorporadas ao `AGENTS.md` do projeto, criado se não existir), memória coletiva, salas, chief (ou primeiro bot membro como chief), computador e restrições de audiência;
  - cada bot do departamento vira membro do projeto por meio de uma instância, mantendo o bot original e suas conversas livres existentes;
  - conversas antigas do bot original não são reatribuídas retroativamente a instâncias;
  - rotinas/automações/triggers existentes permanecem com seu dono original salvo conversão explícita; referências de escopo de departamento são mapeadas por tabela de correspondência persistente;
  - memória pessoal dos bots não é copiada para instâncias (que começam vazias);
  - workflows/triggers/propostas com `department` passam a `projectId` conforme o mapeamento;
  - manter tabela de correspondência seção antiga → projeto novo, bot original → instância.
- **Remoção dos campos legados:** `bot.projects`, `bot.section`, `chiefOfStaff`/`managedSections` e semelhantes saem após período de compatibilidade/migração; rotas e projeções são atualizadas.
- **Backup:** tomar snapshot antes da migração; permitir recuperação em caso de falha.

## 12. Cloud, sincronização, backup e restauração

- Entidades e vínculos (projetos, instâncias, membros, chief) devem ser sincronizados/transportados antes das conversas.
- IDs de projeto e instância estáveis entre computadores; nunca depender de caminho absoluto ou nome como identidade.
- Conversa de projeto nunca pode virar conversa livre porque o projeto/instância não foi encontrado na sincronização; importação com dependência ausente deve ser adiada e sinalizada.
- `project.cwd` é caminho local por computador; mapear diretório do projeto para a máquina de destino; restaurar na mesma máquina mantém o caminho; em outra máquina, projeto com diretório ausente deve pedir remapeamento explícito.
- Propagar arquivamentos e exclusões por registros explícitos.
- Validar acesso ao projeto, à instância e à audiência da conversa em todo merge/sync.
- Atualizar conjuntamente backup/restauração, movimentação de time, cloud-send/cloud-chat-merge e Team Cloud.
- No Team Cloud, camadas de memória de pessoa/sala devem resolver para a instância correspondente, sem subir para o bot original; audiência de sala continua respeitada.
- Segredos, credenciais e logins de provedor não viajam em projeto/backup; o backup cobre o estado interno e definições, não a pasta externa do projeto.
- Projetos portáveis/conectáveis entre instâncias ficam fora do escopo desta entrega, mas o desenho precisa estar preparado.

## 13. Não objetivos desta entrega

- Importar skills do bot original para a instância (adiado).
- Exportar/importar/conectar projetos entre instâncias do MimirBot (feature futura).
- Mover/reassinar conversas entre bots, instâncias ou projetos (v1 não permite).
- Chief de projeto criar bots.
- Substituir o modelo multi-usuário/Team Cloud por projeto.
- Mudar o motor de workflows para rodar passos diretamente na pasta do projeto.

## 14. Invariantes e riscos que a implementação deve preservar

- Identidade operacional da instância usada em todos os subsistemas — nunca cair no `botId` original por fallback.
- `cwd` fixado por thread nunca muda no meio de uma sessão de provedor.
- Pasta do projeto é arquivos do projeto; estado interno é separado por instância.
- Nenhuma cópia de histórico, anexos, workspace ou sessão de provedor na criação da instância.
- Chief/global/instância não enxergam fora do seu escopo, inclusive por ID conhecido.
- Exclusão do original preserva instâncias via snapshot materializado.
- Sincronização não rebaixa conversa de projeto para livre.
- Migração não converte pastas/histórico existente em instâncias de forma retroativa.
- Backup não duplica pastas de projeto; restauração em outra máquina não roda em fallback silencioso.

## 15. Critérios de aceitação

Antes de ativar a feature, deve existir cobertura comprovando, com **o mesmo bot em dois projetos e uma conversa livre ao mesmo tempo**:

1. Memória isolada: captura, dream/consolidação, auto-recall, ferramentas de memória e busca não contaminam original nem outros projetos.
2. Histórico/search isolados por instância/projeto; conversa livre não puxa projeto; projeto não puxa outro projeto.
3. Skills, rotinas, permissões, aprovações, custo/uso e workspace interno isolados por instância.
4. Diretório: nova conversa da instância fixa `project.cwd`; mudança de `project.cwd` não afeta sessões existentes; `AGENTS.md` do projeto chega ao turno (e é criado se não existir).
5. Chief: primeiro bot vira chief; chief só vê/delega membros do projeto; chief global não vê instâncias; remoção do chief exige sucessor/arquivamento.
6. Delegação por nome, menção e ID obedece à fronteira do projeto; membro arquivado não recebe atribuição.
7. Remover bot arquiva a instância preservando conversas; ao readicionar, o usuário escolhe reaproveitar a instância existente (mesmo estado/histórico) ou criar uma nova do zero (arquivada continua consultável); no máximo uma instância ativa por `(projectId, sourceBotId)`.
8. Apagar original: opção “somente ele” materializa snapshot e mantém instâncias funcionando; opção “todas as instâncias” remove tudo conforme escolhido.
9. Workflows: workflow de projeto só aceita instâncias membros; workflow livre (Projeto Geral) aceita originais; sem mistura; passo roda em pasta isolada com contexto do projeto; trigger/proposta/routine seguem o escopo; skills limitadas à instância.
10. Migração de pastas preserva agrupamento (`folders`/`folderId`) sem virar projeto; migração de departamentos preserva instruções (no `AGENTS.md` do projeto), memória compartilhada, salas, chief, computador e mapeamentos, sem copiar memória pessoal.
11. Backup/restauração: estado interno restaurado; pasta externa do projeto não duplicada no backup; diretório ausente em outra máquina sinalizado para remapeamento.
12. Sync/merge: dependência ausente adia conversa; conversa de projeto nunca vira livre silenciosamente.
13. Isolamento mantido após reinício, consolidação automática e restauração de backup.
14. Armazenamento: criação de instância vazia custa apenas metadados; sem cópia de histórico/anexos/workspace/sessões; crescimento proporcional ao uso real do projeto.

## 16. Fases de implementação

| Fase | Entrega | Depende de |
|---|---|---|
| 1 | Modelo de identidade, projetos e instâncias (incluindo pastas como `folders`) | — |
| 2 | Resolução de contexto e autorização centralizada (chief, peer roster, delegação) | 1 |
| 3 | Memória, histórico, workspace, sessões e permissões isoladas por instância | 1, 2 |
| 4 | Chief, salas, rotinas e workflows no escopo do projeto | 2, 3 |
| 5 | Projeções, rotas e interface (visões Bots, Projetos, Conversas; pastas) | 1–4 |
| 6 | Cloud, merge, backup, restauração e movimentação de time | 1–5 |
| 7 | Migração versionada e retirada de departamentos/campos legados | 1–6 |

## 17. Referências de código usadas na revisão

- `shared/wire.ts` — `BotProject`, `WireTask.projectId`, `WireBot.projects`, `WireGroup.section`, `GroupTask`.
- `server/store.ts` — `createProject`, `patchProject`, `deleteProject`, `patchTask`, `pinTaskCwd`, `pinGroupCwd`; normalização de chief/seções.
- `server/routes/tasks.ts` — rotas de projetos por bot, validação de `projectId` no PATCH e criação de task.
- `server/index.ts` — dispatch de turno, `sessionConfig`, `autoRecallPrompt`, `memoryUpkeep`, `skillReview`, `beginMemoryTurn`.
- `server/memory-capture.ts`, `server/memory-upkeep.ts`, `server/memory-dream.ts` — captura, consolidação e dream.
- `server/workspace.ts`, `server/bot-cwd.ts`, `server/lending-memory.ts` — workspace interno, validação de cwd, `AGENTS.md`/`CLAUDE.md`.
- `server/section-context.ts`, `server/team-memory.ts` — instruções e memória de departamento.
- `server/peer-roster.ts`, `server/audience.ts` — alcance/audiência entre bots e Team Cloud.
- `server/workflows/*`, `server/routes/workflows.ts`, `shared/workflow.ts`, `shared/workflow-trigger.ts` — workflows, departamento, passos, runs.
- `server/routines.ts` — rotinas e alvo workflow.
- `server/cloud-send-chats.ts`, `server/cloud-chat-merge.ts`, `server/workspace-backup.ts`, `server/workspace-backup-paths.ts`, `server/team-move-in.ts` — sync, merge, backup e movimentação.
- `src/components/BotProjects.tsx`, `src/components/Sidebar.tsx`, `src/components/TaskPicker.tsx`, `src/components/bot-panel/Conversations.tsx`, `src/components/routines/ResultsDestination.tsx` — pastas e projeções atuais.
