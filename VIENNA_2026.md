# Seed Trip Data — Vienna 2026 (`viena-2026`)

Este ficheiro contém todos os dados reais, coordenadas aproximadas, logística de transportes, alertas locais, análise de passes e roteiro otimizado por clusters da viagem a **Viena (28 Nov – 2 Dez 2026)** para pré-carregar como viagem inicial (`seed`) na base de dados do **Rumo** (em Português e Inglês).

---

## 1. Metadados da Viagem & Alojamento

- **Título (`pt-PT` / `en`):** `Viena · Advento 2026` / `Vienna · Advent 2026`
- **Destino:** Vienna, Austria (`48.2082, 16.3738`, timezone `Europe/Vienna`, código `AT`)
- **Organizador:** `João Sabino`
- **Código de Convite Inicial (`inviteCode`):** `mI8d10` (privado; exigido para entrar na viagem)
- **Viajantes:** `9` pessoas
- **Datas:** `2026-11-28` a `2026-12-02`
- **Alojamento (`Stay`):**
  - **Nome:** 4 Beds and More Vienna Apartments
  - **Morada:** `Favoritenstraße 182, Apartment 18, 1100 Wien, Austria`
  - **Site / Reserva:** https://www.booking.com/hotel/at/4beds-amp-more.pt-pt.html
  - **Coordenadas aprox.:** `48.1618, 16.3828`
  - **Check-in:** Automático (*self check-in*)
  - **Estação de Metro mais próxima:** **U1 Altes Landgut** (~5 min a pé; apenas 3 paragens / 4 min até *Wien Hauptbahnhof*, 9 min até *Karlsplatz*, 12 min até *Stephansplatz* e 15 min diretos até *Praterstern*).
  - **Estratégia de Malas (Dia 28 Nov):** Ir deixar as malas diretamente ao apartamento logo após aterrar (desvio total de apenas ~20 min via U1 desde Wien Hbf, evitando cacifos pagos e deixando o grupo livre e agasalhado para os mercados de Natal).

---

## 2. Voos & Ligações Aeroporto ↔ Alojamento

### Voo de Ida — Sábado, 28 de Novembro de 2026
- **Voo:** `FR 9705` (Ryanair) · `10:45` → `15:15` · Chegada ao **Terminal 1** (Flughafen Wien / VIE)
- **Ligação recomendada:** **ÖBB Railjet** direto de *Flughafen Wien* até *Wien Hauptbahnhof* (15 min, parte a cada 30 min) + **Metro U1** direção *Oberlaa* (3 paragens, 4 min) até *Altes Landgut* + 5 min a pé (~30–35 min porta a porta).
- **Bilhete Railjet:** Com passe urbano ativo (`7 Tage WIEN` ou `Vienna City Card`), comprar apenas o bilhete de extensão de aeroporto na app ÖBB (*Auswärts-Einzelfahrt* até à fronteira da zona urbana / Schwechat: **~2,30 €/pessoa**; sem passe urbano custa ~5,30 €–5,50 €).

### Voo de Regresso — Quarta-feira, 2 de Dezembro de 2026
- **Voo:** `FR 9704` (Ryanair) · `07:40` → `10:25` · Partida do **Terminal 1**
- **Alerta Crítico de Madrugada (9 pessoas):**
  - Estar no aeroporto pelas **05:30–05:45**.
  - O **1.º Railjet** desde Wien Hbf só parte às **05:42** (chega às **05:57** — margem curta para 9 pessoas caso haja malas de porão ou fila na segurança).
  - **Opção Recomendada (Saída às 05:00):** Pré-reservar **1 carrinha de 8 lugares + 1 táxi** (ou transfer privado / Bolt XL / Uber XL agendado) desde `Favoritenstraße 182`. Como o apartamento fica junto ao nó da autoestrada **A23** (*Verteilerkreis Favoriten*), a viagem direta ao Terminal 1 demora apenas **20–25 minutos** (~10 €–14 €/pessoa a dividir pelos 9).
  - **Alternativa Pública:** Autocarro **VAL1 (Vienna Airport Lines)** desde *Wien Hbf Süd* às **05:15** (chega ~05:40), apanhando o 1.º metro U1 (~05:00) ou táxi curto até Wien Hbf.

