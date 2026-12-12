# VaxTemp CSV — Monitoramento de Câmaras Frias (GxP / CSV)

Sistema web desenvolvido e validado sob os princípios de **Validação de Sistemas Computadorizados (CSV)**, **GAMP 5**, **FDA 21 CFR Part 11**, **ANVISA IN nº 134/2022** e **Integridade de Dados (ALCOA+)** para monitoramento térmico da cadeia de frio de vacinas (**2.0°C a 8.0°C**).

---

## Objetivo do Projeto

Demonstrar na prática o ciclo completo de desenvolvimento e **Qualificação Operacional (OQ)** de um sistema customizado (GAMP 5 — Categoria 5), desde a especificação de requisitos (URS) e análise de riscos (FMEA) até a execução de testes, investigação de desvio real, ação corretiva controlada e emissão do dossiê final de validação.

---

## Controles Regulatórios Implementados

* **Controle de Acesso e Segregação de Funções (URS-01):** Autenticação individual diferenciando perfis `ADMIN` e `OPERADOR`.
* **Bloqueio por Tentativas Inválidas (URS-02):** Travamento automático da conta por 2 minutos após 3 erros consecutivos de senha, com registro imediato na trilha de auditoria.
* **Monitoramento de Cadeia de Frio (URS-03 e URS-04):** Validação automática da faixa crítica de **2.0°C a 8.0°C**, classificando leituras como `CONFORME` ou `EXCURSAO`.
* **Integridade de Dados ALCOA+ (URS-05):** Exclusão de registros desabilitada. Correções exigem justificativa (mín. 10 caracteres) e preservam visíveis o valor original, o novo valor e o autor.
* **Trilha de Auditoria Imutável (URS-06):** Registro automático com ID sequencial (`AUD-XXXX`), carimbo temporal (`timestampISO` e `timestampBR`), usuário, ação, alvo, valor anterior, novo valor e motivo, com exportação de evidência em `.CSV`.
* **Assinatura Eletrônica — 21 CFR Part 11 (URS-07):** Reautenticação obrigatória de senha para ações críticas (correção de leitura e encerramento de desvio/CAPA).
* **Gestão de Desvios e CAPA (URS-08):** Abertura automática de desvio (`DEV-XXXX`) a cada excursão térmica; encerramento restrito ao perfil `ADMIN` mediante Causa Raiz, Plano CAPA e assinatura eletrônica.
* **Timeout de Sessão (URS-09):** Encerramento automático por inatividade após 2 minutos (`LOGOUT_TIMEOUT`).

---

## Estudo de Caso Real: Desvio de Validação (`DV-OQ-001`)

Durante a execução do protocolo **OQ-04**, a inspeção da interface de **Audit Trail** identificou uma não conformidade crítica (reprovação de teste):

1. **Falha Detectada:** A coluna `Data/Hora` era exibida vazia (`-`) na tabela da interface, violando o requisito **Contemporâneo** do ALCOA+ e a **FDA 21 CFR Part 11 (§11.10(e))**.
2. **Investigação da Causa Raiz:** A análise do código identificou incompatibilidade de nomenclatura entre módulos — o `audit.js` gravava os campos `timestampISO` e `timestampBR`, enquanto o `app.js` lia `timestamp`/`date`. Nenhum dado histórico foi perdido.
3. **Ação Corretiva Controlada:** Ajuste pontual de leitura e exportação em `js/app.js`, mantendo o histórico íntegro sem alteração no banco local.
4. **Reteste Aprovado:** Após re-execução do OQ-04, 100% dos 14 registros de auditoria exibiram data/hora íntegras tanto em tela quanto no arquivo `.CSV` exportado.

---

## Estrutura do Repositório

```text
vaxtemp-csv/
├── index.html
├── css/
│   └── style.css
├── js/
│   ├── storage.js
│   ├── audit.js
│   ├── auth.js
│   └── app.js
└── docs/
    ├── dossie_validacao_vaxtemp_csv.pdf   # Dossiê Completo (URS, FMEA, RTM, Desvio e OQ)
    ├── vaxtemp_audit_trail_2026-12-11.csv # Evidência bruta exportada do Audit Trail
    └── *.png                              # Evidências objetivas dos testes OQ-01 a OQ-05