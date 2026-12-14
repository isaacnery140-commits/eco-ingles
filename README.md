# Eco inglês

App de estudo de inglês americano para brasileiros: escuta, shadowing, ditado, conversa por temas com IA, repetição espaçada, 30 níveis e envio de material de aula.

- Site estático (GitHub Pages): `index.html`, `shim.js`, `sw.js`, `manifest.json`.
- Login, dados e arquivos no Supabase (tabelas `eco_progress`, `eco_kv`, `eco_ai_usage`, bucket `eco-files`).
- IA pela Edge Function `supabase/functions/eco-ai`, que usa o segredo `ANTHROPIC_API_KEY` e limita 120 chamadas por pessoa por dia.