---

## 3. Alertas Locais & Meteorologia Base (28 Nov – 2 Dez 2026)

### Meteorologia Prevista & Luz Solar
- **Pôr do sol:** ~`16:04` (noite fechada a partir das 16:30).
- **Sáb 28 Nov:** Máx `0 °C` / Mín `-4 °C` · Nublado com possibilidade de neve ligeira.
- **Dom 29 Nov:** Máx `0 °C` / Mín `-5 °C` · Muito nublado, possível neve fraca matinal.
- **Seg 30 Nov:** Máx `+1 °C` / Mín `-4 °C` · Nuvens dispersas com abertas de sol (melhor dia para caminhar na Ringstraße).
- **Ter 01 Dez:** Máx `-1 °C` / Mín `-5 °C` · Céu encoberto e frio seco.
- **Qua 02 Dez:** Máx `+1 °C` / Mín `-4 °C` · Madrugada gelada na ida para o aeroporto.

### Alertas Locais Importantes (Para `trip_alerts`)
1. **Corte da S-Bahn (*Stammstrecke* Set 2026 – Out 2027):** Linha principal da S-Bahn encerrada entre *Wien Hauptbahnhof* e *Wien Praterstern*. Não usar S7 nem comboio CAT (substituído por autocarro); usar sempre **ÖBB Railjet + Metro U1**.
2. **Descontinuação dos Passes 48h/72h da Wiener Linien:** A opção correta para 4 noites é o passe digital **`7 Tage WIEN` (25,20 €)** na app *WienMobil* (ou o *Vienna City Card 7 dias* por 39,00 €).
3. **Locais da Lista Original com Restrições / Encerrados:**
   - **Wien Museum Hermesvilla & Kutschenmuseum Laa (`Laa an der Thaya`):** Encerrados para pausa de inverno de novembro a março (*excluídos dos dias ativos; Laa fica também a ~1h25 de comboio para cada lado*).
   - **Gartenpalais Liechtenstein (`Fürstengasse 1`):** Sem horário diário de entrada livre no interior (apenas visitas guiadas públicas em sextas-feiras selecionadas às 14:00 por 25 €, ou grupo privado); jardim exterior gratuito mantido nos *Locais opcionais*.
   - **Ährnst - Backwaren e.U. (`Burggasse 57`):** Só abre qui–sáb das `09:00` às `12:00` — incompatível com chegada sábado às 15:15 e partida quarta às 07:40 (*alternativas sugeridas: Parémi, Crème de la Crème, Joseph Brot*).
   - **Café Central (`Herrengasse 14`):** Em obras de renovação em 2026; visitar o pop-up oficial **DECENTRAL** no *Palais Harrach* (`Freyung 3/1`, a 150 m) ou reservar *Café Landtmann* / *Café Sperl*.
   - **Liliputbahn im Prater:** Fora da época regular (encerra a 1 de novembro; no inverno só opera pontualmente se o tempo permitir).
   - **Pötzleinsdorfer Schlosspark:** Mantido apenas como candidato opcional na pool (a ~1h do alojamento e exposto a temperaturas negativas).
4. **Regras Críticas de Dias da Semana:**
   - **Domingo (29 Nov):** Comércio (*LEPORELLO*, *Siren Games*) e *Justizpalast* encerrados. *Výtopna* abre ao almoço (`12:00–22:00`).
   - **Segunda-feira (30 Nov):** *Biblioteca Nacional (Prunksaal)* e *Kunsthistorisches Museum* encerrados; *Naturhistorisches Museum* e *Justizpalast* abertos!
   - **Terça-feira (01 Dez):** *Naturhistorisches Museum* encerrado; *Biblioteca Nacional (Prunksaal)* aberta! *KLANGLICHT im Park* tem tarifa reduzida de dia útil (14,90 €) e passa a abrir mais cedo em dezembro (`16:30`).

