# Shared Timer

Timer einstellen, Link per WhatsApp teilen, alle sehen live denselben Countdown.

- **Website** (dieses Repo): Timer erstellen und steuern, Empfänger sehen den Countdown unter `/t/<id>`.
- **Backend**: Supabase (Datenbank + Realtime). Gespeichert wird nur der Endzeitpunkt, jedes Gerät zählt selbst runter.
- Nur wer den Timer erstellt hat, kann ihn steuern (geheimer Token im Browser).

## Lokal starten

```bash
npm install
npm run dev
```

Ohne Supabase-Zugangsdaten läuft ein **Demo-Modus**: Teilen funktioniert dann nur zwischen Tabs im selben Browser.

## Supabase einrichten (einmalig, ca. 5 Minuten)

1. Kostenloses Konto auf https://supabase.com anlegen, „New project“ erstellen (Region z.B. Frankfurt).
2. Im Projekt links auf **SQL Editor**, den Inhalt von `supabase/schema.sql` einfügen und **Run** klicken.
3. Unter **Project Settings › API** die **Project URL** und den **anon public key** kopieren.
4. Datei `.env.local` anlegen (Vorlage: `.env.example`) und die beiden Werte eintragen.

## Veröffentlichen (Vercel)

1. Repo auf https://vercel.com importieren (Framework: Vite).
2. Deploy. Die Supabase-Zugangsdaten stehen in `.env.production` (öffentlicher Schlüssel, kein Geheimnis). `vercel.json` sorgt dafür, dass Links wie `/t/abc123` funktionieren.

## Nächste Schritte

- iPhone-App (SwiftUI) mit demselben Backend
- Universal Links: `/.well-known/apple-app-site-association` auf der Domain, damit der Link die App öffnet
