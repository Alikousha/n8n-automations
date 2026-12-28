# Datenschutz-Hinweis zu AI Lead Follow-up (Vorlage)

**English:** what this workflow really stores and sends (form data goes to Google Gemini, Google Sheets and Gmail), how to store less, and a German template text for your privacy page. Not legal advice.

> Dies ist eine Vorlage und keine Rechtsberatung. Bitte an den eigenen Betrieb anpassen und prüfen lassen. Alles in `[eckigen Klammern]` ersetzen oder löschen.

## Was der Workflow speichert und weitergibt

| Ort | Daten | Wie lange |
|---|---|---|
| Google Gemini (KI-Schritt *Qualify & Draft*) | Name, Firma und Nachricht. E-Mail-Adresse und Telefonnummer werden nur gesendet, wenn sie im Nachrichtentext stehen | Nach den Bedingungen von Google für Ihren Tarif; vor dem Start prüfen |
| Google Sheets (Tabelle *Leads*) | Alle Formularfelder, Sprache, Bewertung (1–5), Kategorie, Zusammenfassung, Status und Termine der Nachfass-E-Mails | Bis Sie die Zeile löschen |
| Gmail | Erste Antwort und Nachfass-E-Mails an den Kunden, dazu die Notiz an den Inhaber mit Kontaktdaten und Nachricht | Bis Sie die E-Mails löschen |
| Dubletten-Schutz im Workflow | E-Mail-Adresse und Zeitpunkt der Anfrage | `dedupeDays` (Standard: 30 Tage); gelöscht wird bei der nächsten Anfrage nach Ablauf |
| n8n-Ausführungsprotokoll, nur bei fehlgeschlagenen Ausführungen (erfolgreiche werden nicht gespeichert) | Alle Formularfelder und die HTTP-Kopfzeilen der Anfrage (je nach Reverse Proxy auch die IP-Adresse), dazu die KI-Antwort; beim täglichen Lauf auch die gelesenen Tabellenzeilen und gefundene E-Mails | n8n-Standard: 14 Tage (`EXECUTIONS_DATA_MAX_AGE=336` Stunden) |

Spam (Honeypot), Dubletten und ungültige Anfragen gehen nicht an die KI, nicht in die Tabelle und lösen keine E-Mail aus. Auch im Ausführungsprotokoll stehen sie nur, wenn die Ausführung fehlschlägt.

**Was die KI nicht entscheidet:** Jede gültige neue Anfrage bekommt eine Antwort, unabhängig von der Bewertung. Die Bewertung ist nur ein Hinweis für den Inhaber.

## Weniger speichern

- *Workflow settings → Save successful production executions* auf *Do not save* lassen (so ist der Workflow voreingestellt). Fehlgeschlagene Ausführungen bleiben zur Fehlersuche gespeichert.
- Abgeschlossene Zeilen (`won`, `lost`, `closed (no reply)`) regelmäßig aus der Tabelle löschen.
- `dedupeDays` im Knoten *Settings* verkleinern.
- Im Formular nur Felder abfragen, die Sie wirklich brauchen. Telefon und Firma sind optional.

## Textvorlage für die Datenschutzerklärung

### Anfrage über das Formular und automatische erste Antwort

Wenn Sie uns über das Formular eine Anfrage senden, verarbeiten wir Ihren Namen, Ihre E-Mail-Adresse, Ihre Nachricht und, falls angegeben, Telefonnummer und Firma. Technisch bedingt können dabei auch Ihre IP-Adresse und Angaben zu Ihrem Browser verarbeitet werden. Name, E-Mail-Adresse und Nachricht sind Pflichtangaben; ohne sie können wir Ihre Anfrage nicht beantworten.

**Einsatz von KI:** Die erste Antwort auf Ihre Anfrage wird automatisch mit einem KI-Dienst (`[Google Gemini, Google Ireland Limited]`) erstellt. Dafür übermitteln wir Ihren Namen, Ihre Firma und Ihre Nachricht. Die KI fasst Ihre Anfrage zusammen und ordnet sie nach Thema und Priorität ein. Ein Mensch aus unserem Team liest Ihre Anfrage. Bitte senden Sie über das Formular keine besonders sensiblen Daten, zum Beispiel zur Gesundheit.

**Nachfragen:** Wenn wir nichts von Ihnen hören, erinnern wir Sie höchstens `[zweimal]` per E-Mail an Ihre Anfrage. Sie können dem jederzeit widersprechen, eine kurze Antwort genügt.

**Zweck und Rechtsgrundlage:** Wir verwenden die Daten, um Ihre Anfrage zu beantworten und das Formular vor Missbrauch zu schützen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO, wenn Ihre Anfrage einen Vertrag oder dessen Vorbereitung betrifft, sonst Art. 6 Abs. 1 lit. f DSGVO. Unser berechtigtes Interesse ist die schnelle Beantwortung von Anfragen und der sichere Betrieb des Formulars.

**Empfänger:** Das Formular wird mit der Software n8n auf einem Server von `[Hosting-Anbieter, Land]` verarbeitet. E-Mails und Tabelle liegen bei `[Google Workspace, Google Ireland Limited]`. `[Hinweis auf Auftragsverarbeitungsverträge und auf Übermittlungen in Drittländer mit deren Grundlage.]`

**Speicherdauer:** Wir löschen Ihre Anfrage, sobald sie abschließend bearbeitet ist, spätestens nach `[z. B. 6 Monaten]`, sofern keine gesetzlichen Aufbewahrungspflichten bestehen. Technische Protokolle werden nach `[14 Tagen]` gelöscht.

**Ihre Rechte:** Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Datenübertragbarkeit sowie das Recht auf Beschwerde bei einer Datenschutz-Aufsichtsbehörde. **Der Verarbeitung auf Grundlage von Art. 6 Abs. 1 lit. f DSGVO können Sie aus Gründen, die sich aus Ihrer besonderen Situation ergeben, jederzeit widersprechen.**

**Verantwortlich:** `[Firma, Anschrift, E-Mail]`

## Vor dem Livegang

- [ ] Platzhalter ersetzt und die genannten Speicherfristen wirklich umgesetzt (Postfach, Tabelle, n8n)
- [ ] Bedingungen der Gemini API für den eigenen Tarif gelesen (Nutzung der Daten durch Google, Speicherdauer, Region)
- [ ] Verträge zur Auftragsverarbeitung mit Hosting-, E-Mail- und KI-Anbieter geprüft
- [ ] Nachfass-E-Mails rechtlich geprüft (§ 7 UWG); sonst abschalten, indem *Daily 09:00* deaktiviert wird
- [ ] Bei Berufen mit Schweigepflicht (Praxis, Kanzlei): vorher fachlich beraten lassen
- [ ] Link zur Datenschutzerklärung direkt am Formular gesetzt
