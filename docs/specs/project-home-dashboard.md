# MimirBot — Especificação da Home de Projetos

**Feature:** Project Home Dashboard  
**Status:** Design aprovado para implementação  
**Referência visual:** `mimirbot-project-home.html` (versão final do protótipo, com barras empilhadas por dia e gráfico de pizza para armazenamento).  
**Referência funcional:** `home-explicacao.txt` e funcionalidades existentes no MimirBot.

## 1. Objetivo

Transformar a Home dos Projetos em um dashboard operacional que permita compreender rapidamente:

- Quanto o projeto está custando em consumo de IA.
- Quanto espaço local está sendo utilizado e como ele se distribui.
- Quais tarefas estão em andamento, bloqueadas ou concluídas.
- Quantas rotinas foram executadas e quais apresentaram falhas.
- Quais bots participam do escopo e quanto cada um está consumindo.

A configuração e os recursos que já existiam na Home devem ser preservados em uma aba de contexto. A Home não deve se tornar uma segunda implementação das telas de gestão de tarefas, bots, rotinas ou consumo.

## 2. Escopo e princípios

### 2.1 Aprovações de interface

- Home com duas abas: **Visão geral** e **Contexto do projeto** (ou **Contexto geral**).
- Cinco indicadores no topo.
- Consumo dos bots em **colunas verticais empilhadas diariamente**.
- Armazenamento em **gráfico de pizza**, com legenda, quantidade em GB e percentual por categoria.
- Tarefas e execuções de rotinas em blocos lado a lado.
- Lista de bots na largura integral, abaixo dos demais blocos.
- Não criar aba Atividade nem bloco Atividade recente.
- Não criar menus laterais dentro da Home. O protótipo foi isolado para especificar somente a interface central; a navegação global do aplicativo existente não deve ser removida ou refeita como parte desta feature.
- Manter o estilo visual aprovado e a identidade do aplicativo.

### 2.2 Fora do escopo

- Redesenhar a navegação global ou outras telas do aplicativo.
- Criar um centro de atividades, notificações, orçamento, alertas financeiros, ranking, exportação ou sistema de cobrança.
- Alterar a semântica de projetos, instâncias, memória, permissões ou rotinas.
- Criar novas funcionalidades de gerenciamento que dupliquem as existentes.
- Integrar serviços externos de telemetria ou armazenar dados do projeto na nuvem.

### 2.3 Como interpretar esta especificação

O protótipo aprovado determina a estrutura visual. Seus nomes, datas, custos, caminhos, status e quantidades são dados fictícios; não devem ser copiados para produção. As regras técnicas abaixo definem um contrato de implementação recomendado onde não há definição prévia. Antes de alterar domínios ou persistência, verificar o código real e adaptar às entidades, convenções e APIs existentes. Decisões de produto ainda não estabelecidas estão explicitadas na seção 12.

## 3. Escopo de dados

A mesma Home deve funcionar em dois modos. O escopo selecionado é a fonte de verdade para **todos** os componentes, consultas, detalhes e ações.

| Recurso | Projeto específico | Geral (embutido) |
|---|---|---|
| Identidade | Ícone, nome, descrição e status do projeto | 🌐 Geral; selo Embutido |
| Bots | Instâncias pertencentes ao projeto | Bots originais |
| Custos | Uso atribuído às instâncias naquele projeto | Uso exclusivamente livre dos bots originais |
| Tarefas | Tarefas do projeto | Tarefas livres |
| Rotinas e execuções | Rotinas e execuções do projeto | Rotinas e execuções livres |
| Memória | Exclusiva do projeto | Memória compartilhada do Geral |
| Armazenamento | Dados atribuídos ao projeto | Dados atribuídos ao escopo livre |
| Workspace de trabalho (cwd) | Diretório compartilhado | Não se aplica |
| AGENTS.md | Arquivo do diretório do projeto | Não se aplica |
| Chief | Obrigatório para projeto ativo, conforme regra existente | Não se aplica |
| Salas, workflows e conversas | Recursos pertencentes ao projeto | Recursos livres |
| Adicionar bot, arquivar e excluir | Ações existentes, conforme estado e permissões | Não disponíveis |

