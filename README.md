# Trenažér No-Limit Hold'em 2.1

Statický web (HTML/JS bez buildu) s přihlášením a ukládáním přes Supabase.

## Nastavení (jednou)
1. Supabase → SQL Editor → vlož `supabase/schema.sql` → Run.
2. Supabase → Authentication → URL Configuration: *Site URL* = adresa webu na Vercelu, totéž přidat do *Redirect URLs*.
3. `js/config.js`: Project URL a anon/publishable key (veřejné hodnoty, data chrání Row Level Security).
4. Vercel → Add New Project → importovat tento repozitář → Framework „Other“ → Deploy. Každý push se nasadí sám.

## Přenos historie
Ve verzi 2.0 (claude.ai): Moje statistiky → Exportovat. Ve 2.1: Moje statistiky → Vložit JSON / Importovat ze souboru.