---

## 4. Opções de Roteiro & Análise de Passes (`itinerary_options` & `pass_recommendations`)

- **Opção 1 (`a`) — `Museus, Palácios e Carruagens` / `Museums, Palaces & Carriages`:**
  - Inclui **Kaiserliche Wagenburg** (`12 €`), **Kunsthistorisches Museum / KHM** (`22 €`), **Wagnerei und Kutschenbau Florian Staudner** (oficina de carruagens em Oberlaa sob marcação, a 6 min de metro U1 do alojamento), **Hofburg** (`25 €`) e **Cripta Imperial** (`15 €`), além de todos os destaques partilhados.
  - **Estratégia ótima de passes (`213,90 €` total otimizado vs. `244,90 €` avulso):** **`7 Tage WIEN` (`25,20 €`) + `Vienna Flexi PASS 5 Visitas` (`92,00 €`)**, cobrindo Schönbrunn (`40 €`), Wagenburg (`12 €`), KHM (`22 €`), Hofburg (`25 €`) e Belvedere (`24 €`) = `123 €` de entradas sem exigir dias consecutivos (**poupança de ~`31 €`/pessoa**).
- **Opção 2 (`b`) — `Ritmo Leve` / `Lighter Pace`:**
  - Privilegia mercados de Natal, cafés históricos e passeios descontraídos durante as janelas paralelas.
  - **Estratégia ótima de passes (`179,90 €` total com transportes):** **`7 Tage WIEN` (`25,20 €`)** na app *WienMobil* + bilhetes online avulso apenas nos destaques partilhados.
- **`Vienna PASS` (3 Dias Consecutivos — `165,00 €`, sem metro):** `skip` — como segunda-feira fica entre domingo e terça, obrigaria a comprar 3 dias consecutivos, perdendo claramente para o *Vienna Flexi PASS* (`92 €`).

---

## 5. Roteiro Dia a Dia por Clusters (Seed Completo)

### Dia 1 — Sábado, 28 Nov (`#E11D48` Signal Crimson)
**Título:** Chegada, Luzes de Natal & Mercados Históricos (`Cluster 1: Innere Stadt`)

1. **`15:15 – 16:45` | Chegada VIE → Railjet → Check-in no 4 Beds and More Vienna Apartments** (`isLocked: true`, `transit`/`stay`, `48.1618, 16.3828`)
   - Railjet até Wien Hbf (15 min) + U1 até Altes Landgut (4 min). Deixar malas no Apt. 18 (`Favoritenstraße 182`) e vestir camadas térmicas.
2. **`17:15 – 18:30` | Stephansplatz: Mercado de Natal & Rota das Luzes** (`market`, `free`, `48.2085, 16.3731`)
   - U1 direto (12 min). Mercado aberto até às `21:00`. Início da rota das luzes (*Graben* → *Kohlmarkt*).
3. **`18:30 – 19:00` | Café Demel (Kaiserschmarrn)** (`food`, `on_site`, `48.2086, 16.3672`)
   - *Kohlmarkt 14*. Dica para 9 pessoas: pedir o famoso *Kaiserschmarrn* na janela de take-away rápido.
4. **`19:00 – 19:45` | Weihnachtsmarkt am Hof** (`market`, `free`, `48.2110, 16.3678`)
   - Artesanato até às `21:00`, bancas de gastronomia e *Punsch* até às `22:00`.
5. **`19:45 – 20:30` | Altwiener Christkindlmarkt (Freyung) & DECENTRAL** (`market`, `free`, `48.2118, 16.3653`)
   - Mercado tradicional aberto até às `21:00`. Mesmo ao lado (*Freyung 3/1*) fica o pop-up **DECENTRAL** do Café Central.