### 3.1 Isolamento

O bot original pode participar de vários projetos por meio de instâncias. A identidade e as configurações herdadas do original não tornam essas instâncias a mesma entidade para fins de consumo ou histórico.

- Usar identificadores estáveis de escopo e instância, jamais o nome do bot como chave de associação.
- Não somar o custo de uma instância de outro projeto nem o consumo livre do original.
- O Geral **não** é um dashboard consolidado de todos os projetos.
- Registros históricos permanecem atribuídos ao escopo em que ocorreram, mesmo se um bot mudar de nome, modelo ou deixar o elenco, de acordo com a política existente de retenção.
- Acesso aos detalhes respeita a mesma autorização aplicada nas telas de origem.

## 4. Estrutura visual e navegação

### 4.1 Cabeçalho

Preservar o cabeçalho existente da Home: ícone, nome, selo de escopo, descrição se houver e ações à direita.

Em projetos específicos:
- Adicionar bot.
- Arquivar projeto ou Reativar projeto, conforme o estado.
- Excluir projeto, com confirmação já prevista pelo aplicativo.
- Exibir aviso de arquivamento, alertas de diretório inacessível e de sobreposição de diretórios quando aplicável.

Em Geral:
- Exibir identidade de escopo embutido.
- Não exibir ações de adicionar bot ao projeto, arquivar ou excluir.

O seletor Geral/MobiusBot do HTML é um mecanismo demonstrativo para avaliar os dois escopos sem a navegação lateral. Na aplicação, a seleção deve vir do mecanismo de navegação existente; não é necessário acrescentar um seletor redundante.

### 4.2 Abas

| Aba | Conteúdo |
|---|---|
| Visão geral | Dashboard operacional, aba padrão ao entrar na Home |
| Contexto do projeto / Contexto geral | Configuração, identidade e atalhos dos recursos do escopo |

O comportamento das abas não deve alterar qualquer dado persistido. Ao mudar de projeto, atualizar o conteúdo para o novo escopo e impedir que resultados atrasados da consulta anterior apareçam na tela.

### 4.3 Hierarquia e layout

```text
┌──────────────────────────────────────────────────────────────┐
│ Ícone / Projeto / Descrição                     Ações       │
├──────────────────────────────────────────────────────────────┤
│ Visão geral     Contexto do projeto                          │
├──────────────────────────────────────────────────────────────┤
│ Visão geral                           Período: últimos 7 dias│
│ [ Gasto ] [ Armaz. ] [ Em andamento ] [ Concluídas ] [ Rotinas ]│
│                                                              │
│ [ Consumo dos bots · colunas diárias ] [ Armazenamento · pizza ]│
│ [ Tarefas e filtros                  ] [ Execuções rotinas ]│
│ [ Bots do projeto / Bots originais · largura integral      ]│
└──────────────────────────────────────────────────────────────┘
```

Em largura suficiente, os cinco KPIs ocupam uma única linha. A primeira coluna de cada linha de conteúdo é mais larga que a segunda (aproximadamente 60%/40%), como no protótipo.

- Fundo claro e neutro, cards brancos com contornos discretos e cantos arredondados.
- Azul como cor de interação; verde para sucesso; âmbar para bloqueio; vermelho para falha.
- Texto principal escuro, texto auxiliar em cinza, valores destacados.
- Reutilizar tokens, tipografia, componentes, ícones e estados dos temas já existentes no MimirBot. Não introduzir uma biblioteca de UI apenas para reproduzir o HTML.
- Espaçamento uniforme e compacto. O foco deve estar nos dados, sem textos decorativos ou repetição de títulos.
- Layout fluido adaptado à área útil real, inclusive quando os menus globais estão visíveis. Quando necessário, quebrar a grade de KPIs e empilhar os cards para evitar sobreposição e corte.
- Em janelas estreitas, permitir rolagem horizontal exclusivamente dentro do gráfico de dias (quando necessário), não na página inteira.

## 5. Período de análise

Seletor da Visão geral:
- Últimos 7 dias (padrão).
- Últimos 30 dias.
- Todo o período.

