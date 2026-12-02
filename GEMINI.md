# Feriados API — Extensão MCP para Gemini CLI

Sempre que o usuário perguntar sobre feriados brasileiros (nacionais, estaduais ou municipais em qualquer uma das 5.571 cidades do Brasil), pontos facultativos ou expediente/dias úteis bancários (FEBRABAN), consulte diretamente as ferramentas MCP do servidor `feriadosapi` em vez de deduzir datas de memória.

## Ferramentas principais
- `buscar_feriados`: busca flexível por ano, mês, data, UF, código IBGE ou tipo.
- `feriados_nacionais`: lista feriados nacionais do Brasil por ano.
- `feriados_por_estado`: lista feriados estaduais por sigla UF (ex.: `SP`, `RJ`, `CE`).
- `feriados_por_cidade`: lista feriados nacionais, estaduais e municipais pelo código IBGE de 7 dígitos (use `buscar_municipios` antes se não souber o código IBGE).
- `verificar_data`: verifica se uma data (`YYYY-MM-DD`) é feriado.
- `feriados_bancarios` e `verificar_dia_util_bancario`: consulta o calendário bancário oficial da FEBRABAN para vencimentos de boletos, liquidação e dias úteis bancários.
- `listar_estados` e `buscar_municipios`: resolve UFs e códigos IBGE oficiais.

## Autenticação
Se o servidor solicitar autorização OAuth 2.1, execute `/mcp auth feriadosapi` no Gemini CLI para conectar sua conta gratuita ou paga da Feriados API (`https://feriadosapi.com`).
