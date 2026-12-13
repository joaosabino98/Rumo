# Rumo — Personas de Planeamento & Viagem

Documento vivo de referência para alinhar decisões de UX, copy, fluxos de criação, colaboração em grupo e uso no terreno. Cada nova funcionalidade deve ser validada contra estes perfis para evitar rigidez excessiva ou ruído visual.

---

## 1. Sofia — *A Organizadora Meticulosa de Grupo Grande*

- **Grupo típico:** 6 a 10 amigos · 4 a 6 dias numa capital europeia (ex. Viena, Praga, Roma).
- **Ponto de partida ao abrir o Rumo:** Já comprou voos e reservou apartamento/casa; tem uma lista de 10–15 sítios guardados em notas ou mapas; sabe que o grupo tem gostos divergentes (metade quer museus e história, metade prefere cafés, mercados e passeio).
- **Objetivos principais:**
  - Organizar dias coerentes por bairro para evitar deslocações absurdas com muita gente.
  - Separar **2 ritmos paralelos (A/B)** nos blocos onde o grupo diverge, mantendo pontos de reencontro claros.
  - Comparar passes da cidade vs. bilhetes avulso para ajudar o grupo a poupar.
  - Partilhar um único link/código com tudo mastigado para deixar de responder às mesmas perguntas no WhatsApp.
- **Maiores frustrações:**
  - Ter de inserir uma dúzia de locais lentamente 1 a 1.
  - Perder controlo de horários fixos (reservas já compradas) quando a IA reorganiza um dia.
  - Formulários que escondem ou complicam informação de voos e transferes.
- **Implicações para o Rumo:**
  - Permitir colar reservas de voo/comboio e listas de sítios de uma só vez.
  - Ativar 2 ritmos paralelos (A/B) logo na criação quando o grupo tem ≥ 3 pessoas.
  - Proteger paragens fixas (`isLocked`) e tornar a partilha do código imediata.

---

## 2. Miguel — *O Explorador em Fase de Sonho / Ainda a Decidir*

- **Grupo típico:** 2 a 4 amigos · 5 a 8 dias (ex. Quioto em outubro, Escócia na primavera).
- **Ponto de partida ao abrir o Rumo:** Tem vontade e destino em mente, mas **ainda não tem voos, nem datas exatas, nem alojamento**. Quer ver um esboço real da viagem e perceber em que zona faz sentido ficar para convencer o grupo e orçamentar.
- **Objetivos principais:**
  - Criar rapidamente um caderno exploratório só com destino, número aproximado de dias e estilo de viagem.
  - Perceber **que bairros fazem mais sentido para ficar alojado** consoante o que querem ver e o orçamento.
  - Partilhar um primeiro rascunho inspirador com os amigos antes de gastar dinheiro em reservas.
- **Maiores frustrações:**
  - Campos obrigatórios de datas exatas, voos ou morada de hotel que bloqueiam o arranque.
  - Resultados de IA genéricos sem ligação prática a Booking/Airbnb ou mapa real.
- **Implicações para o Rumo:**
  - Suportar **datas flexíveis** (`N dias` + mês/época opcional), com opção simples para definir datas reais mais tarde.
  - Recomendação IA de 2–3 bairros ideais no mapa com links pré-filtrados para Booking, Airbnb e Google Hotels.
  - Gerar logo um 1.º rascunho completo e inspirador mesmo com 0 sítios indicados à partida.

---

## 3. Inês — *A Escapadinha de Fim de Semana de Última Hora*

- **Grupo típico:** Casal ou 2 pessoas · 2 a 3 dias (ex. Florença de sexta à tarde a domingo à noite).
- **Ponto de partida ao abrir o Rumo:** Acabou de marcar voos e hotel central; quer um plano bonito e funcional em menos de 1 minuto, sem burocracia, que funcione bem no telemóvel na rua.
- **Objetivos principais:**
  - Passar da homepage ao caderno pronto em segundos.
  - Aproveitar bem as horas reais disponíveis (chegar sexta às 18:00, sair domingo às 17:00).
  - Usar o telemóvel em movimento com 1 toque para direções (Apple/Google Maps) e descobrir um café ou alternativa se chover.
- **Maiores frustrações:**
  - Passos obrigatórios irrelevantes para casais (ex. configurar 2 ritmos A/B ou colar textos longos de bilhetes).
  - Esperas longas em ecrãs vazios ou inputs partidos em ecrãs mobile pequenos.
- **Implicações para o Rumo:**
  - Ocultar a opção de 2 ritmos paralelos quando há menos de 3 viajantes.
  - Permitir indicar apenas horas rápidas de chegada/partida (sem precisar de texto de reserva).
  - Geração progressiva rápida (~6–10s para texto/mapa + carregamento de fotografias em segundo plano).

---

## 4. Tiago — *O Planeador Colaborativo (Constrói com o Grupo)*

- **Grupo típico:** 4 a 6 amigos · 4 dias marcados com 2–3 meses de antecedência (ex. Londres, Amesterdão).
- **Ponto de partida ao abrir o Rumo:** Já têm datas e alojamento, mais 2 ou 3 ideias âncora, mas querem que todos participem — propondo restaurantes, lojas ou miradouros no Quadro do Grupo e votando.
- **Objetivos principais:**
  - Criar uma base leve e respirável (não um roteiro fechado ao minuto) para ir evoluindo até à viagem.
  - Convidar o grupo no primeiro dia para votar em sugestões e escolher o ritmo coletivo.
  - No pós-viagem, arquivar o caderno como memória partilhada ou guia público.
- **Maiores frustrações:**
  - A IA preencher todas as horas do dia sem espaço livre para o grupo acrescentar descobertas.
  - Onboarding complicado com contas/passwords que fazem os amigos desistir de abrir o link.
- **Implicações para o Rumo:**
  - O ritmo **Relaxado** deve deixar janelas livres reais em cada dia.
  - Código de convite (`XXX XXX`) e partilha nativa em destaque logo no ecrã de conclusão.
  - Quadro do Grupo sem criação de conta, com votos simples e aprovação em 1 toque para o roteiro.

---

## Matriz Rápida de Validação (Criação de Viagem)

| Necessidade | Sofia (8, meticulosa) | Miguel (3, a sonhar) | Inês (2, última hora) | Tiago (5, colaborativo) |
| :--- | :---: | :---: | :---: | :---: |
| Datas flexíveis (`N dias`) | Não usa | **Essencial** | Não usa | Opcional |
| Colar texto de voos | **Adora** | Salta | Prefere horas rápidas | Opcional |
| Lista de sítios livres + busca | **Essencial** | Deixa vazio | 1–2 sítios | 2–3 âncoras |
| 2 Ritmos paralelos (A/B) | **Ativa logo** | Opcional | **Oculto (<3)** | Opcional |
| IA de bairros para alojamento | Já tem hotel | **Essencial** | Já tem hotel | Já tem hotel |
| Ritmo *Relaxado* c/ espaço | Equilibrado | Equilibrado | Equilibrado/Intenso | **Essencial** |
| Convite imediato + geração rápida | **Essencial** | **Essencial** | **Essencial** | **Essencial** |