**Regra recomendada:** incluir o dia atual e os 6 ou 29 dias anteriores, respectivamente. Todo o período usa o histórico realmente existente, não o intervalo fictício de 60 dias do protótipo. Agregar em dias de calendário usando o fuso horário já adotado pelo aplicativo; na ausência dessa configuração, usar o fuso local do usuário. Consultar intervalos como `[startInclusive, endExclusive)` e não como strings formatadas.

| Dado | Responde ao período? |
|---|---|
| Gasto com bots e tempo de execução | Sim |
| Gráfico de consumo diário | Sim |
| Armazenamento | Não — fotografia do uso atual |
| Tarefas em andamento e bloqueadas | Não — estado atual |
| Tarefas concluídas | Sim — data da conclusão |
| Rotinas executadas, sucesso e falhas | Sim |
| Custos por bot | Sim |
| Status e tarefas em aberto por bot | Não — estado atual |

Ao alterar o período, atualizar todos os indicadores dependentes da janela com os mesmos limites. Não recalcular armazenamento nem esconder pendências abertas apenas porque são antigas. A interface deve explicitar nos subtítulos quando um valor representa o estado atual.

## 6. Indicadores principais

| KPI | Valor em destaque | Informação secundária | Ação |
|---|---|---|---|
| Gasto com bots | Custo conhecido no período, em USD | Horas de execução registradas | Detalhes do consumo |
| Armazenamento | Bytes atribuídos ao escopo, formatados em GB | Uso local atual | Detalhes do armazenamento |
| Em andamento | Tarefas em execução atualmente | Quantidade de bloqueadas | Tarefas em andamento |
| Concluídas | Tarefas concluídas no período | Tarefas finalizadas no período | Tarefas concluídas |
| Rotinas executadas | Total de execuções finalizadas no período | Percentual de sucesso | Detalhes das rotinas |

### 6.1 Definições propostas

- `inProgressCount`: quantidade de tarefas distintas com status equivalente a em andamento. Bloqueadas são contadas separadamente para não duplicar o indicador.
- `blockedCount`: tarefas distintas com estado atual bloqueado.
- `completedCount`: tarefas distintas concluídas na janela de análise, usando a data de conclusão disponível; uma tarefa conta uma única vez no período.
- `totalCostUsd`: soma de valores de uso conhecidos atribuídos ao escopo e intervalo.
- `executionDurationMs`: soma da duração registrada das execuções no período. Não confundir horas de execução de múltiplos bots em paralelo com tempo de relógio.
- `routineRunCount`: quantidade de execuções distintas com resultado terminal no intervalo; recorrências da mesma rotina contam como execuções diferentes.
- `routineSuccessRate`: execuções com sucesso / execuções terminalmente contabilizadas × 100. Quando não houver execução, exibir “—” em vez de 100%.

A regra de status terminal das rotinas deve mapear os estados reais do aplicativo. Se houver estados adicionais, como canceladas, não forçar sua equiparação a falha: exibir a categoria correspondente quando necessária para reconciliar os totais.

## 7. Componentes do dashboard

### 7.1 Consumo dos bots

**Tipo obrigatório:** gráfico de colunas verticais empilhadas, uma coluna por dia.

- Eixo X: dias do período, em ordem cronológica.
- Eixo Y: custo em USD, iniciando em zero.
- Cada coluna representa a soma dos custos dos bots naquele dia. Cada segmento representa o custo de um único bot.
- A altura de cada segmento é proporcional ao valor monetário absoluto, não ao percentual daquele dia.
- A altura da coluna representa o total do dia; não utilizar colunas agrupadas, uma única barra para todo o período ou barras normalizadas a 100%.
- Usar cores consistentes para cada bot, inclusive ao mudar o intervalo, com legenda pelo nome do bot.
- Mostrar o custo total do período acima do gráfico.
- Exibir total diário visível quando houver espaço (especialmente em 7 dias); para intervalos extensos, permitir consulta por dia ao apontar, tocar ou focar uma coluna, sem sobreposição de rótulos.
- Tooltip/detalhe: data, total diário e valor de cada bot correspondente. A seleção por teclado deve apresentar os mesmos dados.
- Dias sem consumo conhecido (com dados completos) aparecem com valor zero. Dias sem registros confiáveis não devem ser apresentados como zero confirmado.
- Em 30 dias, manter granularidade diária. Em Todo o período, conservar os dias efetivos, com rolagem ou mecanismo equivalente de navegação e rótulos espaçados, sem reduzir para mensal.
- Ação “Ver detalhes”: abrir resumo/visão de consumo com escopo e período aplicados, reutilizando o fluxo existente. Se não existir visão dedicada, usar um diálogo simples com a discriminação por bot e período.