---

### Dia 2 — Domingo, 29 Nov (`#059669` Emerald Line)
**Título:** Palácio de Schönbrunn, Výtopna, Karlskirche & Krampus no Prater (`Clusters 4, 3 & 5`)

1. **`09:30 – 12:30` | Palácio de Schönbrunn & Mercado de Natal** (`isLocked: true`, `palace`, `required_online`, `38 €–42 €`, `48.1845, 16.3119`)
   - U1 → Karlsplatz → U4 Schönbrunn (~30 min). Visita interior abrigada (*Palace Ticket*, abre `08:30–17:00`) seguida de jardins e Mercado de Natal no pátio (`10:00–21:00`).
2. **`13:15 – 14:45` | Výtopna Railway Restaurant (Wien Naschmarkt)** (`isLocked: true`, `food`, `required_online`, `48.1989, 16.3644`)
   - *Rechte Wienzeile 21/1* (U4 direto até *Kettenbrückengasse*, 10 min). Comboios em miniatura servem as bebidas à mesa! Aberto ao domingo `12:00–22:00` (seg–qui só abre às 17:00). Reserva obrigatória para 9! *(Nota original: "This one is for you Sabino")*.
3. **`15:00 – 16:15` | Karlskirche & Art Advent Karlsplatz** (`church`/`market`, `on_site`, `8 €–10 €`, `48.1983, 16.3719`)
   - Visita interior barroca + elevador panorâmico na cúpula; ao sair às 16:00 já estão acesas as luzes do mercado de artesanato biológico **Art Advent** (`12:00–20:00`, comida até `21:00`).
4. **`16:45 – 19:30` | Riesenradplatz (Prater): Desfile Krampus / Perchten & Wintermarkt** (`isLocked: true`, `event`/`market`, `free`, `48.2167, 16.3959`)
   - **U1 direto** Karlsplatz → *Praterstern* (8 min). Evento **Krampus às 17:00** *(nota da lista: "Krampus 29Nov 17h")* + *Wintermarkt am Riesenradplatz* + Roda Gigante opcional. Regresso direto na U1 até *Altes Landgut* (15 min).

---

### Dia 3 — Segunda-feira, 30 Nov (`#7C3AED` Violet Line)
**Título:** Justiça, História Natural, Dados, Luzes na Votivkirche & Patinagem no Rathaus (`Cluster 2: Ringstraße Oeste & Neubau`)

1. **`09:30 – 10:45` | Palace of Justice (Justizpalast)** (`palace`, `free`, `48.2065, 16.3574`)
   - Só abre seg–sex (`07:30–15:30`, controlo de segurança à entrada). Átrio monumental e terraço panorâmico no *Justizcafé*.
2. **`11:00 – 13:30` | Naturhistorisches Museum (NHM) & Maria-Theresien-Platz** (`isLocked: true`, `museum`, `recommended_online`, `18 €`, `48.2052, 16.3599`)
   - A 3 min a pé! **Obrigatório na segunda-feira porque fecha à terça.** À saída, passeio e almoço junto ao **Weihnachtsdorf Maria-Theresien-Platz** (`11:00–21:00`).
3. **`14:30 – 15:30` | Siren Games (Dice Shopping) & Mercado de Spittelberg** (`shop`/`market`, `free`, `48.2131, 16.3389` / `48.2033, 16.3551`)
   - *Friedmanngasse 13/1* (`11:00–19:00`, elétrico 46 desde Volkstheater). Quem não for comprar dados pode explorar logo as ruelas do **Mercado de Natal de Spittelberg** (abre às `14:00`).
4. **`15:45 – 16:20` | Universidade de Viena (Edifício Principal)** (`palace`, `free`, `48.2132, 16.3601`)
   - *Universitätsring 1*. Pátio renascentista das arcadas e escadaria histórica (aberto dias úteis).