**Origem de dados:** eventos reais de consumo/uso associados a execução, conversa ou chamada de IA, conforme a estrutura já existente. Evitar contabilizar o mesmo evento duas vezes por meio de totais derivados e registros brutos.

O valor deve usar a moeda da precificação registrada. O dashboard aprovado apresenta USD; valores em outra moeda só podem ser somados após conversão válida e identificável ou devem ser discriminados. Não inventar conversões, tarifas ou custos quando o provedor não fornece dados suficientes. Exibir “Custo estimado” quando o registro for estimado, e indicar custo parcial/indisponível quando houver consumo sem preço conhecido. Assinaturas sem custo marginal conhecido não devem ser tratadas como gratuitas.

### 7.2 Armazenamento

**Tipo obrigatório:** gráfico de pizza circular, com tamanho das fatias proporcional ao espaço utilizado. Não utilizar barra empilhada nem confundir com percentual da capacidade total do disco.

- Exibir o total utilizado (GB) no topo, identificado como uso atual.
- Ao lado da pizza, identificar cada categoria pela cor, nome, volume e percentual do total.
- Percentual = bytes da categoria / bytes medidos no escopo × 100.
- Usar bytes como unidade interna; converter para GB na apresentação, de maneira consistente com o aplicativo. Se não houver convenção, usar 1 GB = 10⁹ bytes e formatar tamanhos pequenos de maneira legível.
- Usar os tons de azul/cinza do protótipo para a distribuição.
- Ação “Ver arquivos”: mostrar detalhamento dos diretórios/categorias medidos ou encaminhar à tela existente, sem expor arquivos fora do escopo.

| Categoria | Composição proposta |
|---|---|
| Diretório de trabalho | Arquivos do cwd compartilhado do projeto |
| Workspaces dos bots | Arquivos internos de cada instância do escopo (dos originais, em Geral) |
| Histórico e anexos | Dados persistidos de conversas e anexos atribuíveis ao escopo |
| Memória e logs | Armazenamento de memória e logs atribuíveis, incluindo outros dados desta categoria conforme modelo real |

No Geral, a categoria Diretório de trabalho não se aplica. Pastas visuais são agrupamentos da UI, não diretórios físicos independentes.

**Medição:**
- Contabilizar arquivos compartilhados uma única vez dentro do escopo. Definir categorias mutuamente exclusivas quando paths se sobrepõem; arquivos de categorias específicas não entram novamente na categoria abrangente de diretório.
- Reusar caminhos resolvidos e metadados confiáveis; impedir loops e fuga de escopo por links simbólicos. Não seguir referências externas por padrão.
- Alertas de sobreposição de cwd entre projetos devem continuar disponíveis. Totais de projetos sobrepostos não devem ser somados para inferir um total global.
- Se a base de dados for compartilhada entre escopos, medir somente bytes realmente atribuíveis quando isso for tecnicamente possível. Não atribuir arbitrariamente o tamanho integral do banco a cada projeto.
- Executar a medição em background, sem bloquear o renderer. Reutilizar resultado cacheado com identificação de última atualização e invalidar/recalcular quando necessário, sem percorrer o disco a cada alteração de filtro.
- Arquivo ausente, diretório inacessível ou medição incompleta deve gerar indicação de indisponibilidade/parcialidade. Nunca mostrar uma pizza completa com total falsamente preciso.
- Quando o total confirmado for zero, mostrar estado vazio em vez de fatias artificiais.

### 7.3 Tarefas

Card com subtítulo “Itens recentes e pendências do escopo”, botão “Ver todas” e filtros:

- Todas (padrão).
- Em andamento.
- Concluídas.
- Bloqueadas.

Tabela compacta:

| Coluna | Conteúdo |
|---|---|
| Tarefa | Título real da tarefa |
| Bot | Avatar e nome do bot responsável; estado sem responsável, se suportado |
| Status | Estado real, com texto e cor |

- Os filtros locais alteram a lista, não os KPIs globais da Home.
- Mostrar uma amostra limitada de itens recentes, priorizando situações que precisam de atenção. Pendências atuais devem permanecer consultáveis independentemente de quando foram criadas; concluídas devem respeitar o período selecionado. Outros estados, se existentes, podem aparecer em “Todas”.
- Ao clicar em uma tarefa, abrir o detalhe/fluxo de gestão existente.
- “Ver todas” encaminha para a gestão de tarefas com o escopo e, quando aplicável, status/período selecionados.
- KPI Em andamento encaminha ao filtro equivalente, e KPI Concluídas às concluídas do período.
- Não criar novo mecanismo de alteração de status nesta Home.

### 7.4 Execuções de rotinas

Card contendo resumo numérico:
- Executadas.
- Sucesso.
- Falhas.

Exibir as execuções recentes do período, ordenadas da mais recente para a mais antiga. Cada item deve apresentar:
- Nome da rotina.
- Bot (instância/original) responsável.
- Data/hora da execução, preferencialmente relativa quando recente.
- Status legível, incluindo sucesso ou falha.
- Clique para abrir detalhes da execução real (incluindo erro, se disponível) pelo fluxo existente.

“Ver todas” encaminha para a tela de rotinas/execuções, com escopo e intervalo. Não confundir quantidade de rotinas cadastradas com quantidade de execuções. Não emitir disparos ao abrir o dashboard.

### 7.5 Bots

Card de largura integral com título “Bots do projeto” ou “Bots originais” e contador de membros.

Cada linha mostra:
- Avatar e nome.
- Título/função e selo Chief, exclusivamente quando aplicável.
- Estado atual (ex.: disponível ou em execução, conforme estados reais).
- Custo individual no período.
- Quantidade de tarefas em aberto atualmente.

Clique abre a conversa ou detalhe do bot no escopo correto, reutilizando o comportamento existente. O botão “Gerenciar” encaminha ao gerenciamento do elenco ou bots originais. Histórico de custos de bots removidos deve continuar conciliável no consumo, mas não transforma esses bots em membros ativos da lista.

## 8. Aba Contexto

A aba preserva as funcionalidades anteriores da Home, organizadas em cards, sem competir com o dashboard.

### 8.1 Projeto

| Card | Conteúdo e comportamento |
|---|---|
| Diretório de trabalho | Caminho em fonte monoespaçada, estado ausente/inacessível, explicação de compartilhamento; abrir pasta pelo fluxo autorizado do app |
| Chief | Avatar, nome, título, selo Chief e abrir conversa; aviso quando não houver chief ativo |
| AGENTS.md | Caminho, prévia em monoespaçado, estado vazio/ausente e ação Editar AGENTS.md usando o editor existente |
| Memória compartilhada | Notas do escopo, somente visíveis ali; estado vazio e edição pelo fluxo atual |
| Elenco do projeto | Membros, contagem, identificação do chief, abrir conversa, tornar chief e remover membro conforme regras existentes |
| Pastas visuais | Agrupamentos de conversas por bot, tags e estado vazio |
| Salas | Contagem, lista de salas, descrição e navegação |
| Workflows | Nome e número de passos; acesso ao workflow |
| Rotinas | Nome e bot responsável; acesso à rotina |
| Conversas | Até 8 recentes, avatar, título, tempo relativo, acesso à conversa e “Ver em Conversas” |

### 8.2 Geral

- Card Escopo embutido explicando brevemente os recursos livres.
- Memória compartilhada do Geral.
- Instruções gerais apenas se existir texto legado, conforme funcionalidade atual.
- Bots originais, pastas visuais, salas livres, workflows livres, rotinas livres e conversas livres.
- Não renderizar cards de Diretório de trabalho, Chief ou AGENTS.md.
- Não permitir exclusão, arquivamento ou criação de instâncias de projeto no Geral.