5. **`16:30 – 17:45` | Votivkirche — "Light of Creation" (Infinity Lights)** (`isLocked: true`, `event`, `required_online`, `22 €–27 €`, `48.2153, 16.3586`)
   - Espetáculo imersivo noturno de luz e som de 30 min no interior neogótico.
6. **`18:00 – 21:00` | Rathausplatz: Wiener Christkindlmarkt & Patinagem no Gelo** (`market`/`event`, `free` entrada mercado, `48.2108, 16.3585`)
   - Pista de patinagem no gelo iluminada no parque da Câmara Municipal + maior mercado de Natal de Viena (aberto até `22:00`).

---

### Dia 4 — Terça-feira, 1 Dez (`#D97706` Amber Signal)
**Título:** Viena Imperial, Livraria, Belvedere & KLANGLICHT im Park (`Cluster 1 + Cluster 3 Sul`)

1. **`09:30 – 10:30` | Biblioteca Nacional Austríaca (Prunksaal)** (`isLocked: true`, `museum`, `on_site`, `12 €`, `48.2061, 16.3666`)
   - *Josefsplatz 1*. **Obrigatório na terça-feira porque fecha à segunda.** Abre às `09:00`.
2. **`10:45 – 12:15` | Palácio de Hofburg (Museu Sisi & Apartamentos Imperiais)** (`palace`, `recommended_online`, `20 €–27 €`, `48.2075, 16.3655`)
   - Essencial adicionado mesmo ao lado da Prunksaal (`09:00–17:30`). *(Alternativa de arte no mesmo quarteirão: Albertina ou Kunsthistorisches Museum)*.
3. **`12:15 – 13:00` | Cripta Imperial (Kapuzinergruft)** (`museum`, `on_site`, `15 €`, `48.2056, 16.3698`)
   - *Tegetthoffstraße 2* (`10:00–18:00`). Túmulos monumentais dos Habsburgos.
4. **`13:00 – 14:15` | LEPORELLO Buchhandlung, Catedral de Santo Estêvão & Igreja Ortodoxa Grega** (`shop`/`church`, `free`, `48.2078, 16.3736` / `48.2105, 16.3768`)
   - Comprar postais ilustrados de Viena na *LEPORELLO* (`Singerstraße 7`, `09:00–18:00`), visitar o interior da *Stephansdom* e espreitar a *Holy Trinity Greek Orthodox Church* (`Fleischmarkt 13`) + almoço.
5. **`15:00 – 16:45` | Palácio Belvedere (Upper Belvedere) & Mercado de Natal** (`isLocked: true`, `palace`/`market`, `required_online`, `22,50 €–26 €`, `48.1915, 16.3809`)
   - Coleção de Gustav Klimt (*O Beijo*) até às `18:00`, seguida do **Mercado de Natal do Belvedere** junto ao espelho de água iluminado (`11:00–22:00`).
6. **`17:15 – 19:00` | KLANGLICHT im Park & Schwarzenbergplatz** (`isLocked: true`, `event`, `required_online`, `14,90 €` dia útil / `-15%` código `SOL15` c/ VCC, `48.1942, 16.3775`)
   - *Schwarzenberggarten, Prinz-Eugen-Straße 25* (colado ao Belvedere). Preço mais baixo de dia útil e abertura às `16:30` em dezembro! Passagem por *Schwarzenbergplatz* (`48.1986, 16.3762`) e jantar de despedida (ex: *Salm Bräu*, ao lado do Belvedere, a 10 min de casa).

---

### Dia 5 — Quarta-feira, 2 Dez (`#0284C7` Danube Blue)
**Título:** Regresso a Casa (`Cluster Aeroporto`)

1. **`05:00 – 05:30` | Saída de Favoritenstraße 182 → Aeroporto de Viena (Terminal 1)** (`isLocked: true`, `transit`, `48.1197, 16.5636`)
   - Carrinha pré-reservada + táxi via A23 (20–25 min) para o voo **FR 9704** das **`07:40`**.