As ações reais devem observar as regras atuais, inclusive a obrigatoriedade de chief em projetos ativos. Quando o protótipo simplifica a ação para uma janela demonstrativa, a implementação deve manter a funcionalidade real existente, e não copiar a demonstração.

## 9. Estados, qualidade e segurança

| Estado | Comportamento |
|---|---|
| Carregando | Skeleton/estado de carregamento na região correspondente, sem exibir valores fictícios |
| Sem registros válidos | Valores zero confirmados e mensagem curta para listas vazias |
| Dados parciais | Indicar claramente “Parcial”/“Indisponível” junto ao indicador afetado; não confundir com zero |
| Erro de uma consulta | Estado de erro somente no card/indicador afetado, com tentativa novamente |
| Escopo arquivado | Preservar consulta ao histórico conforme política existente; manter aviso e ação Reativar, não permitir mutações incompatíveis |
| Cwd inacessível | Aviso existente, medição de armazenamento parcial/indisponível e acessos ao diretório protegidos |
| Mudança de projeto/período | Cancelar ou descartar respostas obsoletas; nenhum dado do projeto anterior deve vazar |
| Sem tarefas/rotinas/bots | Estado vazio contextual, sem placeholders de pessoas, custos ou atividades |

Requisitos adicionais:
- Nomes, comentários, identificadores de código e nomenclatura técnica em inglês, seguindo convenções do repositório. Rótulos visíveis seguem a localização do aplicativo.
- Suportar teclado, foco visível, tooltips acessíveis e textos de status. Não depender exclusivamente de cor.
- Escapar conteúdo proveniente de título, nome, memória, arquivos e erros; não injetar HTML arbitrário. Não renderizar instruções de arquivos como código executável.
- Não transmitir caminhos, conteúdo privado, segredos ou chaves de provedores a serviços externos.
- Manter o acesso a arquivos e operações privilegiadas no processo/camada autorizada do aplicativo. Se a arquitetura for Electron, usar bridge/IPC já existente com validação de argumentos; não habilitar Node no renderer para medir armazenamento.

## 10. Implementação recomendada

### 10.1 Organização modular

Usar a estrutura atual do repositório. Os nomes abaixo representam responsabilidades possíveis, não uma obrigação de criar uma árvore nova:

| Componente/responsabilidade | Nome sugerido |
|---|---|
| Página e estado de navegação | `ProjectHome` |
| Dashboard | `ProjectOverview` |
| Contexto existente reorganizado | `ProjectContext` |
| KPIs | `OverviewMetrics` |
| Gráfico diário | `BotCostChart` |
| Pizza de armazenamento | `StorageBreakdown` |
| Lista de tarefas | `RecentTasks` |
| Execuções de rotinas | `RoutineRunsSummary` |
| Lista de bots | `ScopeBots` |
| Consulta e agregação do dashboard | `ProjectOverviewService` (ou serviço existente) |

Evitar overengineering: reusar componentes de cards, tabelas, diálogos, estados, estilos e serviços existentes. Não criar um novo framework de analytics, barramento de eventos, banco de dados ou camada genérica apenas para esta feature. Consultar em lote, evitar padrão N+1, manter consultas indexadas quando aplicável e executar operações assíncronas fora do caminho crítico.

### 10.2 Contrato conceitual de leitura

Exemplo TypeScript para expressar responsabilidades. Não é descrição do schema atual do MimirBot; adaptar nomes e tipos existentes, especialmente identificadores de escopo e moeda.

```ts
type OverviewScope =
  | { kind: 'general' }
  | { kind: 'project'; projectId: string };

type OverviewPeriod = 'last7Days' | 'last30Days' | 'all';

type MetricAvailability = 'complete' | 'partial' | 'unavailable';

interface DailyBotCost {
  date: string; // YYYY-MM-DD, timezone used for aggregation
  botId: string; // original ID or project instance ID
  costUsd: number | null;
  availability: MetricAvailability;
}

interface StorageCategory {
  key: 'workingDirectory' | 'botWorkspaces' | 'historyAndAttachments' | 'memoryAndLogs';
  bytes: number | null;
  availability: MetricAvailability;
}

interface ProjectOverviewData {
  scope: OverviewScope;
  period: OverviewPeriod;
  cost: {
    totalUsd: number | null;
    executionDurationMs: number | null;
    daily: DailyBotCost[];
    availability: MetricAvailability;
  };
  storage: {
    totalBytes: number | null;
    categories: StorageCategory[];
    measuredAt: string | null;
    availability: MetricAvailability;
  };
  tasks: {
    inProgressCount: number;
    blockedCount: number;
    completedCount: number;
    recent: TaskSummary[]; // reuse domain type
  };
  routines: {
    runCount: number;
    successCount: number;
    failureCount: number;
    otherTerminalCount: number;
    recent: RoutineRunSummary[]; // reuse domain type
  };
  bots: BotOverviewSummary[]; // scoped ID, identity, status, cost, open tasks
}
```

As interfaces ilustrativas `TaskSummary`, `RoutineRunSummary` e `BotOverviewSummary` devem ser resolvidas pelos tipos do domínio real. Valores monetários devem ser acumulados usando decimal/representação inteira adequada à precisão da precificação, com arredondamento apenas na apresentação. Nunca calcular custo de produção usando números simulados ou ratear um total fictício como faz a demonstração.

### 10.3 Integração e estratégia de entrega

1. Inspecionar a Home atual, layout global, entidades e serviços de consumo, tarefas, rotinas e armazenamento.
2. Identificar recursos de dados já existentes e registrar lacunas reais (sem alterar o schema às cegas).
3. Criar a divisão em abas, movendo a Home atual para Contexto sem perder funcionalidades.
4. Implementar consultas e agregações por escopo e período, com dados reais.
5. Implementar os cinco KPIs, os dois gráficos, os dois painéis de listas e o elenco usando os componentes do aplicativo.
6. Conectar filtros e detalhes às telas/ações existentes.
7. Implementar medição de armazenamento segura e estados de indisponibilidade; validar custo e execução reais.
8. Verificar responsividade, navegação, testes e regressões de domínio.

Se não houver infraestrutura de registro de um indicador, não inventar dados. Expor o estado indisponível e tratar a instrumentação necessária como mudança explícita, mínima e testada.

## 11. Critérios de aceite

| ID | Cenário | Resultado esperado |
|---|---|---|
| AC-01 | Abrir Home de projeto | Visão geral como aba inicial, identidade e ações corretas |
| AC-02 | Abrir Home do Geral | Bots originais e recursos livres; ausência de ações e cards exclusivos de projeto |
| AC-03 | Mesmo bot original em dois projetos | Custos, memória, tarefas e execuções de cada instância permanecem isolados |
| AC-04 | Alternar rapidamente escopos | Dados do escopo anterior nunca aparecem como se pertencessem ao novo |
| AC-05 | Selecionar 7 e 30 dias | KPIs temporais e gráfico usam o mesmo intervalo; pendências atuais e armazenamento não são filtrados |
| AC-06 | Ver consumo de 7 dias | Exatamente sete colunas de calendário, uma por dia, empilhadas por bot |
| AC-07 | Ver consumo de 30 dias ou todo o período | Granularidade diária mantida; dias consultáveis sem rótulos sobrepostos |
| AC-08 | Comparar gráfico e KPI de custo | Soma dos custos diários conhecidos reconcilia com total do KPI |
| AC-09 | Apontar/focar uma coluna | Data, total e custo por bot disponíveis |
| AC-10 | Ver armazenamento | Pizza com proporção por categoria, GB e percentuais; soma das categorias conciliada com total medido |
| AC-11 | Diretórios sobrepostos/links simbólicos | Sem dupla contabilização dentro do escopo, loop ou leitura indevida fora de escopo; alertas preservados |
| AC-12 | Custo/armazenamento indisponível | Estado honesto de indisponibilidade ou parcialidade, sem zero fictício |
| AC-13 | Filtrar tarefas | Lista reflete o status; KPIs não mudam pelo filtro local |
| AC-14 | Conferir concluídas | Apenas conclusões da janela de análise são contabilizadas |
| AC-15 | Executar uma rotina duas vezes | Duas execuções distintas; taxa de sucesso usa o denominador correto |
| AC-16 | Nenhuma execução | Taxa de sucesso “—”; estados vazios compreensíveis |
| AC-17 | Ver bots do projeto | Lista de membros atuais; chief, status, custo real e pendências corretos |
| AC-18 | Abrir detalhes | Ações encaminham às entidades e telas corretas com escopo preservado |
| AC-19 | Alternar para Contexto | Diretório, chief, AGENTS.md, memória e todos os recursos existentes disponíveis conforme escopo |
| AC-20 | Projeto arquivado/sem cwd | Avisos e regras existentes preservados; ação de reativação disponível quando aplicável |
| AC-21 | Interface | Duas abas, cinco KPIs, gráficos corretos e lista de bots integral; sem aba ou painel de Atividade |
| AC-22 | Redimensionar janela | Cards reorganizam sem cortar conteúdo ou introduzir rolagem horizontal global |
| AC-23 | Navegação externa à Home | Menus globais do aplicativo permanecem intactos; Home não cria menus duplicados |
| AC-24 | Contas parciais ou execução assíncrona | Renderer responsivo; resultados antigos descartados; falhas isoladas |
| AC-25 | Aplicação em produção | Nenhum nome, caminho, custo, data, execução simulada ou mensagem “Dados de exemplo” aparece como dado real |

### 11.1 Testes mínimos

- Unidade: agregação diária, limites incluindo hoje e virada do dia/fuso, somas monetárias, status de tarefas, taxa de sucesso, armazenamento com categorias sem duplicidade e estados de dados ausentes.
- Integração: escopo Geral vs. instâncias de projetos diferentes; leitura de histórico; atualização de períodos; rotas de detalhes; arquivamento e permissões.
- Interface: duas variantes de Home, gráficos, filtros, teclado/foco, tema existente, diferentes larguras de área útil e estados de loading/vazio/erro.
- Regressão: funções da antiga Home e operações de chief, elenco, memória, AGENTS.md, salas, workflows, rotinas e conversas.
- Executar lint, typecheck, testes e build conforme scripts realmente definidos no repositório. Corrigir regressões relevantes antes de concluir.

## 12. Decisões técnicas a validar no código real

As escolhas abaixo são recomendações desta especificação, não confirmação de funcionalidades existentes:

1. **Fonte e precisão dos custos:** verificar se o uso já registra preço, moeda, duração, timestamp e identificação inequívoca de instância. Confirmar tratamento de provedores por assinatura, custos desconhecidos e créditos.
2. **Semântica de tarefas:** mapear os estados reais de tarefa e confirmar quais estados entram em “abertas”, “em andamento”, “bloqueadas” e “concluídas”, inclusive reaberturas.
3. **Execuções de rotinas:** confirmar quais estados terminais existem e se a data de referência é conclusão ou outra definida pelo domínio. Manter reconciliação entre total, sucesso, falhas e outros resultados.
4. **Armazenamento:** confirmar quais dados têm atribuição verificável por projeto ou bot original, e como o armazenamento compartilhado é representado. Tamanho lógico dos arquivos é o padrão proposto, não uma medição de espaço físico alocado.
5. **Detalhes e atualização:** reutilizar navegação e mecanismo de invalidação/refresh existentes. Não criar rotas novas se os detalhes já estiverem disponíveis.
6. **Design no app real:** preservar tokens/temas oficiais e ajustar breakpoints à largura do container, pois o HTML isolado não inclui os menus globais.

Qualquer mudança de domínio ou persistência necessária para atender essas lacunas deve ser explícita, pequena, justificável e compatível com os dados já existentes.

## 13. Definition of Done

A feature estará pronta quando os critérios de aceite aplicáveis forem cumpridos, os indicadores se basearem em dados reais ou sinalizarem sua indisponibilidade, os dois escopos estiverem isolados, as funções da antiga Home estiverem acessíveis pela aba Contexto e o resultado visual corresponder ao protótipo aprovado.

O HTML é a referência visual, não código para copiar integralmente para produção. A implementação deve preservar o padrão de arquitetura do MimirBot, com componentes modulares, solução simples e escalável, sem duplicação de lógica ou funcionalidades.
